import {
  addLine,
  calcSaleTotals,
  quickCashAmounts,
  removeLine,
  setLineNote,
  setLineQty,
  type CartLine,
} from '../cart';

describe('calcSaleTotals', () => {
  it('sums 3 x 5000 and 2 x 8000 to 31000', () => {
    const t = calcSaleTotals({
      lines: [
        { qty: 3, unitPrice: 5000 },
        { qty: 2, unitPrice: 8000 },
      ],
    });
    expect(t.subtotal).toBe(31000);
    expect(t.total).toBe(31000);
  });

  it('amount discount 1000 gives 30000, and 99999 is capped at the subtotal', () => {
    const lines = [
      { qty: 3, unitPrice: 5000 },
      { qty: 2, unitPrice: 8000 },
    ];
    const small = calcSaleTotals({ lines, discount: { type: 'amount', value: 1000 } });
    expect(small.discountAmount).toBe(1000);
    expect(small.total).toBe(30000);

    const big = calcSaleTotals({ lines, discount: { type: 'amount', value: 99999 } });
    expect(big.discountAmount).toBe(31000);
    expect(big.total).toBe(0);
  });

  it('percent discount 10 gives 3100 and total 27900; 12,5 percent of 15000 is 1875', () => {
    const lines = [
      { qty: 3, unitPrice: 5000 },
      { qty: 2, unitPrice: 8000 },
    ];
    const ten = calcSaleTotals({ lines, discount: { type: 'percent', value: 10 } });
    expect(ten.discountAmount).toBe(3100);
    expect(ten.total).toBe(27900);

    const half = calcSaleTotals({
      lines: [{ qty: 1, unitPrice: 15000 }],
      discount: { type: 'percent', value: 12.5 },
    });
    expect(half.discountAmount).toBe(1875);
  });

  it('extra fee 2000 adds to the total, with and without an amount discount', () => {
    const lines = [{ qty: 1, unitPrice: 31000 }];
    expect(calcSaleTotals({ lines, extraFee: 2000 }).total).toBe(33000);
    expect(
      calcSaleTotals({ lines, discount: { type: 'amount', value: 1000 }, extraFee: 2000 }).total,
    ).toBe(32000);
  });

  it('rejects percent 101, percent -1, amount -1, extra fee -1 and extra fee 1.5', () => {
    const lines = [{ qty: 1, unitPrice: 10000 }];
    expect(() => calcSaleTotals({ lines, discount: { type: 'percent', value: 101 } })).toThrow(Error);
    expect(() => calcSaleTotals({ lines, discount: { type: 'percent', value: -1 } })).toThrow(Error);
    expect(() => calcSaleTotals({ lines, discount: { type: 'amount', value: -1 } })).toThrow(Error);
    expect(() => calcSaleTotals({ lines, extraFee: -1 })).toThrow(Error);
    expect(() => calcSaleTotals({ lines, extraFee: 1.5 })).toThrow(Error);
  });
});

describe('cart reducers', () => {
  const roti = { productId: 1, name: 'Roti', unitPrice: 5000 };

  it('adding the same product twice gives one line with qty 2', () => {
    const once = addLine([], roti);
    const twice = addLine(once, roti);
    expect(twice).toHaveLength(1);
    expect(twice[0].qty).toBe(2);
  });

  it('adding the same product with a note gives a separate line', () => {
    const lines = addLine(addLine([], roti), roti, 1, 'tanpa gula');
    expect(lines).toHaveLength(2);
    expect(lines[1].note).toBe('tanpa gula');
    expect(lines[1].qty).toBe(1);
  });

  it('an empty note and no note are the same line', () => {
    const lines = addLine(addLine([], roti, 1, ''), roti);
    expect(lines).toHaveLength(1);
    expect(lines[0].qty).toBe(2);
  });

  it('setLineQty with 0 removes the line', () => {
    const lines = addLine([], roti);
    expect(setLineQty(lines, 0, 0)).toHaveLength(0);
  });

  it('setLineNote merges two lines that become identical, adding their quantities', () => {
    let lines = addLine([], roti, 2);
    lines = addLine(lines, roti, 3, 'pedas');
    expect(lines).toHaveLength(2);

    const merged = setLineNote(lines, 1, undefined);
    expect(merged).toHaveLength(1);
    expect(merged[0].qty).toBe(5);
  });

  it('removeLine drops one line and leaves the rest', () => {
    let lines = addLine([], roti);
    lines = addLine(lines, { productId: 2, name: 'Kopi', unitPrice: 8000 });
    const after = removeLine(lines, 0);
    expect(after).toHaveLength(1);
    expect(after[0].productId).toBe(2);
  });

  it('does not change the input arrays or lines', () => {
    const base: CartLine[] = Object.freeze([
      Object.freeze({ productId: 1, name: 'Roti', unitPrice: 5000, qty: 1 }),
      Object.freeze({ productId: 1, name: 'Roti', unitPrice: 5000, qty: 1, note: 'pedas' }),
    ]) as CartLine[];

    expect(() => addLine(base, roti)).not.toThrow();
    expect(() => addLine(base, roti, 1, 'tanpa gula')).not.toThrow();
    expect(() => setLineQty(base, 0, 4)).not.toThrow();
    expect(() => setLineQty(base, 0, 0)).not.toThrow();
    expect(() => setLineNote(base, 1, undefined)).not.toThrow();
    expect(() => removeLine(base, 0)).not.toThrow();

    expect(base).toHaveLength(2);
    expect(base[0].qty).toBe(1);
    expect(base[1].note).toBe('pedas');
  });
});

describe('quickCashAmounts', () => {
  it('rounds 14500 up to the 5.000 steps, without duplicates and without the exact total', () => {
    expect(quickCashAmounts(14500)).toEqual([15000, 20000, 50000, 100000]);
  });

  it('skips the exact total and duplicates', () => {
    expect(quickCashAmounts(15000)).toEqual([20000, 50000, 100000]);
  });
});
