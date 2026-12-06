import { roundRp } from '../money';
import { saleMovements, voidMovements, movementValue } from '../stock';

describe('roundRp', () => {
  it('rounds half away from zero symmetrically', () => {
    expect(roundRp(0.5)).toBe(1);
    expect(roundRp(-0.5)).toBe(-1);
    expect(roundRp(2.4)).toBe(2);
    expect(roundRp(-2.4)).toBe(-2);
  });

  it('never returns negative zero', () => {
    expect(Object.is(roundRp(-0.4), 0)).toBe(true);
    expect(Object.is(roundRp(0), 0)).toBe(true);
  });

  it('keeps a sale and its void exactly opposite in value', () => {
    const sale = saleMovements({ 1: 0.5 }, { 1: 1 }, 10);
    const voided = voidMovements(sale, 10);
    expect(movementValue(sale[0]) + movementValue(voided[0])).toBe(0);
  });
});
