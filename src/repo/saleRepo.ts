import type { Db } from '../db/types';
import { calcSaleTotals, type Discount, type SaleTotals } from '../domain/cart';
import { outstanding, saleStatus } from '../domain/debts';
import { roundRp } from '../domain/money';
import type { PaymentMethod } from '../domain/stats';
import {
  saleConsumption,
  saleMovements,
  voidMovements,
  type RecipeForConsumption,
  type StockMovement,
} from '../domain/stock';
import { UserError } from './errors';
import { getProduct, listProducts, type ProductRow } from './productRepo';
import { getSetting } from './settingsRepo';
import { applyMovement } from './stockLedger';

export interface SaleItemInput {
  productId: number;
  qty: number;
  itemNote?: string;
}

export interface SalePaymentInput {
  method: PaymentMethod;
  amount: number;
}

export interface CreateSaleInput {
  soldAt: string;
  customerId?: number | null;
  shiftId?: number | null;
  note?: string;
  items: SaleItemInput[];
  discount?: Discount;
  extraFee?: number;
  payments: SalePaymentInput[];
}

export type SaleStatus = 'paid' | 'partial' | 'credit' | 'void';

export interface CreateSaleResult {
  saleId: number;
  number: string;
  total: number;
  status: 'paid' | 'partial' | 'credit';
}

export interface SaleDetailItem {
  productId: number;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  itemNote: string | null;
}

export interface SaleDetail {
  id: number;
  number: string;
  soldAt: string;
  status: SaleStatus;
  customerName: string | null;
  note: string | null;
  subtotal: number;
  discount: number;
  extraFee: number;
  total: number;
  hppTotal: number;
  items: SaleDetailItem[];
  payments: { method: PaymentMethod; amount: number; paidAt: string }[];
  paidTotal: number;
  outstanding: number;
  businessName: string;
  receiptFooter: string;
}

const METHODS: readonly PaymentMethod[] = ['cash', 'qris', 'transfer'];
const SOLD_AT_RE = /^\d{4}-\d{2}-\d{2}T/;

interface ProductHead {
  id: number;
  name: string;
  price: number;
  active: number;
}

/** Turns "2026-12-06T22:30:00" into the number prefix "261206-". */
function numberPrefix(soldAt: string): string {
  const date = soldAt.slice(0, 10);
  return `${date.slice(2, 4)}${date.slice(5, 7)}${date.slice(8, 10)}-`;
}

/** Validates everything that can be checked without writing. Throws UserError. */
async function validateSale(db: Db, input: CreateSaleInput): Promise<Map<number, ProductHead>> {
  if (!SOLD_AT_RE.test(input.soldAt)) {
    throw new UserError('Waktu transaksi tidak valid');
  }
  if (input.items.length === 0) {
    throw new UserError('Keranjang masih kosong');
  }

  const heads = new Map<number, ProductHead>();
  for (const item of input.items) {
    if (!Number.isInteger(item.qty) || item.qty <= 0) {
      throw new UserError('Jumlah menu harus bilangan bulat lebih dari 0');
    }
    if (!heads.has(item.productId)) {
      const p = await db.getFirstAsync<ProductHead>(
        'SELECT id, name, price, active FROM products WHERE id = ?',
        [item.productId],
      );
      if (!p) {
        throw new UserError('Menu tidak tersedia');
      }
      if (p.active !== 1) {
        throw new UserError(`Menu "${p.name}" tidak tersedia`);
      }
      heads.set(item.productId, p);
    }
  }

  for (const pay of input.payments) {
    if (!METHODS.includes(pay.method)) {
      throw new UserError('Metode bayar tidak dikenal');
    }
    if (!Number.isInteger(pay.amount) || pay.amount <= 0) {
      throw new UserError('Jumlah pembayaran harus bilangan bulat lebih dari 0');
    }
  }

  if (input.shiftId !== undefined && input.shiftId !== null) {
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
  }

  if (input.customerId !== undefined && input.customerId !== null) {
    const customer = await db.getFirstAsync<{ active: number }>(
      'SELECT active FROM customers WHERE id = ?',
      [input.customerId],
    );
    if (!customer || customer.active !== 1) {
      throw new UserError('Pelanggan tidak ditemukan');
    }
  }

  return heads;
}

