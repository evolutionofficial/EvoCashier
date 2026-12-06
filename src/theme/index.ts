// Single light theme for EvoCashier. All screens read colors, spacing and
// font sizes from here instead of hard-coding values.

export const colors = {
  background: '#F5F6F8',
  surface: '#FFFFFF',
  primary: '#1F6FEB',
  primaryText: '#FFFFFF',
  text: '#1B1F24',
  textMuted: '#6B7280',
  border: '#E2E5EA',
  positive: '#15803D',
  negative: '#B91C1C',
  // Demo mode banner.
  warning: '#EA580C',
  warningSurface: '#FFEDD5',
  warningText: '#9A3412',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const fontSize = {
  caption: 12,
  body: 15,
  title: 18,
  heading: 22,
  big: 28,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
} as const;

// Series colors for charts. Payment methods also carry a text label in every legend.
export const chartColors = {
  sales: colors.primary,
  profit: colors.positive,
  cash: '#B45309',
  qris: '#7C3AED',
  transfer: '#0E7490',
} as const;
