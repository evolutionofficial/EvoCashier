// Update state for the whole app: automatic check on start, background download, and install.
// Provided inside DbProvider so the check can keep its timestamp in the open database.
import * as Application from 'expo-application';
import type { File } from 'expo-file-system';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useDb } from '../db/DbProvider';
import type { Db } from '../db/types';
import { getSetting, setSetting } from '../repo/settingsRepo';
import { nowIso } from '../utils/format';
import { downloadApk, fetchLatest, installApk } from './updater';
import { isNewer } from './version';

export type UpdateStatus = 'idle' | 'checking' | 'downloading' | 'ready' | 'error';

/** Result of one check. 'failed' means the network or the API could not answer. */
export type CheckOutcome = 'uptodate' | 'update' | 'failed' | 'busy' | 'skipped';

const CHECK_KEY = 'last_update_check_at';
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

// Set once per app process, so the automatic check runs only when the app is opened.
let autoCheckStarted = false;

export interface UpdateControls {
  status: UpdateStatus;
  /** Version being downloaded or ready to install, without the leading "v". */
  version: string | null;
  /** True after "Nanti" until the app is opened again or a new check finds an update. */
  dismissed: boolean;
  checkNow(manual: boolean): Promise<CheckOutcome>;
  install(): Promise<void>;
  dismiss(): void;
}

const UpdateContext = createContext<UpdateControls | null>(null);

/** Automatic checks run at most once per 6 hours, judged by the stored time of the last check. */
async function checkDue(db: Db): Promise<boolean> {
  const last = Date.parse((await getSetting(db, CHECK_KEY)) ?? '');
  const elapsed = Date.now() - last;
  return !Number.isFinite(last) || elapsed < 0 || elapsed >= CHECK_INTERVAL_MS;
}

export function UpdateProvider({ children }: { children: ReactNode }) {
  const db = useDb();
  const [status, setStatus] = useState<UpdateStatus>('idle');
  const [version, setVersion] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  // Refs keep the single-flight guard and the downloaded file current inside async work.
  const busyRef = useRef(false);
  const fileRef = useRef<File | null>(null);
  const versionRef = useRef<string | null>(null);

  const checkNow = useCallback(
    async (manual: boolean): Promise<CheckOutcome> => {
      if (busyRef.current) return 'busy';
      busyRef.current = true;

      const installed = Application.nativeApplicationVersion ?? '';

      try {
        if (!manual && !(await checkDue(db))) return 'skipped';
        if (!fileRef.current) setStatus('checking');

        const release = await fetchLatest();
        // A response arrived, so the next automatic check waits the full interval.
        await setSetting(db, CHECK_KEY, nowIso());

        if (!release || !isNewer(release.version, installed)) {
          if (!fileRef.current) setStatus('idle');
          return 'uptodate';
        }
        // An update was found: show the banner again, even if "Nanti" hid it earlier.
        setDismissed(false);
        if (fileRef.current && versionRef.current === release.version) {
          return 'update';
        }

        versionRef.current = release.version;
        setVersion(release.version);
        fileRef.current = null;
        setStatus('downloading');
        fileRef.current = await downloadApk(release.url);
        setStatus('ready');
        return 'update';
      } catch {
        // Offline-first: failures stay silent here. Only a manual check reports them, via the result.
        setStatus('error');
        return 'failed';
      } finally {
        busyRef.current = false;
      }
    },
    [db],
  );

  const install = useCallback(async () => {
    const file = fileRef.current;
    if (!file) return;
    await installApk(file);
  }, []);

  const dismiss = useCallback(() => setDismissed(true), []);

  // Starts the automatic check after the first render, once per process.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (autoCheckStarted) return;
      autoCheckStarted = true;
      void checkNow(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [checkNow]);

  const value = useMemo<UpdateControls>(
    () => ({ status, version, dismissed, checkNow, install, dismiss }),
    [status, version, dismissed, checkNow, install, dismiss],
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}

/** Update status and actions. Must be used inside UpdateProvider. */
export function useUpdate(): UpdateControls {
  const controls = useContext(UpdateContext);
  if (!controls) {
    throw new Error('useUpdate harus dipakai di dalam UpdateProvider');
  }
  return controls;
}
