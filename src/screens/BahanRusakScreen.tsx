import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { PickerField } from '../components/ui/PickerField';
import { QtyInput } from '../components/ui/QtyInput';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { listIngredients, getIngredient, type IngredientDetail } from '../repo/ingredientRepo';
import { UserError } from '../repo/errors';
import { listWaste, recordWaste } from '../repo/stockRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatDateID, formatRupiah, nowIso } from '../utils/format';
import { formatQty, parseQty } from '../utils/numbers';

const REASONS = ['Kadaluarsa', 'Tumpah', 'Gosong', 'Rusak', 'Lainnya'];
const OTHER_REASON = 'Lainnya';

/** Conversion factor of a unit to the base unit, or null when it is not one of this ingredient's units. */
function factorFor(ingredient: IngredientDetail, unitName: string): number | null {
  if (unitName === ingredient.baseUnit) return 1;
  return ingredient.units.find((u) => u.unitName === unitName)?.factorToBase ?? null;
}

export function BahanRusakScreen() {
  const db = useDb();
  const list = useFocusLoad(
    async () => ({
      ingredients: await listIngredients(db),
      waste: await listWaste(db),
    }),
    [db],
  );

  const [ingredient, setIngredient] = useState<IngredientDetail | null>(null);
  const [unitName, setUnitName] = useState<string | null>(null);
  const [qtyText, setQtyText] = useState('');
  const [reasonChoice, setReasonChoice] = useState<string | null>(null);
  const [reasonOther, setReasonOther] = useState('');
  const [saving, setSaving] = useState(false);

  const qty = parseQty(qtyText);
  const factor = ingredient && unitName ? factorFor(ingredient, unitName) : null;
  const lossValue =
    ingredient && factor !== null && qty !== null && qty > 0
      ? qty * factor * ingredient.avgCost
      : null;
  const reason = reasonChoice === OTHER_REASON ? reasonOther : (reasonChoice ?? '');

  async function pickIngredient(key: string) {
    try {
      const detail = await getIngredient(db, Number(key));
      setIngredient(detail);
      setUnitName(detail.baseUnit);
    } catch (e) {
      showError(e);
    }
  }

  function resetForm() {
    setIngredient(null);
    setUnitName(null);
    setQtyText('');
    setReasonChoice(null);
    setReasonOther('');
  }

  async function save() {
    setSaving(true);
    try {
      if (ingredient === null || unitName === null) {
        throw new UserError('Pilih bahan dulu');
      }
      if (qty === null) {
        throw new UserError('Jumlah harus berupa angka');
      }
      const result = await recordWaste(db, {
        ingredientId: ingredient.id,
        qty,
        unitName,
        reason,
        at: nowIso(),
      });
      Alert.alert(
        'Tercatat',
        `${formatQty(result.qtyBase)} ${ingredient.baseUnit} ${ingredient.name} dicatat sebagai bahan rusak (${formatRupiah(result.value)}).`,
      );
      resetForm();
      list.reload();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  const ingredientItems = (list.data?.ingredients ?? []).map((i) => ({
    key: String(i.id),
    label: i.name,
    hint: `Satuan ${i.baseUnit}`,
  }));
  const unitItems = ingredient
    ? [
        { key: ingredient.baseUnit, label: ingredient.baseUnit, hint: 'Satuan dasar' },
        ...ingredient.units.map((u) => ({
          key: u.unitName,
          label: u.unitName,
          hint: `1 ${u.unitName} = ${formatQty(u.factorToBase)} ${ingredient.baseUnit}`,
        })),
      ]
    : [];

  return (
    <Screen>
      <PickerField
        label="Bahan"
        displayValue={ingredient?.name ?? null}
        placeholder="Pilih bahan"
        items={ingredientItems}
        onSelect={(key) => void pickIngredient(key)}
      />

      <View style={styles.row}>
        <View style={styles.flex}>
          <QtyInput
            label="Jumlah"
            value={qtyText}
            onChangeText={setQtyText}
            placeholder="Contoh: 30"
          />
        </View>
        <View style={styles.flex}>
          <PickerField
            label="Satuan"
            displayValue={unitName}
            placeholder="Pilih satuan"
            items={unitItems}
            onSelect={setUnitName}
          />
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Alasan</Text>
        <View style={styles.chipRow}>
          {REASONS.map((r) => (
            <Chip key={r} label={r} selected={reasonChoice === r} onPress={() => setReasonChoice(r)} />
          ))}
        </View>
      </View>

      {reasonChoice === OTHER_REASON ? (
        <TextField
          label="Alasan lain"
          value={reasonOther}
          onChangeText={setReasonOther}
          placeholder="Tulis alasannya"
        />
      ) : null}

      <Card>
        <Text style={styles.label}>Nilai kerugian</Text>
        <Text style={styles.bigValue}>{lossValue === null ? '-' : formatRupiah(lossValue)}</Text>
        <Text style={styles.hint}>Jumlah dikali harga rata-rata bahan.</Text>
      </Card>

      <Button
        title="Simpan"
        onPress={save}
        disabled={saving || ingredient === null}
      />

      <Text style={styles.sectionTitle}>Riwayat bahan rusak</Text>
      {list.data && list.data.waste.length === 0 ? (
        <Text style={styles.hint}>Belum ada catatan bahan rusak.</Text>
      ) : null}
      {list.data?.waste.map((w) => (
        <View key={w.id} style={styles.entry}>
          <View style={styles.entryMain}>
            <Text style={styles.name}>{w.ingredientName}</Text>
            <Text style={styles.hint}>
              {formatDateID(w.movedAt)}
              {w.reason ? ` · ${w.reason}` : ''}
            </Text>
          </View>
          <View style={styles.entrySide}>
            <Text style={styles.value}>
              {formatQty(w.qtyBase)} {w.baseUnit}
            </Text>
            <Text style={styles.negative}>{formatRupiah(w.value)}</Text>
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flex: {
    flex: 1,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  bigValue: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
  },
  hint: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
    marginTop: spacing.sm,
  },
  entry: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  entryMain: {
    flex: 1,
    gap: spacing.xs,
  },
  entrySide: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  name: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  value: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  negative: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.negative,
  },
});
