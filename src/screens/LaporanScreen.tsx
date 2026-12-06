import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { BarChart } from '../components/charts/BarChart';
import { HorizontalBars } from '../components/charts/HorizontalBars';
import { shortLabel } from '../components/charts/layout';
import { StackedBar } from '../components/charts/StackedBar';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { DateField } from '../components/ui/DateField';
import { EmptyState } from '../components/ui/EmptyState';
import { ListScreen } from '../components/ui/ListScreen';
import { useDb } from '../db/DbProvider';
import type { Db } from '../db/types';
import type { CashFlow } from '../domain/reports';
import type { DailyPoint } from '../domain/stats';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { collectInventoryDocument, collectProfitLossDocument } from '../export/collect';
import { shareReportPdf, shareReportXlsx } from '../export/share';
import {
  cashFlowReport,
  hourlySalesReport,
  inventoryReport,
  paymentBreakdownReport,
  profitLossReport,
  salesSeries,
  topProductsReport,
  type HourlyBucket,
  type InventoryReport,
  type PaymentTotal,
  type ProfitLossReport,
  type TopProductRow,
} from '../repo/reportRepo';
import { chartColors, colors, fontSize, spacing } from '../theme';
import {
  firstOfMonth,
  isoFromParts,
  partsFromIso,
  presetRange,
  type DateParts,
  type DateRange,
  type PeriodPreset,
} from '../utils/dates';
import { formatPeriod, formatRupiah, nowIso } from '../utils/format';
import { METHOD_LABEL } from '../utils/labels';
import { showError } from '../utils/alert';
import { formatQty } from '../utils/numbers';

type Tab = 'laba' | 'kas' | 'jual' | 'stok';

const TABS: { key: Tab; label: string }[] = [
  { key: 'laba', label: 'Laba rugi' },
  { key: 'kas', label: 'Arus kas' },
  { key: 'jual', label: 'Penjualan' },
  { key: 'stok', label: 'Persediaan' },
];

type PeriodKey = PeriodPreset | 'custom';

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Hari ini' },
  { key: 'week', label: '7 hari' },
  { key: 'month', label: 'Bulan ini' },
  { key: 'lastMonth', label: 'Bulan lalu' },
  { key: 'custom', label: 'Pilih tanggal' },
];

interface Report {
  profit: ProfitLossReport;
  cash: CashFlow;
  series: DailyPoint[];
  top: TopProductRow[];
  payments: PaymentTotal[];
  hours: HourlyBucket[];
  inventory: InventoryReport;
}

async function loadReport(db: Db, range: DateRange): Promise<Report> {
  return {
    profit: await profitLossReport(db, range),
    cash: await cashFlowReport(db, range),
    series: await salesSeries(db, range),
    top: await topProductsReport(db, { ...range, limit: 10 }),
    payments: await paymentBreakdownReport(db, range),
    hours: await hourlySalesReport(db, range),
    inventory: await inventoryReport(db),
  };
}

