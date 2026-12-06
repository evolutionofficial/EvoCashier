import * as SQLite from 'expo-sqlite';

import { migrate } from './migrate';
import type { Db } from './types';

const REAL_DB_NAME = 'evocashier.db';
export const DEMO_DB_NAME = 'evocashier-demo.db';

/** Opens an on-device database by name, applies migrations, and returns the wrapped handle. */
export async function openDb(name = REAL_DB_NAME): Promise<Db> {
  const raw = await SQLite.openDatabaseAsync(name);

  const db: Db = {
    execAsync(sql) {
      return raw.execAsync(sql);
    },
    async runAsync(sql, params = []) {
      const result = await raw.runAsync(sql, params as SQLite.SQLiteBindParams);
      return { lastInsertRowId: result.lastInsertRowId, changes: result.changes };
    },
    getFirstAsync<T>(sql: string, params: unknown[] = []) {
      return raw.getFirstAsync<T>(sql, params as SQLite.SQLiteBindParams);
    },
    getAllAsync<T>(sql: string, params: unknown[] = []) {
      return raw.getAllAsync<T>(sql, params as SQLite.SQLiteBindParams);
    },
    async withTransactionAsync<T>(fn: () => Promise<T>): Promise<T> {
      // expo-sqlite's helper returns void, so capture the result in a closure.
      let result: T | undefined;
      await raw.withTransactionAsync(async () => {
        result = await fn();
      });
      return result as T;
    },
    closeAsync() {
      return raw.closeAsync();
    },
  };

  await migrate(db);
  return db;
}

/**
 * Deletes a database file by name. Failures are ignored on purpose: expo-sqlite words the
 * "no such database" error differently per platform, and callers that need a clean file
 * check for it themselves (see enterDemo).
 */
export async function deleteDb(name: string): Promise<void> {
  try {
    await SQLite.deleteDatabaseAsync(name);
  } catch {
    // Nothing to delete, or it could not be removed; the caller verifies the result.
  }
}
