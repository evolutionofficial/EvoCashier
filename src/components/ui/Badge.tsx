import { StyleSheet, Text } from 'react-native';

import { colors, fontSize, radius, spacing } from '../../theme';

type Tone = 'negative' | 'positive' | 'muted';

interface Props {
  text: string;
  tone?: Tone;
}

const TONES = {
  negative: { fg: colors.negative, bg: '#FEE2E2' },
  positive: { fg: colors.positive, bg: '#DCFCE7' },
  muted: { fg: colors.textMuted, bg: colors.border },
} as const;

/** Small status label, e.g. "Menipis" or "Hutang". */
export function Badge({ text, tone = 'muted' }: Props) {
  const t = TONES[tone];
  return (
    <Text style={[styles.badge, { color: t.fg, backgroundColor: t.bg }]}>{text}</Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    fontSize: fontSize.caption,
    fontWeight: '600',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
});
