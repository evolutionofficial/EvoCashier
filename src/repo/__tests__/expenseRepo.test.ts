import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { cashFlow, profitLoss } from '../../domain/reports';
import { UserError } from '../errors';
import {
  createExpense,
  deleteExpense,
  expenseTotal,
  expenseTotalsByCategory,
  listExpenses,
  payExpense,
  updateExpense,
} from '../expenseRepo';

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
});

const base = { spentAt: '2026-12-06T09:00:00', category: 'Listrik dan air', amount: 300000, paidAmount: 300000 };

describe('expense payments', () => {
  it('computes outstanding and pays off the rest, then refuses more', async () => {
    const lunas = await createExpense(db, base);
    const sewa = await createExpense(db, {
      spentAt: '2026-12-01T08:00:00',
      category: 'Sewa',
      amount: 1000000,
      paidAmount: 400000,
    });
    const rows = await listExpenses(db);
    expect(rows.find((r) => r.id === lunas)?.outstanding).toBe(0);
    expect(rows.find((r) => r.id === sewa)?.outstanding).toBe(600000);

    await payExpense(db, sewa, 600000);
    expect((await listExpenses(db)).find((r) => r.id === sewa)?.outstanding).toBe(0);
    await expect(payExpense(db, sewa, 1)).rejects.toBeInstanceOf(UserError);
    await expect(payExpense(db, sewa, 1)).rejects.toThrow('Sudah lunas');
  });

  it('refuses a payment above the remaining amount', async () => {
    const id = await createExpense(db, { ...base, paidAmount: 0 });
    await expect(payExpense(db, id, 300001)).rejects.toThrow('Melebihi sisa tagihan');
    await expect(payExpense(db, id, 0)).rejects.toBeInstanceOf(UserError);
  });
});

describe('expense validation', () => {
  it('rejects zero amount, paid above amount, negative paid, and a blank category', async () => {
    await expect(createExpense(db, { ...base, amount: 0 })).rejects.toBeInstanceOf(UserError);
    await expect(createExpense(db, { ...base, paidAmount: 300001 })).rejects.toBeInstanceOf(UserError);
    await expect(createExpense(db, { ...base, paidAmount: -1 })).rejects.toBeInstanceOf(UserError);
    await expect(createExpense(db, { ...base, category: '   ' })).rejects.toBeInstanceOf(UserError);
  });

  it('accepts a free-text category', async () => {
    await createExpense(db, { ...base, category: 'Perbaikan oven' });
    expect((await listExpenses(db))[0].category).toBe('Perbaikan oven');
  });
});

describe('listing and totals', () => {
  it('lists by the date part of spent_at, inclusive on both ends', async () => {
    await createExpense(db, { ...base, spentAt: '2026-12-31T23:59:00', note: 'akhir' });
    await createExpense(db, { ...base, spentAt: '2026-12-01T00:00:00', note: 'awal' });
    await createExpense(db, { ...base, spentAt: '2026-11-30T23:59:59', note: 'sebelum' });
    await createExpense(db, { ...base, spentAt: '2027-01-01T00:00:00', note: 'sesudah' });

    const rows = await listExpenses(db, { from: '2026-12-01', to: '2026-12-31' });
    expect(rows.map((r) => r.note)).toEqual(['akhir', 'awal']);
  });

  it('totals per category largest first and the overall total', async () => {
    const range = { from: '2026-12-01', to: '2026-12-31' };
    await createExpense(db, { ...base, amount: 300000, paidAmount: 0 });
    await createExpense(db, { ...base, category: 'Gaji', amount: 2000000, paidAmount: 2000000 });
    await createExpense(db, { ...base, amount: 100000, paidAmount: 100000 });

    expect(await expenseTotalsByCategory(db, range)).toEqual([
      { category: 'Gaji', amount: 2000000 },
      { category: 'Listrik dan air', amount: 400000 },
    ]);
    expect(await expenseTotal(db, range)).toBe(2400000);
  });

  it('deletes a row and updates it with the same validation as create', async () => {
    const id = await createExpense(db, base);
    await updateExpense(db, id, { ...base, amount: 350000, paidAmount: 350000, note: 'revisi' });
    expect(await listExpenses(db)).toEqual([
      expect.objectContaining({ id, amount: 350000, paidAmount: 350000, outstanding: 0, note: 'revisi' }),
    ]);
    await expect(updateExpense(db, id, { ...base, amount: 0 })).rejects.toBeInstanceOf(UserError);

    await deleteExpense(db, id);
    expect(await listExpenses(db)).toEqual([]);
  });

  it('feeds profitLoss and cashFlow with operatingExpenses from amount and expensesPaid from paidAmount', async () => {
    await createExpense(db, { ...base, amount: 1000000, paidAmount: 400000 });
    await createExpense(db, { ...base, category: 'Gaji', amount: 500000, paidAmount: 500000 });
    const rows = await listExpenses(db);

    const pl = profitLoss({
      sales: [],
      movements: [],
      expenses: rows.map((r) => ({ amount: r.amount })),
    });
    expect(pl.operatingExpenses).toBe(1500000);
    expect(pl.netProfit).toBe(-1500000);

    const cf = cashFlow({ payments: [], expensesPaid: rows.map((r) => r.paidAmount) });
    expect(cf.cashOut).toBe(900000);
  });
});
