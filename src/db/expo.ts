import * as SQLite from 'expo-sqlite';

import { migrate } from './migrate';
import type { Db } from './types';

const DB_NAME = 'evocashier.db';

/** Opens the on-device database, applies migrations, and returns the wrapped handle. */
export async function openDb(): Promise<Db> {
  const raw = await SQLite.openDatabaseAsync(DB_NAME);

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
  };

  await migrate(db);
  return db;
}
