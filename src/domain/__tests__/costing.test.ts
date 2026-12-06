import {
  averageCostAfterPurchase,
  hppPerPortion,
  marginPercent,
  stockValue,
  suggestPrice,
} from '../costing';

describe('stockValue', () => {
  it('values stock in whole Rupiah', () => {
    expect(stockValue(500, 20)).toBe(10000);
    expect(stockValue(333, 1.5)).toBe(500);
  });
});

describe('averageCostAfterPurchase', () => {
  it('sets the average cost from the first purchase (flour 1 kg for Rp20.000)', () => {
    const r = averageCostAfterPurchase({ stockQty: 0, avgCost: 0, qtyBase: 1000, totalPrice: 20000 });
    expect(r.avgCost).toBe(20);
    expect(r.stockQty).toBe(1000);
    expect(stockValue(500, r.avgCost)).toBe(10000);
  });

  it('computes a weighted average across two purchases', () => {
    const r = averageCostAfterPurchase({ stockQty: 500, avgCost: 20, qtyBase: 1000, totalPrice: 24000 });
    expect(r.stockQty).toBe(1500);
    expect(r.avgCost).toBeCloseTo(22.6667, 4);
  });

  it('ignores the old value when stock is negative', () => {
    const r = averageCostAfterPurchase({ stockQty: -100, avgCost: 20, qtyBase: 1000, totalPrice: 30000 });
    expect(r.avgCost).toBe(30);
  });

  it('throws when qtyBase is not positive', () => {
    expect(() =>
      averageCostAfterPurchase({ stockQty: 0, avgCost: 0, qtyBase: 0, totalPrice: 1000 }),
    ).toThrow();
  });
});

describe('hppPerPortion', () => {
  it('divides total ingredient cost by yield (roti: 10 porsi)', () => {
    const hpp = hppPerPortion(
      [
        { qtyBase: 500, avgCost: 20 },
        { qtyBase: 5, avgCost: 2000 },
        { qtyBase: 100, avgCost: 15 },
      ],
      10,
    );
    expect(hpp).toBe(2150);
  });

  it('returns 0 for an empty ingredient list', () => {
    expect(hppPerPortion([], 4)).toBe(0);
  });

  it('throws when yieldQty is not positive', () => {
    expect(() => hppPerPortion([{ qtyBase: 1, avgCost: 1 }], 0)).toThrow();
  });
});

describe('marginPercent', () => {
  it('returns the margin as a fraction', () => {
    expect(marginPercent(5000, 2150)).toBeCloseTo(0.57, 10);
  });

  it('returns 0 when price is not positive', () => {
    expect(marginPercent(0, 100)).toBe(0);
  });
});

describe('suggestPrice', () => {
  it('rounds an exact multiple without bumping it up', () => {
    expect(suggestPrice(6000, 0.4)).toBe(10000);
  });

  it('rounds up to the next 100 (3583,33 becomes 3600)', () => {
    expect(suggestPrice(2150, 0.4)).toBe(3600);
  });

  it('throws when targetMargin is 1 or more', () => {
    expect(() => suggestPrice(1000, 1)).toThrow();
  });

  it('throws when targetMargin is negative', () => {
    expect(() => suggestPrice(1000, -0.1)).toThrow();
  });
});
