import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import {
  Alert,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { MoneyInput } from '../components/ui/MoneyInput';
import { TextField } from '../components/ui/TextField';
import { TopBar } from '../components/ui/TopBar';
import { useDb } from '../db/DbProvider';
import type { Db } from '../db/types';
import { useCart } from '../features/kasir/CartContext';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { listCategories } from '../repo/productRepo';
import { listSellableProducts } from '../repo/saleRepo';
import {
  getActiveShift,
  getLastClosedShift,
  openShift,
  type ShiftRow,
} from '../repo/shiftRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatRupiah, nowIso } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'Kasir'>;

interface KasirData {
  shift: ShiftRow | null;
  /** Cash counted at the end of the last shift; suggested as the next opening cash. */
  suggestedOpening: number;
  categories: { id: number; name: string }[];
  products: Awaited<ReturnType<typeof listSellableProducts>>;
}

async function loadKasir(
  db: Db,
  search: string,
  categoryId: number | null,
): Promise<KasirData> {
  const shift = await getActiveShift(db);
  if (!shift) {
    const last = await getLastClosedShift(db);
    return { shift: null, suggestedOpening: last?.countedCash ?? 0, categories: [], products: [] };
  }
  const [categories, products] = await Promise.all([
    listCategories(db),
    listSellableProducts(db, { search, categoryId: categoryId ?? undefined }),
  ]);
  return { shift, suggestedOpening: 0, categories, products };
}

export function KasirScreen({ navigation }: Props) {
  const db = useDb();
  const cart = useCart();
  const { width } = useWindowDimensions();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const trimmedSearch = search.trim();

  const { data, loading, error, reload } = useFocusLoad(
    () => loadKasir(db, trimmedSearch, categoryId),
    [db, trimmedSearch, categoryId],
  );

  const columns = width >= 600 ? 3 : 2;
  const noFilter = trimmedSearch === '' && categoryId === null;
  const shiftOpen = data !== null && data.shift !== null;

  const hasCartItems = cart.lines.length > 0;
  const clearCart = cart.clear;

  const exit = useCallback(() => {
    if (!hasCartItems) {
      navigation.popToTop();
      return;
    }
    Alert.alert('Keluar dari kasir?', 'Keranjang akan dikosongkan.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluar',
        style: 'destructive',
        onPress: () => {
          clearCart();
          navigation.popToTop();
        },
      },
    ]);
  }, [hasCartItems, clearCart, navigation]);

  // Hardware back: with items in the cart, ask first, the same as the Keluar button.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!hasCartItems) {
          return false;
        }
        exit();
        return true;
      });
      return () => subscription.remove();
    }, [hasCartItems, exit]),
  );

  const rightActions = shiftOpen
    ? [
        { label: 'Riwayat', onPress: () => navigation.navigate(ROUTES.KasirRiwayat) },
        { label: 'Tutup kasir', onPress: () => navigation.navigate(ROUTES.KasirTutup) },
      ]
    : [];

  return (
    <View style={styles.root}>
      <TopBar title="Kasir" left={{ label: 'Keluar', onPress: exit }} right={rightActions} />

      {data && !shiftOpen ? (
        <OpenShiftView
          suggestedOpening={data.suggestedOpening}
          onOpened={reload}
        />
      ) : (
        <>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
            {data?.shift ? (
              <Text style={styles.muted}>
                Dibuka {data.shift.openedAt.slice(11, 16)} • Modal {formatRupiah(data.shift.openingCash)}
              </Text>
            ) : null}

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
        </>
      )}
    </View>
  );
}

/** Shown while the cashier is closed: asks for the opening cash in the drawer. */
function OpenShiftView({
  suggestedOpening,
  onOpened,
}: {
  suggestedOpening: number;
  onOpened: () => void;
}) {
  const db = useDb();
  const [openingCash, setOpeningCash] = useState<number | null>(suggestedOpening);
  const [saving, setSaving] = useState(false);

  const open = async () => {
    setSaving(true);
    try {
      await openShift(db, { openingCash: openingCash ?? 0, at: nowIso() });
      onOpened();
    } catch (e) {
      showError(e);
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={styles.heading}>Buka kasir</Text>
        <Text style={styles.muted}>Hitung uang tunai di laci, lalu masukkan jumlahnya sebagai modal awal.</Text>
        <MoneyInput
          label="Modal awal laci"
          value={openingCash}
          placeholder="0"
          onChange={setOpeningCash}
        />
        <Button title={saving ? 'Membuka...' : 'Buka kasir'} disabled={saving} onPress={open} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  heading: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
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
