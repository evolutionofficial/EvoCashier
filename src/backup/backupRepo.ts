// Full-database JSON backup: export, validation, and restore.
// The file holds every table as JSON rows (not a copy of the SQLite file) so it is easy to
// validate and to send through WhatsApp or Google Drive.
import type { Db } from '../db/types';
import { UserError } from '../repo/errors';
import { getSetting, setSetting } from '../repo/settingsRepo';

/** Tables in dependency order: parents first. Restore inserts in this order and deletes in reverse. */
export const BACKUP_TABLES = [
  'settings',
  'categories',
  'ingredients',
  'ingredient_units',
  'suppliers',
  'purchases',
  'purchase_items',
  'products',
  'recipe_items',
  'customers',
  'shifts',
  'sales',
  'sale_items',
  'payments',
  'expenses',
  'stock_movements',
] as const;

type Row = Record<string, unknown>;

export interface BackupFile {
  app: 'EvoCashier';
  format: 1;
  schemaVersion: number;
  createdAt: string;
  tables: Record<string, Row[]>;
}

export interface BackupSummary {
  createdAt: string;
  salesCount: number;
  ingredientCount: number;
  productCount: number;
}

const NOT_EVOCASHIER = 'Berkas bukan backup EvoCashier';
const CORRUPT = 'Berkas backup rusak atau tidak lengkap';
const LOCAL_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const DAY_MS = 86_400_000;
const STOCK_TOLERANCE = 1e-6;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPrimitiveValue(value: unknown): boolean {
  return value === null || typeof value === 'string' || typeof value === 'number';
}

