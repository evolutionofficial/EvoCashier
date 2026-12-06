/** Round to whole Rupiah, half away from zero, so x and -x always round symmetrically. Never returns -0. */
export function roundRp(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value)) || 0;
}
