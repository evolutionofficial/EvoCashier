import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import { createIngredient } from '../ingredientRepo';
import { applyMovement } from '../stockLedger';

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
});

describe('applyMovement', () => {
  it('inserts the movement and adds qtyBase to stock_qty', async () => {
    const id = await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
    await applyMovement(
      db,
      { ingredientId: id, type: 'purchase', qtyBase: 1000, unitCost: 20 },
      '2026-12-01T09:00:00',
      { newAvgCost: 20 },
    );
    const row = await db.getFirstAsync<{ stock_qty: number; avg_cost: number }>(
      'SELECT stock_qty, avg_cost FROM ingredients WHERE id = ?',
      [id],
    );
    expect(row).toEqual({ stock_qty: 1000, avg_cost: 20 });
    const count = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM stock_movements');
    expect(count?.n).toBe(1);
  });

  it('keeps avg_cost when no newAvgCost is given', async () => {
    const id = await createIngredient(db, { name: 'Gula', baseUnit: 'g' });
    await applyMovement(db, { ingredientId: id, type: 'adjust', qtyBase: 50, unitCost: 15 }, '2026-12-01T09:00:00');
    const row = await db.getFirstAsync<{ stock_qty: number; avg_cost: number }>(
      'SELECT stock_qty, avg_cost FROM ingredients WHERE id = ?',
      [id],
    );
    expect(row).toEqual({ stock_qty: 50, avg_cost: 0 });
  });

  it('rejects an unknown ingredient without writing a movement', async () => {
    await expect(
      applyMovement(db, { ingredientId: 999, type: 'adjust', qtyBase: 5, unitCost: 1 }, '2026-12-01T09:00:00'),
    ).rejects.toBeInstanceOf(UserError);
    const count = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM stock_movements');
    expect(count?.n).toBe(0);
  });
});
