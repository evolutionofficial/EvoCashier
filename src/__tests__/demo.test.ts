// Demo seed: sample data through the repositories. Rules: docs/tasks/K16-demo.md.
import fs from 'fs';
import path from 'path';

import { migrate } from '../db/migrate';
import { createTestDb } from '../db/testing';
import type { Db } from '../db/types';
import { seedDemo } from '../demo/seedDemo';
import { listPayables, listReceivables } from '../repo/paymentRepo';
import { profitLossReport } from '../repo/reportRepo';

const NOW = new Date('2026-12-07T10:00:00');
const TODAY = '2026-12-07';

async function seededDb(now: Date = NOW): Promise<Db> {
  const db = await createTestDb();
  await migrate(db);
  await seedDemo(db, now);
  return db;
}

async function count(db: Db, sql: string, params: unknown[] = []): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(sql, params);
  return row?.n ?? 0;
}

describe('seedDemo', () => {
  it('membuat 8 bahan, 6 menu, 3 pelanggan, dan 2 pemasok', async () => {
    const db = await seededDb();
    expect(await count(db, 'SELECT COUNT(*) AS n FROM ingredients')).toBe(8);
    expect(await count(db, 'SELECT COUNT(*) AS n FROM products')).toBe(6);
    expect(await count(db, 'SELECT COUNT(*) AS n FROM customers')).toBe(3);
    expect(await count(db, 'SELECT COUNT(*) AS n FROM suppliers')).toBe(2);
  });

  it('transaksi ada di minimal 14 tanggal dan tidak ada yang melewati waktu sekarang', async () => {
    const db = await seededDb();
    expect(
      await count(db, 'SELECT COUNT(DISTINCT SUBSTR(sold_at, 1, 10)) AS n FROM sales'),
    ).toBeGreaterThanOrEqual(14);
    expect(
      await count(db, 'SELECT COUNT(*) AS n FROM sales WHERE sold_at > ?', ['2026-12-07T10:00:00']),
    ).toBe(0);
  });

  it('stok sama dengan jumlah pergerakan dan tidak ada yang negatif', async () => {
    const db = await seededDb();
    const rows = await db.getAllAsync<{ id: number; stock_qty: number; moved: number }>(
      `SELECT i.id, i.stock_qty, COALESCE(SUM(m.qty_base), 0) AS moved
         FROM ingredients i LEFT JOIN stock_movements m ON m.ingredient_id = i.id
        GROUP BY i.id`,
    );
    expect(rows).toHaveLength(8);
    for (const r of rows) {
      expect(r.moved).toBeCloseTo(r.stock_qty, 6);
      expect(r.stock_qty).toBeGreaterThanOrEqual(0);
    }
  });

  it('ada transaksi batal, piutang berjalan, hutang pembelian 50.000, dan bahan di bawah minimum', async () => {
    const db = await seededDb();
    expect(await count(db, "SELECT COUNT(*) AS n FROM sales WHERE status = 'void'")).toBeGreaterThanOrEqual(1);

    const receivables = await listReceivables(db);
    expect(receivables.some((r) => r.outstanding > 0)).toBe(true);

    const payables = await listPayables(db);
    expect(payables.some((p) => p.outstanding === 50000)).toBe(true);

    expect(
      await count(db, 'SELECT COUNT(*) AS n FROM ingredients WHERE min_stock > 0 AND stock_qty <= min_stock'),
    ).toBeGreaterThanOrEqual(1);
  });

  it('dua database baru yang di-seed menghasilkan jumlah dan total penjualan yang sama', async () => {
    const a = await seededDb();
    const b = await seededDb();
    const totals = (db: Db) =>
      db.getFirstAsync<{ n: number; total: number }>(
        'SELECT COUNT(*) AS n, SUM(total) AS total FROM sales',
      );
    expect(await totals(a)).toEqual(await totals(b));
  });

  it('shift hari ini terbuka dan shift sebelumnya sudah tertutup semua', async () => {
    const db = await seededDb();
    const open = await db.getAllAsync<{ opened_at: string }>(
      'SELECT opened_at FROM shifts WHERE closed_at IS NULL',
    );
    expect(open).toHaveLength(1);
    expect(open[0].opened_at.startsWith(TODAY)).toBe(true);
    expect(
      await count(db, "SELECT COUNT(*) AS n FROM shifts WHERE closed_at IS NULL AND opened_at < ?", [TODAY]),
    ).toBe(0);
  });

  it('laporan 7 hari terakhir punya penjualan bersih dan laba kotor di atas nol', async () => {
    const db = await seededDb();
    const report = await profitLossReport(db, { from: '2026-12-01', to: TODAY });
    expect(report.netSales).toBeGreaterThan(0);
    expect(report.grossProfit).toBeGreaterThan(0);
  });

  it('berkas seedDemo.ts tidak meng-import react, react-native, atau expo', () => {
    const source = fs.readFileSync(path.join(__dirname, '../demo/seedDemo.ts'), 'utf8');
    expect(source).not.toMatch(/from\s+['"](react|react-native|expo[\w-]*)['"]/);
  });
});
