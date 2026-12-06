import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import { createCustomer, listCustomers } from '../customerRepo';
import { createIngredient } from '../ingredientRepo';
import {
  debtTotals,
  listPayables,
  listReceivables,
  recordPayment,
} from '../paymentRepo';
import { createProduct } from '../productRepo';
import { createPurchase } from '../purchaseRepo';
import { createSale, getSaleDetail, voidSale } from '../saleRepo';
import { getShiftSummary, openShift } from '../shiftRepo';

let db: Db;
let tepung: number;
let roti: number;
let sari: number;
const SOLD_AT = '2026-12-06T22:30:00';
const PAY_AT = '2026-12-06T21:00:00';

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
  tepung = await createIngredient(db, {
    name: 'Tepung',
    baseUnit: 'g',
    units: [{ unitName: 'kg', factorToBase: 1000 }],
  });
  roti = await createProduct(db, {
    name: 'Roti',
    price: 5000,
    yieldQty: 10,
    recipe: [{ ingredientId: tepung, qtyBase: 50 }],
  });
  sari = await createCustomer(db, { name: 'Bu Sari' });
});

/** Kasbon of 15.000 (3 roti) for Bu Sari, no down payment. */
function kasbon(extra: { payments?: { method: 'cash' | 'qris' | 'transfer'; amount: number }[] } = {}) {
  return createSale(db, {
    soldAt: SOLD_AT,
    customerId: sari,
    items: [{ productId: roti, qty: 3 }],
    payments: extra.payments ?? [],
  });
}

async function statusOf(saleId: number): Promise<string> {
  const row = await db.getFirstAsync<{ status: string }>('SELECT status FROM sales WHERE id = ?', [saleId]);
  return row?.status ?? '';
}

describe('kasbon payments', () => {
  it('records 5000 then 10000 and closes the debt, then refuses more', async () => {
    const { saleId } = await kasbon();
    expect(await statusOf(saleId)).toBe('credit');
    expect((await listReceivables(db))[0]).toMatchObject({ saleId, outstanding: 15000 });

    await recordPayment(db, { kind: 'sale', refId: saleId, method: 'cash', amount: 5000, paidAt: PAY_AT });
    expect(await statusOf(saleId)).toBe('partial');
    expect((await getSaleDetail(db, saleId)).outstanding).toBe(10000);

    await recordPayment(db, { kind: 'sale', refId: saleId, method: 'qris', amount: 10000, paidAt: PAY_AT });
    expect(await statusOf(saleId)).toBe('paid');
    expect((await getSaleDetail(db, saleId)).outstanding).toBe(0);
    expect(await listReceivables(db)).toEqual([]);

    await expect(
      recordPayment(db, { kind: 'sale', refId: saleId, method: 'cash', amount: 1, paidAt: PAY_AT }),
    ).rejects.toThrow('Sudah lunas');
  });

  it('refuses an amount above the balance, zero, and a voided sale', async () => {
    const { saleId } = await kasbon();
    await recordPayment(db, { kind: 'sale', refId: saleId, method: 'cash', amount: 5000, paidAt: PAY_AT });
    await expect(
      recordPayment(db, { kind: 'sale', refId: saleId, method: 'cash', amount: 20000, paidAt: PAY_AT }),
    ).rejects.toThrow('Melebihi sisa tagihan');
    await expect(
      recordPayment(db, { kind: 'sale', refId: saleId, method: 'cash', amount: 0, paidAt: PAY_AT }),
    ).rejects.toBeInstanceOf(UserError);

    const other = await kasbon();
    await voidSale(db, { saleId: other.saleId, at: SOLD_AT });
    await expect(
      recordPayment(db, { kind: 'sale', refId: other.saleId, method: 'cash', amount: 1000, paidAt: PAY_AT }),
    ).rejects.toThrow('Transaksi sudah dibatalkan');
  });

  it('keeps a down payment as one payment row and a partial status', async () => {
    const { saleId } = await kasbon({ payments: [{ method: 'cash', amount: 5000 }] });
    expect(await statusOf(saleId)).toBe('partial');
    const rows = await db.getAllAsync<{ amount: number }>(
      "SELECT amount FROM payments WHERE kind = 'sale' AND ref_id = ?",
      [saleId],
    );
    expect(rows).toEqual([{ amount: 5000 }]);
    expect((await listReceivables(db))[0].outstanding).toBe(10000);
  });

  it('counts a receivable collected during an open shift as cash of that shift', async () => {
    const shiftId = await openShift(db, { openingCash: 50000, at: '2026-12-06T08:00:00' });
    const { saleId } = await kasbon();
    await recordPayment(db, { kind: 'sale', refId: saleId, method: 'cash', amount: 5000, paidAt: PAY_AT });
    const summary = await getShiftSummary(db, shiftId, '2026-12-06T23:00:00');
    expect(summary.byMethod.cash).toBe(5000);
    expect(summary.expectedCash).toBe(55000);
  });
});

describe('purchase payments (hutang)', () => {
  it('tracks the balance of a purchase note and refuses an overpayment', async () => {
    await createPurchase(db, {
      purchasedAt: '2026-12-01T09:00:00',
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 24000 }],
    });
    const [pay] = await listPayables(db);
    expect(pay).toMatchObject({ outstanding: 24000 });

    await recordPayment(db, {
      kind: 'purchase',
      refId: pay.purchaseId,
      method: 'transfer',
      amount: 10000,
      paidAt: '2026-12-02T09:00:00',
    });
    expect((await listPayables(db))[0]).toMatchObject({ paid: 10000, outstanding: 14000 });

    await expect(
      recordPayment(db, { kind: 'purchase', refId: pay.purchaseId, method: 'cash', amount: 15000, paidAt: PAY_AT }),
    ).rejects.toThrow('Melebihi sisa tagihan');

    await recordPayment(db, { kind: 'purchase', refId: pay.purchaseId, method: 'cash', amount: 14000, paidAt: PAY_AT });
    expect(await listPayables(db)).toEqual([]);
  });
});

describe('debt totals and customers', () => {
  it('adds receivables and payables, and voiding a kasbon sale removes it from both list and total', async () => {
    await createPurchase(db, {
      purchasedAt: '2026-12-01T09:00:00',
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 24000 }],
    });
    const a = await kasbon();
    await kasbon();
    await recordPayment(db, { kind: 'sale', refId: a.saleId, method: 'cash', amount: 5000, paidAt: PAY_AT });

    expect(await debtTotals(db)).toEqual({ receivable: 25000, payable: 24000 });
    expect((await listCustomers(db))[0].outstanding).toBe(25000);

    await voidSale(db, { saleId: a.saleId, at: SOLD_AT });
    expect(await debtTotals(db)).toEqual({ receivable: 15000, payable: 24000 });
    expect((await listReceivables(db)).map((r) => r.saleId)).not.toContain(a.saleId);
  });
});
