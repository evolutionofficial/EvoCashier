import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import { createIngredient } from '../ingredientRepo';
import { createProduct } from '../productRepo';
import { createPurchase } from '../purchaseRepo';
import { createSale, voidSale } from '../saleRepo';
import {
  closeShift,
  getActiveShift,
  getLastClosedShift,
  getShiftSummary,
  openShift,
} from '../shiftRepo';

let db: Db;
let tepung: number;
let telur: number;
let gula: number;
let roti: number;

const PURCHASE_AT = '2026-12-01T09:00:00';
const OPEN_AT = '2026-12-06T08:00:00';
const SOLD_AT = '2026-12-06T22:30:00';
const CLOSE_AT = '2026-12-06T23:00:00';

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
  tepung = await createIngredient(db, {
    name: 'Tepung',
    baseUnit: 'g',
    units: [{ unitName: 'kg', factorToBase: 1000 }],
  });
  telur = await createIngredient(db, { name: 'Telur', baseUnit: 'pcs' });
  gula = await createIngredient(db, { name: 'Gula', baseUnit: 'g' });

  // tepung 1000 g @20, telur 10 pcs @2.000, gula 1000 g @15
  await createPurchase(db, {
    purchasedAt: PURCHASE_AT,
    items: [
      { ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 },
      { ingredientId: telur, qty: 10, unitName: 'pcs', totalPrice: 20000 },
      { ingredientId: gula, qty: 1000, unitName: 'g', totalPrice: 15000 },
    ],
  });

  // Roti: 10 porsi, tepung 500 g, telur 5 pcs, gula 100 g, harga 5.000 (HPP 2.150)
  roti = await createProduct(db, {
    name: 'Roti',
    price: 5000,
    yieldQty: 10,
    recipe: [
      { ingredientId: tepung, qtyBase: 500 },
      { ingredientId: telur, qtyBase: 5 },
      { ingredientId: gula, qtyBase: 100 },
    ],
  });
});

async function stockOf(id: number): Promise<number> {
  const row = await db.getFirstAsync<{ stock_qty: number }>(
    'SELECT stock_qty FROM ingredients WHERE id = ?',
    [id],
  );
  return row?.stock_qty ?? NaN;
}

/** For every ingredient, the sum of movements must equal stock_qty. */
async function expectStockInvariant(): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; stock_qty: number; moved: number }>(
    `SELECT i.id, i.stock_qty,
            COALESCE((SELECT SUM(m.qty_base) FROM stock_movements m WHERE m.ingredient_id = i.id), 0) AS moved
       FROM ingredients i`,
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) {
    expect(r.moved).toBeCloseTo(r.stock_qty, 9);
  }
}

describe('openShift and getActiveShift', () => {
  it('opens a shift, refuses a second one, and rejects a negative opening cash', async () => {
    const id = await openShift(db, { openingCash: 50000, at: OPEN_AT });
    const active = await getActiveShift(db);
    expect(active).toEqual({
      id,
      openedAt: OPEN_AT,
      openingCash: 50000,
      closedAt: null,
      expectedCash: null,
      countedCash: null,
    });

    await expect(openShift(db, { openingCash: 0, at: OPEN_AT })).rejects.toBeInstanceOf(UserError);
    await expect(openShift(db, { openingCash: -1, at: OPEN_AT })).rejects.toBeInstanceOf(UserError);
  });
});

describe('shift totals and closing', () => {
  it('sums sales per method, closes with the difference, and blocks sales on the closed shift', async () => {
    const shiftId = await openShift(db, { openingCash: 50000, at: OPEN_AT });

    await createSale(db, {
      soldAt: SOLD_AT,
      shiftId,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    await createSale(db, {
      soldAt: SOLD_AT,
      shiftId,
      items: [{ productId: roti, qty: 4 }],
      payments: [{ method: 'qris', amount: 20000 }],
    });

    const open = await getShiftSummary(db, shiftId, CLOSE_AT);
    expect(open).toMatchObject({
      salesCount: 2,
      netSales: 35000,
      byMethod: { cash: 15000, qris: 20000, transfer: 0 },
      expectedCash: 65000,
      countedCash: null,
      difference: null,
    });

    const closed = await closeShift(db, { shiftId, countedCash: 64000, at: CLOSE_AT });
    expect(closed.difference).toBe(-1000);

    const row = await db.getFirstAsync<{ expected_cash: number; counted_cash: number; closed_at: string }>(
      'SELECT expected_cash, counted_cash, closed_at FROM shifts WHERE id = ?',
      [shiftId],
    );
    expect(row).toEqual({ expected_cash: 65000, counted_cash: 64000, closed_at: CLOSE_AT });

    await expect(
      closeShift(db, { shiftId, countedCash: 64000, at: CLOSE_AT }),
    ).rejects.toBeInstanceOf(UserError);
    expect(await getActiveShift(db)).toBeNull();
    expect((await getLastClosedShift(db))?.countedCash).toBe(64000);

    await expect(
      createSale(db, {
        soldAt: SOLD_AT,
        shiftId,
        items: [{ productId: roti, qty: 1 }],
        payments: [{ method: 'cash', amount: 5000 }],
      }),
    ).rejects.toBeInstanceOf(UserError);
  });

  it('keeps voided sales out of net sales and cash, and counts them as voids', async () => {
    const shiftId = await openShift(db, { openingCash: 50000, at: OPEN_AT });
    const a = await createSale(db, {
      soldAt: SOLD_AT,
      shiftId,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    await createSale(db, {
      soldAt: SOLD_AT,
      shiftId,
      items: [{ productId: roti, qty: 4 }],
      payments: [{ method: 'qris', amount: 20000 }],
    });

    const flourBeforeA = await stockOf(tepung);
    await voidSale(db, { saleId: a.saleId, at: SOLD_AT, reason: 'Salah input' });

    const summary = await getShiftSummary(db, shiftId, CLOSE_AT);
    expect(summary).toMatchObject({
      salesCount: 1,
      voidCount: 1,
      netSales: 20000,
      expectedCash: 50000,
    });
    expect(await stockOf(tepung)).toBeCloseTo(flourBeforeA + 150, 9);
    await expectStockInvariant();
  });
});

describe('voidSale and closed shifts', () => {
  it('refuses to void a sale whose shift is already closed, leaving stock untouched', async () => {
    const shiftId = await openShift(db, { openingCash: 50000, at: OPEN_AT });
    const sale = await createSale(db, {
      soldAt: SOLD_AT,
      shiftId,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    await closeShift(db, { shiftId, countedCash: 65000, at: CLOSE_AT });
    const stockBefore = await stockOf(tepung);

    await expect(
      voidSale(db, { saleId: sale.saleId, at: CLOSE_AT, reason: 'Salah input' }),
    ).rejects.toBeInstanceOf(UserError);

    expect(await stockOf(tepung)).toBe(stockBefore);
    const row = await db.getFirstAsync<{ status: string }>('SELECT status FROM sales WHERE id = ?', [
      sale.saleId,
    ]);
    expect(row?.status).toBe('paid');
    await expectStockInvariant();
  });

  it('restores stock only once when void is called twice at the same time', async () => {
    const shiftId = await openShift(db, { openingCash: 0, at: OPEN_AT });
    const sale = await createSale(db, {
      soldAt: SOLD_AT,
      shiftId,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    const results = await Promise.allSettled([
      voidSale(db, { saleId: sale.saleId, at: SOLD_AT }),
      voidSale(db, { saleId: sale.saleId, at: SOLD_AT }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await stockOf(tepung)).toBe(1000);
    await expectStockInvariant();
  });
});
