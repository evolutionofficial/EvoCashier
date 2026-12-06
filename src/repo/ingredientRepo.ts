import type { Db } from '../db/types';
import { stockValue } from '../domain/costing';
import { movementValue, type MovementType } from '../domain/stock';
import { UserError } from './errors';

export type BaseUnit = 'g' | 'ml' | 'pcs';
const BASE_UNITS: readonly BaseUnit[] = ['g', 'ml', 'pcs'];

export interface UnitInput {
  unitName: string;
  factorToBase: number;
}

export interface CreateIngredientInput {
  name: string;
  baseUnit: BaseUnit;
  minStock?: number;
  units?: UnitInput[];
}

export interface UpdateIngredientInput {
  name: string;
  minStock: number;
}

export interface ListIngredientsOptions {
  includeInactive?: boolean;
  search?: string;
}

export interface IngredientRow {
  id: number;
  name: string;
  baseUnit: BaseUnit;
  stockQty: number;
  avgCost: number;
  minStock: number;
  active: boolean;
  value: number;
  isLow: boolean;
}

export interface IngredientUnit {
  id: number;
  unitName: string;
  factorToBase: number;
}

export interface IngredientDetail extends IngredientRow {
  units: IngredientUnit[];
}

export interface IngredientMovement {
  id: number;
  type: MovementType;
  qtyBase: number;
  unitCost: number;
  value: number;
  refId: number | null;
  movedAt: string;
  reason: string | null;
}

export interface InventorySummary {
  totalValue: number;
  lowCount: number;
  itemCount: number;
}

interface IngredientDbRow {
  id: number;
  name: string;
  base_unit: BaseUnit;
  stock_qty: number;
  avg_cost: number;
  min_stock: number;
  active: number;
}

/** Low stock: a minimum is set and stock is at or below it. */
function isLowStock(stockQty: number, minStock: number): boolean {
  return minStock > 0 && stockQty <= minStock;
}

function toRow(r: IngredientDbRow): IngredientRow {
  return {
    id: r.id,
    name: r.name,
    baseUnit: r.base_unit,
    stockQty: r.stock_qty,
    avgCost: r.avg_cost,
    minStock: r.min_stock,
    active: r.active === 1,
    value: stockValue(r.stock_qty, r.avg_cost),
    isLow: isLowStock(r.stock_qty, r.min_stock),
  };
}

function cleanName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === '') {
    throw new UserError('Nama bahan tidak boleh kosong');
  }
  return trimmed;
}

function checkMinStock(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new UserError('Stok minimum tidak boleh negatif');
  }
  return value;
}

function checkFactor(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new UserError('Faktor satuan harus lebih dari 0');
  }
  return value;
}

function cleanUnitName(unitName: string): string {
  const trimmed = unitName.trim();
  if (trimmed === '') {
    throw new UserError('Nama satuan beli tidak boleh kosong');
  }
  return trimmed;
}

/** Checks names case-insensitively, including inactive ingredients. */
async function assertNameFree(db: Db, name: string, exceptId: number): Promise<void> {
  const taken = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM ingredients WHERE name COLLATE NOCASE = ? AND id <> ?',
    [name, exceptId],
  );
  if (taken) {
    throw new UserError('Nama bahan sudah dipakai');
  }
}

async function getBase(db: Db, id: number): Promise<{ id: number; base_unit: BaseUnit }> {
  const row = await db.getFirstAsync<{ id: number; base_unit: BaseUnit }>(
    'SELECT id, base_unit FROM ingredients WHERE id = ?',
    [id],
  );
  if (!row) {
    throw new UserError('Bahan tidak ditemukan');
  }
  return row;
}

/** Validates unit inputs. Names must be unique within the ingredient and must not equal the base unit. */
function cleanUnits(units: UnitInput[], baseUnit: string): UnitInput[] {
  const seen = new Set<string>([baseUnit.toLowerCase()]);
  return units.map((u) => {
    const unitName = cleanUnitName(u.unitName);
    const key = unitName.toLowerCase();
    if (seen.has(key)) {
      throw new UserError(`Satuan "${unitName}" sudah dipakai`);
    }
    seen.add(key);
    return { unitName, factorToBase: checkFactor(u.factorToBase) };
  });
}

async function insertUnit(db: Db, ingredientId: number, unit: UnitInput): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO ingredient_units (ingredient_id, unit_name, factor_to_base) VALUES (?, ?, ?)',
    [ingredientId, unit.unitName, unit.factorToBase],
  );
  return res.lastInsertRowId;
}

export async function createIngredient(db: Db, input: CreateIngredientInput): Promise<number> {
  const name = cleanName(input.name);
  if (!BASE_UNITS.includes(input.baseUnit)) {
    throw new UserError('Satuan dasar harus g, ml, atau pcs');
  }
  const minStock = checkMinStock(input.minStock ?? 0);
  const units = cleanUnits(input.units ?? [], input.baseUnit);

  return db.withTransactionAsync(async () => {
    await assertNameFree(db, name, -1);
    const res = await db.runAsync(
      'INSERT INTO ingredients (name, base_unit, min_stock) VALUES (?, ?, ?)',
      [name, input.baseUnit, minStock],
    );
    const id = res.lastInsertRowId;
    for (const unit of units) {
      await insertUnit(db, id, unit);
    }
    return id;
  });
}

