import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { MoneyInput } from '../components/ui/MoneyInput';
import { Screen } from '../components/ui/Screen';
import { TopBar } from '../components/ui/TopBar';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { collectDailyDocument } from '../export/collect';
import { shareReportPdf, shareReportXlsx } from '../export/share';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { closeShift, getActiveShift, getShiftSummary, type ShiftSummary } from '../repo/shiftRepo';
import { colors, fontSize, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatRupiah, nowIso } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'KasirTutup'>;

export function KasirTutupScreen({ navigation }: Props) {
  const db = useDb();
  const { data, loading, error } = useFocusLoad(async () => {
    const shift = await getActiveShift(db);
    if (!shift) return null;
    return getShiftSummary(db, shift.id);
  }, [db]);

  const [countedCash, setCountedCash] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [finished, setFinished] = useState<ShiftSummary | null>(null);
  const [exporting, setExporting] = useState(false);

  const summary = finished ?? data;
  const expected = summary?.expectedCash ?? 0;
  const counted = finished ? finished.countedCash : countedCash;
  const difference = counted === null ? null : counted - expected;

  const toHome = () => navigation.navigate(ROUTES.Beranda);

  // Exports the whole day of the shift, not only this shift.
  async function exportDaily(kind: 'pdf' | 'xlsx') {
    if (!finished) return;
    setExporting(true);
    try {
      const doc = await collectDailyDocument(db, finished.openedAt.slice(0, 10));
      if (kind === 'pdf') {
        await shareReportPdf(doc);
      } else {
        await shareReportXlsx(doc);
      }
    } catch (e) {
      showError(e);
    } finally {
      setExporting(false);
    }
  }

  const confirmClose = () => {
    if (!data || countedCash === null) return;
    Alert.alert(
      'Tutup kasir?',
      `Uang fisik ${formatRupiah(countedCash)}, seharusnya ${formatRupiah(data.expectedCash)}. Kasir akan ditutup.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Tutup kasir',
          style: 'destructive',
          onPress: async () => {
            setClosing(true);
            try {
              const result = await closeShift(db, {
                shiftId: data.shiftId,
                countedCash,
                at: nowIso(),
              });
              setFinished(result);
            } catch (e) {
              showError(e);
            } finally {
              setClosing(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <TopBar title="Tutup kasir" left={{ label: 'Kembali', onPress: () => navigation.goBack() }} />
      <Screen>
        {error ? <Text style={styles.negative}>{error}</Text> : null}
        {loading && !data && !finished && !error ? <Text style={styles.muted}>Memuat...</Text> : null}

        {!loading && !summary ? (
          <EmptyState
            title="Kasir sudah tertutup"
            actionLabel="Beranda"
            onAction={toHome}
          />
        ) : null}

        {summary ? (
          <>
            <Card>
              <Text style={styles.heading}>Ringkasan</Text>
              <Row label="Modal awal" value={formatRupiah(summary.openingCash)} />
              <Row label="Jumlah transaksi" value={String(summary.salesCount)} />
              <Row label="Transaksi batal" value={String(summary.voidCount)} />
              <Row label="Penjualan bersih" value={formatRupiah(summary.netSales)} />
              <Row label="Tunai" value={formatRupiah(summary.byMethod.cash)} />
              <Row label="QRIS" value={formatRupiah(summary.byMethod.qris)} />
              <Row label="Transfer" value={formatRupiah(summary.byMethod.transfer)} />
            </Card>

            <Card>
              <Row label="Uang seharusnya di laci" value={formatRupiah(expected)} strong />

              {finished ? (
                <Row label="Uang fisik terhitung" value={formatRupiah(finished.countedCash ?? 0)} strong />
              ) : (
                <MoneyInput
                  label="Uang fisik terhitung"
                  value={countedCash}
                  placeholder="0"
                  onChange={setCountedCash}
                />
              )}

              {difference === null ? (
                <Text style={styles.muted}>Isi uang fisik untuk melihat selisih.</Text>
              ) : (
                <Text
                  style={[
                    styles.diff,
                    difference > 0 ? styles.positive : difference < 0 ? styles.negative : styles.muted,
                  ]}
                >
                  {difference > 0
                    ? `Lebih ${formatRupiah(difference)}`
                    : difference < 0
                      ? `Kurang ${formatRupiah(-difference)}`
                      : 'Pas'}
                </Text>
              )}
            </Card>

            {finished ? (
              <>
                <Text style={styles.muted}>Kasir sudah ditutup.</Text>
                <Button
                  title="Ekspor laporan harian (PDF)"
                  variant="secondary"
                  disabled={exporting}
                  onPress={() => exportDaily('pdf')}
                />
                <Button
                  title="Ekspor laporan harian (Excel)"
                  variant="secondary"
                  disabled={exporting}
                  onPress={() => exportDaily('xlsx')}
                />
                <Button title="Beranda" onPress={toHome} />
              </>
            ) : (
              <Button
                title={closing ? 'Menutup...' : 'Tutup kasir'}
                variant="danger"
                disabled={closing || countedCash === null}
                onPress={confirmClose}
              />
            )}
          </>
        ) : null}
      </Screen>
    </View>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={strong ? styles.strongLabel : styles.muted}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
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
  strongLabel: {
    fontSize: fontSize.body,
    fontWeight: '700',
    color: colors.text,
  },
  value: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  diff: {
    fontSize: fontSize.title,
    fontWeight: '700',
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
  },
});
