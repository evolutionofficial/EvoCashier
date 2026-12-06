// Aggregations for dashboard charts and reports. Pure functions only.

export interface DailyPoint {
  date: string;
  sales: number;
  grossProfit: number;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertDate(value: string, label: string): void {
  if (!DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error(`${label} harus berformat YYYY-MM-DD`);
  }
}

/**
 * One point per calendar day from fromDate to toDate (both inclusive), ascending.
 * Days without sales are zero. Dates use the first 10 characters of soldAt.
 */
export function dailySeries(
  sales: { soldAt: string; total: number; hppTotal: number }[],
  fromDate: string,
  toDate: string,
): DailyPoint[] {
  assertDate(fromDate, 'fromDate');
  assertDate(toDate, 'toDate');
  if (fromDate > toDate) {
    throw new Error('fromDate tidak boleh setelah toDate');
  }

  const byDate = new Map<string, { sales: number; grossProfit: number }>();
  for (const s of sales) {
    const date = s.soldAt.slice(0, 10);
    const entry = byDate.get(date) ?? { sales: 0, grossProfit: 0 };
    entry.sales += s.total;
    entry.grossProfit += s.total - s.hppTotal;
    byDate.set(date, entry);
  }

  const out: DailyPoint[] = [];
  // Walk days in UTC so the calendar does not shift with the device timezone.
  const cursor = new Date(`${fromDate}T00:00:00Z`);
  const end = new Date(`${toDate}T00:00:00Z`);
  while (cursor <= end) {
    const date = cursor.toISOString().slice(0, 10);
    const entry = byDate.get(date);
    out.push({
      date,
      sales: entry?.sales ?? 0,
      grossProfit: entry?.grossProfit ?? 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

/**
 * Sums quantity and revenue per product, sorted by qty desc, then revenue desc,
 * then name asc. Returns at most `limit` rows.
 */
export function topProducts(
  lines: { productId: number; name: string; qty: number; lineTotal: number }[],
  limit: number,
): { productId: number; name: string; qty: number; revenue: number }[] {
  if (!Number.isInteger(limit) || limit < 0) {
    throw new Error('limit harus bilangan bulat >= 0');
  }
  const byProduct = new Map<number, { productId: number; name: string; qty: number; revenue: number }>();
  for (const line of lines) {
    const row = byProduct.get(line.productId) ?? {
      productId: line.productId,
      name: line.name,
      qty: 0,
      revenue: 0,
    };
    row.qty += line.qty;
    row.revenue += line.lineTotal;
    byProduct.set(line.productId, row);
  }

  return [...byProduct.values()]
    .sort(
      (a, b) =>
        b.qty - a.qty ||
        b.revenue - a.revenue ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    )
    .slice(0, limit);
}

/** Relative change as a fraction (0.5 = +50%). Null when previous is zero. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return (current - previous) / previous;
}

export type PaymentMethod = 'cash' | 'qris' | 'transfer';

/** Totals per payment method in fixed order cash, qris, transfer. Missing methods are 0. */
export function paymentBreakdown(
  payments: { method: PaymentMethod; amount: number }[],
): { method: PaymentMethod; amount: number }[] {
  const totals: Record<PaymentMethod, number> = { cash: 0, qris: 0, transfer: 0 };
  for (const p of payments) {
    totals[p.method] += p.amount;
  }
  return (['cash', 'qris', 'transfer'] as const).map((method) => ({
    method,
    amount: totals[method],
  }));
}

/**
 * Transaction count and total per hour of day. Always 24 entries, hour 0 to 23 in order.
 * The hour is read from the HH part of soldAt ("YYYY-MM-DDTHH:mm:ss").
 */
export function hourlyBuckets(
  sales: { soldAt: string; total: number }[],
): { hour: number; count: number; total: number }[] {
  const out = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0, total: 0 }));
  for (const s of sales) {
    const match = /^\d{4}-\d{2}-\d{2}T(\d{2})/.exec(s.soldAt);
    const hour = match ? Number(match[1]) : NaN;
    if (!Number.isInteger(hour) || hour > 23) {
      throw new Error('soldAt harus berformat YYYY-MM-DDTHH:mm:ss');
    }
    out[hour].count += 1;
    out[hour].total += s.total;
  }
  return out;
}
