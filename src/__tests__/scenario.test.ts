// One full working day through the repositories (no UI). Every number is from docs/tasks/K14-K15.md.
import { exportBackup, restoreBackup } from '../backup/backupRepo';
import { migrate } from '../db/migrate';
import { createTestDb } from '../db/testing';
import type { Db } from '../db/types';
import { debtTotals } from '../repo/paymentRepo';
import {
  cashFlowReport,
  dashboardData,
  paymentBreakdownReport,
  profitLossReport,
} from '../repo/reportRepo';
import { inventorySummary } from '../repo/ingredientRepo';
import { getShiftSummary } from '../repo/shiftRepo';
import { buildScenario, DAY, finishScenario, type ScenarioIds } from './helpers/scenario';

let db: Db;
let ids: ScenarioIds;

const DAY_RANGE = { from: DAY, to: DAY };
const DEC_RANGE = { from: '2026-12-01', to: DAY };

async function stockOf(id: number): Promise<number> {
  const row = await db.getFirstAsync<{ stock_qty: number }>(
    'SELECT stock_qty FROM ingredients WHERE id = ?',
    [id],
  );
  return row?.stock_qty ?? NaN;
}

async function newDb(): Promise<Db> {
  const fresh = await createTestDb();
  await migrate(fresh);
  return fresh;
}

beforeEach(async () => {
  db = await newDb();
  ids = await buildScenario(db);
  await finishScenario(db, ids);
});

describe('scenario day, asserted numbers', () => {
  it('ends with the stock and stock value from the card', async () => {
    expect(await stockOf(ids.tepung)).toBe(500);
    expect(await stockOf(ids.telur)).toBeCloseTo(5.5, 9);
    expect(await stockOf(ids.gula)).toBe(910);

    const summary = await inventorySummary(db);
    expect(summary.totalValue).toBe(34650);
  });

  it('keeps SUM(qty_base) equal to stock_qty for every ingredient', async () => {
    const rows = await db.getAllAsync<{ id: number; stock_qty: number; moved: number }>(
      `SELECT i.id, i.stock_qty,
              COALESCE((SELECT SUM(m.qty_base) FROM stock_movements m WHERE m.ingredient_id = i.id), 0) AS moved
         FROM ingredients i`,
    );
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(r.moved).toBeCloseTo(r.stock_qty, 9);
    }
  });

  it('summarizes the closed shift', async () => {
    const shift = await getShiftSummary(db, ids.shiftId);
    expect(shift).toMatchObject({
      salesCount: 3,
      voidCount: 1,
      netSales: 45000,
      byMethod: { cash: 21000, qris: 20000, transfer: 4000 },
      expectedCash: 121000,
      countedCash: 120000,
      difference: -1000,
    });
  });

  it('gives the profit and loss of the day', async () => {
    const pl = await profitLossReport(db, DAY_RANGE);
    expect(pl).toMatchObject({
      netSales: 45000,
      cogs: 19350,
      grossProfit: 25650,
      wasteLoss: 600,
      opnameNet: -400,
      operatingExpenses: 50000,
      netProfit: -25350,
      salesCount: 3,
    });
  });

  it('gives the cash flow of the day and of the whole period', async () => {
    expect(await cashFlowReport(db, DAY_RANGE)).toEqual({ cashIn: 45000, cashOut: 50000, net: -5000 });
    expect(await cashFlowReport(db, DEC_RANGE)).toEqual({ cashIn: 45000, cashOut: 105000, net: -60000 });
  });

  it('breaks down payments by method for the day', async () => {
    const rows = await paymentBreakdownReport(db, DAY_RANGE);
    const byMethod = Object.fromEntries(rows.map((r) => [r.method, r.amount]));
    expect(byMethod).toEqual({ cash: 21000, qris: 20000, transfer: 4000 });
  });

  it('has no receivable or payable after the settlement', async () => {
    expect(await debtTotals(db)).toEqual({ receivable: 0, payable: 0 });
  });

  it('shows the dashboard numbers for the day', async () => {
    const dash = await dashboardData(db, { today: DAY, days: 7 });
    expect(dash.todayNetSales).toBe(45000);
    expect(dash.todayGrossProfit).toBe(25650);
    expect(dash.todayCount).toBe(3);
    expect(dash.period.salesCount).toBe(3);
  });

  it('numbers the sales in order, the voided one included', async () => {
    const rows = await db.getAllAsync<{ number: string }>(
      'SELECT number FROM sales ORDER BY id',
    );
    expect(rows.map((r) => r.number)).toEqual(['261206-001', '261206-002', '261206-003', '261206-004']);
  });

  it('gives the same reports after a backup is restored into a new database', async () => {
    const plA = await profitLossReport(db, DAY_RANGE);
    const cfA = await cashFlowReport(db, DEC_RANGE);
    const backup = await exportBackup(db, `${DAY}T17:00:00`);

    const restored = await newDb();
    await restoreBackup(restored, backup);

    expect(await profitLossReport(restored, DAY_RANGE)).toEqual(plA);
    expect(await cashFlowReport(restored, DEC_RANGE)).toEqual(cfA);
    expect(await debtTotals(restored)).toEqual({ receivable: 0, payable: 0 });
  });
});

describe('scenario before the settlement', () => {
  it('shows the open kasbon of Budi before the 15:00 payment', async () => {
    const fresh = await newDb();
    const before = await buildScenario(fresh);
    expect(await debtTotals(fresh)).toEqual({ receivable: 6000, payable: 0 });
    expect(before.s3).toBeGreaterThan(0);
  });
});
