// Read-only reports for the dashboard, the Laporan screen and the daily closing.
// Every date range is inclusive on the date part of the stored timestamp. Voided sales never
// count in any report, including their payments.
import type { Db } from '../db/types';
import { cashFlow, profitLoss, type CashFlow, type ProfitLoss } from '../domain/reports';
import {
  dailySeries,
  hourlyBuckets,
  paymentBreakdown,
  percentChange,
  topProducts,
  type DailyPoint,
  type PaymentMethod,
} from '../domain/stats';
import type { StockMovement } from '../domain/stock';
import { addDays } from '../utils/dates';
import { inventorySummary, listIngredients, type InventorySummary } from './ingredientRepo';
import { debtTotals } from './paymentRepo';
import { listSales, type SaleListRow } from './saleRepo';
import { getShiftSummary, type ShiftSummary } from './shiftRepo';

export interface DateRangeInput {
  /** YYYY-MM-DD, inclusive. */
  from: string;
  /** YYYY-MM-DD, inclusive. */
  to: string;
}

export interface ProfitLossReport extends ProfitLoss {
  salesCount: number;
}

export interface TopProductRow {
  productId: number;
  name: string;
  qty: number;
  revenue: number;
}

export interface PaymentTotal {
  method: PaymentMethod;
  amount: number;
}

export interface HourlyBucket {
  hour: number;
  count: number;
  total: number;
}

export interface InventoryRow {
  name: string;
  baseUnit: string;
  stockQty: number;
  avgCost: number;
  value: number;
}

export interface InventoryReport {
  rows: InventoryRow[];
  totalValue: number;
}

export interface DashboardData {
  todayNetSales: number;
  todayGrossProfit: number;
  todayCount: number;
  yesterdayNetSales: number;
  todayVsYesterday: number | null;
  period: {
    from: string;
    to: string;
    netSales: number;
    grossProfit: number;
    salesCount: number;
    previousNetSales: number;
    change: number | null;
  };
  series: DailyPoint[];
  topProducts: TopProductRow[];
  payments: PaymentTotal[];
  inventory: InventorySummary;
  debts: { receivable: number; payable: number };
}

