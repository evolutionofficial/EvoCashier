// Pure layout helpers for the SVG charts: axis scale, ticks, bar geometry and short labels.
// No react-native imports so these can be tested directly.

/** Rounds up to the nearest 1, 2, 2.5, 5 or 10 times a power of ten. Non-positive input gives 1. */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1;
  const base = Math.pow(10, Math.floor(Math.log10(value)));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * base >= value) return step * base;
  }
  return 10 * base;
}

/** `count + 1` evenly spaced tick values from 0 up to `max`. */
export function yTicks(max: number, count = 4): number[] {
  return Array.from({ length: count + 1 }, (_, i) => (max * i) / count);
}

/** Height of one bar in pixels. Negative values are drawn as 0, values above max are capped. */
export function barHeight(value: number, max: number, height: number): number {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.min(height, (Math.min(value, max) * height) / max);
}

/**
 * Evenly spaced bars across `width` with `gap` pixels between them. Bar height is proportional to
 * value / max; y is measured from the top, so y = height - h.
 */
export function scaleBars(
  values: number[],
  opts: { width: number; height: number; max: number; gap?: number },
): { x: number; y: number; w: number; h: number }[] {
  const n = values.length;
  if (n === 0) return [];
  const gap = opts.gap ?? 4;
  const w = (opts.width - gap * (n - 1)) / n;
  return values.map((value, i) => {
    const h = barHeight(value, opts.max, opts.height);
    return { x: i * (w + gap), y: opts.height - h, w, h };
  });
}

/** Short axis label for a YYYY-MM-DD date, e.g. "2026-12-06" -> "6/12". */
export function shortLabel(date: string): string {
  const [, m, d] = date.split('-');
  return `${Number(d)}/${Number(m)}`;
}

/** Compact Rupiah for axis labels: "0", "500", "1,5 rb", "25 rb", "1,2 jt", "-1,5 rb". */
export function compactRupiah(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const fmt = (v: number) => {
    const rounded = Math.round(v * 10) / 10;
    return String(rounded).replace('.', ',');
  };
  if (abs < 1000) return `${sign}${Math.round(abs)}`;
  if (abs < 1_000_000) {
    const thousands = abs / 1000;
    // 999.600 rounds to "1000 rb"; show it as millions instead.
    if (Math.round(thousands * 10) / 10 < 1000) return `${sign}${fmt(thousands)} rb`;
  }
  return `${sign}${fmt(abs / 1_000_000)} jt`;
}

/** Compact count with dot grouping for thousands, e.g. 12 -> "12", 1200 -> "1.200". */
export function compactCount(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
