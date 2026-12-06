import { formatDateID, formatDateTimeID, formatPercent, formatRupiah, nowIso } from '../format';

describe('formatPercent', () => {
  it('shows one decimal with a comma', () => {
    expect(formatPercent(0.375)).toBe('37,5%');
    expect(formatPercent(0.57)).toBe('57,0%');
    expect(formatPercent(0.2833)).toBe('28,3%');
  });

  it('keeps the sign for negative margins', () => {
    expect(formatPercent(-0.2)).toBe('-20,0%');
    expect(formatPercent(0)).toBe('0,0%');
  });
});

describe('formatRupiah', () => {
  it('formats thousands with dots and no decimals', () => {
    expect(formatRupiah(20000)).toBe('Rp20.000');
    expect(formatRupiah(1234567)).toBe('Rp1.234.567');
    expect(formatRupiah(999)).toBe('Rp999');
  });

  it('formats zero', () => {
    expect(formatRupiah(0)).toBe('Rp0');
  });

  it('formats negatives with a leading minus', () => {
    expect(formatRupiah(-1500)).toBe('-Rp1.500');
  });

  it('rounds fractions with Math.round', () => {
    expect(formatRupiah(2149.6)).toBe('Rp2.150');
    expect(formatRupiah(2.5)).toBe('Rp3');
  });
});

describe('formatDateID', () => {
  it('formats an ISO date in Indonesian short month names', () => {
    expect(formatDateID('2026-12-06')).toBe('6 Des 2026');
    expect(formatDateID('2026-01-15T08:30:00')).toBe('15 Jan 2026');
    expect(formatDateID('2026-05-01T00:00:00')).toBe('1 Mei 2026');
    expect(formatDateID('2026-08-17T00:00:00')).toBe('17 Agu 2026');
  });

  it('throws on malformed input', () => {
    expect(() => formatDateID('06/12/2026')).toThrow();
    expect(() => formatDateID('2026-13-01')).toThrow();
  });
});

describe('nowIso', () => {
  it('returns a local ISO string without timezone suffix', () => {
    expect(nowIso()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  });
});

describe('formatDateTimeID', () => {
  it('formats date and hour:minute, dropping seconds', () => {
    expect(formatDateTimeID('2026-12-06T22:05:09')).toBe('6 Des 2026 22:05');
    expect(formatDateTimeID('2026-12-06T22:30:00')).toBe('6 Des 2026 22:30');
  });

  it('rejects a value without a time part', () => {
    expect(() => formatDateTimeID('2026-12-06')).toThrow();
  });
});
