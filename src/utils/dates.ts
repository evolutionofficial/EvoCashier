// Calendar helpers on "YYYY-MM-DD" strings. Pure: arithmetic is done in UTC so the
// device timezone never shifts a day. Timestamps are cut with the first 10 characters.

export interface DateParts {
  day: string;
  month: string;
  year: string;
}

export interface DateRange {
  from: string;
  to: string;
}

export type PeriodPreset = 'today' | 'week' | 'month' | 'lastMonth';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Adds (or subtracts) whole days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  if (!DATE_RE.test(date)) {
    throw new Error(`tanggal harus berformat YYYY-MM-DD: ${date}`);
  }
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** First day of the month containing `date`. */
export function firstOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** Last day of the month containing `date`. */
export function lastOfMonth(date: string): string {
  const first = new Date(`${firstOfMonth(date)}T00:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() + 1);
  first.setUTCDate(0);
  return first.toISOString().slice(0, 10);
}

/** Inclusive range for a period chip, counted back from `today`. */
export function presetRange(preset: PeriodPreset, today: string): DateRange {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: addDays(today, -6), to: today };
    case 'month':
      return { from: firstOfMonth(today), to: today };
    case 'lastMonth': {
      const previousMonthEnd = addDays(firstOfMonth(today), -1);
      return { from: firstOfMonth(previousMonthEnd), to: lastOfMonth(previousMonthEnd) };
    }
  }
}

/** Splits "YYYY-MM-DD" into typed day, month and year strings (no leading zeros). */
export function partsFromIso(iso: string): DateParts {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return { day: String(Number(d)), month: String(Number(m)), year: y };
}

/** Builds "YYYY-MM-DD" from typed parts. Returns null when the parts are not a real calendar date. */
export function isoFromParts(parts: DateParts): string | null {
  const d = Number(parts.day);
  const m = Number(parts.month);
  const y = Number(parts.year);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
  if (parts.year.length !== 4 || y < 1000 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCDate() !== d || check.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
