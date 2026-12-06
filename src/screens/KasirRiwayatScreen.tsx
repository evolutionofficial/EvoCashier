import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ListScreen } from '../components/ui/ListScreen';
import { TopBar } from '../components/ui/TopBar';
import { useDb } from '../db/DbProvider';
import { SaleStatusBadge } from '../features/kasir/SaleStatusBadge';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { listSales } from '../repo/saleRepo';
import { colors, fontSize, spacing } from '../theme';
import { METHOD_LABEL } from '../utils/labels';
import { formatRupiah, nowIso } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'KasirRiwayat'>;

export function KasirRiwayatScreen({ navigation }: Props) {
  const db = useDb();
  const today = nowIso().slice(0, 10);
  const { data, loading, error } = useFocusLoad(() => listSales(db, { date: today }), [db, today]);

  const live = data?.filter((s) => s.status !== 'void') ?? [];
  const liveTotal = live.reduce((sum, s) => sum + s.total, 0);

  return (
    <View style={styles.root}>
      <TopBar
        title="Riwayat hari ini"
        left={{ label: 'Kembali', onPress: () => navigation.goBack() }}
      />
      <ListScreen
        data={data ?? []}
        keyExtractor={(s) => String(s.id)}
        header={
          <>
            {data ? (
              <Card>
                <Text style={styles.muted}>Transaksi aktif</Text>
                <Text style={styles.big}>
                  {live.length} transaksi • {formatRupiah(liveTotal)}
                </Text>
              </Card>
            ) : null}

            {error ? <Text style={styles.negative}>{error}</Text> : null}
            {loading && !data ? <Text style={styles.muted}>Memuat...</Text> : null}
          </>
        }
        empty={data && data.length === 0 ? <EmptyState title="Belum ada transaksi hari ini" /> : null}
        renderItem={(s) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate(ROUTES.KasirDetail, { saleId: s.id })}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.flex}>
              <Text style={styles.body}>
                {s.number} • {s.soldAt.slice(11, 16)}
              </Text>
              <Text style={styles.muted}>
                {[
                  s.customerName,
                  s.methods.map((m) => METHOD_LABEL[m as keyof typeof METHOD_LABEL] ?? m).join(', '),
                ]
                  .filter(Boolean)
                  .join(' • ') || 'Tanpa pembayaran'}
              </Text>
            </View>
            <View style={styles.end}>
              <Text style={styles.body}>{formatRupiah(s.total)}</Text>
              <SaleStatusBadge status={s.status} />
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  end: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  big: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  body: {
    fontSize: fontSize.body,
    fontWeight: '600',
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
