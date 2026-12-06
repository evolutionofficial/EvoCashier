import type { Db } from '../db/types';
import { UserError } from './errors';

export interface ShiftRow {
  id: number;
  openedAt: string;
  openingCash: number;
  closedAt: string | null;
  expectedCash: number | null;
  countedCash: number | null;
}

export interface ShiftSummary {
  shiftId: number;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  salesCount: number;
  voidCount: number;
  netSales: number;
  byMethod: { cash: number; qris: number; transfer: number };
  expectedCash: number;
  countedCash: number | null;
  difference: number | null;
}

interface ShiftDbRow {
  id: number;
  opened_at: string;
  opening_cash: number;
  closed_at: string | null;
  expected_cash: number | null;
  counted_cash: number | null;
}

function checkWholeRupiah(value: number, message: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new UserError(message);
  }
  return value;
}

function toShiftRow(r: ShiftDbRow): ShiftRow {
  return {
    id: r.id,
    openedAt: r.opened_at,
    openingCash: r.opening_cash,
    closedAt: r.closed_at,
    expectedCash: r.expected_cash,
    countedCash: r.counted_cash,
  };
}

/** The open shift (closed_at is null), newest first, or null when the cashier is closed. */
export async function getActiveShift(db: Db): Promise<ShiftRow | null> {
  const row = await db.getFirstAsync<ShiftDbRow>(
    `SELECT id, opened_at, opening_cash, closed_at, expected_cash, counted_cash
       FROM shifts WHERE closed_at IS NULL ORDER BY id DESC LIMIT 1`,
  );
  return row ? toShiftRow(row) : null;
}

/** Last closed shift, used to suggest the opening cash of the next shift. */
export async function getLastClosedShift(db: Db): Promise<ShiftRow | null> {
  const row = await db.getFirstAsync<ShiftDbRow>(
    `SELECT id, opened_at, opening_cash, closed_at, expected_cash, counted_cash
       FROM shifts WHERE closed_at IS NOT NULL ORDER BY id DESC LIMIT 1`,
  );
  return row ? toShiftRow(row) : null;
}

export async function openShift(
  db: Db,
  input: { openingCash: number; at: string },
): Promise<number> {
  const openingCash = checkWholeRupiah(input.openingCash, 'Modal awal harus bilangan bulat dan tidak negatif');
  return db.withTransactionAsync(async () => {
    const active = await getActiveShift(db);
    if (active) {
      throw new UserError('Kasir masih terbuka');
    }
    const res = await db.runAsync(
      'INSERT INTO shifts (opened_at, opening_cash) VALUES (?, ?)',
      [input.at, openingCash],
    );
    return res.lastInsertRowId;
  });
}

/**
 * Totals of one shift. Sales are counted by shift_id. Payments are counted by paid_at inside
 * the shift window (opened_at to closed_at, or asOf / now while open), for non-void sales only,
 * so a receivable collected during the shift counts as cash of that shift.
 */
export async function getShiftSummary(db: Db, shiftId: number, asOf?: string): Promise<ShiftSummary> {
  const shift = await db.getFirstAsync<ShiftDbRow>(
    'SELECT id, opened_at, opening_cash, closed_at, expected_cash, counted_cash FROM shifts WHERE id = ?',
    [shiftId],
  );
  if (!shift) {
    throw new UserError('Shift tidak ditemukan');
  }

  const totals = await db.getFirstAsync<{ sales_count: number; net_sales: number; void_count: number }>(
    `SELECT COALESCE(SUM(CASE WHEN status <> 'void' THEN 1 ELSE 0 END), 0) AS sales_count,
            COALESCE(SUM(CASE WHEN status <> 'void' THEN total ELSE 0 END), 0) AS net_sales,
            COALESCE(SUM(CASE WHEN status = 'void' THEN 1 ELSE 0 END), 0) AS void_count
       FROM sales WHERE shift_id = ?`,
    [shiftId],
  );

  const end = shift.closed_at ?? asOf ?? nowLocal();
  const payments = await db.getAllAsync<{ method: 'cash' | 'qris' | 'transfer'; amount: number }>(
    `SELECT p.method, SUM(p.amount) AS amount
       FROM payments p
       JOIN sales s ON s.id = p.ref_id
      WHERE p.kind = 'sale'
        AND s.status <> 'void'
        AND p.paid_at >= ?
        AND p.paid_at <= ?
      GROUP BY p.method`,
    [shift.opened_at, end],
  );
  const byMethod = { cash: 0, qris: 0, transfer: 0 };
  for (const p of payments) {
    byMethod[p.method] = p.amount;
  }

  const expectedCash = shift.opening_cash + byMethod.cash;
  const countedCash = shift.counted_cash;
  return {
    shiftId: shift.id,
    openedAt: shift.opened_at,
    closedAt: shift.closed_at,
    openingCash: shift.opening_cash,
    salesCount: totals?.sales_count ?? 0,
    voidCount: totals?.void_count ?? 0,
    netSales: totals?.net_sales ?? 0,
    byMethod,
    expectedCash,
    countedCash,
    difference: countedCash === null ? null : countedCash - expectedCash,
  };
}

/** Closes an open shift, storing the expected and counted cash. Returns the final summary. */
export async function closeShift(
  db: Db,
  input: { shiftId: number; countedCash: number; at: string },
): Promise<ShiftSummary> {
  const countedCash = checkWholeRupiah(input.countedCash, 'Uang fisik harus bilangan bulat dan tidak negatif');
  return db.withTransactionAsync(async () => {
    const shift = await db.getFirstAsync<{ closed_at: string | null }>(
      'SELECT closed_at FROM shifts WHERE id = ?',
      [input.shiftId],
    );
    if (!shift) {
      throw new UserError('Shift tidak ditemukan');
    }
    if (shift.closed_at !== null) {
      throw new UserError('Shift sudah ditutup');
    }

    const summary = await getShiftSummary(db, input.shiftId, input.at);
    await db.runAsync(
      'UPDATE shifts SET closed_at = ?, expected_cash = ?, counted_cash = ? WHERE id = ?',
      [input.at, summary.expectedCash, countedCash, input.shiftId],
    );
    return getShiftSummary(db, input.shiftId);
  });
}

/** Device-local time as "YYYY-MM-DDTHH:mm:ss", the same shape as every stored timestamp. */
function nowLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}
