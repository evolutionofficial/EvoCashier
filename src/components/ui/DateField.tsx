import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing } from '../../theme';
import { isoFromParts, type DateParts } from '../../utils/dates';
import { formatDateID } from '../../utils/format';
import { QtyInput } from './QtyInput';

interface Props {
  value: DateParts;
  onChange: (value: DateParts) => void;
  /** Optional caption above the three inputs, e.g. "Dari". */
  label?: string;
}

/** Day, month and year inputs with a preview of the typed date. Parse the result with isoFromParts. */
export function DateField({ value, onChange, label }: Props) {
  const iso = isoFromParts(value);
  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.row}>
        <View style={styles.cell}>
          <QtyInput
            label="Tanggal"
            value={value.day}
            onChangeText={(day) => onChange({ ...value, day })}
          />
        </View>
        <View style={styles.cell}>
          <QtyInput
            label="Bulan"
            value={value.month}
            onChangeText={(month) => onChange({ ...value, month })}
          />
        </View>
        <View style={styles.cellWide}>
          <QtyInput
            label="Tahun"
            value={value.year}
            onChangeText={(year) => onChange({ ...value, year })}
          />
        </View>
      </View>
      <Text style={styles.hint}>{iso ? formatDateID(iso) : 'Tanggal belum valid'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xs,
  },
  label: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  cell: {
    flex: 1,
  },
  cellWide: {
    flex: 1.5,
  },
  hint: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
});
