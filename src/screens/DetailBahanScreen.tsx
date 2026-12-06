import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { getIngredient, listMovements, setIngredientActive } from '../repo/ingredientRepo';
import { colors, fontSize, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatDateID, formatRupiah } from '../utils/format';
import { MOVEMENT_LABEL } from '../utils/labels';
import { formatQty, formatUnitCost } from '../utils/numbers';

type Props = NativeStackScreenProps<RootStackParamList, 'DetailBahan'>;

export function DetailBahanScreen({ navigation, route }: Props) {
  const db = useDb();
  const { id } = route.params;

  const { data, error, loading, reload } = useFocusLoad(
    async () => {
      const [ingredient, movements] = await Promise.all([
        getIngredient(db, id),
        listMovements(db, id),
      ]);
      return { ingredient, movements };
    },
    [db, id],
  );

  const ingredient = data?.ingredient;

  useLayoutEffect(() => {
    navigation.setOptions({ title: ingredient?.name ?? 'Detail bahan' });
  }, [navigation, ingredient?.name]);

  const [toggling, setToggling] = useState(false);

  function confirmToggleActive() {
    if (!ingredient) return;
    const next = !ingredient.active;
    Alert.alert(
      next ? 'Aktifkan bahan' : 'Nonaktifkan bahan',
      next
        ? `Aktifkan "${ingredient.name}"?`
        : `"${ingredient.name}" tidak muncul di pilihan baru. Riwayat tetap tersimpan.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: next ? 'Aktifkan' : 'Nonaktifkan',
          style: next ? 'default' : 'destructive',
          onPress: async () => {
            setToggling(true);
            try {
              await setIngredientActive(db, ingredient.id, next);
              reload();
            } catch (e) {
              showError(e);
            } finally {
              setToggling(false);
            }
          },
        },
      ],
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.negative}>{error}</Text>
      </View>
    );
  }
  if (loading && !data) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Memuat...</Text>
      </View>
    );
  }
  if (!data) return null;

  const { movements } = data;
  const unit = data.ingredient.baseUnit;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <View style={styles.statusRow}>
          {data.ingredient.isLow ? <Badge text="Menipis" tone="negative" /> : null}
          {data.ingredient.active ? null : <Badge text="Nonaktif" />}
        </View>
        <Stat label="Sisa stok" value={`${formatQty(data.ingredient.stockQty)} ${unit}`} />
        <Stat
          label="Harga rata-rata"
          value={`${formatUnitCost(data.ingredient.avgCost)} / ${unit}`}
        />
        <Stat label="Nilai stok" value={formatRupiah(data.ingredient.value)} />
        <Stat label="Batas minimum" value={`${formatQty(data.ingredient.minStock)} ${unit}`} />
      </Card>

      <View style={styles.actions}>
        <View style={styles.actionItem}>
          <Button
            title="Ubah"
            variant="secondary"
            onPress={() => navigation.navigate(ROUTES.FormBahan, { id: data.ingredient.id })}
          />
        </View>
        <View style={styles.actionItem}>
          <Button
            title={data.ingredient.active ? 'Nonaktifkan' : 'Aktifkan'}
            variant={data.ingredient.active ? 'danger' : 'primary'}
            disabled={toggling}
            onPress={confirmToggleActive}
          />
        </View>
      </View>

      <Card>
        <Text style={styles.sectionTitle}>Satuan beli</Text>
        {data.ingredient.units.length === 0 ? (
          <Text style={styles.muted}>Belum ada satuan beli selain {unit}.</Text>
        ) : (
          data.ingredient.units.map((u) => (
            <Text key={u.id} style={styles.body}>
              1 {u.unitName} = {formatQty(u.factorToBase)} {unit}
            </Text>
          ))
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Riwayat pergerakan</Text>
        {movements.length === 0 ? <Text style={styles.muted}>Belum ada pergerakan.</Text> : null}
        {movements.map((m) => (
          <View key={m.id} style={styles.movement}>
            <View style={styles.movementMain}>
              <Text style={styles.body}>
                {formatDateID(m.movedAt)} · {MOVEMENT_LABEL[m.type]}
              </Text>
              {m.reason ? <Text style={styles.muted}>{m.reason}</Text> : null}
            </View>
            <View style={styles.movementSide}>
              <Text style={styles.body}>
                {m.qtyBase > 0 ? '+' : ''}
                {formatQty(m.qtyBase)} {unit}
              </Text>
              <Text style={m.value < 0 ? styles.negative : styles.muted}>
                {formatRupiah(m.value)}
              </Text>
            </View>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xl * 2,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  statusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  stat: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statValue: {
    fontSize: fontSize.body,
    fontWeight: '700',
    color: colors.text,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  actionItem: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  body: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  muted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  negative: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.negative,
  },
  movement: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  movementMain: {
    flex: 1,
    gap: spacing.xs,
  },
  movementSide: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
});
