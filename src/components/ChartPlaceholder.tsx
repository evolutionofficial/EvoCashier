import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '../theme';

interface Props {
  title: string;
}

/** Empty box that reserves space for a chart until the real chart is built. */
export function ChartPlaceholder({ title }: Props) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    height: 140,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  title: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.textMuted,
  },
});
