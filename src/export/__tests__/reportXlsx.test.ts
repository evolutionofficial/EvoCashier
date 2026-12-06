import * as XLSX from 'xlsx';

import type { CashFlow } from '../../domain/reports';
import type { ProfitLossReport } from '../../repo/reportRepo';
import { profitLossDocument, inventoryDocument } from '../reportDocument';
import { buildReportWorkbookBase64, sheetNameFor } from '../reportXlsx';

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

function profitLossWorkbook(title?: string) {
  const doc = profitLossDocument({
    businessName: 'Usaha Saya',
    from: '2026-12-04',
    to: '2026-12-06',
    report,
    cash,
    payments: [
      { method: 'cash', amount: 15000 },
      { method: 'qris', amount: 10000 },
      { method: 'transfer', amount: 20000 },
    ],
    top: [{ productId: 1, name: 'Roti', qty: 9, revenue: 45000 }],
    expensesByCategory: [{ category: 'Sewa', amount: 100000 }],
  });
  const base64 = buildReportWorkbookBase64(title ? { ...doc, title } : doc);
  const wb = XLSX.read(base64, { type: 'base64' });
  return wb;
}

function rowsOf(wb: XLSX.WorkBook, sheetName: string): unknown[][] {
  return XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1 }) as unknown[][];
}

describe('buildReportWorkbookBase64', () => {
  it('writes one sheet named after the title', () => {
    const wb = profitLossWorkbook();
    expect(wb.SheetNames).toEqual(['Laporan Laba Rugi']);
    expect(wb.SheetNames[0].length).toBeLessThanOrEqual(31);
  });

  it('stores money as numbers, including the signed net profit', () => {
    const rows = rowsOf(profitLossWorkbook(), 'Laporan Laba Rugi');
    const profit = rows.find((r) => r[0] === 'Laba bersih');
    expect(profit?.[1]).toBe(-375350);
    const sales = rows.find((r) => r[0] === 'Penjualan bersih');
    expect(typeof sales?.[1]).toBe('number');
    expect(sales?.[1]).toBe(45000);
  });

  it('writes the three payment method rows', () => {
    const rows = rowsOf(profitLossWorkbook(), 'Laporan Laba Rugi');
    const methods = rows.filter((r) => r[0] === 'Tunai' || r[0] === 'QRIS' || r[0] === 'Transfer');
    expect(methods).toEqual([
      ['Tunai', 15000],
      ['QRIS', 10000],
      ['Transfer', 20000],
    ]);
  });

  it('writes the inventory total as a number', () => {
    const doc = inventoryDocument({
      businessName: 'Usaha Saya',
      asOf: '2026-12-06',
      report: {
        rows: [
          { name: 'Tepung', baseUnit: 'g', stockQty: 400, avgCost: 20, value: 8000 },
          { name: 'Gula', baseUnit: 'g', stockQty: 970, avgCost: 15, value: 14550 },
        ],
        totalValue: 22550,
      },
    });
    const wb = XLSX.read(buildReportWorkbookBase64(doc), { type: 'base64' });
    const rows = rowsOf(wb, 'Nilai Persediaan');
    expect(rows.find((r) => r[0] === 'Total')?.[3]).toBe(22550);
  });

  it('cuts the sheet name to 31 characters and drops reserved characters', () => {
    const name = sheetNameFor('Laporan [Laba] Rugi: Sangat Panjang / Sekali Judulnya?');
    expect(name.length).toBeLessThanOrEqual(31);
    expect(name).not.toMatch(/[[\]:*?/\\]/);
    const wb = profitLossWorkbook('Laporan [Laba] Rugi: Sangat Panjang / Sekali Judulnya?');
    expect(wb.SheetNames).toEqual([name]);
  });
});
