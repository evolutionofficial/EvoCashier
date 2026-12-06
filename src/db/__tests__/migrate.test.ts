import { createTestDb } from '../testing';
import { migrate } from '../migrate';
import type { Db } from '../types';

const EXPECTED_TABLES = [
  'ingredients', 'ingredient_units', 'suppliers', 'purchases', 'purchase_items',
  'categories', 'products', 'recipe_items', 'customers', 'shifts', 'sales',
  'sale_items', 'payments', 'expenses', 'stock_movements', 'settings',
];

async function setup(): Promise<Db> {
  const db = await createTestDb();
  await migrate(db);
  return db;
}

describe('migrate', () => {
  it('creates all 16 tables and sets user_version to 1', async () => {
    const db = await setup();

    const rows = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    );
    const names = rows.map((r) => r.name).sort();
    expect(names).toEqual([...EXPECTED_TABLES].sort());
    expect(names).toHaveLength(16);

    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(version?.user_version).toBe(1);
  });

  it('is idempotent: running twice does not error and keeps 4 settings rows', async () => {
    const db = await setup();
    await expect(migrate(db)).resolves.toBeUndefined();

    const count = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM settings');
    expect(count?.n).toBe(4);
  });

  it('enables foreign keys', async () => {
    const db = await setup();
    const fk = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
    expect(fk?.foreign_keys).toBe(1);

    await expect(
      db.runAsync(
        'INSERT INTO recipe_items (product_id, ingredient_id, qty_base) VALUES (?, ?, ?)',
        [999, 1, 10],
      ),
    ).rejects.toThrow();
  });

  it('enforces CHECK constraints', async () => {
    const db = await setup();

    await expect(
      db.runAsync(
        "INSERT INTO ingredients (name, base_unit) VALUES ('Gula', 'kg')",
      ),
    ).rejects.toThrow();

    await expect(
      db.runAsync(
        "INSERT INTO payments (kind, ref_id, method, amount, paid_at) VALUES ('sale', 1, 'cash', 0, '2026-12-06T10:00:00')",
      ),
    ).rejects.toThrow();
  });

  it('rolls back a transaction that throws', async () => {
    const db = await setup();

    await expect(
      db.withTransactionAsync(async () => {
        await db.runAsync("INSERT INTO categories (name) VALUES ('Minuman')");
        throw new Error('gagal di tengah transaksi');
      }),
    ).rejects.toThrow('gagal di tengah transaksi');

    const count = await db.getFirstAsync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM categories WHERE name = 'Minuman'",
    );
    expect(count?.n).toBe(0);
  });
});
