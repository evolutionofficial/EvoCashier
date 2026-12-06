import { StyleSheet, Text, View } from 'react-native';

import { chartColors, colors, fontSize, radius, spacing } from '../../theme';

export interface BarRow {
  label: string;
  value: number;
  sublabel?: string;
}

interface Props {
  rows: BarRow[];
  formatValue: (n: number) => string;
}

/** Ranked horizontal bars, e.g. best-selling menu. Label on the left above the bar, value on the right. */
export function HorizontalBars({ rows, formatValue }: Props) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <View style={styles.wrap}>
      {rows.map((row, i) => {
        const pct = max > 0 && row.value > 0 ? (row.value / max) * 100 : 0;
        return (
          <View key={`${i}-${row.label}`} style={styles.row}>
            <View style={styles.head}>
              <Text style={styles.label} numberOfLines={1}>
                {row.label}
              </Text>
              <Text style={styles.value}>{formatValue(row.value)}</Text>
            </View>
            {row.sublabel ? <Text style={styles.sublabel}>{row.sublabel}</Text> : null}
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${pct}%` }]} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.md,
  },
  row: {
    gap: spacing.xs,
  },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  label: {
    flex: 1,
    fontSize: fontSize.body,
    color: colors.text,
  },
  value: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  sublabel: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  track: {
    height: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.sm,
    backgroundColor: chartColors.sales,
  },
});
