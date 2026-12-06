import { migrations } from './migrations';
import type { Db } from './types';

/**
 * Applies every migration whose version is greater than PRAGMA user_version.
 * Each migration runs in its own transaction together with the user_version
 * update, so a failed migration leaves the database at the previous version.
 * Calling this again on an up-to-date database changes nothing.
 */
export async function migrate(db: Db): Promise<void> {
  // Must run outside a transaction; PRAGMA foreign_keys is a no-op inside one.
  await db.execAsync('PRAGMA foreign_keys = ON');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  const pending = migrations
    .filter((m) => m.version > current)
    .sort((a, b) => a.version - b.version);

  for (const m of pending) {
    if (!Number.isInteger(m.version)) {
      throw new Error(`Invalid migration version: ${m.version}`);
    }
    await db.withTransactionAsync(async () => {
      await db.execAsync(m.sql);
      await db.execAsync(`PRAGMA user_version = ${m.version}`);
    });
  }
}
