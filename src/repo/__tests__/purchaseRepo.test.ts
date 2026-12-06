import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import { createIngredient, getIngredient } from '../ingredientRepo';
import { createPurchase, getPurchase, listPurchases } from '../purchaseRepo';
import { applyMovement } from '../stockLedger';

let db: Db;
let tepung: number;

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
  tepung = await createIngredient(db, {
    name: 'Tepung',
    baseUnit: 'g',
    units: [{ unitName: 'kg', factorToBase: 1000 }],
  });
});

async function count(table: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`);
  return row?.n ?? 0;
}

/** Invariant: for every ingredient, the sum of movements equals stock_qty. */
async function expectStockInvariant(): Promise<void> {
  const rows = await db.getAllAsync<{ stock_qty: number; moved: number }>(
    `SELECT i.stock_qty,
            COALESCE((SELECT SUM(m.qty_base) FROM stock_movements m WHERE m.ingredient_id = i.id), 0) AS moved
       FROM ingredients i`,
  );
  for (const r of rows) {
    expect(r.moved).toBeCloseTo(r.stock_qty, 9);
  }
}

const AT = '2026-12-01T09:00:00';

describe('createPurchase', () => {
  it('1 kg tepung for Rp20.000 gives 1000 g and avg Rp20 per gram', async () => {
    await createPurchase(db, {
      purchasedAt: AT,
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 }],
    });
    const d = await getIngredient(db, tepung);
    expect(d.stockQty).toBe(1000);
    expect(d.avgCost).toBe(20);
    expect(d.value).toBe(20000);
  });

  it('a second purchase after stock was reduced recalculates the weighted average', async () => {
    await createPurchase(db, {
      purchasedAt: AT,
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 }],
    });
    await applyMovement(db, { ingredientId: tepung, type: 'opname', qtyBase: -500, unitCost: 20 }, AT);
    await createPurchase(db, {
      purchasedAt: '2026-12-02T09:00:00',
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 24000 }],
    });
    const d = await getIngredient(db, tepung);
    expect(d.stockQty).toBe(1500);
    expect(d.avgCost).toBeCloseTo(22.6667, 4);
  });

  it('two lines of the same ingredient in one note accumulate', async () => {
    await createPurchase(db, {
      purchasedAt: AT,
      items: [
        { ingredientId: tepung, qty: 500, unitName: 'g', totalPrice: 10000 },
        { ingredientId: tepung, qty: 500, unitName: 'g', totalPrice: 14000 },
      ],
    });
    const d = await getIngredient(db, tepung);
    expect(d.stockQty).toBe(1000);
    expect(d.avgCost).toBe(24);
  });

  it('partial payment stores one purchase payment and leaves the rest outstanding', async () => {
    const id = await createPurchase(db, {
      purchasedAt: AT,
      items: [{ ingredientId: tepung, qty: 1200, unitName: 'g', totalPrice: 24000 }],
      payment: { method: 'cash', amount: 10000 },
    });
    const header = await db.getFirstAsync<{ paid_amount: number }>(
      'SELECT paid_amount FROM purchases WHERE id = ?',
      [id],
    );
    expect(header?.paid_amount).toBe(10000);
    expect(await count('payments')).toBe(1);
    const [row] = await listPurchases(db);
    expect(row.outstanding).toBe(14000);
  });

  it('pay later writes no payment row and the whole total is outstanding', async () => {
    await createPurchase(db, {
      purchasedAt: AT,
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 24000 }],
    });
    expect(await count('payments')).toBe(0);
    const [row] = await listPurchases(db);
    expect(row.outstanding).toBe(24000);
    expect(row.supplierName).toBeNull();
  });

  it('is atomic: an unknown unit in the second line writes nothing', async () => {
    await expect(
      createPurchase(db, {
        purchasedAt: AT,
        items: [
          { ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 },
          { ingredientId: tepung, qty: 1, unitName: 'ons', totalPrice: 5000 },
        ],
      }),
    ).rejects.toBeInstanceOf(UserError);
    expect(await count('purchases')).toBe(0);
    expect(await count('purchase_items')).toBe(0);
    expect(await count('payments')).toBe(0);
    expect(await count('stock_movements')).toBe(0);
    expect((await getIngredient(db, tepung)).stockQty).toBe(0);
  });

  it('rejects payment above the total, zero quantity, and an empty item list', async () => {
    await expect(
      createPurchase(db, {
        purchasedAt: AT,
        items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 }],
        payment: { method: 'cash', amount: 20001 },
      }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      createPurchase(db, {
        purchasedAt: AT,
        items: [{ ingredientId: tepung, qty: 0, unitName: 'kg', totalPrice: 20000 }],
      }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(createPurchase(db, { purchasedAt: AT, items: [] })).rejects.toBeInstanceOf(UserError);
    expect(await count('purchases')).toBe(0);
  });

  it('getPurchase returns items, payments and outstanding', async () => {
    const id = await createPurchase(db, {
      purchasedAt: AT,
      note: 'pasar pagi',
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 }],
      payment: { method: 'qris', amount: 5000 },
    });
    const detail = await getPurchase(db, id);
    expect(detail.note).toBe('pasar pagi');
    expect(detail.items).toEqual([
      { ingredientName: 'Tepung', qty: 1, unitName: 'kg', qtyBase: 1000, totalPrice: 20000 },
    ]);
    expect(detail.payments).toEqual([expect.objectContaining({ method: 'qris', amount: 5000 })]);
    expect(detail.outstanding).toBe(15000);
  });

  it('keeps the movement invariant after all scenarios', async () => {
    await createPurchase(db, {
      purchasedAt: AT,
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 }],
    });
    await applyMovement(db, { ingredientId: tepung, type: 'opname', qtyBase: -500, unitCost: 20 }, AT);
    await createPurchase(db, {
      purchasedAt: AT,
      items: [
        { ingredientId: tepung, qty: 500, unitName: 'g', totalPrice: 10000 },
        { ingredientId: tepung, qty: 500, unitName: 'g', totalPrice: 14000 },
      ],
    });
    await expectStockInvariant();
  });
});
