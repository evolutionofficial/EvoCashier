import type { Db } from '../db/types';
import { UserError } from './errors';

export const EXPENSE_CATEGORIES = [
  'Sewa',
  'Listrik dan air',
  'Gaji',
  'Gas dan bahan bakar',
  'Kemasan',
  'Transportasi',
  'Pemasaran',
  'Lain-lain',
] as const;

export interface ExpenseInput {
  spentAt: string;
  category: string;
  amount: number;
  paidAmount: number;
  note?: string | null;
}

export interface ExpenseRow {
  id: number;
  spentAt: string;
  category: string;
  amount: number;
  paidAmount: number;
  outstanding: number;
  note: string | null;
}

export interface ExpenseFilter {
  /** YYYY-MM-DD, inclusive, on the date part of spent_at. */
  from?: string;
  /** YYYY-MM-DD, inclusive, on the date part of spent_at. */
  to?: string;
  category?: string;
}

function validate(input: ExpenseInput): { spentAt: string; category: string; note: string | null } {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(input.spentAt)) {
    throw new UserError('Tanggal biaya tidak valid');
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new UserError('Jumlah biaya harus bilangan bulat lebih dari 0');
  }
  if (!Number.isInteger(input.paidAmount) || input.paidAmount < 0 || input.paidAmount > input.amount) {
    throw new UserError('Jumlah dibayar harus antara 0 dan jumlah biaya');
  }
  const category = input.category.trim();
  if (category === '') {
    throw new UserError('Kategori biaya wajib diisi');
  }
  const note = input.note?.trim() ?? '';
  return { spentAt: input.spentAt, category, note: note === '' ? null : note };
}

export async function createExpense(db: Db, input: ExpenseInput): Promise<number> {
  const v = validate(input);
  const res = await db.runAsync(
    'INSERT INTO expenses (spent_at, category, amount, paid_amount, note) VALUES (?, ?, ?, ?, ?)',
    [v.spentAt, v.category, input.amount, input.paidAmount, v.note],
  );
  return res.lastInsertRowId;
}

export async function updateExpense(db: Db, id: number, input: ExpenseInput): Promise<void> {
  const v = validate(input);
  const res = await db.runAsync(
    'UPDATE expenses SET spent_at = ?, category = ?, amount = ?, paid_amount = ?, note = ? WHERE id = ?',
    [v.spentAt, v.category, input.amount, input.paidAmount, v.note, id],
  );
  if (res.changes === 0) {
    throw new UserError('Biaya tidak ditemukan');
  }
}

export async function deleteExpense(db: Db, id: number): Promise<void> {
  const res = await db.runAsync('DELETE FROM expenses WHERE id = ?', [id]);
  if (res.changes === 0) {
    throw new UserError('Biaya tidak ditemukan');
  }
}

/** Records a payment toward an expense's unpaid part. */
export async function payExpense(db: Db, id: number, amount: number): Promise<void> {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new UserError('Jumlah pembayaran harus bilangan bulat lebih dari 0');
  }
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ amount: number; paid_amount: number }>(
      'SELECT amount, paid_amount FROM expenses WHERE id = ?',
      [id],
    );
    if (!row) {
      throw new UserError('Biaya tidak ditemukan');
    }
    const owed = row.amount - row.paid_amount;
    if (owed <= 0) {
      throw new UserError('Sudah lunas');
    }
    if (amount > owed) {
      throw new UserError('Melebihi sisa tagihan');
    }
    await db.runAsync('UPDATE expenses SET paid_amount = paid_amount + ? WHERE id = ?', [amount, id]);
  });
}

function dateFilter(f: ExpenseFilter): { where: string[]; params: (string | number)[] } {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (f.from !== undefined) {
    where.push('SUBSTR(spent_at, 1, 10) >= ?');
    params.push(f.from);
  }
  if (f.to !== undefined) {
    where.push('SUBSTR(spent_at, 1, 10) <= ?');
    params.push(f.to);
  }
  return { where, params };
}

/** Expenses, newest first. */
export async function listExpenses(db: Db, f: ExpenseFilter = {}): Promise<ExpenseRow[]> {
  const { where, params } = dateFilter(f);
  if (f.category !== undefined) {
    where.push('category = ?');
    params.push(f.category);
  }
  const rows = await db.getAllAsync<{
    id: number;
    spent_at: string;
    category: string;
    amount: number;
    paid_amount: number;
    note: string | null;
  }>(
    `SELECT id, spent_at, category, amount, paid_amount, note FROM expenses
      ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY spent_at DESC, id DESC`,
    params,
  );
  return rows.map((r) => ({
    id: r.id,
    spentAt: r.spent_at,
    category: r.category,
    amount: r.amount,
    paidAmount: r.paid_amount,
    outstanding: Math.max(0, r.amount - r.paid_amount),
    note: r.note,
  }));
}

/** Totals of expense amount (not paid amount) per category, largest first. */
export async function expenseTotalsByCategory(
  db: Db,
  f: { from: string; to: string },
): Promise<{ category: string; amount: number }[]> {
  const { where, params } = dateFilter(f);
  return db.getAllAsync<{ category: string; amount: number }>(
    `SELECT category, SUM(amount) AS amount FROM expenses
      WHERE ${where.join(' AND ')}
      GROUP BY category
      ORDER BY amount DESC, category`,
    params,
  );
}

export async function expenseTotal(db: Db, f: { from: string; to: string }): Promise<number> {
  const { where, params } = dateFilter(f);
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS n FROM expenses WHERE ${where.join(' AND ')}`,
    params,
  );
  return row?.n ?? 0;
}
