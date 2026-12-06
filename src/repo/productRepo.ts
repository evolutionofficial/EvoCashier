import type { Db } from '../db/types';
import { hppPerPortion, marginPercent, suggestPrice } from '../domain/costing';
import { UserError } from './errors';
import { getTargetMargin } from './settingsRepo';

export interface CategoryRow {
  id: number;
  name: string;
}

export interface RecipeInput {
  ingredientId: number;
  qtyBase: number;
}

export interface ProductInput {
  name: string;
  categoryId?: number | null;
  price: number;
  yieldQty: number;
  recipe: RecipeInput[];
}

export interface ListProductsOptions {
  includeInactive?: boolean;
  categoryId?: number;
  search?: string;
}

export interface ProductRow {
  id: number;
  name: string;
  categoryId: number | null;
  categoryName: string | null;
  price: number;
  yieldQty: number;
  active: boolean;
  hpp: number;
  margin: number;
  belowTarget: boolean;
}

export interface RecipeLine {
  ingredientId: number;
  name: string;
  baseUnit: string;
  qtyBase: number;
  avgCost: number;
  lineCost: number;
}

export interface ProductDetail extends ProductRow {
  recipe: RecipeLine[];
  suggestedPrice: number | null;
}

interface ProductDbRow {
  id: number;
  name: string;
  category_id: number | null;
  category_name: string | null;
  price: number;
  yield_qty: number;
  active: number;
}

interface RecipeDbRow {
  product_id: number;
  ingredient_id: number;
  name: string;
  base_unit: string;
  qty_base: number;
  avg_cost: number;
}

function cleanName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === '') {
    throw new UserError('Nama menu tidak boleh kosong');
  }
  return trimmed;
}

function checkPrice(price: number): number {
  if (!Number.isInteger(price) || price < 0) {
    throw new UserError('Harga jual harus bilangan bulat dan tidak negatif');
  }
  return price;
}

function checkYield(yieldQty: number): number {
  if (!Number.isFinite(yieldQty) || yieldQty <= 0) {
    throw new UserError('Hasil porsi harus lebih dari 0');
  }
  return yieldQty;
}

/** Validates everything before the first write. Returns the cleaned header fields. */
async function validateProduct(
  db: Db,
  input: ProductInput,
): Promise<{ name: string; categoryId: number | null; price: number; yieldQty: number }> {
  const name = cleanName(input.name);
  const price = checkPrice(input.price);
  const yieldQty = checkYield(input.yieldQty);

  const categoryId = input.categoryId ?? null;
  if (categoryId !== null) {
    const cat = await db.getFirstAsync<{ id: number }>('SELECT id FROM categories WHERE id = ?', [
      categoryId,
    ]);
    if (!cat) {
      throw new UserError('Kategori tidak ditemukan');
    }
  }

  const seen = new Set<number>();
  for (const item of input.recipe) {
    if (!Number.isFinite(item.qtyBase) || item.qtyBase <= 0) {
      throw new UserError('Takaran bahan harus lebih dari 0');
    }
    if (seen.has(item.ingredientId)) {
      throw new UserError('Bahan yang sama hanya boleh muncul sekali dalam resep');
    }
    seen.add(item.ingredientId);
    const ing = await db.getFirstAsync<{ id: number }>('SELECT id FROM ingredients WHERE id = ?', [
      item.ingredientId,
    ]);
    if (!ing) {
      throw new UserError('Bahan tidak ditemukan');
    }
  }

  return { name, categoryId, price, yieldQty };
}

/** Replaces every recipe line of a product. Must run inside a transaction. */
async function writeRecipe(db: Db, productId: number, recipe: RecipeInput[]): Promise<void> {
  await db.runAsync('DELETE FROM recipe_items WHERE product_id = ?', [productId]);
  for (const item of recipe) {
    await db.runAsync(
      'INSERT INTO recipe_items (product_id, ingredient_id, qty_base) VALUES (?, ?, ?)',
      [productId, item.ingredientId, item.qtyBase],
    );
  }
}

/** Categories match case-insensitively. An existing match is returned instead of a new row. */
export async function createCategory(db: Db, name: string): Promise<number> {
  const trimmed = name.trim();
  if (trimmed === '') {
    throw new UserError('Nama kategori tidak boleh kosong');
  }
  const existing = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM categories WHERE name COLLATE NOCASE = ?',
    [trimmed],
  );
  if (existing) {
    return existing.id;
  }
  const res = await db.runAsync('INSERT INTO categories (name) VALUES (?)', [trimmed]);
  return res.lastInsertRowId;
}

export async function listCategories(db: Db): Promise<CategoryRow[]> {
  return db.getAllAsync<CategoryRow>(
    'SELECT id, name FROM categories ORDER BY name COLLATE NOCASE, id',
  );
}

export async function createProduct(db: Db, input: ProductInput): Promise<number> {
  const v = await validateProduct(db, input);
  return db.withTransactionAsync(async () => {
    const res = await db.runAsync(
      'INSERT INTO products (name, category_id, price, yield_qty) VALUES (?, ?, ?, ?)',
      [v.name, v.categoryId, v.price, v.yieldQty],
    );
    const id = res.lastInsertRowId;
    await writeRecipe(db, id, input.recipe);
    return id;
  });
}

