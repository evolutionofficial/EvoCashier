import * as Application from 'expo-application';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { QtyInput } from '../components/ui/QtyInput';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { useDb, useDemo } from '../db/DbProvider';
import { confirmEnterDemo, confirmExitDemo } from '../demo/demoActions';
import { UserError } from '../repo/errors';
import { loadSettings, saveSettings } from '../repo/settingsRepo';
import { colors, fontSize, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatQty, parseQty } from '../utils/numbers';
import { useUpdate } from '../update/UpdateContext';

export function PengaturanScreen() {
  const db = useDb();
  const { isDemo, busy, enterDemo, exitDemo } = useDemo();
  const update = useUpdate();
  const installed = Application.nativeApplicationVersion ?? '-';
  const checkBusy = update.status === 'checking' || update.status === 'downloading';
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('');
  const [targetText, setTargetText] = useState('');
  const [lowStockText, setLowStockText] = useState('');

  useEffect(() => {
    let cancelled = false;
    loadSettings(db).then(
      (s) => {
        if (cancelled) return;
        setBusinessName(s.businessName);
        setReceiptFooter(s.receiptFooter);
        setTargetText(formatQty(s.targetMarginPercent));
        setLowStockText(formatQty(s.lowStockAlert));
        setLoading(false);
      },
      (e: unknown) => {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [db]);

  async function checkForUpdate() {
    const outcome = await update.checkNow(true);
    if (outcome === 'uptodate') {
      Alert.alert('Sudah terbaru', `Versi ${installed} adalah versi terbaru.`);
    } else if (outcome === 'failed') {
      Alert.alert('Tidak bisa memeriksa', 'Pastikan internet aktif.');
    }
    // 'update': banner di Beranda menampilkan progres unduhan dan tombol Pasang sekarang.
  }

  async function save() {
    setSaving(true);
    try {
      const target = parseQty(targetText);
      if (target === null) {
        throw new UserError('Target margin harus berupa angka');
      }
      const low = lowStockText.trim() === '' ? 0 : parseQty(lowStockText);
      if (low === null) {
        throw new UserError('Batas stok menipis harus berupa angka');
      }
      await saveSettings(db, {
        businessName,
        receiptFooter,
        targetMarginPercent: target,
        lowStockAlert: low,
      });
      Alert.alert('Tersimpan', 'Pengaturan sudah disimpan.');
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.negative}>{loadError}</Text>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Memuat...</Text>
      </View>
    );
  }

  return (
    <Screen>
      <TextField
        label="Nama usaha"
        value={businessName}
        onChangeText={setBusinessName}
        placeholder="Contoh: Warung Sari"
        hint="Tampil di Beranda."
      />

      <TextField
        label="Footer struk"
        value={receiptFooter}
        onChangeText={setReceiptFooter}
        placeholder="Contoh: Terima kasih"
      />

      <QtyInput
        label="Target margin (%)"
        value={targetText}
        onChangeText={setTargetText}
        placeholder="40"
        hint="Angka 1 sampai 99. Dipakai untuk saran harga jual."
      />

      <QtyInput
        label="Batas stok menipis"
        value={lowStockText}
        onChangeText={setLowStockText}
        placeholder="1"
        hint="Disiapkan untuk peringatan stok berikutnya."
      />

      <Button
        title="Simpan"
        onPress={save}
        disabled={saving || businessName.trim() === ''}
      />

      <Card>
        <Text style={styles.sectionTitle}>Mode demo</Text>
        {isDemo ? (
          <Button
            title={busy ? 'Memproses...' : 'Keluar dari mode demo'}
            variant="danger"
            onPress={() => confirmExitDemo(exitDemo)}
            disabled={busy}
          />
        ) : (
          <>
            <Text style={styles.muted}>
              Coba aplikasi dengan data contoh. Data asli Anda tidak berubah dan tidak terlihat selama demo.
            </Text>
            <Button
              title={busy ? 'Memproses...' : 'Coba mode demo'}
              variant="secondary"
              onPress={() => confirmEnterDemo(enterDemo)}
              disabled={busy}
            />
          </>
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Versi aplikasi</Text>
        <Text style={styles.muted}>Versi terpasang: {installed}</Text>
        <Button
          title={
            update.status === 'checking'
              ? 'Memeriksa...'
              : update.status === 'downloading'
                ? 'Mengunduh...'
                : 'Periksa update'
          }
          variant="secondary"
          onPress={checkForUpdate}
          disabled={checkBusy}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  muted: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  negative: {
    fontSize: fontSize.body,
    color: colors.negative,
  },
});
