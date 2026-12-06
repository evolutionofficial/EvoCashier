// Profit and loss (accrual) and cash flow (cash basis). Pure functions only.
// Rules follow docs/SPEC.md "Laba rugi" and "Arus kas".

import { movementValue, type StockMovement } from './stock';

export interface ProfitLossInput {
  /** Non-void sales only; the caller is responsible for excluding voids. */
  sales: { total: number; hppTotal: number }[];
  movements: StockMovement[];
  expenses: { amount: number }[];
}

export interface ProfitLoss {
  netSales: number;
  cogs: number;
  grossProfit: number;
  wasteLoss: number;
  opnameNet: number;
  operatingExpenses: number;
  netProfit: number;
}

export function profitLoss(p: ProfitLossInput): ProfitLoss {
  const netSales = p.sales.reduce((sum, s) => sum + s.total, 0);
  const cogs = p.sales.reduce((sum, s) => sum + s.hppTotal, 0);
  const grossProfit = netSales - cogs;

  let wasteLoss = 0;
  let opnameNet = 0;
  for (const m of p.movements) {
    if (m.type === 'waste') {
      wasteLoss += Math.abs(movementValue(m));
    } else if (m.type === 'opname') {
      opnameNet += movementValue(m);
    }
  }

  const operatingExpenses = p.expenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = grossProfit - wasteLoss + opnameNet - operatingExpenses;

  return { netSales, cogs, grossProfit, wasteLoss, opnameNet, operatingExpenses, netProfit };
}

export interface CashFlow {
  cashIn: number;
  cashOut: number;
  net: number;
}

export function cashFlow(p: {
  payments: { kind: 'sale' | 'purchase'; amount: number }[];
  expensesPaid: number[];
}): CashFlow {
  const cashIn = p.payments
    .filter((x) => x.kind === 'sale')
    .reduce((sum, x) => sum + x.amount, 0);
  const purchasesPaid = p.payments
    .filter((x) => x.kind === 'purchase')
    .reduce((sum, x) => sum + x.amount, 0);
  const expensesPaid = p.expensesPaid.reduce((sum, a) => sum + a, 0);
  const cashOut = purchasesPaid + expensesPaid;
  return { cashIn, cashOut, net: cashIn - cashOut };
}
