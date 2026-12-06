import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import { createIngredient } from '../ingredientRepo';
import { createPurchase } from '../purchaseRepo';
import {
  createCategory,
  createProduct,
  getProduct,
  listCategories,
  listProducts,
  previewCost,
  setProductActive,
  updateProduct,
} from '../productRepo';

let db: Db;
let tepung: number;
let telur: number;
let gula: number;

const AT = '2026-12-01T09:00:00';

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

  // Average costs used by the card: tepung Rp20/g, telur Rp2.000/pcs, gula Rp15/g.
  await createPurchase(db, {
    purchasedAt: AT,
    items: [
      { ingredientId: tepung, qty: 500, unitName: 'g', totalPrice: 10000 },
      { ingredientId: telur, qty: 5, unitName: 'pcs', totalPrice: 10000 },
      { ingredientId: gula, qty: 100, unitName: 'g', totalPrice: 1500 },
    ],
  });
});

async function count(table: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`);
  return row?.n ?? 0;
}

const rotiRecipe = () => [
  { ingredientId: tepung, qtyBase: 500 },
  { ingredientId: telur, qtyBase: 5 },
  { ingredientId: gula, qtyBase: 100 },
];

describe('productRepo costing', () => {
  it('roti hasil 10 porsi: HPP 2150, margin and belowTarget at price 5000 and 3000', async () => {
    const id = await createProduct(db, {
      name: 'Roti Coklat',
      price: 5000,
      yieldQty: 10,
      recipe: rotiRecipe(),
    });
    const d = await getProduct(db, id);
    expect(d.hpp).toBe(2150);
    expect(d.margin).toBeCloseTo(0.57, 4);
    expect(d.belowTarget).toBe(false);

    await updateProduct(db, id, { name: 'Roti Coklat', price: 3000, yieldQty: 10, recipe: rotiRecipe() });
    const low = await getProduct(db, id);
    expect(low.margin).toBeCloseTo(0.2833, 4);
    expect(low.belowTarget).toBe(true);
  });

  it('suggestedPrice for HPP 2150 and target 0.4 is 3600', async () => {
    const id = await createProduct(db, { name: 'Roti', price: 5000, yieldQty: 10, recipe: rotiRecipe() });
    expect((await getProduct(db, id)).suggestedPrice).toBe(3600);
  });

  it('a more expensive purchase raises HPP in listProducts', async () => {
    const id = await createProduct(db, { name: 'Roti', price: 5000, yieldQty: 10, recipe: rotiRecipe() });
    expect((await listProducts(db))[0].hpp).toBe(2150);

    // 500 g for Rp15.000 on top of 500 g at Rp20 gives avg Rp25/g: HPP = (12500 + 10000 + 1500) / 10.
    await createPurchase(db, {
      purchasedAt: '2026-12-02T09:00:00',
      items: [{ ingredientId: tepung, qty: 500, unitName: 'g', totalPrice: 15000 }],
    });
    const after = await listProducts(db);
    expect(after.find((p) => p.id === id)?.hpp).toBe(2400);
    expect((await getProduct(db, id)).hpp).toBe(2400);
  });

  it('a menu without recipe has HPP 0 and no suggested price', async () => {
    const id = await createProduct(db, { name: 'Air Mineral', price: 3000, yieldQty: 1, recipe: [] });
    const d = await getProduct(db, id);
    expect(d.hpp).toBe(0);
    expect(d.suggestedPrice).toBeNull();
    expect(d.recipe).toEqual([]);
  });

  it('previewCost returns HPP and line costs without writing', async () => {
    const preview = await previewCost(db, { yieldQty: 10, recipe: rotiRecipe() });
    expect(preview.hpp).toBe(2150);
    expect(preview.lineCosts).toEqual([10000, 10000, 1500]);
    expect(await count('products')).toBe(0);
  });
});

describe('productRepo writes', () => {
  it('updateProduct replaces the whole recipe with no leftover rows', async () => {
    const id = await createProduct(db, { name: 'Roti', price: 5000, yieldQty: 10, recipe: rotiRecipe() });
    await updateProduct(db, id, {
      name: 'Roti',
      price: 5000,
      yieldQty: 10,
      recipe: [{ ingredientId: gula, qtyBase: 50 }],
    });
    const d = await getProduct(db, id);
    expect(d.recipe.map((r) => r.ingredientId)).toEqual([gula]);
    expect(await count('recipe_items')).toBe(1);
  });

  it('updateProduct with an unknown ingredient throws and keeps the old recipe', async () => {
    const id = await createProduct(db, { name: 'Roti', price: 5000, yieldQty: 10, recipe: rotiRecipe() });
    await expect(
      updateProduct(db, id, {
        name: 'Roti Baru',
        price: 6000,
        yieldQty: 10,
        recipe: [{ ingredientId: 9999, qtyBase: 10 }],
      }),
    ).rejects.toBeInstanceOf(UserError);
    const d = await getProduct(db, id);
    expect(d.name).toBe('Roti');
    expect(d.price).toBe(5000);
    expect(d.recipe).toHaveLength(3);
    expect(await count('recipe_items')).toBe(3);
  });

  it('rejects a repeated ingredient, zero yield, and a negative price', async () => {
    await expect(
      createProduct(db, {
        name: 'Roti',
        price: 5000,
        yieldQty: 10,
        recipe: [
          { ingredientId: tepung, qtyBase: 100 },
          { ingredientId: tepung, qtyBase: 200 },
        ],
      }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      createProduct(db, { name: 'Roti', price: 5000, yieldQty: 0, recipe: rotiRecipe() }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      createProduct(db, { name: 'Roti', price: -1, yieldQty: 1, recipe: [] }),
    ).rejects.toBeInstanceOf(UserError);
    expect(await count('products')).toBe(0);
  });

  it('createCategory returns the existing id for the same name in another letter case', async () => {
    const a = await createCategory(db, 'Roti');
    const b = await createCategory(db, ' roti ');
    expect(b).toBe(a);
    expect(await listCategories(db)).toEqual([{ id: a, name: 'Roti' }]);
    await expect(createCategory(db, '   ')).rejects.toBeInstanceOf(UserError);
  });

  it('setProductActive hides a menu from the default list only', async () => {
    const id = await createProduct(db, { name: 'Roti', price: 5000, yieldQty: 10, recipe: rotiRecipe() });
    await setProductActive(db, id, false);
    expect(await listProducts(db)).toEqual([]);
    expect(await listProducts(db, { includeInactive: true })).toHaveLength(1);
  });
});

describe('listProducts filters', () => {
  it('filters by category and search, and hides inactive menus by default', async () => {
    const roti = await createCategory(db, 'Roti');
    const minuman = await createCategory(db, 'Minuman');
    await createProduct(db, { name: 'Roti Coklat', categoryId: roti, price: 5000, yieldQty: 10, recipe: rotiRecipe() });
    await createProduct(db, { name: 'Es Teh', categoryId: minuman, price: 4000, yieldQty: 1, recipe: [{ ingredientId: gula, qtyBase: 20 }] });
    const lama = await createProduct(db, { name: 'Roti Lama', categoryId: roti, price: 5000, yieldQty: 10, recipe: rotiRecipe() });
    await setProductActive(db, lama, false);

    const byCategory = await listProducts(db, { categoryId: roti });
    expect(byCategory.map((p) => p.name)).toEqual(['Roti Coklat']);
    expect(byCategory[0].categoryName).toBe('Roti');

    expect((await listProducts(db, { search: 'teh' })).map((p) => p.name)).toEqual(['Es Teh']);
    expect((await listProducts(db)).map((p) => p.name)).toEqual(['Es Teh', 'Roti Coklat']);
    expect(await listProducts(db, { includeInactive: true })).toHaveLength(3);
  });
});
