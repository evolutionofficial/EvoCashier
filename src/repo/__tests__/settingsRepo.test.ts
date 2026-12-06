import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import {
  getSetting,
  getTargetMargin,
  loadSettings,
  saveSettings,
  setSetting,
} from '../settingsRepo';

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
});

describe('getTargetMargin', () => {
  it('defaults to 0.4 from the seeded setting', async () => {
    expect(await getTargetMargin(db)).toBe(0.4);
  });

  it('defaults to 0.4 when the setting row is missing', async () => {
    await db.runAsync("DELETE FROM settings WHERE key = 'target_margin'");
    expect(await getTargetMargin(db)).toBe(0.4);
  });

  it('reads a valid fraction after setSetting', async () => {
    await setSetting(db, 'target_margin', '0.35');
    expect(await getTargetMargin(db)).toBe(0.35);
  });

  it('falls back to 0.4 for invalid values', async () => {
    await setSetting(db, 'target_margin', 'abc');
    expect(await getTargetMargin(db)).toBe(0.4);
    await setSetting(db, 'target_margin', '1.5');
    expect(await getTargetMargin(db)).toBe(0.4);
  });
});

describe('saveSettings', () => {
  it('stores the percent as a fraction and reloads it as a percent', async () => {
    await saveSettings(db, {
      businessName: '  Warung Sari ',
      receiptFooter: 'Sampai jumpa',
      targetMarginPercent: 35,
      lowStockAlert: 3,
    });
    expect(await getSetting(db, 'business_name')).toBe('Warung Sari');
    expect(await getSetting(db, 'target_margin')).toBe('0.35');
    expect(await getTargetMargin(db)).toBe(0.35);

    const loaded = await loadSettings(db);
    expect(loaded).toEqual({
      businessName: 'Warung Sari',
      receiptFooter: 'Sampai jumpa',
      targetMarginPercent: 35,
      lowStockAlert: 3,
    });
  });

  it('rejects a blank business name and a margin outside 1 to 99', async () => {
    const base = { receiptFooter: '', targetMarginPercent: 40, lowStockAlert: 1 };
    await expect(saveSettings(db, { ...base, businessName: '  ' })).rejects.toBeInstanceOf(UserError);
    await expect(
      saveSettings(db, { ...base, businessName: 'Usaha', targetMarginPercent: 0 }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      saveSettings(db, { ...base, businessName: 'Usaha', targetMarginPercent: 100 }),
    ).rejects.toBeInstanceOf(UserError);
    expect(await getSetting(db, 'business_name')).toBe('Usaha Saya');
    expect(await getTargetMargin(db)).toBe(0.4);
  });
});
