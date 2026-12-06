import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { colors, fontSize, spacing } from '../../theme';
import { formatRupiah } from '../../utils/format';
import { barHeight, compactCount, compactRupiah, niceMax, yTicks } from './layout';

export interface BarSeries {
  name: string;
  color: string;
  values: number[];
}

interface Props {
  labels: string[];
  series: BarSeries[];
  height?: number;
  /** "rupiah" for money (default), "count" for plain numbers such as transactions. */
  valueFormat?: 'rupiah' | 'count';
}

const AXIS_WIDTH = 48;
const LABEL_HEIGHT = 22;
const TOP_PAD = 8;
const MAX_LABELS = 10;

/** Grouped bars, one group per label. Tap a group to see its values above the chart. */
export function BarChart({ labels, series, height = 180, valueFormat = 'rupiah' }: Props) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  const maxValue = Math.max(0, ...series.flatMap((s) => s.values));
  // Counts use a multiple of 4 so the axis ticks are whole numbers.
  const max = valueFormat === 'count' ? Math.max(4, Math.ceil(maxValue / 4) * 4) : niceMax(maxValue);
  const ticks = yTicks(max, 4);
  const formatAxis = valueFormat === 'count' ? compactCount : compactRupiah;
  const formatValue = valueFormat === 'count' ? compactCount : formatRupiah;

  const plotWidth = Math.max(0, width - AXIS_WIDTH);
  const plotHeight = height - LABEL_HEIGHT - TOP_PAD;
  const n = labels.length;
  const slot = n > 0 ? plotWidth / n : 0;
  const groupWidth = slot * 0.8;
  const barWidth = series.length > 0 ? groupWidth / series.length : 0;
  const labelStep = n > MAX_LABELS ? Math.ceil(n / MAX_LABELS) : 1;

  function onLayout(e: LayoutChangeEvent) {
    setWidth(e.nativeEvent.layout.width);
  }

  const legend = series.map((s) => (
    <View key={s.name} style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: s.color }]} />
      <Text style={styles.legendText}>{s.name}</Text>
    </View>
  ));

  return (
    <View onLayout={onLayout} style={styles.wrap}>
      <View style={styles.legend}>{legend}</View>

      {selected !== null && labels[selected] !== undefined ? (
        <Text style={styles.tooltip}>
          {labels[selected]}:{' '}
          {series.map((s) => `${s.name} ${formatValue(s.values[selected] ?? 0)}`).join(', ')}
        </Text>
      ) : null}

      {width > 0 ? (
        <View style={{ width, height }}>
          <Svg width={width} height={height}>
            {ticks.map((t) => {
              const y = TOP_PAD + plotHeight - (t / max) * plotHeight;
              return (
                <Fragment key={`tick-${t}`}>
                  <Line x1={AXIS_WIDTH} x2={width} y1={y} y2={y} stroke={colors.border} strokeWidth={1} />
                  <SvgText
                    x={AXIS_WIDTH - 6}
                    y={y + 4}
                    fontSize={fontSize.caption - 1}
                    fill={colors.textMuted}
                    textAnchor="end"
                  >
                    {formatAxis(t)}
                  </SvgText>
                </Fragment>
              );
            })}

            {labels.map((label, i) => {
              const groupX = AXIS_WIDTH + i * slot + (slot - groupWidth) / 2;
              return (
                <Fragment key={`group-${i}`}>
                  {series.map((s, si) => {
                    const h = barHeight(s.values[i] ?? 0, max, plotHeight);
                    return (
                      <Rect
                        key={`bar-${i}-${s.name}`}
                        x={groupX + si * barWidth + 1}
                        y={TOP_PAD + plotHeight - h}
                        width={Math.max(0, barWidth - 2)}
                        height={h}
                        fill={s.color}
                        opacity={selected === null || selected === i ? 1 : 0.5}
                      />
                    );
                  })}
                  {i % labelStep === 0 ? (
                    <SvgText
                      x={AXIS_WIDTH + i * slot + slot / 2}
                      y={height - 6}
                      fontSize={fontSize.caption - 1}
                      fill={colors.textMuted}
                      textAnchor="middle"
                    >
                      {label}
                    </SvgText>
                  ) : null}
                </Fragment>
              );
            })}
          </Svg>

          {labels.map((label, i) => (
            <Pressable
              key={`tap-${i}`}
              accessibilityRole="button"
              accessibilityLabel={`${label}, ketuk untuk melihat nilai`}
              onPress={() => setSelected((cur) => (cur === i ? null : i))}
              style={[styles.tap, { left: AXIS_WIDTH + i * slot, width: slot, height: height - LABEL_HEIGHT }]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.sm,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: fontSize.caption,
    color: colors.text,
  },
  tooltip: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.text,
  },
  tap: {
    position: 'absolute',
    top: 0,
  },
});