export interface DailyReport {
  date: string;
  profit: ProfitLossReport;
  sales: SaleListRow[];
  payments: PaymentTotal[];
  top: TopProductRow[];
  shifts: ShiftSummary[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertRange(range: DateRangeInput): void {
  if (!DATE_RE.test(range.from) || !DATE_RE.test(range.to)) {
    throw new Error('from dan to harus berformat YYYY-MM-DD');
  }
  if (range.from > range.to) {
    throw new Error('from tidak boleh setelah to');
  }
}

/** SQL condition on the date part of a timestamp column. Bind from and to in that order. */
function between(column: string): string {
  return `SUBSTR(${column}, 1, 10) BETWEEN ? AND ?`;
}

interface SaleRow {
  soldAt: string;
  total: number;
  hppTotal: number;
}

/** Non-void sales in the range, oldest first. */
async function nonVoidSales(db: Db, range: DateRangeInput): Promise<SaleRow[]> {
  assertRange(range);
  const rows = await db.getAllAsync<{ sold_at: string; total: number; hpp_total: number }>(
    `SELECT sold_at, total, hpp_total FROM sales
      WHERE status <> 'void' AND ${between('sold_at')}
      ORDER BY sold_at, id`,
    [range.from, range.to],
  );
  return rows.map((r) => ({ soldAt: r.sold_at, total: r.total, hppTotal: r.hpp_total }));
}

export async function profitLossReport(db: Db, range: DateRangeInput): Promise<ProfitLossReport> {
  const sales = await nonVoidSales(db, range);

  const movementRows = await db.getAllAsync<{
    ingredient_id: number;
    type: 'waste' | 'opname';
    qty_base: number;
    unit_cost: number;
    ref_id: number | null;
    reason: string | null;
  }>(
    `SELECT ingredient_id, type, qty_base, unit_cost, ref_id, reason FROM stock_movements
      WHERE type IN ('waste', 'opname') AND ${between('moved_at')}
      ORDER BY id`,
    [range.from, range.to],
  );
  const movements: StockMovement[] = movementRows.map((m) => ({
    ingredientId: m.ingredient_id,
    type: m.type,
    qtyBase: m.qty_base,
    unitCost: m.unit_cost,
    refId: m.ref_id ?? undefined,
    reason: m.reason ?? undefined,
  }));

  const expenses = await db.getAllAsync<{ amount: number }>(
    `SELECT amount FROM expenses WHERE ${between('spent_at')}`,
    [range.from, range.to],
  );

  const pl = profitLoss({
    sales: sales.map((s) => ({ total: s.total, hppTotal: s.hppTotal })),
    movements,
    expenses,
  });
  return { ...pl, salesCount: sales.length };
}

export async function cashFlowReport(db: Db, range: DateRangeInput): Promise<CashFlow> {
  assertRange(range);
  const saleRows = await db.getAllAsync<{ amount: number }>(
    `SELECT p.amount FROM payments p
       JOIN sales s ON s.id = p.ref_id
      WHERE p.kind = 'sale' AND s.status <> 'void' AND ${between('p.paid_at')}`,
    [range.from, range.to],
  );
  const purchaseRows = await db.getAllAsync<{ amount: number }>(
    `SELECT amount FROM payments WHERE kind = 'purchase' AND ${between('paid_at')}`,
    [range.from, range.to],
  );
  // The payment date of an expense is not stored, so its paid amount counts on the expense date.
  const expenseRows = await db.getAllAsync<{ paid_amount: number }>(
    `SELECT paid_amount FROM expenses WHERE ${between('spent_at')}`,
    [range.from, range.to],
  );

  return cashFlow({
    payments: [
      ...saleRows.map((r) => ({ kind: 'sale' as const, amount: r.amount })),
      ...purchaseRows.map((r) => ({ kind: 'purchase' as const, amount: r.amount })),
    ],
    expensesPaid: expenseRows.map((r) => r.paid_amount),
  });
}

/** Net sales and gross profit per day, zero-filled for days without sales. */
export async function salesSeries(db: Db, range: DateRangeInput): Promise<DailyPoint[]> {
  const sales = await nonVoidSales(db, range);
  return dailySeries(sales, range.from, range.to);
}

export async function topProductsReport(
  db: Db,
  range: DateRangeInput & { limit: number },
): Promise<TopProductRow[]> {
  assertRange(range);
  const rows = await db.getAllAsync<{
    product_id: number;
    name: string;
    qty: number;
    line_total: number;
  }>(
    `SELECT si.product_id, p.name, si.qty, si.unit_price * si.qty AS line_total
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN products p ON p.id = si.product_id
      WHERE s.status <> 'void' AND ${between('s.sold_at')}`,
    [range.from, range.to],
  );
  return topProducts(
    rows.map((r) => ({
      productId: r.product_id,
      name: r.name,
      qty: r.qty,
      lineTotal: r.line_total,
    })),
    range.limit,
  );
}

/** Sale payments per method (cash, qris, transfer), by the date the payment was made. */
export async function paymentBreakdownReport(db: Db, range: DateRangeInput): Promise<PaymentTotal[]> {
  assertRange(range);
  const rows = await db.getAllAsync<{ method: PaymentMethod; amount: number }>(
    `SELECT p.method, p.amount FROM payments p
       JOIN sales s ON s.id = p.ref_id
      WHERE p.kind = 'sale' AND s.status <> 'void' AND ${between('p.paid_at')}`,
    [range.from, range.to],
  );
  return paymentBreakdown(rows);
}

/** Transaction count and total for each hour of the day, always 24 entries. */
export async function hourlySalesReport(db: Db, range: DateRangeInput): Promise<HourlyBucket[]> {
  const sales = await nonVoidSales(db, range);
  return hourlyBuckets(sales.map((s) => ({ soldAt: s.soldAt, total: s.total })));
}

/**
 * Everything the Beranda screen shows. The period is `days` days ending on `today`;
 * the previous period is the `days` days right before it.
 */
export async function dashboardData(
  db: Db,
  opts: { today: string; days: number },
): Promise<DashboardData> {
  if (!Number.isInteger(opts.days) || opts.days <= 0) {
    throw new Error('days harus bilangan bulat positif');
  }
  const period = { from: addDays(opts.today, -(opts.days - 1)), to: opts.today };
  const previous = { from: addDays(period.from, -opts.days), to: addDays(period.from, -1) };
  const todayRange = { from: opts.today, to: opts.today };
  const yesterdayRange = { from: addDays(opts.today, -1), to: addDays(opts.today, -1) };

  const todaySales = await nonVoidSales(db, todayRange);
  const yesterdaySales = await nonVoidSales(db, yesterdayRange);
  const periodSales = await nonVoidSales(db, period);
  const previousSales = await nonVoidSales(db, previous);

  const todayNetSales = sumTotal(todaySales);
  const todayGrossProfit = todayNetSales - sumHpp(todaySales);
  const yesterdayNetSales = sumTotal(yesterdaySales);
  const periodNet = sumTotal(periodSales);
  const previousNet = sumTotal(previousSales);

  return {
    todayNetSales,
    todayGrossProfit,
    todayCount: todaySales.length,
    yesterdayNetSales,
    todayVsYesterday: percentChange(todayNetSales, yesterdayNetSales),
    period: {
      ...period,
      netSales: periodNet,
      grossProfit: periodNet - sumHpp(periodSales),
      salesCount: periodSales.length,
      previousNetSales: previousNet,
      change: percentChange(periodNet, previousNet),
    },
    series: dailySeries(periodSales, period.from, period.to),
    topProducts: await topProductsReport(db, { ...period, limit: 5 }),
    payments: await paymentBreakdownReport(db, period),
    inventory: await inventorySummary(db),
    debts: await debtTotals(db),
  };
}

/** Active ingredients sorted by name, with the total value of their stock. */
export async function inventoryReport(db: Db): Promise<InventoryReport> {
  const rows = await listIngredients(db);
  const items = rows.map((r) => ({
    name: r.name,
    baseUnit: r.baseUnit,
    stockQty: r.stockQty,
    avgCost: r.avgCost,
    value: r.value,
  }));
  return { rows: items, totalValue: items.reduce((sum, r) => sum + r.value, 0) };
}

/** Full report for one day: profit, every sale including voided ones, payments, top products and shifts opened that day. */
export async function dailyReport(db: Db, date: string): Promise<DailyReport> {
  const range = { from: date, to: date };
  assertRange(range);
  const shiftRows = await db.getAllAsync<{ id: number }>(
    `SELECT id FROM shifts WHERE ${between('opened_at')} ORDER BY id`,
    [date, date],
  );
  const shifts: ShiftSummary[] = [];
  for (const row of shiftRows) {
    shifts.push(await getShiftSummary(db, row.id));
  }
  return {
    date,
    profit: await profitLossReport(db, range),
    sales: await listSales(db, { date, limit: 1000 }),
    payments: await paymentBreakdownReport(db, range),
    top: await topProductsReport(db, { ...range, limit: 10 }),
    shifts,
  };
}

function sumTotal(sales: SaleRow[]): number {
  return sales.reduce((sum, s) => sum + s.total, 0);
}

function sumHpp(sales: SaleRow[]): number {
  return sales.reduce((sum, s) => sum + s.hppTotal, 0);
}
