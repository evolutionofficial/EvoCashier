// Test-only helper: an in-memory better-sqlite3 database wrapped to the Db interface.
// Do not import this file from application code.
import Database from 'better-sqlite3';

import type { Db } from './types';

export async function createTestDb(): Promise<Db> {
  const raw = new Database(':memory:');

  const db: Db = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params = []) {
      const info = raw.prepare(sql).run(...params);
      return {
        lastInsertRowId: Number(info.lastInsertRowid),
        changes: info.changes,
      };
    },
    async getFirstAsync<T>(sql: string, params: unknown[] = []) {
      const row = raw.prepare(sql).get(...params) as T | undefined;
      return row ?? null;
    },
    async getAllAsync<T>(sql: string, params: unknown[] = []) {
      return raw.prepare(sql).all(...params) as T[];
    },
    async withTransactionAsync<T>(fn: () => Promise<T>): Promise<T> {
      raw.exec('BEGIN');
      try {
        const result = await fn();
        raw.exec('COMMIT');
        return result;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    async closeAsync() {
      raw.close();
    },
  };

  return db;
}
