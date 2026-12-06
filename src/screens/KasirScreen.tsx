import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import { useCart } from '../features/kasir/CartContext';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { listCategories } from '../repo/productRepo';
import { listSellableProducts } from '../repo/saleRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { formatRupiah } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'Kasir'>;

export function KasirScreen({ navigation }: Props) {
  const db = useDb();
  const cart = useCart();
  const { width } = useWindowDimensions();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const trimmedSearch = search.trim();

  const { data, loading, error } = useFocusLoad(
    async () => {
      const [categories, products] = await Promise.all([
        listCategories(db),
        listSellableProducts(db, {
          search: trimmedSearch,
          categoryId: categoryId ?? undefined,
        }),
      ]);
      return { categories, products };
    },
    [db, trimmedSearch, categoryId],
  );

  const columns = width >= 600 ? 3 : 2;
  const noFilter = trimmedSearch === '' && categoryId === null;

  const exit = () => {
    if (cart.lines.length === 0) {
      navigation.popToTop();
      return;
    }
    Alert.alert('Keluar dari kasir?', 'Keranjang akan dikosongkan.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluar',
        style: 'destructive',
        onPress: () => {
          cart.clear();
          navigation.popToTop();
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" onPress={exit} style={({ pressed }) => [pressed && styles.pressed]}>
          <Text style={styles.exit}>Keluar</Text>
        </Pressable>
        <Text style={styles.title}>Kasir</Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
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

        {data && data.products.length === 0 ? (
          noFilter ? (
            <EmptyState
              title="Belum ada menu"
              message="Tambahkan menu dan resep dulu sebelum berjualan."
              actionLabel="Buka Menu"
              onAction={() => navigation.navigate(ROUTES.Menu)}
            />
          ) : (
            <EmptyState title="Tidak ada menu yang cocok" />
          )
        ) : null}

        <View style={styles.grid}>
          {data?.products.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`Tambah ${p.name}`}
              onPress={() => cart.add({ productId: p.id, name: p.name, unitPrice: p.price })}
              style={({ pressed }) => [
                styles.tile,
                { width: `${Math.floor(100 / columns) - 2}%` },
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.tileName} numberOfLines={2}>
                {p.name}
              </Text>
              <Text style={styles.tilePrice}>{formatRupiah(p.price)}</Text>
              {p.outOfStock ? <Badge text="Bahan habis" tone="negative" /> : null}
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <View style={styles.bottomBar}>
        <View style={styles.bottomSummary}>
          <Text style={styles.muted}>{cart.itemCount} item</Text>
          <Text style={styles.total}>{formatRupiah(cart.totals.total)}</Text>
        </View>
        <View style={styles.bottomButton}>
          <Button
            title="Lihat keranjang"
            disabled={cart.lines.length === 0}
            onPress={() => navigation.navigate(ROUTES.KasirKeranjang)}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  exit: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.primary,
  },
  title: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  spacer: {
    width: 56,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  tile: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    minHeight: 96,
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  tileName: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  tilePrice: {
    fontSize: fontSize.body,
    color: colors.primary,
    fontWeight: '700',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  bottomSummary: {
    flex: 1,
  },
  bottomButton: {
    flex: 1,
  },
  total: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  muted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  negative: {
    color: colors.negative,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
});
