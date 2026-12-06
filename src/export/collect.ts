// Gathers repo data and turns it into export documents. The builders in reportDocument.ts stay pure.
import type { Db } from '../db/types';
import type { DateRangeInput } from '../repo/reportRepo';
import { expenseTotalsByCategory } from '../repo/expenseRepo';
import {
  cashFlowReport,
  dailyReport,
  inventoryReport,
  paymentBreakdownReport,
  profitLossReport,
  topProductsReport,
} from '../repo/reportRepo';
import { getSetting } from '../repo/settingsRepo';
import { dailyDocument, inventoryDocument, profitLossDocument, type ReportDocument } from './reportDocument';

async function businessName(db: Db): Promise<string> {
  return (await getSetting(db, 'business_name')) ?? '';
}

/** Profit and loss for a date range, with cash flow, payment methods, top menu and expenses by category. */
export async function collectProfitLossDocument(db: Db, range: DateRangeInput): Promise<ReportDocument> {
  return profitLossDocument({
    businessName: await businessName(db),
    from: range.from,
    to: range.to,
    report: await profitLossReport(db, range),
    cash: await cashFlowReport(db, range),
    payments: await paymentBreakdownReport(db, range),
    top: await topProductsReport(db, { ...range, limit: 10 }),
    expensesByCategory: await expenseTotalsByCategory(db, range),
  });
}

/** Daily report for one date (YYYY-MM-DD), including voided sales marked as such. */
export async function collectDailyDocument(db: Db, date: string): Promise<ReportDocument> {
  return dailyDocument({
    businessName: await businessName(db),
    date,
    daily: await dailyReport(db, date),
  });
}

/** Stock value as of one date (YYYY-MM-DD). */
export async function collectInventoryDocument(db: Db, asOf: string): Promise<ReportDocument> {
  return inventoryDocument({
    businessName: await businessName(db),
    asOf,
    report: await inventoryReport(db),
  });
}
