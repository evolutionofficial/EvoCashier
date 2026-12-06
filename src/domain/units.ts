// Unit conversion. Pure functions only: no react, expo, or database imports.

/** Converts a purchase quantity to the ingredient's base unit (e.g. 1 kg -> 1000 g). */
export function toBase(qty: number, factorToBase: number): number {
  if (!(factorToBase > 0)) {
    throw new Error('factorToBase harus lebih besar dari 0');
  }
  if (!(qty >= 0)) {
    throw new Error('qty tidak boleh negatif');
  }
  return qty * factorToBase;
}
