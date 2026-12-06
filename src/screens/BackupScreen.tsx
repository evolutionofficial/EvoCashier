import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Screen } from '../components/ui/Screen';
import { useDb, useDemo } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import {
  backupReminder,
  exportBackup,
  getLastBackupAt,
  getSchemaVersion,
  hasAnyData,
  markBackupDone,
  restoreBackup,
  summarizeBackup,
  validateBackup,
  type BackupFile,
  type BackupSummary,
} from '../backup/backupRepo';
import { pickBackupFile, saveSafetyCopy, shareBackup } from '../backup/share';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { colors, fontSize } from '../theme';
import { showError } from '../utils/alert';
import { formatDateTimeID, nowIso } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'Backup'>;

interface Status {
  lastBackupAt: string | null;
  reminder: { show: boolean; daysSince: number | null };
}

interface PendingRestore {
  file: BackupFile;
  summary: BackupSummary;
}

type Busy = 'share' | 'pick' | 'restore' | null;

export function BackupScreen({ navigation }: Props) {
  const db = useDb();
  const { isDemo } = useDemo();
  const [busy, setBusy] = useState<Busy>(null);
  const [pending, setPending] = useState<PendingRestore | null>(null);

  const status = useFocusLoad<Status>(async () => {
    const lastBackupAt = await getLastBackupAt(db);
    const hasData = await hasAnyData(db);
    return {
      lastBackupAt,
      reminder: backupReminder({ lastBackupAt, now: nowIso(), hasData }),
    };
  }, [db]);

  const s = status.data;

  async function share() {
    setBusy('share');
    try {
      const now = nowIso();
      const file = await exportBackup(db, now);
      await shareBackup(file);
      await markBackupDone(db, now);
      status.reload();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  }

  async function pick() {
    setBusy('pick');
    try {
      const raw = await pickBackupFile();
      if (raw === null) return;
      const file = validateBackup(raw, await getSchemaVersion(db));
      setPending({ file, summary: summarizeBackup(file) });
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    if (!pending) return;
    setBusy('restore');
    try {
      // The current data is saved first, so a wrong restore can be undone by hand.
      await saveSafetyCopy(await exportBackup(db, nowIso()));
      await restoreBackup(db, pending.file);
      setPending(null);
      Alert.alert('Data dipulihkan', 'Isi backup sudah dimuat.', [
        {
          text: 'OK',
          onPress: () => navigation.reset({ index: 0, routes: [{ name: ROUTES.Beranda }] }),
        },
      ]);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      {isDemo ? (
        <Card>
          <Text style={styles.warning}>Sedang mode demo. Backup berisi data contoh, bukan data asli.</Text>
        </Card>
      ) : null}

      <Card>
        <Text style={styles.title}>Status backup</Text>
        {s ? (
          <>
            <Text style={styles.body}>
              {s.lastBackupAt
                ? `Terakhir backup: ${formatDateTimeID(s.lastBackupAt)}`
                : 'Belum pernah backup'}
            </Text>
            {s.reminder.show ? (
              <Text style={styles.warning}>
                {s.reminder.daysSince === null
                  ? 'Data ini belum pernah dicadangkan.'
                  : `Sudah ${s.reminder.daysSince} hari tanpa backup.`}
              </Text>
            ) : null}
          </>
        ) : (
          <Text style={styles.body}>Memuat...</Text>
        )}
      </Card>

      <Card>
        <Text style={styles.title}>Buat backup</Text>
        <Text style={styles.body}>
          Simpan berkasnya ke Google Drive atau kirim ke WhatsApp sendiri. Data hanya ada di HP ini.
        </Text>
        <Button
          title={busy === 'share' ? 'Memproses...' : 'Buat backup dan bagikan'}
          onPress={share}
          disabled={busy !== null}
        />
      </Card>

      <Card>
        <Text style={styles.title}>Pulihkan dari berkas</Text>
        <Text style={styles.body}>
          Pilih berkas backup EvoCashier yang tersimpan. Isinya akan menggantikan data di HP ini.
        </Text>
        {pending ? (
          <>
            <Text style={styles.body}>
              Backup dibuat {formatDateTimeID(pending.summary.createdAt)}: {pending.summary.salesCount}{' '}
              transaksi, {pending.summary.ingredientCount} bahan, {pending.summary.productCount} menu.
            </Text>
            <Text style={styles.warning}>
              Semua data di HP ini akan diganti dengan isi backup. Salinan data sekarang disimpan otomatis.
            </Text>
            <Button
              title={busy === 'restore' ? 'Memulihkan...' : 'Pulihkan sekarang'}
              variant="danger"
              onPress={restore}
              disabled={busy !== null}
            />
            <Button
              title="Batal"
              variant="secondary"
              onPress={() => setPending(null)}
              disabled={busy !== null}
            />
          </>
        ) : (
          <Button
            title={busy === 'pick' ? 'Membuka...' : 'Pulihkan dari berkas'}
            variant="secondary"
            onPress={pick}
            disabled={busy !== null}
          />
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  body: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  warning: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.negative,
  },
});
