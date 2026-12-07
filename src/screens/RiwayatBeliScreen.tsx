import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Screen } from '../components/ui/Screen';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { getPurchase, listPurchases, type PurchaseDetail } from '../repo/purchaseRepo';
import { colors, fontSize, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatDateID, formatRupiah } from '../utils/format';
import { METHOD_LABEL } from '../utils/labels';
import { formatQty } from '../utils/numbers';
import { AppModal } from '../components/ui/AppModal';

export function RiwayatBeliScreen() {
  const db = useDb();
  const [detail, setDetail] = useState<PurchaseDetail | null>(null);
  const list = useFocusLoad(() => listPurchases(db), [db]);

  async function open(id: number) {
    try {
      setDetail(await getPurchase(db, id));
    } catch (e) {
      showError(e);
    }
  }

  return (
    <Screen>
      {list.error ? <Text style={styles.negative}>{list.error}</Text> : null}
      {list.data && list.data.length === 0 ? (
        <EmptyState title="Belum ada pembelian" message="Nota pembelian bahan akan muncul di sini." />
      ) : null}

      {list.data?.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          onPress={() => open(p.id)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={styles.flex}>
            <Text style={styles.body}>
              {formatDateID(p.purchasedAt)} · {p.supplierName ?? 'Tanpa pemasok'}
            </Text>
            <Text style={styles.muted}>{p.itemCount} item</Text>
          </View>
          <View style={styles.side}>
            <Text style={styles.body}>{formatRupiah(p.total)}</Text>
            {p.outstanding > 0 ? (
              <Badge text={`Hutang ${formatRupiah(p.outstanding)}`} tone="negative" />
            ) : null}
          </View>
        </Pressable>
      ))}

      <AppModal visible={detail !== null} onRequestClose={() => setDetail(null)}>
        {detail ? (
          <ScrollView style={styles.modal} contentContainerStyle={styles.modalContent}>
            <Text style={styles.title}>{formatDateID(detail.purchasedAt)}</Text>
            <Text style={styles.muted}>Pemasok: {detail.supplierName ?? 'Tanpa pemasok'}</Text>
            {detail.note ? <Text style={styles.muted}>Catatan: {detail.note}</Text> : null}

            <Card>
              {detail.items.map((item, idx) => (
                <View key={idx} style={styles.itemRow}>
                  <View style={styles.flex}>
                    <Text style={styles.body}>{item.ingredientName}</Text>
                    <Text style={styles.muted}>
                      {formatQty(item.qty)} {item.unitName} = {formatQty(item.qtyBase)} satuan dasar
                    </Text>
                  </View>
                  <Text style={styles.body}>{formatRupiah(item.totalPrice)}</Text>
                </View>
              ))}
              <View style={styles.itemRow}>
                <Text style={styles.title}>Total</Text>
                <Text style={styles.title}>{formatRupiah(detail.total)}</Text>
              </View>
            </Card>

            <Card>
              <Text style={styles.body}>Dibayar: {formatRupiah(detail.paidAmount)}</Text>
              <Text style={styles.body}>Hutang: {formatRupiah(detail.outstanding)}</Text>
              {detail.payments.map((p) => (
                <Text key={p.id} style={styles.muted}>
                  {formatDateID(p.paidAt)} · {METHOD_LABEL[p.method]} · {formatRupiah(p.amount)}
                </Text>
              ))}
            </Card>

            <Button title="Tutup" variant="secondary" onPress={() => setDetail(null)} />
          </ScrollView>
        ) : null}
      </AppModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  pressed: {
    opacity: 0.7,
  },
  flex: {
    flex: 1,
    gap: spacing.xs,
  },
  side: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  modal: {
    flex: 1,
    backgroundColor: colors.background,
  },
  modalContent: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  title: {
    fontSize: fontSize.title,
    fontWeight: '700',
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
    fontSize: fontSize.body,
    color: colors.negative,
  },
});
