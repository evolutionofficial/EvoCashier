import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { readDemoFlag, writeDemoFlag } from '../demo/demoFlag';
import { seedDemo } from '../demo/seedDemo';
import { UserError } from '../repo/errors';
import { colors, fontSize, spacing } from '../theme';
import { DEMO_DB_NAME, deleteDb, openDb } from './expo';
import type { Db } from './types';

export type DbMode = 'real' | 'demo';

interface Opened {
  mode: DbMode;
  db: Db;
}

type OpenState =
  | { status: 'loading' }
  | { status: 'ready'; mode: DbMode; db: Db }
  | { status: 'error'; message: string };

export interface DemoControls {
  isDemo: boolean;
  busy: boolean;
  enterDemo(): Promise<void>;
  exitDemo(): Promise<void>;
}

const DbContext = createContext<Db | null>(null);
const DemoContext = createContext<DemoControls | null>(null);

function openMode(mode: DbMode): Promise<Db> {
  return mode === 'demo' ? openDb(DEMO_DB_NAME) : openDb();
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Opens the database for the current mode and renders children only after it is ready.
 * Switching between real and demo data closes one database, opens the other, and remounts
 * the whole tree (key={mode}) so no screen or cart state carries over.
 */
export function DbProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<OpenState>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  // Refs hold the live handle and the busy flag so the actions never read stale state.
  const openedRef = useRef<Opened | null>(null);
  const busyRef = useRef(false);

  const show = useCallback((opened: Opened) => {
    openedRef.current = opened;
    setState({ status: 'ready', mode: opened.mode, db: opened.db });
  }, []);

  /** Reopens whichever database the demo flag names. Used after a failed switch. */
  const restoreFromFlag = useCallback(async () => {
    try {
      const mode: DbMode = readDemoFlag() ? 'demo' : 'real';
      show({ mode, db: await openMode(mode) });
    } catch (e) {
      setState({ status: 'error', message: errorMessage(e) });
    }
  }, [show]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mode: DbMode = readDemoFlag() ? 'demo' : 'real';
      try {
        const db = await openMode(mode);
        if (cancelled) {
          await db.closeAsync();
          return;
        }
        show({ mode, db });
      } catch (e) {
        if (!cancelled) setState({ status: 'error', message: errorMessage(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [show]);

  const runSwitch = useCallback(async (current: Opened, work: () => Promise<void>) => {
    busyRef.current = true;
    setBusy(true);
    setState({ status: 'loading' });
    openedRef.current = null;
    try {
      await current.db.closeAsync().catch(() => undefined);
      await work();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const enterDemo = useCallback(async () => {
    const current = openedRef.current;
    if (!current || busyRef.current) return;
    await runSwitch(current, async () => {
      try {
        await deleteDb(DEMO_DB_NAME);
        const demo = await openDb(DEMO_DB_NAME);
        try {
          const leftover = await demo.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM ingredients');
          if ((leftover?.n ?? 0) > 0) {
            throw new Error('Data demo lama tidak bisa dihapus');
          }
          await seedDemo(demo, new Date());
          writeDemoFlag(true);
        } catch (e) {
          await demo.closeAsync().catch(() => undefined);
          await deleteDb(DEMO_DB_NAME).catch(() => undefined);
          throw e;
        }
        show({ mode: 'demo', db: demo });
      } catch (e) {
        await restoreFromFlag();
        throw new UserError(`Mode demo belum bisa disiapkan (${errorMessage(e)}). Data asli tidak berubah.`);
      }
    });
  }, [runSwitch, show, restoreFromFlag]);

  const exitDemo = useCallback(async () => {
    const current = openedRef.current;
    if (!current || busyRef.current) return;
    await runSwitch(current, async () => {
      try {
        await deleteDb(DEMO_DB_NAME);
        writeDemoFlag(false);
        show({ mode: 'real', db: await openDb() });
      } catch (e) {
        await restoreFromFlag();
        throw new UserError(`Gagal keluar dari mode demo (${errorMessage(e)}). Coba lagi.`);
      }
    });
  }, [runSwitch, show, restoreFromFlag]);

  const demo = useMemo<DemoControls>(
    () => ({
      isDemo: state.status === 'ready' && state.mode === 'demo',
      busy,
      enterDemo,
      exitDemo,
    }),
    [state, busy, enterDemo, exitDemo],
  );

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

  return (
    <DemoContext.Provider value={demo}>
      <DbContext.Provider value={state.db}>
        <Fragment key={state.mode}>{children}</Fragment>
      </DbContext.Provider>
    </DemoContext.Provider>
  );
}

/** Returns the open database. Must be used inside DbProvider. */
export function useDb(): Db {
  const db = useContext(DbContext);
  if (!db) {
    throw new Error('useDb harus dipakai di dalam DbProvider');
  }
  return db;
}

/** Demo state and the enter/exit actions. Must be used inside DbProvider. */
export function useDemo(): DemoControls {
  const controls = useContext(DemoContext);
  if (!controls) {
    throw new Error('useDemo harus dipakai di dalam DbProvider');
  }
  return controls;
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