/**
 * Saves one sale in a single transaction. Prices come from the database, the cost of each
 * portion is snapshotted, and stock is reduced through applyMovement (negative stock is allowed).
 * Any failure throws and leaves no rows behind.
 */
export async function createSale(db: Db, input: CreateSaleInput): Promise<CreateSaleResult> {
  const heads = await validateSale(db, input);
  const customerId = input.customerId ?? null;
  const shiftId = input.shiftId ?? null;

  return db.withTransactionAsync(async () => {
    // Recipes and average costs are read inside the transaction so they match what gets written.
    const recipes: Record<number, RecipeForConsumption> = {};
    const avgCosts: Record<number, number> = {};
    const hppByProduct = new Map<number, number>();
    for (const productId of heads.keys()) {
      const detail = await getProduct(db, productId);
      recipes[productId] = {
        yieldQty: detail.yieldQty,
        items: detail.recipe.map((r) => ({ ingredientId: r.ingredientId, qtyBase: r.qtyBase })),
      };
      for (const r of detail.recipe) {
        avgCosts[r.ingredientId] = r.avgCost;
      }
      hppByProduct.set(productId, detail.hpp);
    }

    const lines = input.items.map((item) => ({
      productId: item.productId,
      qty: item.qty,
      unitPrice: heads.get(item.productId)?.price ?? 0,
      itemNote: item.itemNote?.trim() || null,
    }));

    let totals: SaleTotals;
    try {
      totals = calcSaleTotals({
        lines: lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPrice })),
        discount: input.discount,
        extraFee: input.extraFee ?? 0,
      });
    } catch (e) {
      throw new UserError(e instanceof Error ? e.message : 'Total transaksi tidak valid');
    }

    const hppTotal = roundRp(
      lines.reduce((sum, l) => sum + l.qty * (hppByProduct.get(l.productId) ?? 0), 0),
    );

    const paid = input.payments.reduce((sum, p) => sum + p.amount, 0);
    if (paid > totals.total) {
      throw new UserError('Pembayaran melebihi total');
    }
    const status = saleStatus(totals.total, paid, false);
    if (status === 'void') {
      throw new Error('Status penjualan baru tidak boleh void');
    }
    if (status !== 'paid' && customerId === null) {
      throw new UserError('Pilih pelanggan untuk kasbon');
    }

    const prefix = numberPrefix(input.soldAt);
    const last = await db.getFirstAsync<{ n: number }>(
      `SELECT COALESCE(MAX(CAST(SUBSTR(number, 8) AS INTEGER)), 0) AS n
         FROM sales WHERE SUBSTR(number, 1, 7) = ?`,
      [prefix],
    );
    const number = `${prefix}${String((last?.n ?? 0) + 1).padStart(3, '0')}`;

    const header = await db.runAsync(
      `INSERT INTO sales (number, sold_at, customer_id, shift_id, subtotal, discount, extra_fee,
                          total, hpp_total, status, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        number,
        input.soldAt,
        customerId,
        shiftId,
        totals.subtotal,
        totals.discountAmount,
        totals.extraFee,
        totals.total,
        hppTotal,
        status,
        input.note?.trim() || null,
      ],
    );
    const saleId = header.lastInsertRowId;

    for (const l of lines) {
      await db.runAsync(
        `INSERT INTO sale_items (sale_id, product_id, qty, unit_price, unit_hpp, item_note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          saleId,
          l.productId,
          l.qty,
          l.unitPrice,
          hppByProduct.get(l.productId) ?? 0,
          l.itemNote,
        ],
      );
    }

    for (const pay of input.payments) {
      await db.runAsync(
        `INSERT INTO payments (kind, ref_id, method, amount, paid_at)
         VALUES ('sale', ?, ?, ?, ?)`,
        [saleId, pay.method, pay.amount, input.soldAt],
      );
    }

    const consumption = saleConsumption(
      lines.map((l) => ({ productId: l.productId, qty: l.qty })),
      recipes,
    );
    for (const movement of saleMovements(consumption, avgCosts, saleId)) {
      await applyMovement(db, movement, input.soldAt);
    }

    return { saleId, number, total: totals.total, status };
  });
}

