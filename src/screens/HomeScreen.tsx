import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BarChart } from '../components/charts/BarChart';
import { HorizontalBars } from '../components/charts/HorizontalBars';
import { shortLabel } from '../components/charts/layout';
import { StackedBar } from '../components/charts/StackedBar';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { FeatureTile } from '../components/FeatureTile';
import { backupReminder, getLastBackupAt, hasAnyData } from '../backup/backupRepo';
import { useDb, useDemo } from '../db/DbProvider';
import { confirmExitDemo } from '../demo/demoActions';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { FEATURES } from '../navigation/features';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { dashboardData, type DashboardData } from '../repo/reportRepo';
import { UserError } from '../repo/errors';
import { getSetting } from '../repo/settingsRepo';
import { chartColors, colors, fontSize, radius, spacing } from '../theme';
import { formatDateID, formatPercent, formatRupiah, nowIso } from '../utils/format';
import { METHOD_LABEL } from '../utils/labels';
import { useUpdate } from '../update/UpdateContext';

type Props = NativeStackScreenProps<RootStackParamList, 'Beranda'>;

type PeriodDays = 7 | 30;

export function HomeScreen({ navigation }: Props) {
  const db = useDb();
  const { isDemo, busy, exitDemo } = useDemo();
  const update = useUpdate();
  const showUpdate =
    update.status === 'downloading' || (update.status === 'ready' && !update.dismissed);
  // Computed once per mount; "today" is the device-local date.
  const today = useMemo(() => formatDateID(nowIso()), []);
  const [days, setDays] = useState<PeriodDays>(7);
  const dash = useFocusLoad<DashboardData>(
    () => dashboardData(db, { today: nowIso().slice(0, 10), days }),
    [db, days],
  );
  const business = useFocusLoad(() => getSetting(db, 'business_name'), [db]);
  const reminder = useFocusLoad(async () => {
    const lastBackupAt = await getLastBackupAt(db);
    const hasData = await hasAnyData(db);
    return backupReminder({ lastBackupAt, now: nowIso(), hasData });
  }, [db]);

  const d = dash.data;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {isDemo ? (
        <View style={styles.demoBanner}>
          <Text style={styles.demoText}>MODE DEMO: data contoh, bukan data asli</Text>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => confirmExitDemo(exitDemo)}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Text style={styles.demoLink}>Keluar demo</Text>
          </Pressable>
        </View>
      ) : null}

      <View>
        <Text style={styles.businessName}>{business.data ?? ''}</Text>
        <Text style={styles.date}>{today}</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate(ROUTES.Kasir)}
        style={({ pressed }) => [styles.cashierButton, pressed && styles.pressed]}
      >
        <Text style={styles.cashierButtonText}>Buka Kasir</Text>
      </Pressable>

      {reminder.data?.show && !isDemo ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate(ROUTES.Backup)}
          style={({ pressed }) => [styles.reminder, pressed && styles.pressed]}
        >
          <Text style={styles.reminderText}>
            {reminder.data.daysSince === null
              ? 'Belum pernah backup'
              : `Belum backup ${reminder.data.daysSince} hari`}
          </Text>
          <Text style={styles.reminderLink}>Backup sekarang</Text>
        </Pressable>
      ) : null}

      {showUpdate && update.version ? (
        <View style={styles.update}>
          {update.status === 'ready' ? (
            <>
              <Text style={styles.updateText}>Update siap: versi {update.version}</Text>
              <View style={styles.updateActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void installNow(update.install)}
                  style={({ pressed }) => [styles.updateButton, pressed && styles.pressed]}
                >
                  <Text style={styles.updateButtonText}>Pasang sekarang</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={update.dismiss}
                  style={({ pressed }) => [styles.updateLink, pressed && styles.pressed]}
                >
                  <Text style={styles.updateLinkText}>Nanti</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Text style={styles.updateText}>Mengunduh update versi {update.version}...</Text>
          )}
        </View>
      ) : null}

      {d ? (
        <Card>
          <Text style={styles.sectionTitle}>Hari ini</Text>
          <View style={styles.summaryRow}>
            <SummaryItem label="Penjualan" value={formatRupiah(d.todayNetSales)} />
            <SummaryItem label="Laba kotor" value={formatRupiah(d.todayGrossProfit)} />
            <SummaryItem label="Transaksi" value={String(d.todayCount)} />
          </View>
          <ChangeText change={d.todayVsYesterday} reference="kemarin" />
        </Card>
      ) : null}

      {d ? (
        <Card>
          <View style={styles.progressHead}>
            <Text style={styles.sectionTitle}>Progres toko</Text>
            <View style={styles.chipRow}>
              <Chip label="7 hari" selected={days === 7} onPress={() => setDays(7)} />
              <Chip label="30 hari" selected={days === 30} onPress={() => setDays(30)} />
            </View>
          </View>
          <View style={styles.summaryRow}>
            <SummaryItem label="Penjualan" value={formatRupiah(d.period.netSales)} />
            <SummaryItem label="Laba kotor" value={formatRupiah(d.period.grossProfit)} />
            <SummaryItem label="Transaksi" value={String(d.period.salesCount)} />
          </View>
          <ChangeText change={d.period.change} reference="periode sebelumnya" />
        </Card>
      ) : null}

      {d && d.period.salesCount === 0 ? (
        <Card>
          <EmptyState title="Belum ada penjualan. Mulai dari Buka Kasir." />
        </Card>
      ) : null}

      {d && d.period.salesCount > 0 ? (
        <>
          <Card>
            <Text style={styles.sectionTitle}>Penjualan dan laba kotor</Text>
            <BarChart
              labels={d.series.map((p) => shortLabel(p.date))}
              series={[
                { name: 'Penjualan', color: chartColors.sales, values: d.series.map((p) => p.sales) },
                { name: 'Laba kotor', color: chartColors.profit, values: d.series.map((p) => p.grossProfit) },
              ]}
            />
          </Card>

          <Card>
            <Text style={styles.sectionTitle}>Menu terlaris</Text>
            <HorizontalBars
              rows={d.topProducts.map((p) => ({ label: p.name, value: p.qty }))}
              formatValue={(n) => `${n} porsi`}
            />
          </Card>

          <Card>
            <Text style={styles.sectionTitle}>Metode bayar</Text>
            <StackedBar parts={paymentParts(d.payments)} />
          </Card>
        </>
      ) : null}

      {d ? (
        <Card>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate(ROUTES.Stok)}
            style={({ pressed }) => [styles.line, pressed && styles.pressed]}
          >
            <Text style={styles.stockText}>Nilai persediaan: {formatRupiah(d.inventory.totalValue)}</Text>
            {d.inventory.lowCount > 0 ? (
              <Text style={styles.lowStockText}>Stok menipis: {d.inventory.lowCount} bahan</Text>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate(ROUTES.HutangPiutang)}
            style={({ pressed }) => [styles.line, pressed && styles.pressed]}
          >
            <Text style={styles.stockText}>Piutang {formatRupiah(d.debts.receivable)}</Text>
            <Text style={styles.stockText}>Hutang {formatRupiah(d.debts.payable)}</Text>
          </Pressable>
        </Card>
      ) : null}

      <View style={styles.grid}>
        {FEATURES.map((f) => (
          <FeatureTile
            key={f.route}
            label={f.label}
            icon={f.icon}
            onPress={() => navigation.navigate(f.route)}
          />
        ))}
      </View>
    </ScrollView>
  );
}

