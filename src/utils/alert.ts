import { Alert } from 'react-native';

import { UserError } from '../repo/errors';

/** Shows a validation message as-is; any other error gets a generic message. */
export function showError(e: unknown): void {
  if (e instanceof UserError) {
    Alert.alert('Tidak bisa disimpan', e.message);
    return;
  }
  Alert.alert('Terjadi kesalahan', 'Coba lagi. Jika masih terjadi, mulai ulang aplikasi.');
}
