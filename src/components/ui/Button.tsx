import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, fontSize, radius, spacing } from '../../theme';

type Variant = 'primary' | 'secondary' | 'danger';

interface Props {
  title: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
}

const VARIANTS = {
  primary: { background: colors.primary, text: colors.primaryText, border: colors.primary },
  secondary: { background: colors.surface, text: colors.primary, border: colors.primary },
  danger: { background: colors.negative, text: colors.primaryText, border: colors.negative },
} as const;

export function Button({ title, onPress, variant = 'primary', disabled = false }: Props) {
  const v = VARIANTS[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: disabled ? colors.border : v.background,
          borderColor: disabled ? colors.border : v.border,
        },
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.text, { color: disabled ? colors.textMuted : v.text }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
  text: {
    fontSize: fontSize.body,
    fontWeight: '600',
  },
});
