import type { CashFlow } from '../../domain/reports';
import type { DailyReport, InventoryReport, PaymentTotal, ProfitLossReport, TopProductRow } from '../../repo/reportRepo';
import { dailyDocument, exportFileName, inventoryDocument, profitLossDocument, type ReportDocument } from '../reportDocument';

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
const payments: PaymentTotal[] = [
  { method: 'cash', amount: 15000 },
  { method: 'qris', amount: 10000 },
  { method: 'transfer', amount: 20000 },
];
const top: TopProductRow[] = [{ productId: 1, name: 'Roti', qty: 9, revenue: 45000 }];
const expensesByCategory = [
  { category: 'Listrik dan air', amount: 300000 },
  { category: 'Sewa', amount: 100000 },
];

function profitLoss(from: string, to: string, businessName = 'Usaha Saya'): ReportDocument {
  return profitLossDocument({
    businessName,
    from,
    to,
    report,
    cash,
    payments,
    top,
    expensesByCategory,
    generatedAt: '2026-12-06T22:05:00',
  });
}

describe('profitLossDocument', () => {
  it('lists the seven profit and loss lines with the exact values', () => {
    const doc = profitLoss('2026-12-04', '2026-12-06');
    const section = doc.sections.find((s) => s.heading === 'Laba rugi');
    expect(section?.lines).toEqual([
      { label: 'Penjualan bersih', value: 45000, money: true },
      { label: 'HPP (pengurang)', value: 19350, money: true },
      { label: 'Laba kotor', value: 25650, money: true },
      { label: 'Bahan terbuang', value: 600, money: true },
      { label: 'Selisih opname', value: -400, money: true },
      { label: 'Biaya operasional', value: 400000, money: true },
      { label: 'Laba bersih', value: -375350, money: true, bold: true },
    ]);
    expect(doc.title).toBe('Laporan Laba Rugi');
  });

  it('writes the period label for a range and for a single day', () => {
    expect(profitLoss('2026-12-04', '2026-12-06').periodLabel).toBe('4 Des 2026 sampai 6 Des 2026');
    expect(profitLoss('2026-12-06', '2026-12-06').periodLabel).toBe('6 Des 2026');
  });
});

describe('exportFileName', () => {
  it('builds the name from title and dates', () => {
    expect(exportFileName(profitLoss('2026-12-04', '2026-12-06'), 'xlsx')).toBe(
      'Laporan Laba Rugi 2026-12-04 sd 2026-12-06.xlsx',
    );
  });

  it('drops path and reserved characters from the title', () => {
    const doc = { ...profitLoss('2026-12-04', '2026-12-06'), title: 'Laporan / \\ : * ? " < > | Laba' };
    const name = exportFileName(doc, 'pdf');
    expect(name).not.toMatch(/[\\/:*?"<>|]/);
    expect(name.endsWith('.pdf')).toBe(true);
  });
});

describe('dailyDocument', () => {
  const daily: DailyReport = {
    date: '2026-12-06',
    profit: { ...report, netSales: 20000, grossProfit: 11400, salesCount: 1 },
    sales: [
      { id: 3, number: '261206-001', soldAt: '2026-12-06T14:00:00', total: 20000, status: 'paid', customerName: null, methods: ['transfer'] },
      { id: 4, number: '261206-002', soldAt: '2026-12-06T15:00:00', total: 5000, status: 'void', customerName: null, methods: ['cash'] },
    ],
    payments: [{ method: 'transfer', amount: 20000 }],
    top: [],
    shifts: [],
  };

  it('counts voids and writes statuses in words', () => {
    const doc = dailyDocument({ businessName: 'Usaha Saya', date: '2026-12-06', daily, generatedAt: '2026-12-06T22:05:00' });
    expect(doc.title).toBe('Laporan Harian');
    expect(doc.sections.find((s) => s.heading === 'Ringkasan')?.lines).toEqual([
      { label: 'Penjualan bersih', value: 20000, money: true },
      { label: 'Laba kotor', value: 11400, money: true },
      { label: 'Jumlah transaksi', value: 1 },
      { label: 'Jumlah batal', value: 1 },
    ]);
    const list = doc.sections.find((s) => s.heading === 'Daftar transaksi')?.table;
    expect(list?.rows.map((r) => r[3])).toEqual(['Lunas', 'Batal']);
  });
});

describe('inventoryDocument', () => {
  it('puts the total value in the totals row', () => {
    const inv: InventoryReport = {
      rows: [
        { name: 'Tepung', baseUnit: 'g', stockQty: 400, avgCost: 20, value: 8000 },
        { name: 'Gula', baseUnit: 'g', stockQty: 970, avgCost: 15, value: 14550 },
      ],
      totalValue: 22550,
    };
    const doc = inventoryDocument({ businessName: 'Usaha Saya', asOf: '2026-12-06', report: inv });
    expect(doc.sections[0].table?.totalsRow?.[3]).toBe(22550);
  });
});