export function LaporanScreen() {
  const db = useDb();
  // Computed once per mount; "today" is the device-local date.
  const today = useMemo(() => nowIso().slice(0, 10), []);
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [tab, setTab] = useState<Tab>('laba');
  const [fromParts, setFromParts] = useState<DateParts>(() => partsFromIso(firstOfMonth(today)));
  const [toParts, setToParts] = useState<DateParts>(() => partsFromIso(today));

  const range = useMemo<DateRange | null>(() => {
    if (period !== 'custom') return presetRange(period, today);
    const from = isoFromParts(fromParts);
    const to = isoFromParts(toParts);
    if (from === null || to === null || from > to) return null;
    return { from, to };
  }, [period, today, fromParts, toParts]);

  const report = useFocusLoad<Report | null>(
    () => (range ? loadReport(db, range) : Promise.resolve(null)),
    [db, range?.from, range?.to],
  );

  const [exporting, setExporting] = useState(false);

  // The Persediaan tab exports stock value; every other tab exports the profit and loss report.
  async function exportReport(kind: 'pdf' | 'xlsx') {
    if (range === null) return;
    setExporting(true);
    try {
      const doc =
        tab === 'stok'
          ? await collectInventoryDocument(db, today)
          : await collectProfitLossDocument(db, range);
      if (kind === 'pdf') {
        await shareReportPdf(doc);
      } else {
        await shareReportXlsx(doc);
      }
    } catch (e) {
      showError(e);
    } finally {
      setExporting(false);
    }
  }

  return (
    <ListScreen
      data={tab === 'stok' && report.data ? report.data.inventory.rows : []}
      keyExtractor={(r) => r.name}
      header={
        <>
        <Card>
          <Text style={styles.sectionTitle}>Periode</Text>
          <View style={styles.chipRow}>
            {PERIODS.map((p) => (
              <Chip key={p.key} label={p.label} selected={period === p.key} onPress={() => setPeriod(p.key)} />
            ))}
          </View>
          {period === 'custom' ? (
            <View style={styles.dates}>
              <DateField label="Dari" value={fromParts} onChange={setFromParts} />
              <DateField label="Sampai" value={toParts} onChange={setToParts} />
            </View>
          ) : null}
          <Text style={styles.hint}>
            {range ? formatPeriod(range.from, range.to) : 'Rentang tanggal belum valid'}
          </Text>
        </Card>

        <View style={styles.chipRow}>
          {TABS.map((t) => (
            <Chip key={t.key} label={t.label} selected={tab === t.key} onPress={() => setTab(t.key)} />
          ))}
        </View>

        {range === null ? (
          <Card>
            <EmptyState title="Pilih rentang tanggal yang valid" />
          </Card>
        ) : null}

        {report.error ? (
          <Card>
            <Text style={styles.negative}>{report.error}</Text>
          </Card>
        ) : null}

        {report.data && tab !== 'stok' ? <TabContent tab={tab} data={report.data} /> : null}
        {report.data && tab === 'stok' ? (
          <Card>
            <Text style={styles.sectionTitle}>Total nilai persediaan {formatRupiah(report.data.inventory.totalValue)}</Text>
          </Card>
        ) : null}

        </>
      }
      empty={
        tab === 'stok' && report.data && report.data.inventory.rows.length === 0 ? (
          <EmptyState title="Belum ada bahan" />
        ) : null
      }
      renderItem={(r) => (
        <View style={styles.invRow}>
          <View style={styles.invLeft}>
            <Text style={styles.invName}>{r.name}</Text>
            <Text style={styles.hint}>
              Sisa {formatQty(r.stockQty)} {r.baseUnit}
            </Text>
          </View>
          <Text style={styles.invValue}>{formatRupiah(r.value)}</Text>
        </View>
      )}
      footer={
        <>
        <Card>
          <Text style={styles.sectionTitle}>Ekspor</Text>
          <Text style={styles.hint}>
            {tab === 'stok' ? 'Ekspor nilai persediaan.' : 'Ekspor laba rugi untuk periode ini.'}
          </Text>
          <View style={styles.exportRow}>
            <View style={styles.exportCell}>
              <Button
                title="Ekspor PDF"
                variant="secondary"
                disabled={range === null || exporting}
                onPress={() => exportReport('pdf')}
              />
            </View>
            <View style={styles.exportCell}>
              <Button
                title="Ekspor Excel"
                variant="secondary"
                disabled={range === null || exporting}
                onPress={() => exportReport('xlsx')}
              />
            </View>
          </View>
          {exporting ? <ActivityIndicator color={colors.primary} /> : null}
        </Card>
        </>
      }
    />
  );
}

function TabContent({ tab, data }: { tab: Tab; data: Report }) {
  switch (tab) {
    case 'laba':
      return <ProfitTab p={data.profit} />;
    case 'kas':
      return <CashTab c={data.cash} />;
    case 'jual':
      return <SalesTab data={data} />;
    case 'stok':
      // Inventory rows are rendered by LaporanScreen itself, as a virtualized list.
      return null;
  }
}

