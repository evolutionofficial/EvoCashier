import { barHeight, compactCount, compactRupiah, niceMax, scaleBars, shortLabel, yTicks } from '../layout';

describe('niceMax', () => {
  it('rounds up to 1, 2, 2.5, 5 or 10 times a power of ten', () => {
    expect(niceMax(45000)).toBe(50000);
    expect(niceMax(23000)).toBe(25000);
    expect(niceMax(51000)).toBe(100000);
    expect(niceMax(1800)).toBe(2000);
  });

  it('gives 1 for values that are not positive', () => {
    expect(niceMax(1)).toBe(1);
    expect(niceMax(0)).toBe(1);
    expect(niceMax(-5)).toBe(1);
  });
});

describe('yTicks', () => {
  it('returns count + 1 evenly spaced values from 0 to max', () => {
    expect(yTicks(50000, 4)).toEqual([0, 12500, 25000, 37500, 50000]);
  });
});

describe('scaleBars', () => {
  it('scales heights to value / max and measures y from the top', () => {
    const bars = scaleBars([25000, 0, 20000], { width: 300, height: 100, max: 25000, gap: 0 });
    expect(bars.map((b) => b.h)).toEqual([100, 0, 80]);
    expect(bars.map((b) => b.w)).toEqual([100, 100, 100]);
    expect(bars.map((b) => b.y)).toEqual([0, 100, 20]);
  });

  it('draws negative values with height 0', () => {
    const bars = scaleBars([-5000], { width: 100, height: 100, max: 25000 });
    expect(bars[0].h).toBe(0);
    expect(barHeight(-1, 10, 100)).toBe(0);
  });

  it('leaves the default 4 pixel gap between bars', () => {
    const bars = scaleBars([1, 1], { width: 104, height: 100, max: 1 });
    expect(bars[0].w).toBe(50);
    expect(bars[1].x).toBe(54);
  });

  it('returns no bars for no values', () => {
    expect(scaleBars([], { width: 100, height: 100, max: 1 })).toEqual([]);
  });
});

describe('shortLabel', () => {
  it('turns a date into day/month without leading zeros', () => {
    expect(shortLabel('2026-12-06')).toBe('6/12');
  });
});

describe('compactRupiah', () => {
  it('formats the examples from the card', () => {
    expect(compactRupiah(0)).toBe('0');
    expect(compactRupiah(500)).toBe('500');
    expect(compactRupiah(1500)).toBe('1,5 rb');
    expect(compactRupiah(25000)).toBe('25 rb');
    expect(compactRupiah(1200000)).toBe('1,2 jt');
    expect(compactRupiah(3000000)).toBe('3 jt');
    expect(compactRupiah(-1500)).toBe('-1,5 rb');
    expect(compactRupiah(999)).toBe('999');
  });

  it('does not show 1000 rb', () => {
    expect(compactRupiah(999999)).toBe('1 jt');
  });
});

describe('compactCount', () => {
  it('groups thousands with dots', () => {
    expect(compactCount(12)).toBe('12');
    expect(compactCount(1200)).toBe('1.200');
  });
});
