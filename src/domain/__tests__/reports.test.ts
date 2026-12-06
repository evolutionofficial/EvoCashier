import { cashFlow, profitLoss } from '../reports';
import { type StockMovement } from '../stock';

describe('profitLoss', () => {
  it('computes the accrual profit and loss with the spec example', () => {
    const movements: StockMovement[] = [
      { ingredientId: 1, type: 'waste', qtyBase: -150, unitCost: 20, reason: 'tumpah' },
      { ingredientId: 1, type: 'waste', qtyBase: -100, unitCost: 20, reason: 'basi' },
      { ingredientId: 2, type: 'opname', qtyBase: -50, unitCost: 20 },
      { ingredientId: 2, type: 'opname', qtyBase: 20, unitCost: 20 },
      { ingredientId: 3, type: 'sale', qtyBase: -999, unitCost: 1 },
    ];
    const r = profitLoss({
      sales: [
        { total: 100000, hppTotal: 40000 },
        { total: 50000, hppTotal: 20000 },
      ],
      movements,
      expenses: [{ amount: 25000 }, { amount: 5000 }],
    });
    expect(r).toEqual({
      netSales: 150000,
      cogs: 60000,
      grossProfit: 90000,
      wasteLoss: 5000,
      opnameNet: -600,
      operatingExpenses: 30000,
      netProfit: 54400,
    });
  });
});

describe('cashFlow', () => {
  it('sums cash in, cash out and net', () => {
    expect(
      cashFlow({
        payments: [
          { kind: 'sale', amount: 80000 },
          { kind: 'sale', amount: 20000 },
          { kind: 'purchase', amount: 30000 },
        ],
        expensesPaid: [10000, 5000],
      }),
    ).toEqual({ cashIn: 100000, cashOut: 45000, net: 55000 });
  });
});
