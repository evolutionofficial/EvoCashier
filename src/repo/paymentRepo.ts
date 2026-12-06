import type { Db } from '../db/types';
import { outstanding, saleStatus } from '../domain/debts';
import type { PaymentMethod } from '../domain/stats';
import { UserError } from './errors';

export interface RecordPaymentInput {
  kind: 'sale' | 'purchase';
  refId: number;
  method: PaymentMethod;
  amount: number;
  paidAt: string;
}

export interface ReceivableRow {
  saleId: number;
  number: string;
  soldAt: string;
  customerName: string | null;
  total: number;
  paid: number;
  outstanding: number;
}

export interface PayableRow {
  purchaseId: number;
  purchasedAt: string;
  supplierName: string | null;
  total: number;
  paid: number;
  outstanding: number;
}

const METHODS: readonly PaymentMethod[] = ['cash', 'qris', 'transfer'];

/**
 * Records a payment against a sale (kasbon) or a purchase (hutang) in one transaction.
 * The amount is applied to the balance, so it can never exceed what is still owed.
 */
export async function recordPayment(db: Db, input: RecordPaymentInput): Promise<number> {
  if (!METHODS.includes(input.method)) {
    throw new UserError('Metode bayar tidak dikenal');
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new UserError('Jumlah pembayaran harus bilangan bulat lebih dari 0');
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(input.paidAt)) {
    throw new UserError('Waktu pembayaran tidak valid');
  }

  return db.withTransactionAsync(async () => {
    if (input.kind === 'sale') {
      const sale = await db.getFirstAsync<{ total: number; status: string }>(
        'SELECT total, status FROM sales WHERE id = ?',
        [input.refId],
      );
      if (!sale) {
        throw new UserError('Transaksi tidak ditemukan');
      }
      if (sale.status === 'void') {
        throw new UserError('Transaksi sudah dibatalkan');
      }
      const paid = await db.getFirstAsync<{ n: number }>(
        "SELECT COALESCE(SUM(amount), 0) AS n FROM payments WHERE kind = 'sale' AND ref_id = ?",
        [input.refId],
      );
      const paidSum = paid?.n ?? 0;
      const owed = outstanding(sale.total, [paidSum]);
      if (owed === 0) {
        throw new UserError('Sudah lunas');
      }
      if (input.amount > owed) {
        throw new UserError('Melebihi sisa tagihan');
      }

      const res = await db.runAsync(
        `INSERT INTO payments (kind, ref_id, method, amount, paid_at) VALUES ('sale', ?, ?, ?, ?)`,
        [input.refId, input.method, input.amount, input.paidAt],
      );
      const status = saleStatus(sale.total, paidSum + input.amount, false);
      await db.runAsync('UPDATE sales SET status = ? WHERE id = ?', [status, input.refId]);
      return res.lastInsertRowId;
    }

    const purchase = await db.getFirstAsync<{ total: number; paid_amount: number }>(
      'SELECT total, paid_amount FROM purchases WHERE id = ?',
      [input.refId],
    );
    if (!purchase) {
      throw new UserError('Pembelian tidak ditemukan');
    }
    const owed = outstanding(purchase.total, [purchase.paid_amount]);
    if (owed === 0) {
      throw new UserError('Sudah lunas');
    }
    if (input.amount > owed) {
      throw new UserError('Melebihi sisa tagihan');
    }

    const res = await db.runAsync(
      `INSERT INTO payments (kind, ref_id, method, amount, paid_at) VALUES ('purchase', ?, ?, ?, ?)`,
      [input.refId, input.method, input.amount, input.paidAt],
    );
    await db.runAsync('UPDATE purchases SET paid_amount = paid_amount + ? WHERE id = ?', [
      input.amount,
      input.refId,
    ]);
    return res.lastInsertRowId;
  });
}

/** Non-void sales that still have a balance, oldest first. */
export async function listReceivables(db: Db): Promise<ReceivableRow[]> {
  const rows = await db.getAllAsync<{
    id: number;
    number: string;
    sold_at: string;
    customer_name: string | null;
    total: number;
    paid: number;
  }>(
    `SELECT t.id, t.number, t.sold_at, t.customer_name, t.total, t.paid
       FROM (
         SELECT s.id, s.number, s.sold_at, s.total, c.name AS customer_name,
                (SELECT COALESCE(SUM(p.amount), 0) FROM payments p
                  WHERE p.kind = 'sale' AND p.ref_id = s.id) AS paid
           FROM sales s
           LEFT JOIN customers c ON c.id = s.customer_id
          WHERE s.status <> 'void'
       ) t
      WHERE t.total - t.paid > 0
      ORDER BY t.sold_at, t.id`,
  );
  return rows.map((r) => ({
    saleId: r.id,
    number: r.number,
    soldAt: r.sold_at,
    customerName: r.customer_name,
    total: r.total,
    paid: r.paid,
    outstanding: outstanding(r.total, [r.paid]),
  }));
}

/** Purchases that still have a balance owed to suppliers, oldest first. */
export async function listPayables(db: Db): Promise<PayableRow[]> {
  const rows = await db.getAllAsync<{
    id: number;
    purchased_at: string;
    supplier_name: string | null;
    total: number;
    paid_amount: number;
  }>(
    `SELECT p.id, p.purchased_at, s.name AS supplier_name, p.total, p.paid_amount
       FROM purchases p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
      WHERE p.total - p.paid_amount > 0
      ORDER BY p.purchased_at, p.id`,
  );
  return rows.map((r) => ({
    purchaseId: r.id,
    purchasedAt: r.purchased_at,
    supplierName: r.supplier_name,
    total: r.total,
    paid: r.paid_amount,
    outstanding: outstanding(r.total, [r.paid_amount]),
  }));
}

export async function debtTotals(db: Db): Promise<{ receivable: number; payable: number }> {
  const receivables = await listReceivables(db);
  const payables = await listPayables(db);
  return {
    receivable: receivables.reduce((sum, r) => sum + r.outstanding, 0),
    payable: payables.reduce((sum, p) => sum + p.outstanding, 0),
  };
}
