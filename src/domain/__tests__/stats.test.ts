import { dailySeries, hourlyBuckets, paymentBreakdown, percentChange, topProducts } from '../stats';

describe('dailySeries', () => {
  it('fills days without sales with zeros and sums per day', () => {
    const series = dailySeries(
      [
        { soldAt: '2026-12-04T09:00:00', total: 30000, hppTotal: 10000 },
        { soldAt: '2026-12-04T15:30:00', total: 20000, hppTotal: 5000 },
        { soldAt: '2026-12-06T11:00:00', total: 40000, hppTotal: 15000 },
      ],
      '2026-12-04',
      '2026-12-06',
    );
    expect(series).toEqual([
      { date: '2026-12-04', sales: 50000, grossProfit: 35000 },
      { date: '2026-12-05', sales: 0, grossProfit: 0 },
      { date: '2026-12-06', sales: 40000, grossProfit: 25000 },
    ]);
  });

  it('crosses month boundaries', () => {
    const series = dailySeries([], '2026-12-30', '2027-01-01');
    expect(series.map((p) => p.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });

  it('throws when fromDate is after toDate', () => {
    expect(() => dailySeries([], '2026-12-06', '2026-12-04')).toThrow();
  });
});

describe('topProducts', () => {
  const lines = [
    { productId: 1, name: 'Produk A', qty: 2, lineTotal: 20000 },
    { productId: 2, name: 'Produk B', qty: 5, lineTotal: 50000 },
    { productId: 1, name: 'Produk A', qty: 4, lineTotal: 40000 },
  ];

  it('merges lines per product and returns only the top one when limit is 1', () => {
    const top = topProducts(lines, 1);
    expect(top).toEqual([{ productId: 1, name: 'Produk A', qty: 6, revenue: 60000 }]);
  });

  it('returns A then B when limit is 2', () => {
    const top = topProducts(lines, 2);
    expect(top.map((t) => [t.name, t.qty])).toEqual([
      ['Produk A', 6],
      ['Produk B', 5],
    ]);
  });
});

describe('percentChange', () => {
  it('returns the fractional change', () => {
    expect(percentChange(150, 100)).toBe(0.5);
  });

  it('returns null when previous is zero', () => {
    expect(percentChange(10, 0)).toBeNull();
  });
});

describe('paymentBreakdown', () => {
  it('returns cash, qris, transfer in fixed order with zeros for missing methods', () => {
    expect(paymentBreakdown([{ method: 'qris', amount: 5000 }])).toEqual([
      { method: 'cash', amount: 0 },
      { method: 'qris', amount: 5000 },
      { method: 'transfer', amount: 0 },
    ]);
  });
});

describe('hourlyBuckets', () => {
  it('always returns 24 hours and counts sales per hour', () => {
    const buckets = hourlyBuckets([
      { soldAt: '2026-12-06T09:05:00', total: 15000 },
      { soldAt: '2026-12-06T09:40:00', total: 10000 },
      { soldAt: '2026-12-06T14:00:00', total: 20000 },
    ]);
    expect(buckets).toHaveLength(24);
    expect(buckets.map((b) => b.hour)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(buckets[9]).toEqual({ hour: 9, count: 2, total: 25000 });
    expect(buckets[14]).toEqual({ hour: 14, count: 1, total: 20000 });
    const others = buckets.filter((b) => b.hour !== 9 && b.hour !== 14);
    expect(others).toHaveLength(22);
    for (const b of others) {
      expect(b.count).toBe(0);
      expect(b.total).toBe(0);
    }
  });

  it('returns 24 zero buckets when there are no sales', () => {
    const buckets = hourlyBuckets([]);
    expect(buckets).toHaveLength(24);
    expect(buckets.every((b) => b.count === 0 && b.total === 0)).toBe(true);
  });

  it('rejects a malformed timestamp', () => {
    expect(() => hourlyBuckets([{ soldAt: '2026-12-06', total: 1 }])).toThrow();
  });
});
