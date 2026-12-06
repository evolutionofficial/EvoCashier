import { outstanding, saleStatus } from '../debts';

describe('outstanding', () => {
  it('subtracts all payments from the total', () => {
    expect(outstanding(10000, [3000, 2000])).toBe(5000);
  });

  it('never goes below zero on overpayment', () => {
    expect(outstanding(10000, [8000, 5000])).toBe(0);
  });
});

describe('saleStatus', () => {
  it('reports paid, partial, credit and void', () => {
    expect(saleStatus(10000, 10000, false)).toBe('paid');
    expect(saleStatus(10000, 4000, false)).toBe('partial');
    expect(saleStatus(10000, 0, false)).toBe('credit');
    expect(saleStatus(10000, 10000, true)).toBe('void');
  });
});
