import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ChartPlaceholder } from '../components/ChartPlaceholder';
import { FeatureTile } from '../components/FeatureTile';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { FEATURES } from '../navigation/features';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { inventorySummary } from '../repo/ingredientRepo';
import { getSetting } from '../repo/settingsRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { formatDateID, formatRupiah, nowIso } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'Beranda'>;

export function HomeScreen({ navigation }: Props) {
  const db = useDb();
  // Computed once per mount; "today" is the device-local date.
  const today = useMemo(() => formatDateID(nowIso()), []);
  const stock = useFocusLoad(() => inventorySummary(db), [db]);
  const business = useFocusLoad(() => getSetting(db, 'business_name'), [db]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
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

      {stock.data ? (
        <View style={styles.stockCard}>
          {stock.data.lowCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate(ROUTES.Stok)}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Text style={styles.lowStockText}>
                Stok menipis: {stock.data.lowCount} bahan
              </Text>
            </Pressable>
          ) : null}
          <Text style={styles.stockText}>
            Nilai persediaan: {formatRupiah(stock.data.totalValue)}
          </Text>
        </View>
      ) : null}

      <View style={styles.summaryCard}>
        <Text style={styles.sectionTitle}>Hari ini</Text>
        <View style={styles.summaryRow}>
          <SummaryItem label="Penjualan" value={formatRupiah(0)} />
          <SummaryItem label="Laba kotor" value={formatRupiah(0)} />
          <SummaryItem label="Transaksi" value="0" />
        </View>
      </View>

      <ChartPlaceholder title="Penjualan 7 hari" />
      <ChartPlaceholder title="Menu terlaris" />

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
  stockCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  lowStockText: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.negative,
  },
  stockText: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
});
