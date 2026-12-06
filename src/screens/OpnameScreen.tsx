import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { QtyInput } from '../components/ui/QtyInput';
import { ListScreen } from '../components/ui/ListScreen';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import type { RootStackParamList } from '../navigation/routes';
import { listIngredients } from '../repo/ingredientRepo';
import { UserError } from '../repo/errors';
import {
  previewOpname,
  recordOpname,
  type OpnameCount,
  type OpnameResult,
} from '../repo/stockRepo';
import { colors, fontSize, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatRupiah, nowIso } from '../utils/format';
import { formatQty, parseQty } from '../utils/numbers';

type Props = NativeStackScreenProps<RootStackParamList, 'Opname'>;

/** Typed counts to repo input. Blank rows are skipped, as the card asks. */
function collectCounts(counts: Record<number, string>): OpnameCount[] {
  const out: OpnameCount[] = [];
  for (const [key, text] of Object.entries(counts)) {
    if (text.trim() === '') continue;
    const qty = parseQty(text);
    if (qty === null) {
      throw new UserError('Stok fisik harus berupa angka');
    }
    out.push({ ingredientId: Number(key), countedQty: qty });
  }
  return out;
}

function signedQty(n: number): string {
  if (n === 0) return '0';
  return `${n > 0 ? '+' : '-'}${formatQty(Math.abs(n))}`;
}

function signedRupiah(n: number): string {
  if (n === 0) return 'Rp0';
  return `${n > 0 ? '+' : '-'}${formatRupiah(Math.abs(n))}`;
}

/** Red for a shortage, green for a surplus, muted when there is no difference. */
function toneStyle(n: number) {
  if (n < 0) return styles.negative;
  if (n > 0) return styles.positive;
  return styles.muted;
}

export function OpnameScreen({ navigation }: Props) {
  const db = useDb();
  const ingredients = useFocusLoad(() => listIngredients(db), [db]);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [result, setResult] = useState<OpnameResult | null>(null);
  const [saving, setSaving] = useState(false);

  function updateCount(ingredientId: number, text: string) {
    setCounts((c) => ({ ...c, [ingredientId]: text }));
    setResult(null);
  }

  async function showDiff() {
    try {
      setResult(await previewOpname(db, collectCounts(counts)));
    } catch (e) {
      showError(e);
    }
  }

  async function save() {
    setSaving(true);
    try {
      await recordOpname(db, { at: nowIso(), counts: collectCounts(counts) });
      navigation.goBack();
      Alert.alert('Opname tersimpan', 'Stok sudah disesuaikan dengan hitungan fisik.');
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  function confirmSave() {
    Alert.alert(
      'Simpan opname',
      'Stok akan disesuaikan dan selisih dicatat sebagai rugi atau untung stok.',
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Simpan', onPress: () => void save() },
      ],
    );
  }

  return (
    <ListScreen
      data={ingredients.data ?? []}
      keyExtractor={(row) => String(row.id)}
      header={
        <>
          {ingredients.error ? <Text style={styles.negative}>{ingredients.error}</Text> : null}
          {ingredients.loading && !ingredients.data ? <Text style={styles.muted}>Memuat...</Text> : null}
        </>
      }
      empty={
        ingredients.data && ingredients.data.length === 0 ? (
          <Text style={styles.muted}>Belum ada bahan aktif untuk dihitung.</Text>
        ) : null
      }
      renderItem={(row) => (
        <Card>
          <View style={styles.head}>
            <Text style={styles.name}>{row.name}</Text>
            <Text style={styles.muted}>
              Sistem: {formatQty(row.stockQty)} {row.baseUnit}
            </Text>
          </View>
          <QtyInput
            label={`Stok fisik (${row.baseUnit})`}
            value={counts[row.id] ?? ''}
            onChangeText={(text) => updateCount(row.id, text)}
            placeholder="Kosong = dilewati"
          />
        </Card>
      )}
      footer={
        <>
          {result ? (
            <Card>
              <Text style={styles.title}>Selisih</Text>
              {result.rows.map((r) => (
                <View key={r.ingredientId} style={styles.line}>
                  <Text style={styles.name}>{r.name}</Text>
                  <View style={styles.side}>
                    <Text style={[styles.value, toneStyle(r.diff)]}>
                      {signedQty(r.diff)} {r.baseUnit}
                    </Text>
                    <Text style={[styles.money, toneStyle(r.value)]}>{signedRupiah(r.value)}</Text>
                  </View>
                </View>
              ))}
              <View style={styles.total}>
                <Text style={styles.title}>Total nilai selisih</Text>
                <Text style={[styles.value, toneStyle(result.totalValue)]}>
                  {signedRupiah(result.totalValue)}
                </Text>
              </View>
            </Card>
          ) : null}

          <Button title="Lihat selisih" variant="secondary" onPress={showDiff} />
          <Button title="Simpan opname" onPress={confirmSave} disabled={saving} />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  head: {
    gap: spacing.xs,
  },
  name: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  title: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  value: {
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  money: {
    fontSize: fontSize.caption,
    fontWeight: '600',
  },
  muted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  negative: {
    color: colors.negative,
    fontWeight: '600',
  },
  positive: {
    color: colors.positive,
    fontWeight: '600',
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  side: {
    alignItems: 'flex-end',
  },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
});