function ProfitTab({ p }: { p: ProfitLossReport }) {
  return (
    <Card>
      <Line label="Penjualan bersih" value={formatRupiah(p.netSales)} />
      <Line label="HPP (pengurang)" value={formatRupiah(p.cogs)} />
      <Line label="Laba kotor" value={formatRupiah(p.grossProfit)} strong />
      <Line label="Bahan terbuang" value={formatRupiah(p.wasteLoss)} />
      <Line label="Selisih opname" value={formatRupiah(p.opnameNet)} tone={signTone(p.opnameNet)} />
      <Line label="Biaya operasional" value={formatRupiah(p.operatingExpenses)} />
      <Line label="Laba bersih" value={formatRupiah(p.netProfit)} tone={signTone(p.netProfit)} big />
      <Text style={styles.hint}>Pembelian bahan tidak dihitung sebagai biaya; masuk persediaan.</Text>
    </Card>
  );
}

function CashTab({ c }: { c: CashFlow }) {
  return (
    <Card>
      <Line label="Kas masuk" value={formatRupiah(c.cashIn)} />
      <Line label="Kas keluar" value={formatRupiah(c.cashOut)} />
      <Line label="Selisih" value={formatRupiah(c.net)} tone={signTone(c.net)} big />
      <Text style={styles.hint}>Biaya dihitung pada tanggal biaya.</Text>
    </Card>
  );
}

function SalesTab({ data }: { data: Report }) {
  if (data.profit.salesCount === 0) {
    return (
      <Card>
        <EmptyState title="Belum ada penjualan pada periode ini." />
      </Card>
    );
  }
  return (
    <>
      <Card>
        <Text style={styles.sectionTitle}>Penjualan per hari</Text>
        <BarChart
          labels={data.series.map((p) => shortLabel(p.date))}
          series={[{ name: 'Penjualan', color: chartColors.sales, values: data.series.map((p) => p.sales) }]}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Menu terlaris</Text>
        <HorizontalBars
          rows={data.top.map((p) => ({ label: p.name, value: p.qty }))}
          formatValue={(n) => `${n} porsi`}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Metode bayar</Text>
        <StackedBar
          parts={data.payments.map((p) => ({
            label: METHOD_LABEL[p.method],
            value: p.amount,
            color: paymentColor(p.method),
          }))}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Jam ramai</Text>
        <BarChart
          labels={data.hours.map((h) => String(h.hour))}
          series={[{ name: 'Transaksi', color: chartColors.sales, values: data.hours.map((h) => h.count) }]}
          valueFormat="count"
        />
      </Card>
    </>
  );
}

function paymentColor(method: PaymentTotal['method']): string {
  switch (method) {
    case 'cash':
      return chartColors.cash;
    case 'qris':
      return chartColors.qris;
    case 'transfer':
      return chartColors.transfer;
  }
}

function signTone(n: number): 'positive' | 'negative' | 'default' {
  if (n > 0) return 'positive';
  if (n < 0) return 'negative';
  return 'default';
}

function Line({
  label,
  value,
  tone = 'default',
  strong = false,
  big = false,
}: {
  label: string;
  value: string;
  tone?: 'positive' | 'negative' | 'default';
  strong?: boolean;
  big?: boolean;
}) {
  const color = tone === 'positive' ? colors.positive : tone === 'negative' ? colors.negative : colors.text;
  return (
    <View style={styles.line}>
      <Text style={[styles.lineLabel, (strong || big) && styles.lineLabelStrong]}>{label}</Text>
      <Text style={[styles.lineValue, { color }, big && styles.lineValueBig]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  dates: {
    gap: spacing.md,
  },
  hint: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  negative: {
    fontSize: fontSize.body,
    color: colors.negative,
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  lineLabel: {
    flex: 1,
    fontSize: fontSize.body,
    color: colors.text,
  },
  lineLabelStrong: {
    fontWeight: '700',
  },
  lineValue: {
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  lineValueBig: {
    fontSize: fontSize.title,
    fontWeight: '700',
  },
  invRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  invLeft: {
    flex: 1,
    gap: spacing.xs,
  },
  invName: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  invValue: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  exportRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  exportCell: {
    flex: 1,
  },
});
