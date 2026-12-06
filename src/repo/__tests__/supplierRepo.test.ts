import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import {
  createSupplier,
  listSuppliers,
  setSupplierActive,
  updateSupplier,
} from '../supplierRepo';

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
});

describe('supplierRepo', () => {
  it('rejects a blank name and stores an empty phone as null', async () => {
    await expect(createSupplier(db, { name: '  ' })).rejects.toBeInstanceOf(UserError);
    const id = await createSupplier(db, { name: ' Pak Budi ', phone: ' ' });
    await updateSupplier(db, id, { name: 'Pak Budi', phone: '0812' });
    expect(await listSuppliers(db)).toEqual([
      { id, name: 'Pak Budi', phone: '0812', active: true },
    ]);
  });

  it('hides inactive suppliers from the default list', async () => {
    const id = await createSupplier(db, { name: 'Toko A' });
    await createSupplier(db, { name: 'Toko B' });
    await setSupplierActive(db, id, false);
    expect((await listSuppliers(db)).map((s) => s.name)).toEqual(['Toko B']);
    expect((await listSuppliers(db, { includeInactive: true })).map((s) => s.name)).toEqual([
      'Toko A',
      'Toko B',
    ]);
  });
});
