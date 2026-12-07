import type { ReactNode } from 'react';
import { Modal } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../../theme';

interface Props {
  visible: boolean;
  onRequestClose: () => void;
  children: ReactNode;
}

/**
 * Full-screen slide-up sheet that keeps its content out of the status bar and the
 * navigation bar. A bare react-native Modal draws edge to edge on Android, which puts
 * the header (and its Tutup/Batal buttons) under the status bar where it cannot be tapped.
 */
export function AppModal({ visible, onRequestClose, children }: Props) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onRequestClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>{children}</SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
