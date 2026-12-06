import { addDays, firstOfMonth, isoFromParts, lastOfMonth, partsFromIso, presetRange } from '../dates';

describe('addDays', () => {
  it('moves across month and year boundaries', () => {
    expect(addDays('2026-12-06', -6)).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('month helpers', () => {
  it('returns the first and last day of the month', () => {
    expect(firstOfMonth('2026-12-06')).toBe('2026-12-01');
    expect(lastOfMonth('2026-12-06')).toBe('2026-12-31');
    expect(lastOfMonth('2028-02-10')).toBe('2028-02-29');
  });
});

describe('presetRange', () => {
  it('builds inclusive ranges for the period chips', () => {
    expect(presetRange('today', '2026-12-06')).toEqual({ from: '2026-12-06', to: '2026-12-06' });
    expect(presetRange('week', '2026-12-06')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(presetRange('month', '2026-12-06')).toEqual({ from: '2026-12-01', to: '2026-12-06' });
    expect(presetRange('lastMonth', '2026-12-06')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('lastMonth', '2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});

describe('date parts', () => {
  it('round-trips a date through typed parts', () => {
    expect(partsFromIso('2026-12-06')).toEqual({ day: '6', month: '12', year: '2026' });
    expect(isoFromParts({ day: '6', month: '12', year: '2026' })).toBe('2026-12-06');
    expect(isoFromParts({ day: '1', month: '2', year: '2026' })).toBe('2026-02-01');
  });

  it('rejects dates that do not exist or are incomplete', () => {
    expect(isoFromParts({ day: '31', month: '2', year: '2026' })).toBeNull();
    expect(isoFromParts({ day: '', month: '12', year: '2026' })).toBeNull();
    expect(isoFromParts({ day: '6', month: '13', year: '2026' })).toBeNull();
    expect(isoFromParts({ day: '6', month: '12', year: '26' })).toBeNull();
    expect(isoFromParts({ day: '6', month: '12', year: '0026' })).toBeNull();
  });
});
