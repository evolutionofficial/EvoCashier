// Backup file wrappers: share, pick, and the safety copy. Thin layer over expo-file-system,
// expo-document-picker and expo-sharing; not unit tested (the logic is in backupRepo).
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { UserError } from '../repo/errors';
import { backupFileName, type BackupFile } from './backupRepo';

const SAFETY_COPY_NAME = 'EvoCashier-Sebelum-Pulihkan.json';

/** Writes the backup to the cache folder under its file name and opens the share sheet. */
export async function shareBackup(file: BackupFile): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new UserError('Berbagi tidak tersedia di perangkat ini');
  }
  const target = new File(Paths.cache, backupFileName(file.createdAt));
  target.create({ overwrite: true });
  await target.write(JSON.stringify(file));
  await Sharing.shareAsync(target.uri, { mimeType: 'application/json', dialogTitle: 'Simpan backup' });
}

/** Lets the user pick a backup file and returns its parsed JSON, or null when the picker is cancelled. */
export async function pickBackupFile(): Promise<unknown | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) {
    return null;
  }
  const asset = result.assets[0];
  if (!asset) {
    return null;
  }
  const text = await new File(asset.uri).text();
  try {
    return JSON.parse(text);
  } catch {
    throw new UserError('Berkas bukan backup EvoCashier');
  }
}

/** Keeps a copy of the current data in the app's documents folder before a restore overwrites it. */
export async function saveSafetyCopy(file: BackupFile): Promise<void> {
  const target = new File(Paths.document, SAFETY_COPY_NAME);
  target.create({ overwrite: true });
  await target.write(JSON.stringify(file));
}
