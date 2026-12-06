import type { Db } from '../db/types';
import { movementValue, opnameMovement, wasteMovement, type StockMovement } from '../domain/stock';
import { toBase } from '../domain/units';
import { UserError } from './errors';
import { resolveUnitFactor } from './ingredientRepo';
import { applyMovement } from './stockLedger';

export interface OpnameCount {
  ingredientId: number;
  countedQty: number;
}

export interface OpnameRow {
  ingredientId: number;
  name: string;
  baseUnit: string;
  systemQty: number;
  countedQty: number;
  diff: number;
  value: number;
}

export interface OpnameResult {
  rows: OpnameRow[];
  totalValue: number;
}

export interface WasteInput {
  ingredientId: number;
  qty: number;
  unitName: string;
  reason: string;
  at: string;
}

export interface WasteEntry {
  id: number;
  movedAt: string;
  ingredientName: string;
  baseUnit: string;
  qtyBase: number;
  value: number;
  reason: string | null;
}

interface IngredientStock {
  name: string;
  base_unit: string;
  stock_qty: number;
  avg_cost: number;
}

async function loadStock(db: Db, ingredientId: number): Promise<IngredientStock> {
  const row = await db.getFirstAsync<IngredientStock>(
    'SELECT name, base_unit, stock_qty, avg_cost FROM ingredients WHERE id = ?',
    [ingredientId],
  );
  if (!row) {
    throw new UserError('Bahan tidak ditemukan');
  }
  return row;
}

/** Checks the counts before any read or write: non-negative numbers, no repeated ingredient. */
function checkCounts(counts: OpnameCount[]): void {
  if (counts.length === 0) {
    throw new UserError('Isi minimal satu bahan');
  }
  const seen = new Set<number>();
  for (const c of counts) {
    if (!Number.isFinite(c.countedQty) || c.countedQty < 0) {
      throw new UserError('Stok fisik tidak boleh negatif');
    }
    if (seen.has(c.ingredientId)) {
      throw new UserError('Bahan yang sama hanya boleh dihitung sekali');
    }
    seen.add(c.ingredientId);
  }
}

/** Computes the opname rows from the current stock, without writing anything. */
async function computeOpname(db: Db, counts: OpnameCount[]): Promise<OpnameResult> {
  const rows: OpnameRow[] = [];
  for (const c of counts) {
    const stock = await loadStock(db, c.ingredientId);
    const movement = opnameMovement({
      ingredientId: c.ingredientId,
      systemQty: stock.stock_qty,
      countedQty: c.countedQty,
      avgCost: stock.avg_cost,
    });
    rows.push({
      ingredientId: c.ingredientId,
      name: stock.name,
      baseUnit: stock.base_unit,
      systemQty: stock.stock_qty,
      countedQty: c.countedQty,
      diff: movement ? movement.qtyBase : 0,
      value: movement ? movementValue(movement) : 0,
    });
  }
  return { rows, totalValue: rows.reduce((sum, r) => sum + r.value, 0) };
}

export async function previewOpname(db: Db, counts: OpnameCount[]): Promise<OpnameResult> {
  checkCounts(counts);
  return computeOpname(db, counts);
}

/** Writes one opname adjustment per counted ingredient with a difference, in one transaction. */
export async function recordOpname(
  db: Db,
  input: { at: string; counts: OpnameCount[] },
): Promise<OpnameResult> {
  checkCounts(input.counts);
  return db.withTransactionAsync(async () => {
    const rows: OpnameRow[] = [];
    for (const c of input.counts) {
      const stock = await loadStock(db, c.ingredientId);
      const movement = opnameMovement({
        ingredientId: c.ingredientId,
        systemQty: stock.stock_qty,
        countedQty: c.countedQty,
        avgCost: stock.avg_cost,
      });
      if (movement) {
        await applyMovement(db, { ...movement, reason: 'Opname' }, input.at);
      }
      rows.push({
        ingredientId: c.ingredientId,
        name: stock.name,
        baseUnit: stock.base_unit,
        systemQty: stock.stock_qty,
        countedQty: c.countedQty,
        diff: movement ? movement.qtyBase : 0,
        value: movement ? movementValue(movement) : 0,
      });
    }
    return { rows, totalValue: rows.reduce((sum, r) => sum + r.value, 0) };
  });
}

/** Records damaged stock. The value is returned as a positive Rupiah amount. */
export async function recordWaste(
  db: Db,
  input: WasteInput,
): Promise<{ qtyBase: number; value: number }> {
  const reason = input.reason.trim();
  if (reason === '') {
    throw new UserError('Alasan bahan rusak wajib diisi');
  }
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    throw new UserError('Jumlah bahan rusak harus lebih dari 0');
  }
  const stock = await loadStock(db, input.ingredientId);
  const factor = await resolveUnitFactor(db, input.ingredientId, input.unitName);
  const qtyBase = toBase(input.qty, factor);
  const movement: StockMovement = wasteMovement({
    ingredientId: input.ingredientId,
    qtyBase,
    avgCost: stock.avg_cost,
    reason,
  });

  return db.withTransactionAsync(async () => {
    await applyMovement(db, movement, input.at);
    return { qtyBase, value: Math.abs(movementValue(movement)) };
  });
}

/** Latest waste entries, newest first. Quantities and values are shown as positive numbers. */
export async function listWaste(db: Db, limit = 30): Promise<WasteEntry[]> {
  const rows = await db.getAllAsync<{
    id: number;
    moved_at: string;
    ingredient_id: number;
    ingredient_name: string;
    base_unit: string;
    qty_base: number;
    unit_cost: number;
    reason: string | null;
  }>(
    `SELECT m.id, m.moved_at, m.ingredient_id, i.name AS ingredient_name, i.base_unit,
            m.qty_base, m.unit_cost, m.reason
       FROM stock_movements m
       JOIN ingredients i ON i.id = m.ingredient_id
      WHERE m.type = 'waste'
      ORDER BY m.moved_at DESC, m.id DESC
      LIMIT ?`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    movedAt: r.moved_at,
    ingredientName: r.ingredient_name,
    baseUnit: r.base_unit,
    qtyBase: -r.qty_base,
    value: Math.abs(
      movementValue({
        ingredientId: r.ingredient_id,
        type: 'waste',
        qtyBase: r.qty_base,
        unitCost: r.unit_cost,
      }),
    ),
    reason: r.reason,
  }));
}
