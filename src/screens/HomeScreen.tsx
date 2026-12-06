import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ChartPlaceholder } from '../components/ChartPlaceholder';
import { FeatureTile } from '../components/FeatureTile';
import { FEATURES } from '../navigation/features';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { colors, fontSize, radius, spacing } from '../theme';
import { formatDateID, formatRupiah, nowIso } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'Beranda'>;

// Placeholder until the business name is read from the settings table (K1+).
const BUSINESS_NAME = 'Usaha Saya';

export function HomeScreen({ navigation }: Props) {
  // Computed once per mount; "today" is the device-local date.
  const today = useMemo(() => formatDateID(nowIso()), []);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.businessName}>{BUSINESS_NAME}</Text>
        <Text style={styles.date}>{today}</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate(ROUTES.Kasir)}
        style={({ pressed }) => [styles.cashierButton, pressed && styles.pressed]}
      >
        <Text style={styles.cashierButtonText}>Buka Kasir</Text>
      </Pressable>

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
