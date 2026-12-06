import { toBase } from '../units';

describe('toBase', () => {
  it('converts a purchase quantity to base units', () => {
    expect(toBase(1, 1000)).toBe(1000);
    expect(toBase(2.5, 1000)).toBe(2500);
  });

  it('throws when factorToBase is not positive', () => {
    expect(() => toBase(1, 0)).toThrow();
    expect(() => toBase(1, -1000)).toThrow();
  });

  it('throws when qty is negative', () => {
    expect(() => toBase(-1, 1000)).toThrow();
  });
});