export async function updateIngredient(
  db: Db,
  id: number,
  input: UpdateIngredientInput,
): Promise<void> {
  const name = cleanName(input.name);
  const minStock = checkMinStock(input.minStock);
  await getBase(db, id);
  await assertNameFree(db, name, id);
  await db.runAsync('UPDATE ingredients SET name = ?, min_stock = ? WHERE id = ?', [
    name,
    minStock,
    id,
  ]);
}

export async function addUnit(
  db: Db,
  ingredientId: number,
  input: UnitInput,
): Promise<number> {
  const unitName = cleanUnitName(input.unitName);
  const factorToBase = checkFactor(input.factorToBase);
  const base = await getBase(db, ingredientId);
  const existing = await db.getAllAsync<{ unit_name: string }>(
    'SELECT unit_name FROM ingredient_units WHERE ingredient_id = ?',
    [ingredientId],
  );
  const key = unitName.toLowerCase();
  const taken = [base.base_unit, ...existing.map((e) => e.unit_name)].some(
    (n) => n.toLowerCase() === key,
  );
  if (taken) {
    throw new UserError(`Satuan "${unitName}" sudah dipakai`);
  }
  return insertUnit(db, ingredientId, { unitName, factorToBase });
}

export async function removeUnit(db: Db, unitId: number): Promise<void> {
  const res = await db.runAsync('DELETE FROM ingredient_units WHERE id = ?', [unitId]);
  if (res.changes === 0) {
    throw new UserError('Satuan tidak ditemukan');
  }
}

export async function setIngredientActive(db: Db, id: number, active: boolean): Promise<void> {
  const res = await db.runAsync('UPDATE ingredients SET active = ? WHERE id = ?', [
    active ? 1 : 0,
    id,
  ]);
  if (res.changes === 0) {
    throw new UserError('Bahan tidak ditemukan');
  }
}

export async function listIngredients(
  db: Db,
  opts: ListIngredientsOptions = {},
): Promise<IngredientRow[]> {
  const search = (opts.search ?? '').trim();
  const escaped = search.replace(/[\\%_]/g, (c) => `\\${c}`);
  const rows = await db.getAllAsync<IngredientDbRow>(
    `SELECT id, name, base_unit, stock_qty, avg_cost, min_stock, active
       FROM ingredients
      WHERE (? = 1 OR active = 1)
        AND (? = '' OR name LIKE ? ESCAPE '\\')
      ORDER BY name COLLATE NOCASE, id`,
    [opts.includeInactive ? 1 : 0, search, `%${escaped}%`],
  );
  return rows.map(toRow);
}

export async function getIngredient(db: Db, id: number): Promise<IngredientDetail> {
  const row = await db.getFirstAsync<IngredientDbRow>(
    `SELECT id, name, base_unit, stock_qty, avg_cost, min_stock, active
       FROM ingredients WHERE id = ?`,
    [id],
  );
  if (!row) {
    throw new UserError('Bahan tidak ditemukan');
  }
  const units = await db.getAllAsync<{ id: number; unit_name: string; factor_to_base: number }>(
    `SELECT id, unit_name, factor_to_base FROM ingredient_units
      WHERE ingredient_id = ? ORDER BY unit_name COLLATE NOCASE`,
    [id],
  );
  return {
    ...toRow(row),
    units: units.map((u) => ({
      id: u.id,
      unitName: u.unit_name,
      factorToBase: u.factor_to_base,
    })),
  };
}

export async function listMovements(
  db: Db,
  ingredientId: number,
  limit = 50,
): Promise<IngredientMovement[]> {
  const rows = await db.getAllAsync<{
    id: number;
    type: MovementType;
    qty_base: number;
    unit_cost: number;
    ref_id: number | null;
    moved_at: string;
    reason: string | null;
  }>(
    `SELECT id, type, qty_base, unit_cost, ref_id, moved_at, reason
       FROM stock_movements
      WHERE ingredient_id = ?
      ORDER BY moved_at DESC, id DESC
      LIMIT ?`,
    [ingredientId, limit],
  );
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    qtyBase: r.qty_base,
    unitCost: r.unit_cost,
    value: movementValue({
      ingredientId,
      type: r.type,
      qtyBase: r.qty_base,
      unitCost: r.unit_cost,
    }),
    refId: r.ref_id,
    movedAt: r.moved_at,
    reason: r.reason,
  }));
}

/** Totals over active ingredients only. */
export async function inventorySummary(db: Db): Promise<InventorySummary> {
  const rows = await db.getAllAsync<{ stock_qty: number; avg_cost: number; min_stock: number }>(
    'SELECT stock_qty, avg_cost, min_stock FROM ingredients WHERE active = 1',
  );
  let totalValue = 0;
  let lowCount = 0;
  for (const r of rows) {
    totalValue += stockValue(r.stock_qty, r.avg_cost);
    if (isLowStock(r.stock_qty, r.min_stock)) lowCount += 1;
  }
  return { totalValue, lowCount, itemCount: rows.length };
}

/** Factor from a unit name to the base unit. The base unit itself is 1. */
export async function resolveUnitFactor(
  db: Db,
  ingredientId: number,
  unitName: string,
): Promise<number> {
  const name = unitName.trim();
  const base = await getBase(db, ingredientId);
  if (name.toLowerCase() === base.base_unit) {
    return 1;
  }
  const unit = await db.getFirstAsync<{ factor_to_base: number }>(
    'SELECT factor_to_base FROM ingredient_units WHERE ingredient_id = ? AND unit_name COLLATE NOCASE = ?',
    [ingredientId, name],
  );
  if (!unit) {
    throw new UserError(`Satuan "${name}" tidak dikenal untuk bahan ini`);
  }
  return unit.factor_to_base;
}
