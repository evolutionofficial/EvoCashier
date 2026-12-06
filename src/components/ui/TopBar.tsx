import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing } from '../../theme';

interface Action {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

interface Props {
  title: string;
  left?: Action;
  right?: Action[];
}

/** Custom header for full-page screens (cashier), with a left action, a centered title and right actions. */
export function TopBar({ title, left, right = [] }: Props) {
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        {left ? <ActionText action={left} align="left" /> : null}
      </View>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.side, styles.sideRight]}>
        {right.map((a) => (
          <ActionText key={a.label} action={a} align="right" />
        ))}
      </View>
    </View>
  );
}

function ActionText({ action, align }: { action: Action; align: 'left' | 'right' }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={action.disabled}
      onPress={action.onPress}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      <Text
        style={[
          styles.action,
          align === 'right' ? styles.actionRight : null,
          action.disabled ? styles.disabled : null,
        ]}
      >
        {action.label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  side: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sideRight: {
    justifyContent: 'flex-end',
    gap: spacing.lg,
  },
  title: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  action: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.primary,
  },
  actionRight: {
    textAlign: 'right',
  },
  disabled: {
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.7,
  },
});
