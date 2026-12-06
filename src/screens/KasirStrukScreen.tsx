import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Screen } from '../components/ui/Screen';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { receiptDataFromSale } from '../receipt/receiptData';
import { buildReceiptText } from '../receipt/receiptText';
import { shareReceiptPdf, shareReceiptText } from '../receipt/share';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { getSaleDetail } from '../repo/saleRepo';
import { colors, fontSize, radius } from '../theme';
import { showError } from '../utils/alert';
import { formatRupiah } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'KasirStruk'>;
type Busy = 'text' | 'pdf' | null;

export function KasirStrukScreen({ navigation, route }: Props) {
  const db = useDb();
  const { saleId, change = 0 } = route.params;
  const { data, loading, error } = useFocusLoad(() => getSaleDetail(db, saleId), [db, saleId]);
  const [busy, setBusy] = useState<Busy>(null);

  const receipt = data ? receiptDataFromSale(data, change) : null;

  const runShare = async (kind: Exclude<Busy, null>) => {
    if (!receipt || busy) return;
    setBusy(kind);
    try {
      if (kind === 'text') {
        await shareReceiptText(receipt);
      } else {
        await shareReceiptPdf(receipt);
      }
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      {error ? <Text style={styles.negative}>{error}</Text> : null}
      {loading && !data && !error ? <Text style={styles.muted}>Memuat...</Text> : null}

      {receipt && change > 0 ? (
        <Card>
          <Text style={styles.label}>Kembalian</Text>
          <Text style={styles.big}>{formatRupiah(change)}</Text>
        </Card>
      ) : null}

      {receipt ? (
        <Card>
          <Text style={styles.label}>No. {receipt.number}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.paper}>
              <Text style={styles.receipt}>{buildReceiptText(receipt)}</Text>
            </View>
          </ScrollView>
        </Card>
      ) : null}

      {busy ? <ActivityIndicator color={colors.primary} /> : null}

      <Button
        title={busy === 'text' ? 'Memproses...' : 'Kirim ke WhatsApp / bagikan teks'}
        disabled={!receipt || busy !== null}
        onPress={() => runShare('text')}
      />
      <Button
        title={busy === 'pdf' ? 'Memproses...' : 'Bagikan PDF'}
        variant="secondary"
        disabled={!receipt || busy !== null}
        onPress={() => runShare('pdf')}
      />
      <Button
        title="Transaksi baru"
        variant="secondary"
        disabled={busy !== null}
        onPress={() => navigation.navigate(ROUTES.Kasir)}
      />
      <Button
        title="Beranda"
        variant="secondary"
        disabled={busy !== null}
        onPress={() => navigation.popToTop()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  big: {
    fontSize: fontSize.big,
    fontWeight: '700',
    color: colors.text,
  },
  paper: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
  },
  receipt: {
    fontFamily: 'monospace',
    fontSize: fontSize.caption,
    lineHeight: 16,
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
});
