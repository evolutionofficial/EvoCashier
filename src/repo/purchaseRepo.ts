import type { Db } from '../db/types';
import { averageCostAfterPurchase } from '../domain/costing';
import { outstanding } from '../domain/debts';
import type { PaymentMethod } from '../domain/stats';
import { toBase } from '../domain/units';
import { UserError } from './errors';
import { resolveUnitFactor } from './ingredientRepo';
import { applyMovement } from './stockLedger';

export interface PurchaseItemInput {
  ingredientId: number;
  qty: number;
  unitName: string;
  totalPrice: number;
}

export interface PurchasePaymentInput {
  method: PaymentMethod;
  amount: number;
}

export interface PurchaseInput {
  purchasedAt: string;
  supplierId?: number;
  note?: string;
  items: PurchaseItemInput[];
  payment?: PurchasePaymentInput;
}

export interface PurchaseListRow {
  id: number;
  purchasedAt: string;
  supplierName: string | null;
  total: number;
  paidAmount: number;
  outstanding: number;
  itemCount: number;
}

export interface PurchaseDetail {
  id: number;
  purchasedAt: string;
  supplierName: string | null;
  note: string | null;
  total: number;
  paidAmount: number;
  outstanding: number;
  items: {
    ingredientName: string;
    qty: number;
    unitName: string;
    qtyBase: number;
    totalPrice: number;
  }[];
  payments: { id: number; method: PaymentMethod; amount: number; paidAt: string }[];
}

const METHODS: readonly PaymentMethod[] = ['cash', 'qris', 'transfer'];

async function assertSupplierUsable(db: Db, supplierId: number): Promise<void> {
  const row = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM suppliers WHERE id = ? AND active = 1',
    [supplierId],
  );
  if (!row) {
    throw new UserError('Pemasok tidak ditemukan');
  }
}

/**
 * Saves a purchase note in one transaction. Every line is validated and every
 * unit resolved before the first write, so a bad line leaves no rows behind.
 * Returns the purchase id.
 */
