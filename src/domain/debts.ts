// Receivables and payables for sales. Pure functions only.

/** Amount still owed. Never negative (overpayment counts as zero). */
export function outstanding(total: number, paidAmounts: number[]): number {
  const paid = paidAmounts.reduce((sum, a) => sum + a, 0);
  return Math.max(0, total - paid);
}

/** Sale status: 'void' if voided, otherwise paid, partial (some paid) or credit (nothing paid). */
export function saleStatus(
  total: number,
  paid: number,
  voided: boolean,
): 'paid' | 'partial' | 'credit' | 'void' {
  if (voided) return 'void';
  if (paid >= total) return 'paid';
  if (paid > 0) return 'partial';
  return 'credit';
}
