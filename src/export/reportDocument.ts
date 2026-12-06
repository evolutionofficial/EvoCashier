// Export document model and builders. Pure: no database, no clock except the optional
// generatedAt default. The HTML and XLSX writers both read this same structure.
import type { CashFlow } from '../domain/reports';
import type { DailyReport, InventoryReport, PaymentTotal, ProfitLossReport, TopProductRow } from '../repo/reportRepo';
import { SALE_STATUS_LABEL, METHOD_LABEL } from '../utils/labels';
import { formatDateID, formatDateTimeID, formatPeriod, nowIso } from '../utils/format';
import { formatQty, formatUnitCost } from '../utils/numbers';

export type Cell = string | number | null;

export interface ReportTable {
  headers: string[];
  rows: Cell[][];
  /** Column indexes whose numbers are Rupiah. */
  moneyColumns?: number[];
  totalsRow?: Cell[];
}

export interface ReportLine {
  label: string;
  value: Cell;
  money?: boolean;
  bold?: boolean;
}

export interface ReportSection {
  heading: string;
  lines?: ReportLine[];
  table?: ReportTable;
}

export interface ReportDocument {
  title: string;
  businessName: string;
  periodLabel: string;
  generatedAt: string;
  /** Dates used in the file name, YYYY-MM-DD. Equal values mean one day. */
  dateRange: { from: string; to: string };
  sections: ReportSection[];
}

export interface ProfitLossDocumentInput {
  businessName: string;
  from: string;
  to: string;
  report: ProfitLossReport;
  cash: CashFlow;
  payments: PaymentTotal[];
  top: TopProductRow[];
  expensesByCategory: { category: string; amount: number }[];
  generatedAt?: string;
}

export function profitLossDocument(input: ProfitLossDocumentInput): ReportDocument {
  const { report: r, cash: c } = input;
  const expenseTotal = input.expensesByCategory.reduce((sum, e) => sum + e.amount, 0);
  return {
    title: 'Laporan Laba Rugi',
    businessName: input.businessName,
    periodLabel: formatPeriod(input.from, input.to),
    generatedAt: formatDateTimeID(input.generatedAt ?? nowIso()),
    dateRange: { from: input.from, to: input.to },
    sections: [
      {
        heading: 'Laba rugi',
        lines: [
          { label: 'Penjualan bersih', value: r.netSales, money: true },
          { label: 'HPP (pengurang)', value: r.cogs, money: true },
          { label: 'Laba kotor', value: r.grossProfit, money: true },
          { label: 'Bahan terbuang', value: r.wasteLoss, money: true },
          { label: 'Selisih opname', value: r.opnameNet, money: true },
          { label: 'Biaya operasional', value: r.operatingExpenses, money: true },
          { label: 'Laba bersih', value: r.netProfit, money: true, bold: true },
        ],
      },
      {
        heading: 'Arus kas',
        lines: [
          { label: 'Kas masuk', value: c.cashIn, money: true },
          { label: 'Kas keluar', value: c.cashOut, money: true },
          { label: 'Selisih', value: c.net, money: true, bold: true },
        ],
      },
      { heading: 'Metode bayar', table: paymentTable(input.payments) },
      { heading: 'Menu terlaris', table: topTable(input.top) },
      {
        heading: 'Biaya per kategori',
        table: {
          headers: ['Kategori', 'Jumlah'],
          rows: input.expensesByCategory.map((e) => [e.category, e.amount]),
          moneyColumns: [1],
          totalsRow: ['Total', expenseTotal],
        },
      },
    ],
  };
}

export interface DailyDocumentInput {
  businessName: string;
  date: string;
  daily: DailyReport;
  generatedAt?: string;
}

export function dailyDocument(input: DailyDocumentInput): ReportDocument {
  const { daily } = input;
  const voided = daily.sales.filter((s) => s.status === 'void').length;
  const sections: ReportSection[] = [
    {
      heading: 'Ringkasan',
      lines: [
        { label: 'Penjualan bersih', value: daily.profit.netSales, money: true },
        { label: 'Laba kotor', value: daily.profit.grossProfit, money: true },
        { label: 'Jumlah transaksi', value: daily.profit.salesCount },
        { label: 'Jumlah batal', value: voided },
      ],
    },
  ];

  daily.shifts.forEach((shift, index) => {
    sections.push({
      heading: daily.shifts.length > 1 ? `Kasir ${index + 1}` : 'Kasir',
      lines: [
        { label: 'Modal awal', value: shift.openingCash, money: true },
        { label: 'Uang seharusnya', value: shift.expectedCash, money: true },
        { label: 'Uang fisik', value: shift.countedCash, money: true },
        { label: 'Selisih', value: shift.difference, money: true },
      ],
    });
  });

  sections.push(
    { heading: 'Metode bayar', table: paymentTable(daily.payments) },
    {
      heading: 'Daftar transaksi',
      table: {
        headers: ['No', 'Jam', 'Total', 'Status', 'Pelanggan'],
        rows: daily.sales.map((s) => [
          s.number,
          s.soldAt.slice(11, 16),
          s.total,
          SALE_STATUS_LABEL[s.status],
          s.customerName,
        ]),
        moneyColumns: [2],
      },
    },
    { heading: 'Menu terlaris', table: topTable(daily.top) },
  );

  return {
    title: 'Laporan Harian',
    businessName: input.businessName,
    periodLabel: formatDateID(input.date),
    generatedAt: formatDateTimeID(input.generatedAt ?? nowIso()),
    dateRange: { from: input.date, to: input.date },
    sections,
  };
}

export interface InventoryDocumentInput {
  businessName: string;
  /** YYYY-MM-DD of the stock count. */
  asOf: string;
  report: InventoryReport;
  generatedAt?: string;
}

export function inventoryDocument(input: InventoryDocumentInput): ReportDocument {
  const { report } = input;
  return {
    title: 'Nilai Persediaan',
    businessName: input.businessName,
    periodLabel: `Per ${formatDateID(input.asOf)}`,
    generatedAt: formatDateTimeID(input.generatedAt ?? nowIso()),
    dateRange: { from: input.asOf, to: input.asOf },
    sections: [
      {
        heading: 'Persediaan',
        table: {
          headers: ['Bahan', 'Sisa', 'Harga rata-rata', 'Nilai'],
          rows: report.rows.map((r) => [
            r.name,
            `${formatQty(r.stockQty)} ${r.baseUnit}`,
            `${formatUnitCost(r.avgCost)} / ${r.baseUnit}`,
            r.value,
          ]),
          moneyColumns: [3],
          totalsRow: ['Total', null, null, report.totalValue],
        },
      },
    ],
  };
}

/**
 * File name without path characters: only letters, digits, spaces, ".", "_" and "-" survive.
 * Example: "Laporan Laba Rugi 2026-12-04 sd 2026-12-06.xlsx".
 */
export function exportFileName(doc: ReportDocument, ext: 'pdf' | 'xlsx'): string {
  const { from, to } = doc.dateRange;
  const dates = from === to ? from : `${from} sd ${to}`;
  const stem = `${doc.title} ${dates}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim();
  return `${stem}.${ext}`;
}

function paymentTable(payments: PaymentTotal[]): ReportTable {
  return {
    headers: ['Metode', 'Jumlah'],
    rows: payments.map((p) => [METHOD_LABEL[p.method], p.amount]),
    moneyColumns: [1],
  };
}

function topTable(top: TopProductRow[]): ReportTable {
  return {
    headers: ['Menu', 'Porsi', 'Pendapatan'],
    rows: top.map((t) => [t.name, t.qty, t.revenue]),
    moneyColumns: [2],
  };
}