export async function createPurchase(db: Db, input: PurchaseInput): Promise<number> {
  if (input.purchasedAt.trim() === '') {
    throw new UserError('Tanggal pembelian wajib diisi');
  }
  if (input.items.length === 0) {
    throw new UserError('Tambahkan minimal satu item');
  }

  let total = 0;
  for (const item of input.items) {
    if (!Number.isFinite(item.qty) || item.qty <= 0) {
      throw new UserError('Jumlah bahan harus lebih dari 0');
    }
    if (!Number.isInteger(item.totalPrice) || item.totalPrice < 0) {
      throw new UserError('Total harga harus bilangan bulat dan tidak negatif');
    }
    total += item.totalPrice;
  }

  const payment = input.payment;
  if (payment) {
    if (!METHODS.includes(payment.method)) {
      throw new UserError('Metode bayar tidak dikenal');
    }
    if (!Number.isInteger(payment.amount) || payment.amount <= 0) {
      throw new UserError('Jumlah bayar harus lebih dari 0');
    }
    if (payment.amount > total) {
      throw new UserError('Jumlah bayar tidak boleh melebihi total nota');
    }
  }

  // Resolve everything before writing anything.
  const factors: number[] = [];
  for (const item of input.items) {
    factors.push(await resolveUnitFactor(db, item.ingredientId, item.unitName));
  }
  if (input.supplierId !== undefined) {
    await assertSupplierUsable(db, input.supplierId);
  }

  return db.withTransactionAsync(async () => {
    const header = await db.runAsync(
      `INSERT INTO purchases (purchased_at, supplier_id, total, paid_amount, note)
       VALUES (?, ?, ?, ?, ?)`,
      [
        input.purchasedAt,
        input.supplierId ?? null,
        total,
        payment?.amount ?? 0,
        input.note?.trim() || null,
      ],
    );
    const purchaseId = header.lastInsertRowId;

    for (let i = 0; i < input.items.length; i += 1) {
      const item = input.items[i];
      const qtyBase = toBase(item.qty, factors[i]);

      // Read after the previous line has been applied, so repeated ingredients accumulate.
      const current = await db.getFirstAsync<{ stock_qty: number; avg_cost: number }>(
        'SELECT stock_qty, avg_cost FROM ingredients WHERE id = ?',
        [item.ingredientId],
      );
      if (!current) {
        throw new UserError('Bahan tidak ditemukan');
      }
      const after = averageCostAfterPurchase({
        stockQty: current.stock_qty,
        avgCost: current.avg_cost,
        qtyBase,
        totalPrice: item.totalPrice,
      });

      await db.runAsync(
        `INSERT INTO purchase_items (purchase_id, ingredient_id, qty, unit_name, qty_base, total_price)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [purchaseId, item.ingredientId, item.qty, item.unitName.trim(), qtyBase, item.totalPrice],
      );
      await applyMovement(
        db,
        {
          ingredientId: item.ingredientId,
          type: 'purchase',
          qtyBase,
          unitCost: item.totalPrice / qtyBase,
          refId: purchaseId,
        },
        input.purchasedAt,
        { newAvgCost: after.avgCost },
      );
    }

    if (payment) {
      await db.runAsync(
        `INSERT INTO payments (kind, ref_id, method, amount, paid_at)
         VALUES ('purchase', ?, ?, ?, ?)`,
        [purchaseId, payment.method, payment.amount, input.purchasedAt],
      );
    }

    return purchaseId;
  });
}

export async function listPurchases(db: Db, limit = 50): Promise<PurchaseListRow[]> {
  const rows = await db.getAllAsync<{
    id: number;
    purchased_at: string;
    supplier_name: string | null;
    total: number;
    paid_amount: number;
    paid_sum: number;
    item_count: number;
  }>(
    `SELECT p.id,
            p.purchased_at,
            s.name AS supplier_name,
            p.total,
            p.paid_amount,
            (SELECT COALESCE(SUM(pay.amount), 0) FROM payments pay
              WHERE pay.kind = 'purchase' AND pay.ref_id = p.id) AS paid_sum,
            (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
       FROM purchases p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
      ORDER BY p.purchased_at DESC, p.id DESC
      LIMIT ?`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    purchasedAt: r.purchased_at,
    supplierName: r.supplier_name,
    total: r.total,
    paidAmount: r.paid_amount,
    outstanding: outstanding(r.total, [r.paid_sum]),
    itemCount: r.item_count,
  }));
}

export async function getPurchase(db: Db, id: number): Promise<PurchaseDetail> {
  const header = await db.getFirstAsync<{
    id: number;
    purchased_at: string;
    supplier_name: string | null;
    note: string | null;
    total: number;
  }>(
    `SELECT p.id, p.purchased_at, s.name AS supplier_name, p.note, p.total
       FROM purchases p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
      WHERE p.id = ?`,
    [id],
  );
  if (!header) {
    throw new UserError('Pembelian tidak ditemukan');
  }

  const items = await db.getAllAsync<{
    ingredient_name: string;
    qty: number;
    unit_name: string;
    qty_base: number;
    total_price: number;
  }>(
    `SELECT i.name AS ingredient_name, pi.qty, pi.unit_name, pi.qty_base, pi.total_price
       FROM purchase_items pi
       JOIN ingredients i ON i.id = pi.ingredient_id
      WHERE pi.purchase_id = ?
      ORDER BY pi.id`,
    [id],
  );

  const payments = await db.getAllAsync<{ id: number; method: PaymentMethod; amount: number; paid_at: string }>(
    `SELECT id, method, amount, paid_at FROM payments
      WHERE kind = 'purchase' AND ref_id = ?
      ORDER BY id`,
    [id],
  );
  const paid = payments.reduce((sum, p) => sum + p.amount, 0);

  return {
    id: header.id,
    purchasedAt: header.purchased_at,
    supplierName: header.supplier_name,
    note: header.note,
    total: header.total,
    paidAmount: paid,
    outstanding: outstanding(header.total, [paid]),
    items: items.map((i) => ({
      ingredientName: i.ingredient_name,
      qty: i.qty,
      unitName: i.unit_name,
      qtyBase: i.qty_base,
      totalPrice: i.total_price,
    })),
    payments: payments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: p.amount,
      paidAt: p.paid_at,
    })),
  };
}
