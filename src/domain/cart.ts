// Sale totals and cart reducers for the cashier. Pure functions only: no react,
// expo, or database imports. Rules follow docs/SPEC.md "Penjualan" and K7.

import { roundRp } from './money';

export type Discount = { type: 'amount' | 'percent'; value: number };

export interface CartLine {
  productId: number;
  name: string;
  unitPrice: number;
  qty: number;
  note?: string;
}

export interface SaleTotals {
  subtotal: number;
  discountAmount: number;
  extraFee: number;
  total: number;
}

/** Throws when a discount value is out of range. */
export function checkDiscount(d: Discount): void {
  if (d.type === 'percent') {
    if (!(d.value >= 0 && d.value <= 100)) {
      throw new Error('Diskon persen harus antara 0 dan 100');
    }
    return;
  }
  if (!(d.value >= 0)) {
    throw new Error('Diskon tidak boleh negatif');
  }
}

/**
 * Subtotal, discount, extra fee and total of a sale. An amount discount is capped at the
 * subtotal; a percent discount is rounded to whole Rupiah.
 */
export function calcSaleTotals(p: {
  lines: { qty: number; unitPrice: number }[];
  discount?: Discount;
  extraFee?: number;
}): SaleTotals {
  const subtotal = p.lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);

  let discountAmount = 0;
  if (p.discount) {
    checkDiscount(p.discount);
    discountAmount =
      p.discount.type === 'percent'
        ? roundRp((subtotal * p.discount.value) / 100)
        : Math.min(p.discount.value, subtotal);
  }

  const extraFee = p.extraFee ?? 0;
  if (!Number.isInteger(extraFee) || extraFee < 0) {
    throw new Error('Biaya tambahan harus bilangan bulat dan tidak negatif');
  }

  return {
    subtotal,
    discountAmount,
    extraFee,
    total: subtotal - discountAmount + extraFee,
  };
}

/** Empty and undefined notes are the same; surrounding spaces are dropped. */
function normalizeNote(note: string | undefined): string | undefined {
  const trimmed = note?.trim() ?? '';
  return trimmed === '' ? undefined : trimmed;
}

function assertIndex(lines: readonly CartLine[], index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= lines.length) {
    throw new Error('Indeks baris keranjang tidak valid');
  }
}

function withNote(line: CartLine, note: string | undefined): CartLine {
  const copy: CartLine = {
    productId: line.productId,
    name: line.name,
    unitPrice: line.unitPrice,
    qty: line.qty,
  };
  if (note !== undefined) {
    copy.note = note;
  }
  return copy;
}

/** Adds a product. A line with the same product and note gets its qty increased. */
export function addLine(
  lines: readonly CartLine[],
  product: { productId: number; name: string; unitPrice: number },
  qty = 1,
  note?: string,
): CartLine[] {
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new Error('Jumlah harus bilangan bulat lebih dari 0');
  }
  const n = normalizeNote(note);
  const idx = lines.findIndex(
    (l) => l.productId === product.productId && normalizeNote(l.note) === n,
  );
  if (idx >= 0) {
    return lines.map((l, i) => (i === idx ? { ...l, qty: l.qty + qty } : l));
  }
  return [...lines, withNote({ ...product, qty }, n)];
}

/** Sets the quantity of one line. A quantity of 0 or less removes the line. */
export function setLineQty(lines: readonly CartLine[], index: number, qty: number): CartLine[] {
  assertIndex(lines, index);
  if (!Number.isInteger(qty)) {
    throw new Error('Jumlah harus bilangan bulat');
  }
  if (qty <= 0) {
    return lines.filter((_l, i) => i !== index);
  }
  return lines.map((l, i) => (i === index ? { ...l, qty } : l));
}

/**
 * Sets the note of one line. If another line now has the same product and note, the two
 * lines are merged into the earlier position and their quantities are added.
 */
export function setLineNote(
  lines: readonly CartLine[],
  index: number,
  note: string | undefined,
): CartLine[] {
  assertIndex(lines, index);
  const n = normalizeNote(note);
  const target = lines[index];
  const updated = withNote(target, n);
  const other = lines.findIndex(
    (l, i) => i !== index && l.productId === target.productId && normalizeNote(l.note) === n,
  );

  const result = lines.map((l, i) => (i === index ? updated : l));
  if (other < 0) {
    return result;
  }
  const keep = Math.min(index, other);
  const drop = Math.max(index, other);
  result[keep] = { ...result[keep], qty: target.qty + lines[other].qty };
  result.splice(drop, 1);
  return result;
}

/** Removes one line. */
export function removeLine(lines: readonly CartLine[], index: number): CartLine[] {
  assertIndex(lines, index);
  return lines.filter((_l, i) => i !== index);
}

const QUICK_CASH_STEPS = [5000, 10000, 20000, 50000, 100000] as const;

/**
 * Quick cash buttons: the total rounded up to each step (5.000 ... 100.000), without
 * duplicates and without the exact total (that is the "uang pas" button). At most four.
 */
export function quickCashAmounts(total: number): number[] {
  const amounts = new Set<number>();
  for (const step of QUICK_CASH_STEPS) {
    const rounded = Math.ceil(total / step) * step;
    if (rounded > total) {
      amounts.add(rounded);
    }
  }
  return [...amounts].sort((a, b) => a - b).slice(0, 4);
}
