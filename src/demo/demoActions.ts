// Confirmation dialogs for demo mode, shared by Pengaturan and Beranda.
import { Alert } from 'react-native';

import { showError } from '../utils/alert';

async function run(action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (e) {
    showError(e);
  }
}

export function confirmEnterDemo(enter: () => Promise<void>): void {
  Alert.alert('Mulai mode demo?', 'Data asli aman dan tidak tersentuh. Anda bisa keluar kapan saja.', [
    { text: 'Batal', style: 'cancel' },
    { text: 'Mulai', onPress: () => void run(enter) },
  ]);
}

export function confirmExitDemo(exit: () => Promise<void>): void {
  Alert.alert('Keluar dari mode demo?', 'Data contoh akan dihapus dan Anda kembali ke data asli.', [
    { text: 'Batal', style: 'cancel' },
    { text: 'Keluar', style: 'destructive', onPress: () => void run(exit) },
  ]);
}
