// Parsing and formatting of quantities and money typed by the user.
// Quantities use a decimal comma or dot; money is whole Rupiah with dot grouping.

/** Inserts "." between groups of three digits. Expects a string of digits only. */
export function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Parses a typed quantity. "," and "." are both decimal separators.
 * Returns null for empty, non-numeric, or negative input.
 */
export function parseQty(input: string): number | null {
  const s = input.trim();
  if (!/^\d*[.,]?\d*$/.test(s) || !/\d/.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Parses a typed Rupiah amount where "." is only a thousands separator. Null when invalid or empty. */
export function parseMoney(input: string): number | null {
  const s = input.trim().replace(/\./g, '');
  if (!/^\d+$/.test(s)) return null;
  return Number(s);
}

/** Quantity with at most 3 decimals, comma as decimal separator, dot as thousands separator. */
export function formatQty(n: number): string {
  const r = Math.round(Math.abs(n) * 1000) / 1000;
  const sign = n < 0 && r !== 0 ? '-' : '';
  const [intPart, fracPart = ''] = r.toFixed(3).split('.');
  const frac = fracPart.replace(/0+$/, '');
  return `${sign}${groupThousands(intPart)}${frac ? `,${frac}` : ''}`;
}

/** Unit cost in Rupiah: whole number when possible, otherwise two decimals, e.g. "Rp20", "Rp22,67". */
export function formatUnitCost(n: number): string {
  const r = Math.round(Math.abs(n) * 100) / 100;
  const sign = n < 0 && r !== 0 ? '-' : '';
  const [intPart, fracPart = ''] = r.toFixed(2).split('.');
  const frac = fracPart.replace(/0+$/, '');
  return `${sign}Rp${groupThousands(intPart)}${frac ? `,${frac}` : ''}`;
}