export async function updateProduct(db: Db, id: number, input: ProductInput): Promise<void> {
  const v = await validateProduct(db, input);
  const exists = await db.getFirstAsync<{ id: number }>('SELECT id FROM products WHERE id = ?', [id]);
  if (!exists) {
    throw new UserError('Menu tidak ditemukan');
  }
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE products SET name = ?, category_id = ?, price = ?, yield_qty = ? WHERE id = ?',
      [v.name, v.categoryId, v.price, v.yieldQty, id],
    );
    await writeRecipe(db, id, input.recipe);
  });
}

export async function setProductActive(db: Db, id: number, active: boolean): Promise<void> {
  const res = await db.runAsync('UPDATE products SET active = ? WHERE id = ?', [
    active ? 1 : 0,
    id,
  ]);
  if (res.changes === 0) {
    throw new UserError('Menu tidak ditemukan');
  }
}

/** Recipe lines joined with current ingredient cost. Pass a product id to limit to one product. */
async function fetchRecipeRows(db: Db, productId?: number): Promise<RecipeDbRow[]> {
  const pid = productId ?? null;
  return db.getAllAsync<RecipeDbRow>(
    `SELECT ri.product_id, ri.ingredient_id, i.name, i.base_unit, ri.qty_base, i.avg_cost
       FROM recipe_items ri
       JOIN ingredients i ON i.id = ri.ingredient_id
      WHERE (? IS NULL OR ri.product_id = ?)
      ORDER BY i.name COLLATE NOCASE, ri.ingredient_id`,
    [pid, pid],
  );
}

function toRecipeLine(r: RecipeDbRow): RecipeLine {
  return {
    ingredientId: r.ingredient_id,
    name: r.name,
    baseUnit: r.base_unit,
    qtyBase: r.qty_base,
    avgCost: r.avg_cost,
    lineCost: r.qty_base * r.avg_cost,
  };
}

function toProductRow(
  row: ProductDbRow,
  lines: RecipeLine[],
  targetMargin: number,
): ProductRow {
  const hpp = hppPerPortion(
    lines.map((l) => ({ qtyBase: l.qtyBase, avgCost: l.avgCost })),
    row.yield_qty,
  );
  const margin = marginPercent(row.price, hpp);
  return {
    id: row.id,
    name: row.name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    price: row.price,
    yieldQty: row.yield_qty,
    active: row.active === 1,
    hpp,
    margin,
    belowTarget: margin < targetMargin,
  };
}

export async function listProducts(
  db: Db,
  opts: ListProductsOptions = {},
): Promise<ProductRow[]> {
  const search = (opts.search ?? '').trim();
  const escaped = search.replace(/[\\%_]/g, (c) => `\\${c}`);
  const categoryId = opts.categoryId ?? null;

  const rows = await db.getAllAsync<ProductDbRow>(
    `SELECT p.id, p.name, p.category_id, c.name AS category_name, p.price, p.yield_qty, p.active
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
      WHERE (? = 1 OR p.active = 1)
        AND (? IS NULL OR p.category_id = ?)
        AND (? = '' OR p.name LIKE ? ESCAPE '\\')
      ORDER BY p.name COLLATE NOCASE, p.id`,
    [opts.includeInactive ? 1 : 0, categoryId, categoryId, search, `%${escaped}%`],
  );

  const linesByProduct = new Map<number, RecipeLine[]>();
  for (const r of await fetchRecipeRows(db)) {
    const list = linesByProduct.get(r.product_id) ?? [];
    list.push(toRecipeLine(r));
    linesByProduct.set(r.product_id, list);
  }

  const target = await getTargetMargin(db);
  return rows.map((row) => toProductRow(row, linesByProduct.get(row.id) ?? [], target));
}

export async function getProduct(db: Db, id: number): Promise<ProductDetail> {
  const row = await db.getFirstAsync<ProductDbRow>(
    `SELECT p.id, p.name, p.category_id, c.name AS category_name, p.price, p.yield_qty, p.active
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.id = ?`,
    [id],
  );
  if (!row) {
    throw new UserError('Menu tidak ditemukan');
  }

  const lines = (await fetchRecipeRows(db, id)).map(toRecipeLine);
  const target = await getTargetMargin(db);
  const base = toProductRow(row, lines, target);
  return {
    ...base,
    recipe: lines,
    suggestedPrice: base.hpp > 0 ? suggestPrice(base.hpp, target) : null,
  };
}

/** Cost of a recipe as typed in a form, without writing anything. */
export async function previewCost(
  db: Db,
  input: { yieldQty: number; recipe: RecipeInput[] },
): Promise<{ hpp: number; lineCosts: number[] }> {
  checkYield(input.yieldQty);
  const lines: { qtyBase: number; avgCost: number }[] = [];
  for (const item of input.recipe) {
    const ing = await db.getFirstAsync<{ avg_cost: number }>(
      'SELECT avg_cost FROM ingredients WHERE id = ?',
      [item.ingredientId],
    );
    if (!ing) {
      throw new UserError('Bahan tidak ditemukan');
    }
    lines.push({ qtyBase: item.qtyBase, avgCost: ing.avg_cost });
  }
  return {
    hpp: hppPerPortion(lines, input.yieldQty),
    lineCosts: lines.map((l) => l.qtyBase * l.avgCost),
  };
}
