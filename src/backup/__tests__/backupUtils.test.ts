import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import { buildScenario, finishScenario } from '../../__tests__/helpers/scenario';
import { createIngredient } from '../../repo/ingredientRepo';
import {
  backupFileName,
  backupReminder,
  exportBackup,
  getLastBackupAt,
  hasAnyData,
  markBackupDone,
  summarizeBackup,
} from '../backupRepo';

describe('backupFileName', () => {
  it('builds the file name from the local timestamp', () => {
    expect(backupFileName('2026-12-06T22:30:00')).toBe('EvoCashier-Backup-2026-12-06-2230.json');
  });
});

describe('backupReminder', () => {
  it('stays hidden in an empty shop that never made a backup', () => {
    expect(backupReminder({ lastBackupAt: null, now: '2026-12-06T10:00:00', hasData: false })).toEqual({
      show: false,
      daysSince: null,
    });
  });

  it('shows for a shop with data that never made a backup', () => {
    expect(backupReminder({ lastBackupAt: null, now: '2026-12-06T10:00:00', hasData: true })).toEqual({
      show: true,
      daysSince: null,
    });
  });

  it('counts 5 days and stays hidden', () => {
    expect(
      backupReminder({
        lastBackupAt: '2026-12-01T10:00:00',
        now: '2026-12-06T10:00:00',
        hasData: true,
      }),
    ).toEqual({ show: false, daysSince: 5 });
  });

  it('counts 7 days and shows', () => {
    expect(
      backupReminder({
        lastBackupAt: '2026-11-29T09:00:00',
        now: '2026-12-06T10:00:00',
        hasData: true,
      }),
    ).toEqual({ show: true, daysSince: 7 });
  });

  it('stays hidden without data even when the last backup is old', () => {
    expect(
      backupReminder({
        lastBackupAt: '2026-11-06T10:00:00',
        now: '2026-12-06T10:00:00',
        hasData: false,
      }).show,
    ).toBe(false);
  });
});

describe('summarizeBackup, last backup time, and data check', () => {
  it('summarizes the scenario backup', async () => {
    const db = await createTestDb();
    await migrate(db);
    const ids = await buildScenario(db);
    await finishScenario(db, ids);

    const summary = summarizeBackup(await exportBackup(db, '2026-12-06T17:00:00'));
    expect(summary).toEqual({
      createdAt: '2026-12-06T17:00:00',
      salesCount: 4,
      ingredientCount: 3,
      productCount: 1,
    });
  });

  it('stores and reads the last backup time, and detects data', async () => {
    const db = await createTestDb();
    await migrate(db);

    expect(await hasAnyData(db)).toBe(false);
    expect(await getLastBackupAt(db)).toBeNull();

    await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
    expect(await hasAnyData(db)).toBe(true);

    await markBackupDone(db, '2026-12-06T17:30:00');
    expect(await getLastBackupAt(db)).toBe('2026-12-06T17:30:00');
  });
});
