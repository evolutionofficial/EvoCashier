import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import {
  addUnit,
  createIngredient,
  getIngredient,
  inventorySummary,
  listIngredients,
  listMovements,
  removeUnit,
  resolveUnitFactor,
  setIngredientActive,
  updateIngredient,
} from '../ingredientRepo';
import { applyMovement } from '../stockLedger';

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
});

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

describe('createIngredient', () => {
  it('stores the ingredient with its purchase units', async () => {
    const id = await createIngredient(db, {
      name: 'Tepung',
      baseUnit: 'g',
      minStock: 200,
      units: [{ unitName: 'kg', factorToBase: 1000 }],
    });
    const d = await getIngredient(db, id);
    expect(d.name).toBe('Tepung');
    expect(d.baseUnit).toBe('g');
    expect(d.minStock).toBe(200);
    expect(d.stockQty).toBe(0);
    expect(d.units).toEqual([expect.objectContaining({ unitName: 'kg', factorToBase: 1000 })]);
  });

  it('rejects a name that differs only by letter case', async () => {
    await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
    await expect(createIngredient(db, { name: 'tepung', baseUnit: 'g' })).rejects.toBeInstanceOf(UserError);
  });

  it('rejects a duplicate name even when the existing ingredient is inactive', async () => {
    const id = await createIngredient(db, { name: 'Gula', baseUnit: 'g' });
    await setIngredientActive(db, id, false);
    await expect(createIngredient(db, { name: 'GULA', baseUnit: 'g' })).rejects.toBeInstanceOf(UserError);
  });

  it('rejects a blank name', async () => {
    await expect(createIngredient(db, { name: '   ', baseUnit: 'g' })).rejects.toBeInstanceOf(UserError);
  });

  it('rejects a negative minimum stock', async () => {
    await expect(
      createIngredient(db, { name: 'Telur', baseUnit: 'pcs', minStock: -1 }),
    ).rejects.toBeInstanceOf(UserError);
  });

  it('rejects duplicate unit names, a unit equal to the base unit, and a factor of 0', async () => {
    await expect(
      createIngredient(db, {
        name: 'Minyak',
        baseUnit: 'ml',
        units: [
          { unitName: 'liter', factorToBase: 1000 },
          { unitName: 'LITER', factorToBase: 1000 },
        ],
      }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      createIngredient(db, { name: 'Minyak 2', baseUnit: 'ml', units: [{ unitName: 'ML', factorToBase: 1 }] }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      createIngredient(db, { name: 'Minyak 3', baseUnit: 'ml', units: [{ unitName: 'botol', factorToBase: 0 }] }),
    ).rejects.toBeInstanceOf(UserError);
  });
});

describe('updateIngredient', () => {
  it('keeps its own name and rejects another ingredient name', async () => {
    const a = await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
    await createIngredient(db, { name: 'Gula', baseUnit: 'g' });
    await updateIngredient(db, a, { name: 'Tepung', minStock: 100 });
    expect((await getIngredient(db, a)).minStock).toBe(100);
    await expect(updateIngredient(db, a, { name: 'gula', minStock: 0 })).rejects.toBeInstanceOf(UserError);
  });
});

describe('listIngredients', () => {
  it('hides inactive ingredients by default and shows them with includeInactive', async () => {
    const id = await createIngredient(db, { name: 'Gula', baseUnit: 'g' });
    await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
    await setIngredientActive(db, id, false);
    expect((await listIngredients(db)).map((r) => r.name)).toEqual(['Tepung']);
    expect((await listIngredients(db, { includeInactive: true })).map((r) => r.name)).toEqual([
      'Gula',
      'Tepung',
    ]);
  });

  it('filters by name search, ignoring letter case', async () => {
    await createIngredient(db, { name: 'Gula Pasir', baseUnit: 'g' });
    await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
    expect((await listIngredients(db, { search: 'gul' })).map((r) => r.name)).toEqual(['Gula Pasir']);
  });

  it('marks low stock when stock equals the minimum', async () => {
    const id = await createIngredient(db, { name: 'Tepung', baseUnit: 'g', minStock: 500 });
    await applyMovement(db, { ingredientId: id, type: 'purchase', qtyBase: 500, unitCost: 20 }, '2026-12-01T09:00:00', {
      newAvgCost: 20,
    });
    expect((await listIngredients(db))[0].isLow).toBe(true);
    await applyMovement(db, { ingredientId: id, type: 'purchase', qtyBase: 100, unitCost: 20 }, '2026-12-01T10:00:00', {
      newAvgCost: 20,
    });
    expect((await listIngredients(db))[0].isLow).toBe(false);
  });
});

describe('units', () => {
  it('resolves base unit, registered unit, and rejects unknown unit', async () => {
    const id = await createIngredient(db, {
      name: 'Tepung',
      baseUnit: 'g',
      units: [{ unitName: 'kg', factorToBase: 1000 }],
    });
    expect(await resolveUnitFactor(db, id, 'g')).toBe(1);
    expect(await resolveUnitFactor(db, id, 'kg')).toBe(1000);
    await expect(resolveUnitFactor(db, id, 'ons')).rejects.toBeInstanceOf(UserError);
  });

  it('adds and removes a purchase unit', async () => {
    const id = await createIngredient(db, { name: 'Telur', baseUnit: 'pcs' });
    const unitId = await addUnit(db, id, { unitName: 'rak', factorToBase: 30 });
    expect(await resolveUnitFactor(db, id, 'rak')).toBe(30);
    await expect(addUnit(db, id, { unitName: 'RAK', factorToBase: 12 })).rejects.toBeInstanceOf(UserError);
    await removeUnit(db, unitId);
    await expect(resolveUnitFactor(db, id, 'rak')).rejects.toBeInstanceOf(UserError);
  });
});

describe('inventorySummary and movements', () => {
  it('sums value over active ingredients and matches the movement invariant', async () => {
    const tepung = await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
    const gula = await createIngredient(db, { name: 'Gula', baseUnit: 'g' });
    await applyMovement(db, { ingredientId: tepung, type: 'purchase', qtyBase: 1000, unitCost: 20 }, '2026-12-01T09:00:00', {
      newAvgCost: 20,
    });
    await applyMovement(db, { ingredientId: gula, type: 'purchase', qtyBase: 100, unitCost: 15 }, '2026-12-01T09:05:00', {
      newAvgCost: 15,
    });

    expect(await inventorySummary(db)).toEqual({ totalValue: 21500, lowCount: 0, itemCount: 2 });

    await setIngredientActive(db, gula, false);
    expect(await inventorySummary(db)).toEqual({ totalValue: 20000, lowCount: 0, itemCount: 1 });

    await expectStockInvariant();
  });

  it('lists movements newest first with their value', async () => {
    const id = await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
    await applyMovement(db, { ingredientId: id, type: 'purchase', qtyBase: 1000, unitCost: 20 }, '2026-12-01T09:00:00', {
      newAvgCost: 20,
    });
    await applyMovement(db, { ingredientId: id, type: 'opname', qtyBase: -500, unitCost: 20 }, '2026-12-02T09:00:00');
    const moves = await listMovements(db, id);
    expect(moves.map((m) => m.type)).toEqual(['opname', 'purchase']);
    expect(moves[0].value).toBe(-10000);
    expect(moves[1].value).toBe(20000);
  });
});
