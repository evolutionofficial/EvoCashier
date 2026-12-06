import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ListScreen } from '../components/ui/ListScreen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { inventorySummary, listIngredients } from '../repo/ingredientRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { formatRupiah } from '../utils/format';
import { formatQty } from '../utils/numbers';

type Props = NativeStackScreenProps<RootStackParamList, 'Stok'>;

export function StokScreen({ navigation }: Props) {
  const db = useDb();
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const trimmedSearch = search.trim();

  const { data, loading, error } = useFocusLoad(
    async () => {
      const [rows, summary] = await Promise.all([
        listIngredients(db, { includeInactive: showInactive, search: trimmedSearch }),
        inventorySummary(db),
      ]);
      return { rows, summary };
    },
    [db, showInactive, trimmedSearch],
  );

  const openNew = () => navigation.navigate(ROUTES.FormBahan, {});

  return (
    <View style={styles.root}>
      <ListScreen
        data={data?.rows ?? []}
        keyExtractor={(row) => String(row.id)}
        header={
          <>
            {data ? (
              <Card>
                <Text style={styles.summaryLabel}>Total nilai persediaan</Text>
                <Text style={styles.summaryValue}>{formatRupiah(data.summary.totalValue)}</Text>
                <Text
                  style={[
                    styles.summaryLabel,
                    data.summary.lowCount > 0 ? styles.negative : null,
                  ]}
                >
                  Bahan menipis: {data.summary.lowCount}
                </Text>
              </Card>
            ) : null}

            <TextField
              label="Cari bahan"
              value={search}
              onChangeText={setSearch}
              placeholder="Ketik nama bahan"
            />

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Tampilkan nonaktif</Text>
              <Switch value={showInactive} onValueChange={setShowInactive} />
            </View>

            {error ? <Text style={styles.negative}>{error}</Text> : null}
            {loading && !data ? <Text style={styles.muted}>Memuat...</Text> : null}
          </>
        }
        empty={
          data && data.rows.length === 0 ? (
            trimmedSearch === '' ? (
              <EmptyState title="Belum ada bahan" actionLabel="Tambah bahan" onAction={openNew} />
            ) : (
              <EmptyState title="Tidak ada bahan yang cocok" />
            )
          ) : null
        }
        renderItem={(row) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate(ROUTES.DetailBahan, { id: row.id })}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.rowMain}>
              <Text style={styles.name}>
                {row.name}
                {row.active ? '' : ' (nonaktif)'}
              </Text>
              <Text style={styles.muted}>
                {formatQty(row.stockQty)} {row.baseUnit}
              </Text>
            </View>
            <View style={styles.rowSide}>
              <Text style={styles.value}>{formatRupiah(row.value)}</Text>
              {row.isLow ? <Badge text="Menipis" tone="negative" /> : null}
            </View>
          </Pressable>
        )}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tambah bahan"
        onPress={openNew}
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
      >
        <Ionicons name="add" size={28} color={colors.primaryText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  summaryLabel: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  summaryValue: {
    fontSize: fontSize.big,
    fontWeight: '700',
    color: colors.text,
  },
  negative: {
    color: colors.negative,
    fontWeight: '600',
  },
  muted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchLabel: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  row: {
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
  pressed: {
    opacity: 0.7,
  },
  rowMain: {
    flex: 1,
    gap: spacing.xs,
  },
  rowSide: {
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
  fab: {
    position: 'absolute',
    right: spacing.xl,
    bottom: spacing.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
});