/** Runs the install and shows its message to the user, without a crash, when Android refuses. */
async function installNow(install: () => Promise<void>) {
  try {
    await install();
  } catch (e) {
    Alert.alert(
      'Tidak bisa memasang',
      e instanceof UserError ? e.message : 'Coba lagi nanti.',
    );
  }
}

function paymentParts(payments: DashboardData['payments']) {
  const colorOf = { cash: chartColors.cash, qris: chartColors.qris, transfer: chartColors.transfer };
  return payments.map((p) => ({
    label: METHOD_LABEL[p.method],
    value: p.amount,
    color: colorOf[p.method],
  }));
}

/** Percent change with its direction, or a note when there is nothing to compare with. */
function ChangeText({ change, reference }: { change: number | null; reference: string }) {
  if (change === null) {
    return <Text style={styles.changeMuted}>belum ada pembanding</Text>;
  }
  if (change > 0) {
    return <Text style={styles.changePositive}>naik {formatPercent(change)} dari {reference}</Text>;
  }
  if (change < 0) {
    return <Text style={styles.changeNegative}>turun {formatPercent(-change)} dari {reference}</Text>;
  }
  return <Text style={styles.changeMuted}>sama dengan {reference}</Text>;
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryItem}>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  businessName: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
  },
  date: {
    fontSize: fontSize.body,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  cashierButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
  cashierButtonText: {
    color: colors.primaryText,
    fontSize: fontSize.heading,
    fontWeight: '700',
  },
  reminder: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.negative,
    backgroundColor: colors.surface,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  reminderText: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.negative,
  },
  reminderLink: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.primary,
  },
  update: {
    gap: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  updateText: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.primaryText,
  },
  updateActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  updateButton: {
    flex: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  updateButtonText: {
    fontSize: fontSize.body,
    fontWeight: '700',
    color: colors.primary,
  },
  updateLink: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  updateLinkText: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.primaryText,
    textDecorationLine: 'underline',
  },
  demoBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.warningSurface,
    borderWidth: 1,
    borderColor: colors.warning,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  demoText: {
    flexShrink: 1,
    fontSize: fontSize.body,
    fontWeight: '700',
    color: colors.warningText,
  },
  demoLink: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.warningText,
    textDecorationLine: 'underline',
  },
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  progressHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryItem: {
    flex: 1,
    alignItems: 'center',
  },
  summaryValue: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  summaryLabel: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  changePositive: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.positive,
    textAlign: 'center',
  },
  changeNegative: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.negative,
    textAlign: 'center',
  },
  changeMuted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
    textAlign: 'center',
  },
  line: {
    gap: spacing.xs,
  },
  stockText: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  lowStockText: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.negative,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
});
