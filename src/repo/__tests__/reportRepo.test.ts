import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { createExpense } from '../expenseRepo';
import { createIngredient, inventorySummary } from '../ingredientRepo';
import {
  cashFlowReport,
  dailyReport,
  dashboardData,
  hourlySalesReport,
  inventoryReport,
  paymentBreakdownReport,
  profitLossReport,
  salesSeries,
  topProductsReport,
} from '../reportRepo';
import { createProduct } from '../productRepo';
import { createPurchase } from '../purchaseRepo';
import { createSale, voidSale } from '../saleRepo';
import { recordOpname, recordWaste } from '../stockRepo';
import { openShift } from '../shiftRepo';

let db: Db;
let tepung: number;
let telur: number;
let gula: number;
let roti: number;
let shiftId: number;
let saleC: number;
let saleD: number;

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

  // Purchase on 2026-12-01 without any payment: tepung 1 kg @20, telur 10 pcs @2.000, gula 1000 g @15.
  await createPurchase(db, {
    purchasedAt: '2026-12-01T09:00:00',
    items: [
      { ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 },
      { ingredientId: telur, qty: 10, unitName: 'pcs', totalPrice: 20000 },
      { ingredientId: gula, qty: 1000, unitName: 'g', totalPrice: 15000 },
    ],
  });

  // Roti: 10 porsi, tepung 500 g, telur 5 pcs, gula 100 g, harga 5.000, HPP 2.150.
  roti = await createProduct(db, {
    name: 'Roti',
    price: 5000,
    yieldQty: 10,
    recipe: [
      { ingredientId: tepung, qtyBase: 500 },
      { ingredientId: telur, qtyBase: 5 },
      { ingredientId: gula, qtyBase: 100 },
    ],
  });

  shiftId = await openShift(db, { openingCash: 0, at: '2026-12-02T08:00:00' });

  await createSale(db, {
      soldAt: '2026-12-02T10:00:00',
      shiftId,
      items: [{ productId: roti, qty: 2 }],
      payments: [{ method: 'cash', amount: 10000 }],
  });
  await createSale(db, {
      soldAt: '2026-12-04T09:10:00',
      shiftId,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
  });
  await createSale(db, {
      soldAt: '2026-12-04T09:40:00',
      shiftId,
      items: [{ productId: roti, qty: 2 }],
      payments: [{ method: 'qris', amount: 10000 }],
  });
  saleC = (
    await createSale(db, {
      soldAt: '2026-12-06T14:00:00',
      shiftId,
      items: [{ productId: roti, qty: 4 }],
      payments: [{ method: 'transfer', amount: 20000 }],
    })
  ).saleId;
  saleD = (
    await createSale(db, {
      soldAt: '2026-12-06T15:00:00',
      shiftId,
      items: [{ productId: roti, qty: 1 }],
      payments: [{ method: 'cash', amount: 5000 }],
    })
  ).saleId;
  await voidSale(db, { saleId: saleD, at: '2026-12-06T15:30:00', reason: 'Salah input' });

  await createExpense(db, {
    spentAt: '2026-12-05T10:00:00',
    category: 'Listrik dan air',
    amount: 300000,
    paidAmount: 300000,
  });
  await createExpense(db, {
    spentAt: '2026-12-06T08:00:00',
    category: 'Sewa',
    amount: 100000,
    paidAmount: 40000,
  });

  await recordWaste(db, {
    ingredientId: tepung,
    qty: 30,
    unitName: 'g',
    reason: 'Tumpah',
    at: '2026-12-06T16:00:00',
  });
  await recordOpname(db, {
    at: '2026-12-06T17:00:00',
    counts: [{ ingredientId: tepung, countedQty: 400 }],
  });
});

/** For every ingredient, the sum of movements must equal stock_qty. */
async function expectStockInvariant(): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; stock_qty: number; moved: number }>(
    `SELECT i.id, i.stock_qty,
            COALESCE((SELECT SUM(m.qty_base) FROM stock_movements m WHERE m.ingredient_id = i.id), 0) AS moved
       FROM ingredients i`,
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) {
    expect(r.moved).toBeCloseTo(r.stock_qty, 9);
  }
}

