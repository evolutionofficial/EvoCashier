import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing } from '../theme';
import { openDb } from './expo';
import type { Db } from './types';

type OpenState =
  | { status: 'loading' }
  | { status: 'ready'; db: Db }
  | { status: 'error'; message: string };

const DbContext = createContext<Db | null>(null);

/** Opens the database once on mount and renders children only after it is ready. */
export function DbProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<OpenState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    openDb().then(
      (db) => {
        if (!cancelled) setState({ status: 'ready', db });
      },
      (e: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message: e instanceof Error ? e.message : String(e),
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'loading') {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>Memuat...</Text>
      </View>
    );
  }

  if (state.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>Gagal membuka database.</Text>
        <Text style={styles.text}>{state.message}</Text>
      </View>
    );
  }

  return <DbContext.Provider value={state.db}>{children}</DbContext.Provider>;
}

/** Returns the open database. Must be used inside DbProvider. */
export function useDb(): Db {
  const db = useContext(DbContext);
  if (!db) {
    throw new Error('useDb harus dipakai di dalam DbProvider');
  }
  return db;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  text: {
    fontSize: fontSize.body,
    color: colors.textMuted,
    textAlign: 'center',
  },
  error: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.negative,
  },
});