/** Full receipt data for one sale, plus the business name and receipt footer from settings. */
export async function getSaleDetail(db: Db, saleId: number): Promise<SaleDetail> {
  const head = await db.getFirstAsync<{
    id: number;
    number: string;
    sold_at: string;
    status: SaleStatus;
    customer_name: string | null;
    note: string | null;
    subtotal: number;
    discount: number;
    extra_fee: number;
    total: number;
    hpp_total: number;
  }>(
    `SELECT s.id, s.number, s.sold_at, s.status, c.name AS customer_name, s.note,
            s.subtotal, s.discount, s.extra_fee, s.total, s.hpp_total
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
      WHERE s.id = ?`,
    [saleId],
  );
  if (!head) {
    throw new UserError('Transaksi tidak ditemukan');
  }

  const items = await db.getAllAsync<{
    product_id: number;
    name: string;
    qty: number;
    unit_price: number;
    item_note: string | null;
  }>(
    `SELECT si.product_id, p.name, si.qty, si.unit_price, si.item_note
       FROM sale_items si
       JOIN products p ON p.id = si.product_id
      WHERE si.sale_id = ?
      ORDER BY si.id`,
    [saleId],
  );

  const payments = await db.getAllAsync<{ method: PaymentMethod; amount: number; paid_at: string }>(
    `SELECT method, amount, paid_at FROM payments
      WHERE kind = 'sale' AND ref_id = ?
      ORDER BY id`,
    [saleId],
  );
  const paidTotal = payments.reduce((sum, p) => sum + p.amount, 0);

  return {
    id: head.id,
    number: head.number,
    soldAt: head.sold_at,
    status: head.status,
    customerName: head.customer_name,
    note: head.note,
    subtotal: head.subtotal,
    discount: head.discount,
    extraFee: head.extra_fee,
    total: head.total,
    hppTotal: head.hpp_total,
    items: items.map((i) => ({
      productId: i.product_id,
      name: i.name,
      qty: i.qty,
      unitPrice: i.unit_price,
      lineTotal: i.qty * i.unit_price,
      itemNote: i.item_note,
    })),
    payments: payments.map((p) => ({ method: p.method, amount: p.amount, paidAt: p.paid_at })),
    paidTotal,
    outstanding: outstanding(head.total, [paidTotal]),
    businessName: (await getSetting(db, 'business_name')) ?? '',
    receiptFooter: (await getSetting(db, 'receipt_footer')) ?? '',
  };
}

/** Active menu items for the cashier. outOfStock is true when any ingredient is short for one portion. */
export async function listSellableProducts(
  db: Db,
  opts: { search?: string; categoryId?: number } = {},
): Promise<(ProductRow & { outOfStock: boolean })[]> {
  const products = await listProducts(db, {
    search: opts.search,
    categoryId: opts.categoryId,
  });
  const short = await db.getAllAsync<{ product_id: number }>(
    `SELECT DISTINCT ri.product_id
       FROM recipe_items ri
       JOIN products p ON p.id = ri.product_id
       JOIN ingredients i ON i.id = ri.ingredient_id
      WHERE i.stock_qty < ri.qty_base / p.yield_qty`,
  );
  const shortIds = new Set(short.map((r) => r.product_id));
  return products.map((p) => ({ ...p, outOfStock: shortIds.has(p.id) }));
}