describe('reportRepo', () => {
  it('profit and loss for 2026-12-04 to 2026-12-06', async () => {
    const pl = await profitLossReport(db, { from: '2026-12-04', to: '2026-12-06' });
    expect(pl).toEqual({
      netSales: 45000,
      cogs: 19350,
      grossProfit: 25650,
      wasteLoss: 600,
      opnameNet: -400,
      operatingExpenses: 400000,
      netProfit: -375350,
      salesCount: 3,
    });
  });

  it('profit and loss for 2026-12-01 to 2026-12-03', async () => {
    const pl = await profitLossReport(db, { from: '2026-12-01', to: '2026-12-03' });
    expect(pl).toEqual({
      netSales: 10000,
      cogs: 4300,
      grossProfit: 5700,
      wasteLoss: 0,
      opnameNet: 0,
      operatingExpenses: 0,
      netProfit: 5700,
      salesCount: 1,
    });
  });

  it('cash flow ignores the payment of the voided sale', async () => {
    const cf = await cashFlowReport(db, { from: '2026-12-04', to: '2026-12-06' });
    expect(cf).toEqual({ cashIn: 45000, cashOut: 340000, net: -295000 });
  });

  it('daily series is zero-filled and excludes voided sales', async () => {
    const series = await salesSeries(db, { from: '2026-12-04', to: '2026-12-06' });
    expect(series).toEqual([
      { date: '2026-12-04', sales: 25000, grossProfit: 14250 },
      { date: '2026-12-05', sales: 0, grossProfit: 0 },
      { date: '2026-12-06', sales: 20000, grossProfit: 11400 },
    ]);
  });

  it('top products count only non-void sales', async () => {
    const top = await topProductsReport(db, { from: '2026-12-04', to: '2026-12-06', limit: 5 });
    expect(top).toEqual([{ productId: roti, name: 'Roti', qty: 9, revenue: 45000 }]);
  });

  it('payment breakdown counts only non-void sales', async () => {
    const payments = await paymentBreakdownReport(db, { from: '2026-12-04', to: '2026-12-06' });
    expect(payments).toEqual([
      { method: 'cash', amount: 15000 },
      { method: 'qris', amount: 10000 },
      { method: 'transfer', amount: 20000 },
    ]);
  });

  it('hourly sales place voided sales nowhere', async () => {
    const hours = await hourlySalesReport(db, { from: '2026-12-04', to: '2026-12-06' });
    expect(hours).toHaveLength(24);
    expect(hours[9]).toEqual({ hour: 9, count: 2, total: 25000 });
    expect(hours[14]).toEqual({ hour: 14, count: 1, total: 20000 });
    expect(hours[15]).toEqual({ hour: 15, count: 0, total: 0 });
  });

  it('dashboard for the last 3 days ending 2026-12-06', async () => {
    const d = await dashboardData(db, { today: '2026-12-06', days: 3 });
    expect(d.todayNetSales).toBe(20000);
    expect(d.todayGrossProfit).toBe(11400);
    expect(d.todayCount).toBe(1);
    expect(d.yesterdayNetSales).toBe(0);
    expect(d.todayVsYesterday).toBeNull();
    expect(d.period).toEqual({
      from: '2026-12-04',
      to: '2026-12-06',
      netSales: 45000,
      grossProfit: 25650,
      salesCount: 3,
      previousNetSales: 10000,
      change: 3.5,
    });
    expect(d.series).toEqual([
      { date: '2026-12-04', sales: 25000, grossProfit: 14250 },
      { date: '2026-12-05', sales: 0, grossProfit: 0 },
      { date: '2026-12-06', sales: 20000, grossProfit: 11400 },
    ]);
    expect(d.topProducts).toEqual([{ productId: roti, name: 'Roti', qty: 9, revenue: 45000 }]);
    expect(d.inventory.totalValue).toBe(30350);
    expect(d.inventory).toEqual(await inventorySummary(db));
    expect(d.debts).toEqual({ receivable: 0, payable: 55000 });
  });

  it('dashboard rejects a non-positive number of days', async () => {
    await expect(dashboardData(db, { today: '2026-12-06', days: 0 })).rejects.toThrow();
  });

  it('inventory lists stock and value per ingredient', async () => {
    const inv = await inventoryReport(db);
    const flour = inv.rows.find((r) => r.name === 'Tepung');
    expect(flour).toEqual({
      name: 'Tepung',
      baseUnit: 'g',
      stockQty: 400,
      avgCost: 20,
      value: 8000,
    });
    expect(inv.totalValue).toBe((await inventorySummary(db)).totalValue);
  });

  it('daily report lists voided sales and only the non-void payments', async () => {
    const daily = await dailyReport(db, '2026-12-06');
    expect(daily.profit.netSales).toBe(20000);
    expect(daily.profit.salesCount).toBe(1);
    expect(daily.sales).toHaveLength(2);
    expect(daily.sales.find((s) => s.id === saleD)?.status).toBe('void');
    expect(daily.sales.find((s) => s.id === saleC)?.status).toBe('paid');
    expect(daily.payments.filter((p) => p.amount > 0)).toEqual([
      { method: 'transfer', amount: 20000 },
    ]);
  });

  it('daily report includes the shift opened on that date', async () => {
    const daily = await dailyReport(db, '2026-12-02');
    expect(daily.shifts).toHaveLength(1);
    expect(daily.shifts[0].shiftId).toBe(shiftId);
    // One shift stays open for every sale, so it counts the four non-void sales A, B, C and E.
    expect(daily.shifts[0].salesCount).toBe(4);
  });

  it('stock invariant holds after the whole scenario', async () => {
    await expectStockInvariant();
  });
});
