import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { profitLoss, type StockMovement } from '../../domain';
import { UserError } from '../errors';
import { createIngredient, getIngredient, inventorySummary } from '../ingredientRepo';
import { createPurchase } from '../purchaseRepo';
import { listWaste, previewOpname, recordOpname, recordWaste } from '../stockRepo';

let db: Db;
let tepung: number;

const AT = '2026-12-01T09:00:00';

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

async function movementCount(): Promise<number> {
  return count('stock_movements');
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

/** Buys 1000 g of tepung at Rp20 per gram. */
async function buyTepung(grams = 1000, totalPrice = 20000): Promise<void> {
  await createPurchase(db, {
    purchasedAt: AT,
    items: [{ ingredientId: tepung, qty: grams, unitName: 'g', totalPrice }],
  });
}

describe('stock opname', () => {
  it('counting 500 of 1000 g at Rp20 gives diff -500, value -10000 and stock 500', async () => {
    await buyTepung();
    const preview = await previewOpname(db, [{ ingredientId: tepung, countedQty: 500 }]);
    expect(preview.rows[0]).toEqual(
      expect.objectContaining({ systemQty: 1000, countedQty: 500, diff: -500, value: -10000 }),
    );
    expect(preview.totalValue).toBe(-10000);

    await recordOpname(db, { at: AT, counts: [{ ingredientId: tepung, countedQty: 500 }] });
    expect((await getIngredient(db, tepung)).stockQty).toBe(500);
    expect((await inventorySummary(db)).totalValue).toBe(10000);

    const moves = await db.getAllAsync<{ type: string; qty_base: number }>(
      "SELECT type, qty_base FROM stock_movements WHERE type = 'opname'",
    );
    expect(moves).toEqual([{ type: 'opname', qty_base: -500 }]);
  });

  it('counting 600 against a system stock of 500 gives diff +100 and value +2000', async () => {
    await buyTepung(500, 10000);
    const preview = await previewOpname(db, [{ ingredientId: tepung, countedQty: 600 }]);
    expect(preview.rows[0].diff).toBe(100);
    expect(preview.rows[0].value).toBe(2000);
    await recordOpname(db, { at: AT, counts: [{ ingredientId: tepung, countedQty: 600 }] });
    expect((await getIngredient(db, tepung)).stockQty).toBe(600);
  });

  it('an opname with no difference writes no movement row', async () => {
    await buyTepung();
    const before = await movementCount();
    const result = await recordOpname(db, { at: AT, counts: [{ ingredientId: tepung, countedQty: 1000 }] });
    expect(result.rows[0]).toEqual(expect.objectContaining({ diff: 0, value: 0 }));
    expect(await movementCount()).toBe(before);
  });

  it('previewOpname changes neither stock_qty nor stock_movements', async () => {
    await buyTepung();
    const before = await movementCount();
    await previewOpname(db, [{ ingredientId: tepung, countedQty: 400 }]);
    expect((await getIngredient(db, tepung)).stockQty).toBe(1000);
    expect(await movementCount()).toBe(before);
  });

  it('is atomic: a negative second count throws and the first count is not stored', async () => {
    await buyTepung();
    const gula = await createIngredient(db, { name: 'Gula', baseUnit: 'g' });
    await expect(
      recordOpname(db, {
        at: AT,
        counts: [
          { ingredientId: tepung, countedQty: 400 },
          { ingredientId: gula, countedQty: -1 },
        ],
      }),
    ).rejects.toBeInstanceOf(UserError);
    expect((await getIngredient(db, tepung)).stockQty).toBe(1000);
    expect(await count('stock_movements')).toBe(1);
  });

  it('rejects an empty list and a repeated ingredient', async () => {
    await expect(recordOpname(db, { at: AT, counts: [] })).rejects.toThrow('Isi minimal satu bahan');
    await expect(
      previewOpname(db, [
        { ingredientId: tepung, countedQty: 1 },
        { ingredientId: tepung, countedQty: 2 },
      ]),
    ).rejects.toBeInstanceOf(UserError);
  });
});

describe('recordWaste', () => {
  it('30 g of tepung at Rp20 for "Tumpah" gives qtyBase 30 and value 600', async () => {
    await buyTepung();
    const result = await recordWaste(db, {
      ingredientId: tepung,
      qty: 30,
      unitName: 'g',
      reason: 'Tumpah',
      at: AT,
    });
    expect(result).toEqual({ qtyBase: 30, value: 600 });
    expect((await getIngredient(db, tepung)).stockQty).toBe(970);

    const row = await db.getFirstAsync<{ qty_base: number; reason: string }>(
      "SELECT qty_base, reason FROM stock_movements WHERE type = 'waste'",
    );
    expect(row).toEqual({ qty_base: -30, reason: 'Tumpah' });

    const list = await listWaste(db);
    expect(list).toEqual([
      expect.objectContaining({ qtyBase: 30, value: 600, reason: 'Tumpah', ingredientName: 'Tepung' }),
    ]);
  });

  it('0.5 kg is converted to 500 g', async () => {
    await buyTepung();
    const result = await recordWaste(db, {
      ingredientId: tepung,
      qty: 0.5,
      unitName: 'kg',
      reason: 'Gosong',
      at: AT,
    });
    expect(result.qtyBase).toBe(500);
    expect((await getIngredient(db, tepung)).stockQty).toBe(500);
  });

  it('rejects a blank reason, zero quantity, and an unknown ingredient', async () => {
    await buyTepung();
    await expect(
      recordWaste(db, { ingredientId: tepung, qty: 10, unitName: 'g', reason: '   ', at: AT }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      recordWaste(db, { ingredientId: tepung, qty: 0, unitName: 'g', reason: 'Rusak', at: AT }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      recordWaste(db, { ingredientId: 9999, qty: 10, unitName: 'g', reason: 'Rusak', at: AT }),
    ).rejects.toBeInstanceOf(UserError);
    expect(await count('stock_movements')).toBe(1);
  });
});

describe('reports and invariants', () => {
  it('opname and waste feed profitLoss: wasteLoss 600 and opnameNet -10000', async () => {
    await buyTepung();
    await recordOpname(db, { at: AT, counts: [{ ingredientId: tepung, countedQty: 500 }] });
    await recordWaste(db, { ingredientId: tepung, qty: 30, unitName: 'g', reason: 'Tumpah', at: AT });

    const rows = await db.getAllAsync<{
      ingredient_id: number;
      type: StockMovement['type'];
      qty_base: number;
      unit_cost: number;
      ref_id: number | null;
      reason: string | null;
    }>('SELECT ingredient_id, type, qty_base, unit_cost, ref_id, reason FROM stock_movements');
    const movements: StockMovement[] = rows.map((r) => ({
      ingredientId: r.ingredient_id,
      type: r.type,
      qtyBase: r.qty_base,
      unitCost: r.unit_cost,
      refId: r.ref_id ?? undefined,
      reason: r.reason ?? undefined,
    }));

    const pl = profitLoss({ sales: [], movements, expenses: [] });
    expect(pl.wasteLoss).toBe(600);
    expect(pl.opnameNet).toBe(-10000);
  });

  it('keeps SUM(qty_base) equal to stock_qty after every scenario', async () => {
    await buyTepung();
    await recordOpname(db, { at: AT, counts: [{ ingredientId: tepung, countedQty: 500 }] });
    await recordOpname(db, { at: AT, counts: [{ ingredientId: tepung, countedQty: 600 }] });
    await recordWaste(db, { ingredientId: tepung, qty: 30, unitName: 'g', reason: 'Tumpah', at: AT });
    await expectStockInvariant();
  });
});