/** Value of PRAGMA user_version, the schema version a backup must match. */
export async function getSchemaVersion(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** Reads every backup table into one object. The result is what the share sheet saves. */
export async function exportBackup(db: Db, createdAt: string): Promise<BackupFile> {
  const tables: Record<string, Row[]> = {};
  for (const table of BACKUP_TABLES) {
    tables[table] = await db.getAllAsync<Row>(`SELECT * FROM ${table} ORDER BY rowid`);
  }
  return {
    app: 'EvoCashier',
    format: 1,
    schemaVersion: await getSchemaVersion(db),
    createdAt,
    tables,
  };
}

/** Checks the shape of a parsed backup against the current schema. Pure; throws UserError. */
export function validateBackup(data: unknown, currentSchemaVersion: number): BackupFile {
  if (!isPlainObject(data)) {
    throw new UserError(NOT_EVOCASHIER);
  }
  if (data.app !== 'EvoCashier') {
    throw new UserError(NOT_EVOCASHIER);
  }
  if (data.format !== 1) {
    throw new UserError('Format berkas backup ini tidak didukung');
  }
  if (typeof data.createdAt !== 'string') {
    throw new UserError(CORRUPT);
  }
  if (typeof data.schemaVersion !== 'number') {
    throw new UserError(CORRUPT);
  }
  if (data.schemaVersion !== currentSchemaVersion) {
    throw new UserError('Backup dibuat oleh versi aplikasi yang berbeda');
  }
  if (!isPlainObject(data.tables)) {
    throw new UserError(CORRUPT);
  }
  const tables = data.tables;
  for (const table of BACKUP_TABLES) {
    const rows = tables[table];
    if (!Array.isArray(rows)) {
      throw new UserError(CORRUPT);
    }
    for (const row of rows) {
      if (!isPlainObject(row)) {
        throw new UserError(CORRUPT);
      }
      for (const value of Object.values(row)) {
        if (!isPrimitiveValue(value)) {
          throw new UserError(CORRUPT);
        }
      }
    }
  }
  return data as unknown as BackupFile;
}

/** Counts shown on the restore confirmation. Pure. */
export function summarizeBackup(file: BackupFile): BackupSummary {
  return {
    createdAt: file.createdAt,
    salesCount: file.tables.sales.length,
    ingredientCount: file.tables.ingredients.length,
    productCount: file.tables.products.length,
  };
}

/** "2026-12-06T22:30:00" -> "EvoCashier-Backup-2026-12-06-2230.json". Pure. */
export function backupFileName(now: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(now);
  if (!match) {
    throw new Error(`backupFileName: invalid timestamp "${now}"`);
  }
  return `EvoCashier-Backup-${match[1]}-${match[2]}${match[3]}.json`;
}

/** Whether the home screen should nag about a backup. Pure. */
export function backupReminder(p: {
  lastBackupAt: string | null;
  now: string;
  hasData: boolean;
}): { show: boolean; daysSince: number | null } {
  if (p.lastBackupAt === null) {
    return { show: p.hasData, daysSince: null };
  }
  const daysSince = Math.floor(
    (new Date(p.now).getTime() - new Date(p.lastBackupAt).getTime()) / DAY_MS,
  );
  return { show: p.hasData && daysSince >= 7, daysSince };
}

/** Replaces every table with the rows of the backup in one transaction. */
export async function restoreBackup(db: Db, data: unknown): Promise<{ counts: Record<string, number> }> {
  const file = validateBackup(data, await getSchemaVersion(db));

  // Column names come from the database itself, so only real columns reach the SQL text.
  const realColumns: Record<string, Set<string>> = {};
  for (const table of BACKUP_TABLES) {
    const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    realColumns[table] = new Set(info.map((c) => c.name));
    for (const row of file.tables[table]) {
      for (const key of Object.keys(row)) {
        if (!realColumns[table].has(key)) {
          throw new UserError(CORRUPT);
        }
      }
    }
  }

  const counts: Record<string, number> = {};
  try {
    await db.withTransactionAsync(async () => {
      for (const table of [...BACKUP_TABLES].reverse()) {
        await db.runAsync(`DELETE FROM ${table}`);
      }
      for (const table of BACKUP_TABLES) {
        const rows = file.tables[table];
        for (const row of rows) {
          const keys = Object.keys(row);
          if (keys.length === 0) {
            await db.runAsync(`INSERT INTO ${table} DEFAULT VALUES`);
          } else {
            const columns = keys.map((k) => `"${k}"`).join(', ');
            const marks = keys.map(() => '?').join(', ');
            await db.runAsync(
              `INSERT INTO ${table} (${columns}) VALUES (${marks})`,
              keys.map((k) => row[k]),
            );
          }
        }
        counts[table] = rows.length;
      }
      await assertConsistent(db);
    });
  } catch (e) {
    if (e instanceof UserError) {
      throw e;
    }
    throw new UserError('Berkas backup tidak bisa dipulihkan');
  }
  return { counts };
}

/** Stock on hand must equal the sum of its movements, and every sale payment needs its sale. */
async function assertConsistent(db: Db): Promise<void> {
  const stock = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM ingredients i
      WHERE ABS(i.stock_qty - COALESCE(
              (SELECT SUM(m.qty_base) FROM stock_movements m WHERE m.ingredient_id = i.id), 0)) > ?`,
    [STOCK_TOLERANCE],
  );
  const orphanPayments = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM payments p
      WHERE p.kind = 'sale' AND NOT EXISTS (SELECT 1 FROM sales s WHERE s.id = p.ref_id)`,
  );
  if ((stock?.n ?? 0) > 0 || (orphanPayments?.n ?? 0) > 0) {
    throw new UserError('Data backup tidak konsisten');
  }
}

/** Stores the time of the last backup in settings. */
export async function markBackupDone(db: Db, at: string): Promise<void> {
  await setSetting(db, 'last_backup_at', at);
}

/** Last backup time, or null when none is stored or the stored value is not a local timestamp. */
export async function getLastBackupAt(db: Db): Promise<string | null> {
  const value = await getSetting(db, 'last_backup_at');
  return value !== null && LOCAL_TIMESTAMP_RE.test(value) ? value : null;
}

/** True when the shop has recorded anything worth backing up. */
export async function hasAnyData(db: Db): Promise<boolean> {
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT (EXISTS(SELECT 1 FROM sales)
          OR EXISTS(SELECT 1 FROM purchases)
          OR EXISTS(SELECT 1 FROM products)
          OR EXISTS(SELECT 1 FROM ingredients)) AS n`,
  );
  return (row?.n ?? 0) === 1;
}
