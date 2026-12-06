// The single gate for stock changes. Only this file may UPDATE ingredients.stock_qty.
import type { Db } from '../db/types';
import type { StockMovement } from '../domain/stock';
import { UserError } from './errors';

export interface ApplyMovementOptions {
  /** New weighted-average cost. Used by purchases only; other movements keep avg_cost. */
  newAvgCost?: number;
}

/**
 * Inserts one stock_movements row and adds its qtyBase to ingredients.stock_qty.
 * Callers that write several rows must wrap them in db.withTransactionAsync.
 * Returns the id of the new movement row.
 */
export async function applyMovement(
  db: Db,
  movement: StockMovement,
  movedAt: string,
  opts: ApplyMovementOptions = {},
): Promise<number> {
  if (!Number.isFinite(movement.qtyBase)) {
    throw new Error('qtyBase harus bilangan valid');
  }
  const exists = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM ingredients WHERE id = ?',
    [movement.ingredientId],
  );
  if (!exists) {
    throw new UserError('Bahan tidak ditemukan');
  }

  const inserted = await db.runAsync(
    `INSERT INTO stock_movements (ingredient_id, type, qty_base, unit_cost, ref_id, moved_at, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      movement.ingredientId,
      movement.type,
      movement.qtyBase,
      movement.unitCost,
      movement.refId ?? null,
      movedAt,
      movement.reason ?? null,
    ],
  );

  if (opts.newAvgCost !== undefined) {
    if (!Number.isFinite(opts.newAvgCost)) {
      throw new Error('newAvgCost harus bilangan valid');
    }
    await db.runAsync(
      'UPDATE ingredients SET stock_qty = stock_qty + ?, avg_cost = ? WHERE id = ?',
      [movement.qtyBase, opts.newAvgCost, movement.ingredientId],
    );
  } else {
    await db.runAsync(
      'UPDATE ingredients SET stock_qty = stock_qty + ? WHERE id = ?',
      [movement.qtyBase, movement.ingredientId],
    );
  }

  return inserted.lastInsertRowId;
}