export interface SaleListRow {
  id: number;
  number: string;
  soldAt: string;
  total: number;
  status: SaleStatus;
  customerName: string | null;
  methods: string[];
}

/** Sales, newest first. `date` filters on the date part of sold_at; voided sales are included. */
export async function listSales(
  db: Db,
  opts: { date?: string; shiftId?: number; limit?: number } = {},
): Promise<SaleListRow[]> {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (opts.date !== undefined) {
    where.push('SUBSTR(s.sold_at, 1, 10) = ?');
    params.push(opts.date);
  }
  if (opts.shiftId !== undefined) {
    where.push('s.shift_id = ?');
    params.push(opts.shiftId);
  }
  params.push(opts.limit ?? 200);

  const rows = await db.getAllAsync<{
    id: number;
    number: string;
    sold_at: string;
    total: number;
    status: SaleStatus;
    customer_name: string | null;
    methods: string | null;
  }>(
    `SELECT s.id, s.number, s.sold_at, s.total, s.status, c.name AS customer_name,
            (SELECT GROUP_CONCAT(DISTINCT p.method) FROM payments p
              WHERE p.kind = 'sale' AND p.ref_id = s.id) AS methods
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
      ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY s.sold_at DESC, s.id DESC
      LIMIT ?`,
    params,
  );

  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    soldAt: r.sold_at,
    total: r.total,
    status: r.status,
    customerName: r.customer_name,
    methods: r.methods ? r.methods.split(',') : [],
  }));
}

/**
 * Cancels a sale in one transaction: every 'sale' movement is reversed (stock comes back),
 * the status becomes 'void', and the reason is appended to the note. Payments, total and
 * HPP are kept as they were; reports ignore payments of void sales.
 */
export async function voidSale(
  db: Db,
  input: { saleId: number; at: string; reason?: string },
): Promise<void> {
  const reason = input.reason?.trim() ?? '';

  // All checks run inside the transaction so a double tap cannot restore stock twice.
  await db.withTransactionAsync(async () => {
    const head = await db.getFirstAsync<{
      status: SaleStatus;
      note: string | null;
      shift_closed_at: string | null;
      shift_id: number | null;
    }>(
      `SELECT s.status, s.note, s.shift_id, sh.closed_at AS shift_closed_at
         FROM sales s LEFT JOIN shifts sh ON sh.id = s.shift_id
        WHERE s.id = ?`,
      [input.saleId],
    );
    if (!head) {
      throw new UserError('Transaksi tidak ditemukan');
    }
    if (head.status === 'void') {
      throw new UserError('Transaksi sudah dibatalkan');
    }
    if (head.shift_id !== null && head.shift_closed_at !== null) {
      throw new UserError('Kasir transaksi ini sudah ditutup, transaksi tidak bisa dibatalkan');
    }

    const rows = await db.getAllAsync<{ ingredient_id: number; qty_base: number; unit_cost: number }>(
      `SELECT ingredient_id, qty_base, unit_cost FROM stock_movements
        WHERE type = 'sale' AND ref_id = ? ORDER BY id`,
      [input.saleId],
    );
    const originals: StockMovement[] = rows.map((r) => ({
      ingredientId: r.ingredient_id,
      type: 'sale',
      qtyBase: r.qty_base,
      unitCost: r.unit_cost,
      refId: input.saleId,
    }));

    const note = [head.note ?? '', reason === '' ? '' : `Batal: ${reason}`]
      .filter((part) => part !== '')
      .join(' | ');

    for (const movement of voidMovements(originals, input.saleId)) {
      await applyMovement(db, movement, input.at);
    }
    await db.runAsync("UPDATE sales SET status = 'void', note = ? WHERE id = ?", [
      note === '' ? null : note,
      input.saleId,
    ]);
  });
}
