import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { QtyInput } from '../components/ui/QtyInput';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import type { Db } from '../db/types';
import {
  addUnit,
  createIngredient,
  getIngredient,
  removeUnit,
  updateIngredient,
  type BaseUnit,
  type IngredientUnit,
  type UnitInput,
} from '../repo/ingredientRepo';
import { UserError } from '../repo/errors';
import type { RootStackParamList } from '../navigation/routes';
import { colors, fontSize, radius, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatQty, parseQty } from '../utils/numbers';

type Props = NativeStackScreenProps<RootStackParamList, 'FormBahan'>;

const BASE_UNITS: BaseUnit[] = ['g', 'ml', 'pcs'];

interface NewUnitRow {
  key: number;
  unitName: string;
  factor: string;
}

/** Turns typed unit rows into inputs. Rows left completely blank are ignored. */
function collectUnits(rows: NewUnitRow[]): UnitInput[] {
  const out: UnitInput[] = [];
  for (const row of rows) {
    const name = row.unitName.trim();
    const factorText = row.factor.trim();
    if (name === '' && factorText === '') continue;
    const factor = parseQty(factorText);
    if (name === '' || factor === null || factor <= 0) {
      throw new UserError('Isi nama dan jumlah satuan dasar untuk setiap satuan beli');
    }
    out.push({ unitName: name, factorToBase: factor });
  }
  return out;
}

export function FormBahanScreen({ navigation, route }: Props) {
  const db = useDb();
  const id = route.params?.id;
  const isEdit = id !== undefined;

  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [baseUnit, setBaseUnit] = useState<BaseUnit>('g');
  const [minStock, setMinStock] = useState('');
  const [existingUnits, setExistingUnits] = useState<IngredientUnit[]>([]);
  const [newUnits, setNewUnits] = useState<NewUnitRow[]>([]);
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(1);

  useLayoutEffect(() => {
    navigation.setOptions({ title: isEdit ? 'Ubah Bahan' : 'Tambah Bahan' });
  }, [navigation, isEdit]);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;
    getIngredient(db, id).then(
      (d) => {
        if (cancelled) return;
        setName(d.name);
        setBaseUnit(d.baseUnit);
        setMinStock(formatQty(d.minStock));
        setExistingUnits(d.units);
        setLoading(false);
      },
      (e: unknown) => {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [db, id]);

  function addNewUnitRow() {
    setNewUnits((rows) => [...rows, { key: nextKey.current++, unitName: '', factor: '' }]);
  }

  function updateNewUnit(key: number, patch: Partial<Omit<NewUnitRow, 'key'>>) {
    setNewUnits((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function removeNewUnit(key: number) {
    setNewUnits((rows) => rows.filter((r) => r.key !== key));
  }

  function confirmRemoveExisting(unit: IngredientUnit) {
    Alert.alert('Hapus satuan', `Hapus satuan "${unit.unitName}"?`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          try {
            await removeUnit(db, unit.id);
            setExistingUnits((units) => units.filter((u) => u.id !== unit.id));
          } catch (e) {
            showError(e);
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  }

  async function save() {
    setSaving(true);
    try {
      const min = minStock.trim() === '' ? 0 : parseQty(minStock);
      if (min === null) {
        throw new UserError('Batas stok minimum harus berupa angka');
      }
      const units = collectUnits(newUnits);
      if (id === undefined) {
        await createIngredient(db, { name, baseUnit, minStock: min, units });
      } else {
        await saveExisting(db, id, { name, minStock: min, units });
      }
      navigation.goBack();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.negative}>{loadError}</Text>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Memuat...</Text>
      </View>
    );
  }

  return (
    <Screen>
      <TextField
        label="Nama bahan"
        value={name}
        onChangeText={setName}
        placeholder="Contoh: Tepung terigu"
      />

      <View style={styles.field}>
        <Text style={styles.label}>Satuan dasar</Text>
        <View style={styles.chipRow}>
          {BASE_UNITS.map((u) => (
            <Chip
              key={u}
              label={u}
              selected={baseUnit === u}
              onPress={isEdit ? undefined : () => setBaseUnit(u)}
            />
          ))}
        </View>
        <Text style={styles.hint}>
          {isEdit
            ? 'Satuan dasar tidak bisa diubah setelah bahan dibuat.'
            : 'Stok dan resep dihitung dalam satuan ini.'}
        </Text>
      </View>

      <QtyInput
        label={`Batas stok minimum (${baseUnit})`}
        value={minStock}
        onChangeText={setMinStock}
        placeholder="0"
        hint="Kosongkan atau 0 jika tidak perlu peringatan."
      />

      <Card>
        <Text style={styles.sectionTitle}>Satuan beli</Text>
        <Text style={styles.hint}>
          {isEdit
            ? 'Satuan yang dipakai saat membeli bahan ini.'
            : 'Contoh: 1 kg = 1000 g. Isi jumlah satuan dasar untuk setiap satuan beli.'}
        </Text>

        {existingUnits.map((unit) => (
          <View key={unit.id} style={styles.unitRow}>
            <Text style={styles.unitText}>
              1 {unit.unitName} = {formatQty(unit.factorToBase)} {baseUnit}
            </Text>
            <Pressable accessibilityRole="button" disabled={saving} onPress={() => confirmRemoveExisting(unit)}>
              <Text style={styles.remove}>Hapus</Text>
            </Pressable>
          </View>
        ))}

        {newUnits.map((row) => (
          <View key={row.key} style={styles.newUnit}>
            <TextField
              label="Nama satuan beli"
              value={row.unitName}
              onChangeText={(text) => updateNewUnit(row.key, { unitName: text })}
              placeholder="Contoh: kg"
            />
            <QtyInput
              label={`Isi satuan dasar dalam 1 ${row.unitName.trim() || 'satuan'} (${baseUnit})`}
              value={row.factor}
              onChangeText={(text) => updateNewUnit(row.key, { factor: text })}
              placeholder="Contoh: 1000"
            />
            <Pressable accessibilityRole="button" onPress={() => removeNewUnit(row.key)}>
              <Text style={styles.remove}>Hapus baris ini</Text>
            </Pressable>
          </View>
        ))}

        <Button title="Tambah satuan beli" variant="secondary" onPress={addNewUnitRow} />
      </Card>

      <Button
        title="Simpan"
        onPress={save}
        disabled={saving || name.trim() === ''}
      />
    </Screen>
  );
}

/** Edit mode: name and minimum stock, then any new unit rows, in one transaction. */
async function saveExisting(
  db: Db,
  id: number,
  input: { name: string; minStock: number; units: UnitInput[] },
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await updateIngredient(db, id, { name: input.name, minStock: input.minStock });
    for (const unit of input.units) {
      await addUnit(db, id, unit);
    }
  });
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.background,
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
    gap: spacing.sm,
  },
  hint: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  muted: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  negative: {
    fontSize: fontSize.body,
    color: colors.negative,
  },
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  unitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
  },
  unitText: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  remove: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.negative,
  },
  newUnit: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
