import { roundRp } from './money';
// Stock valuation, average cost, HPP (cost of goods per portion), margin and
// suggested price. Pure functions only. Rules follow docs/SPEC.md "Aturan hitung".

/** Stock value in whole Rupiah. Negative stock gives a negative value. */
export function stockValue(stockQty: number, avgCost: number): number {
  return roundRp(stockQty * avgCost);
}

export interface PurchaseInput {
  stockQty: number;
  avgCost: number;
  qtyBase: number;
  totalPrice: number;
}

/**
 * Weighted-average cost after buying `qtyBase` for `totalPrice`.
 * If current stock is zero or negative, the old average is ignored.
 */
export function averageCostAfterPurchase(p: PurchaseInput): { stockQty: number; avgCost: number } {
  if (!(p.qtyBase > 0)) {
    throw new Error('qtyBase harus lebih besar dari 0');
  }
  const newStockQty = p.stockQty + p.qtyBase;
  const newAvgCost =
    p.stockQty <= 0
      ? p.totalPrice / p.qtyBase
      : (p.stockQty * p.avgCost + p.totalPrice) / newStockQty;
  return { stockQty: newStockQty, avgCost: newAvgCost };
}

/** Cost of one portion: total ingredient cost divided by the recipe yield. Not rounded. */
export function hppPerPortion(
  items: { qtyBase: number; avgCost: number }[],
  yieldQty: number,
): number {
  if (!(yieldQty > 0)) {
    throw new Error('yieldQty harus lebih besar dari 0');
  }
  const total = items.reduce((sum, item) => sum + item.qtyBase * item.avgCost, 0);
  return total / yieldQty;
}

/** Margin as a fraction, e.g. 0.4 means 40%. Returns 0 when price is not positive. */
export function marginPercent(price: number, hpp: number): number {
  if (price <= 0) return 0;
  return (price - hpp) / price;
}

/**
 * Smallest price, rounded up to a multiple of `roundUpTo`, that gives at least
 * `targetMargin`. The 1e-9 epsilon stops floating-point noise from pushing an
 * exact multiple up by one step.
 */
export function suggestPrice(hpp: number, targetMargin: number, roundUpTo = 100): number {
  if (!(targetMargin >= 0 && targetMargin < 1)) {
    throw new Error('targetMargin harus >= 0 dan < 1');
  }
  if (!(roundUpTo > 0)) {
    throw new Error('roundUpTo harus lebih besar dari 0');
  }
  return Math.ceil(hpp / (1 - targetMargin) / roundUpTo - 1e-9) * roundUpTo;
}
