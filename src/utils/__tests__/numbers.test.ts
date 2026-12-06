import { formatQty, formatUnitCost, parseMoney, parseQty } from '../numbers';

describe('parseQty', () => {
  it('accepts comma and dot as decimal separator', () => {
    expect(parseQty('1,5')).toBe(1.5);
    expect(parseQty('1.5')).toBe(1.5);
    expect(parseQty('0.500')).toBe(0.5);
    expect(parseQty('1.500')).toBe(1500);
    expect(parseQty('12.000')).toBe(12000);
    expect(parseQty('1.250,5')).toBe(1250.5);
    expect(parseQty('1.50')).toBe(1.5);
  });

  it('returns null for empty, non-numeric, and negative input', () => {
    expect(parseQty('')).toBeNull();
    expect(parseQty('   ')).toBeNull();
    expect(parseQty('abc')).toBeNull();
    expect(parseQty('-2')).toBeNull();
  });
});

describe('parseMoney', () => {
  it('removes dot thousands separators', () => {
    expect(parseMoney('20.000')).toBe(20000);
  });

  it('returns null for empty input', () => {
    expect(parseMoney('')).toBeNull();
  });
});

describe('formatQty', () => {
  it('groups thousands with dots and uses a decimal comma', () => {
    expect(formatQty(1500)).toBe('1.500');
    expect(formatQty(1.5)).toBe('1,5');
    expect(formatQty(0.333333)).toBe('0,333');
  });

  it('keeps a leading minus for negative quantities', () => {
    expect(formatQty(-500)).toBe('-500');
    expect(formatQty(0)).toBe('0');
  });
});

describe('formatUnitCost', () => {
  it('shows whole Rupiah without decimals', () => {
    expect(formatUnitCost(20)).toBe('Rp20');
  });

  it('shows two decimals for fractional costs', () => {
    expect(formatUnitCost(22.6667)).toBe('Rp22,67');
  });
});
