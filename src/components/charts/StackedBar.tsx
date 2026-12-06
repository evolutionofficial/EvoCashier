import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '../../theme';
import { formatPercent, formatRupiah } from '../../utils/format';

export interface StackedPart {
  label: string;
  value: number;
  color: string;
}

interface Props {
  parts: StackedPart[];
}

/** One bar split into parts, with percentages inside and a text legend below (never color alone). */
export function StackedBar({ parts }: Props) {
  const positive = parts.map((p) => ({ ...p, value: Math.max(0, p.value) }));
  const total = positive.reduce((sum, p) => sum + p.value, 0);

  if (total <= 0) {
    return <Text style={styles.empty}>Belum ada data</Text>;
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        {positive
          .filter((p) => p.value > 0)
          .map((p) => {
            const share = p.value / total;
            return (
              <View key={p.label} style={[styles.segment, { flex: p.value, backgroundColor: p.color }]}>
                {share >= 0.12 ? <Text style={styles.segmentText}>{formatPercent(share)}</Text> : null}
              </View>
            );
          })}
      </View>

      <View style={styles.legend}>
        {positive.map((p) => (
          <View key={p.label} style={styles.legendRow}>
            <View style={[styles.dot, { backgroundColor: p.color }]} />
            <Text style={styles.legendLabel}>{p.label}</Text>
            <Text style={styles.legendValue}>
              {formatRupiah(p.value)} ({formatPercent(p.value / total)})
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.md,
  },
  empty: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  bar: {
    flexDirection: 'row',
    height: 28,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.border,
  },
  segment: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  segmentText: {
    fontSize: fontSize.caption,
    fontWeight: '700',
    color: colors.primaryText,
  },
  legend: {
    gap: spacing.sm,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLabel: {
    flex: 1,
    fontSize: fontSize.body,
    color: colors.text,
  },
  legendValue: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
});
