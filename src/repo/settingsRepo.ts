import type { Db } from '../db/types';
import { UserError } from './errors';

const DEFAULT_TARGET_MARGIN = 0.4;

export interface AppSettings {
  businessName: string;
  receiptFooter: string;
  /** Whole or decimal percent, 1 to 99. Stored as a fraction. */
  targetMarginPercent: number;
  lowStockAlert: number;
}

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    [key],
  );
  return row?.value ?? null;
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

/** Target margin as a fraction. Missing or invalid values (outside [0, 1)) fall back to 0.4. */
export async function getTargetMargin(db: Db): Promise<number> {
  const raw = (await getSetting(db, 'target_margin'))?.trim() ?? '';
  const n = Number(raw);
  return raw !== '' && Number.isFinite(n) && n >= 0 && n < 1 ? n : DEFAULT_TARGET_MARGIN;
}

export async function loadSettings(db: Db): Promise<AppSettings> {
  const margin = await getTargetMargin(db);
  const low = Number(await getSetting(db, 'low_stock_alert'));
  return {
    businessName: (await getSetting(db, 'business_name')) ?? '',
    receiptFooter: (await getSetting(db, 'receipt_footer')) ?? '',
    targetMarginPercent: Math.round(margin * 10000) / 100,
    lowStockAlert: Number.isFinite(low) ? low : 1,
  };
}

/** Saves all editable settings in one transaction after validating every field. */
export async function saveSettings(db: Db, input: AppSettings): Promise<void> {
  const businessName = input.businessName.trim();
  if (businessName === '') {
    throw new UserError('Nama usaha tidak boleh kosong');
  }
  const pct = input.targetMarginPercent;
  if (!Number.isFinite(pct) || pct < 1 || pct > 99) {
    throw new UserError('Target margin harus antara 1 sampai 99 persen');
  }
  if (!Number.isFinite(input.lowStockAlert) || input.lowStockAlert < 0) {
    throw new UserError('Batas stok menipis tidak boleh negatif');
  }

  await db.withTransactionAsync(async () => {
    await setSetting(db, 'business_name', businessName);
    await setSetting(db, 'receipt_footer', input.receiptFooter.trim());
    await setSetting(db, 'target_margin', String(Number((pct / 100).toFixed(4))));
    await setSetting(db, 'low_stock_alert', String(input.lowStockAlert));
  });
}
