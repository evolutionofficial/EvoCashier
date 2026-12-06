import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { ListScreen } from '../components/ui/ListScreen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { listCategories, listProducts } from '../repo/productRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { formatPercent, formatRupiah } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'Menu'>;

export function MenuScreen({ navigation }: Props) {
  const db = useDb();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const trimmedSearch = search.trim();

  const { data, loading, error } = useFocusLoad(
    async () => {
      const [categories, products] = await Promise.all([
        listCategories(db),
        listProducts(db, {
          categoryId: categoryId ?? undefined,
          search: trimmedSearch,
        }),
      ]);
      return { categories, products };
    },
    [db, categoryId, trimmedSearch],
  );

  const openNew = () => navigation.navigate(ROUTES.FormMenu, {});
  const noFilter = trimmedSearch === '' && categoryId === null;

  return (
    <View style={styles.root}>
      <ListScreen
        data={data?.products ?? []}
        keyExtractor={(p) => String(p.id)}
        header={
          <>
            <TextField
              label="Cari menu"
              value={search}
              onChangeText={setSearch}
              placeholder="Ketik nama menu"
            />

            {data ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                <Chip label="Semua" selected={categoryId === null} onPress={() => setCategoryId(null)} />
                {data.categories.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    selected={categoryId === c.id}
                    onPress={() => setCategoryId(c.id)}
                  />
                ))}
              </ScrollView>
            ) : null}

            {error ? <Text style={styles.negative}>{error}</Text> : null}
            {loading && !data ? <Text style={styles.muted}>Memuat...</Text> : null}
          </>
        }
        empty={
          data && data.products.length === 0 ? (
            noFilter ? (
              <EmptyState title="Belum ada menu" actionLabel="Tambah menu" onAction={openNew} />
            ) : (
              <EmptyState title="Tidak ada menu yang cocok" />
            )
          ) : null
        }
        renderItem={(p) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate(ROUTES.FormMenu, { id: p.id })}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.rowMain}>
              <Text style={styles.name}>
                {p.name}
                {p.active ? '' : ' (nonaktif)'}
              </Text>
              {p.categoryName ? <Text style={styles.muted}>{p.categoryName}</Text> : null}
              <Text style={styles.muted}>HPP {formatRupiah(p.hpp)}</Text>
            </View>
            <View style={styles.rowSide}>
              <Text style={styles.value}>{formatRupiah(p.price)}</Text>
              <Text style={[styles.margin, p.belowTarget ? styles.negative : null]}>
                Margin {formatPercent(p.margin)}
              </Text>
            </View>
          </Pressable>
        )}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tambah menu"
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
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  muted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  negative: {
    color: colors.negative,
    fontWeight: '600',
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
  margin: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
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
