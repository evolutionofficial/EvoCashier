import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { buildScenario, finishScenario, type ScenarioIds } from '../../__tests__/helpers/scenario';
import { UserError } from '../../repo/errors';
import { createIngredient } from '../../repo/ingredientRepo';
import { profitLossReport } from '../../repo/reportRepo';
import { createSale } from '../../repo/saleRepo';
import { exportBackup, restoreBackup, type BackupFile } from '../backupRepo';

const CREATED_AT = '2026-12-06T17:00:00';
const DAY_RANGE = { from: '2026-12-06', to: '2026-12-06' };

async function emptyDb(): Promise<Db> {
  const db = await createTestDb();
  await migrate(db);
  return db;
}

async function scenarioDb(): Promise<{ db: Db; ids: ScenarioIds }> {
  const db = await emptyDb();
  const ids = await buildScenario(db);
  await finishScenario(db, ids);
  return { db, ids };
}

/** Deep copy so each negative case can change its own backup. */
function clone(file: BackupFile): BackupFile {
  return JSON.parse(JSON.stringify(file)) as BackupFile;
}

describe('backup round trip', () => {
  it('restores into an empty database and exports the same tables again', async () => {
    const { db: a } = await scenarioDb();
    const backup = await exportBackup(a, CREATED_AT);

    const b = await emptyDb();
    await restoreBackup(b, backup);
    const again = await exportBackup(b, CREATED_AT);

    expect(again.tables).toEqual(backup.tables);
    expect(again.schemaVersion).toBe(backup.schemaVersion);
  });

  it('keeps ids and the sale number sequence, and gives the same profit report', async () => {
    const { db: a, ids } = await scenarioDb();
    const profitA = await profitLossReport(a, DAY_RANGE);
    expect(profitA.netProfit).toBe(-25350);
    const backup = await exportBackup(a, CREATED_AT);
    const maxSaleIdA = Math.max(ids.s1, ids.s2, ids.s3, ids.s4);

    const b = await emptyDb();
    await restoreBackup(b, backup);

    expect(await profitLossReport(b, DAY_RANGE)).toEqual(profitA);

    const created = await createSale(b, {
      soldAt: '2026-12-06T17:00:00',
      items: [{ productId: ids.roti, qty: 1 }],
      payments: [{ method: 'cash', amount: 5000 }],
    });
    expect(created.saleId).toBeGreaterThan(maxSaleIdA);
    expect(created.number).toBe('261206-005');
  });

  it('replaces all existing data in the target database', async () => {
    const { db: source } = await scenarioDb();
    const backup = await exportBackup(source, CREATED_AT);

    const target = await emptyDb();
    await createIngredient(target, { name: 'Bahan Lama', baseUnit: 'g' });
    await restoreBackup(target, backup);

    const names = await target.getAllAsync<{ name: string }>('SELECT name FROM ingredients ORDER BY name');
    expect(names.map((n) => n.name)).toEqual(['Gula', 'Telur', 'Tepung']);
    expect(await exportBackup(target, CREATED_AT)).toEqual(backup);
  });
});

describe('restore refuses bad files without changing data', () => {
  const cases: { name: string; mutate: (f: BackupFile) => unknown; message: string }[] = [
    {
      name: 'wrong app name',
      mutate: (f) => ({ ...f, app: 'Lainnya' }),
      message: 'Berkas bukan backup EvoCashier',
    },
    {
      name: 'format 2',
      mutate: (f) => ({ ...f, format: 2 }),
      message: 'Format berkas backup ini tidak didukung',
    },
    {
      name: 'different schema version',
      mutate: (f) => ({ ...f, schemaVersion: f.schemaVersion + 1 }),
      message: 'Backup dibuat oleh versi aplikasi yang berbeda',
    },
    {
      name: 'missing sales table',
      mutate: (f) => {
        delete f.tables.sales;
        return f;
      },
      message: 'Berkas backup rusak atau tidak lengkap',
    },
    {
      name: 'sales is not an array',
      mutate: (f) => ({ ...f, tables: { ...f.tables, sales: { 0: {} } } }),
      message: 'Berkas backup rusak atau tidak lengkap',
    },
    {
      name: 'unknown column on one row',
      mutate: (f) => {
        f.tables.products[0].kolom_tidak_dikenal = 1;
        return f;
      },
      message: 'Berkas backup rusak atau tidak lengkap',
    },
    {
      name: 'wrong stock_qty on one ingredient',
      mutate: (f) => {
        f.tables.ingredients[0].stock_qty = Number(f.tables.ingredients[0].stock_qty) + 1;
        return f;
      },
      message: 'Data backup tidak konsisten',
    },
    {
      name: 'product points to a missing category',
      mutate: (f) => {
        f.tables.products[0].category_id = 999;
        return f;
      },
      message: 'Berkas backup tidak bisa dipulihkan',
    },
  ];

  for (const c of cases) {
    it(`rejects: ${c.name}`, async () => {
      const { db: source } = await scenarioDb();
      const good = await exportBackup(source, CREATED_AT);
      const target = await scenarioDb();
      const before = await exportBackup(target.db, CREATED_AT);

      const bad = c.mutate(clone(good));
      const attempt = restoreBackup(target.db, bad);
      await expect(attempt).rejects.toThrow(UserError);
      await expect(attempt).rejects.toThrow(c.message);

      expect(await exportBackup(target.db, CREATED_AT)).toEqual(before);
    });
  }

  for (const [label, value] of [
    ['null', null],
    ['a string', 'teks'],
    ['a number', 42],
  ] as const) {
    it(`rejects JSON that is ${label}`, async () => {
      const target = await scenarioDb();
      const before = await exportBackup(target.db, CREATED_AT);

      await expect(restoreBackup(target.db, value)).rejects.toThrow('Berkas bukan backup EvoCashier');
      expect(await exportBackup(target.db, CREATED_AT)).toEqual(before);
    });
  }
});
