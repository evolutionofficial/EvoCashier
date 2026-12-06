import type { CashFlow } from '../../domain/reports';
import type { ProfitLossReport } from '../../repo/reportRepo';
import { buildReportHtml } from '../reportHtml';
import { profitLossDocument } from '../reportDocument';

const report: ProfitLossReport = {
  netSales: 45000,
  cogs: 19350,
  grossProfit: 25650,
  wasteLoss: 600,
  opnameNet: -400,
  operatingExpenses: 400000,
  netProfit: -375350,
  salesCount: 3,
};
const cash: CashFlow = { cashIn: 45000, cashOut: 340000, net: -295000 };

function doc(businessName: string) {
  return profitLossDocument({
    businessName,
    from: '2026-12-04',
    to: '2026-12-06',
    report,
    cash,
    payments: [{ method: 'cash', amount: 15000 }],
    top: [],
    expensesByCategory: [],
    generatedAt: '2026-12-06T22:05:00',
  });
}

describe('buildReportHtml', () => {
  it('escapes the business name', () => {
    const html = buildReportHtml(doc('A&B <Toko>'));
    expect(html).toContain('A&amp;B &lt;Toko&gt;');
    expect(html).not.toContain('<Toko>');
  });

  it('formats Rupiah for sales and the signed net profit', () => {
    const html = buildReportHtml(doc('Usaha Saya'));
    expect(html).toContain('Rp45.000');
    expect(html).toContain('-Rp375.350');
  });

  it('is an A4 portrait page', () => {
    expect(buildReportHtml(doc('Usaha Saya'))).toContain('size: A4 portrait');
  });
});
