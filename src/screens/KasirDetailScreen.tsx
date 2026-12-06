import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { TopBar } from '../components/ui/TopBar';
import { useDb } from '../db/DbProvider';
import { SaleStatusBadge } from '../features/kasir/SaleStatusBadge';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { receiptDataFromSale } from '../receipt/receiptData';
import { shareReceiptPdf, shareReceiptText } from '../receipt/share';
import type { RootStackParamList } from '../navigation/routes';
import { getSaleDetail, voidSale } from '../repo/saleRepo';
import { colors, fontSize, spacing } from '../theme';
import { showError } from '../utils/alert';
import { METHOD_LABEL } from '../utils/labels';
import { formatDateTimeID, formatRupiah, nowIso } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'KasirDetail'>;

export function KasirDetailScreen({ navigation, route }: Props) {
  const db = useDb();
  const { saleId } = route.params;
  const { data, loading, error, reload } = useFocusLoad(() => getSaleDetail(db, saleId), [db, saleId]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const share = async (kind: 'text' | 'pdf') => {
    if (!data || busy) return;
    setBusy(true);
    try {
      const receipt = receiptDataFromSale(data);
      if (kind === 'text') {
        await shareReceiptText(receipt);
      } else {
        await shareReceiptPdf(receipt);
      }
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const cancelSale = () => {
    Alert.alert(
      'Batalkan transaksi?',
      'Transaksi ini dibatalkan. Stok bahan akan dikembalikan.',
      [
        { text: 'Tidak', style: 'cancel' },
        {
          text: 'Ya, batalkan',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await voidSale(db, { saleId, at: nowIso(), reason });
              setReason('');
              reload();
            } catch (e) {
              showError(e);
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <TopBar title="Transaksi" left={{ label: 'Kembali', onPress: () => navigation.goBack() }} />
      <Screen>
        {error ? <Text style={styles.negative}>{error}</Text> : null}
        {loading && !data && !error ? <Text style={styles.muted}>Memuat...</Text> : null}

        {data ? (
          <>
            <Card>
              <View style={styles.headRow}>
                <Text style={styles.heading}>{data.number}</Text>
                <SaleStatusBadge status={data.status} />
              </View>
              <Text style={styles.muted}>{formatDateTimeID(data.soldAt)}</Text>
              {data.customerName ? <Text style={styles.body}>Pelanggan: {data.customerName}</Text> : null}
              {data.note ? <Text style={styles.muted}>Catatan: {data.note}</Text> : null}
            </Card>

            <Card>
              {data.items.map((item, i) => (
                <View key={i} style={styles.lineBlock}>
                  <View style={styles.row}>
                    <Text style={[styles.body, styles.flex]}>{item.name}</Text>
                    <Text style={styles.body}>{formatRupiah(item.lineTotal)}</Text>
                  </View>
                  <Text style={styles.muted}>
                    {item.qty} x {formatRupiah(item.unitPrice)}
                    {item.itemNote ? ` • ${item.itemNote}` : ''}
                  </Text>
                </View>
              ))}
              <View style={styles.row}>
                <Text style={styles.muted}>Subtotal</Text>
                <Text style={styles.body}>{formatRupiah(data.subtotal)}</Text>
              </View>
              {data.discount > 0 ? (
                <View style={styles.row}>
                  <Text style={styles.muted}>Diskon</Text>
                  <Text style={styles.body}>-{formatRupiah(data.discount)}</Text>
                </View>
              ) : null}
              {data.extraFee > 0 ? (
                <View style={styles.row}>
                  <Text style={styles.muted}>Biaya tambahan</Text>
                  <Text style={styles.body}>{formatRupiah(data.extraFee)}</Text>
                </View>
              ) : null}
              <View style={styles.row}>
                <Text style={styles.heading}>Total</Text>
                <Text style={styles.heading}>{formatRupiah(data.total)}</Text>
              </View>
              {data.payments.map((p, i) => (
                <View key={i} style={styles.row}>
                  <Text style={styles.muted}>{METHOD_LABEL[p.method]}</Text>
                  <Text style={styles.body}>{formatRupiah(p.amount)}</Text>
                </View>
              ))}
              {data.outstanding > 0 ? (
                <View style={styles.row}>
                  <Text style={styles.negative}>Sisa kasbon</Text>
                  <Text style={styles.negative}>{formatRupiah(data.outstanding)}</Text>
                </View>
              ) : null}
            </Card>

            <Button
              title="Kirim ulang struk (teks)"
              disabled={busy}
              onPress={() => share('text')}
            />
            <Button
              title="Kirim ulang struk (PDF)"
              variant="secondary"
              disabled={busy}
              onPress={() => share('pdf')}
            />

            {data.status !== 'void' ? (
              <Card>
                <TextField
                  label="Alasan pembatalan (opsional)"
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Contoh: salah input"
                />
                <Button
                  title={busy ? 'Memproses...' : 'Batalkan transaksi'}
                  variant="danger"
                  disabled={busy}
                  onPress={cancelSale}
                />
              </Card>
            ) : null}
          </>
        ) : null}
      </Screen>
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
  },
  headRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lineBlock: {
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  heading: {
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
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.negative,
  },
});
