import type { Db } from '../db/types';
import { UserError } from './errors';

export interface SupplierInput {
  name: string;
  phone?: string | null;
}

export interface SupplierRow {
  id: number;
  name: string;
  phone: string | null;
  active: boolean;
}

export interface ListSuppliersOptions {
  includeInactive?: boolean;
}

function cleanSupplier(input: SupplierInput): { name: string; phone: string | null } {
  const name = input.name.trim();
  if (name === '') {
    throw new UserError('Nama pemasok tidak boleh kosong');
  }
  const phone = input.phone?.trim() ?? '';
  return { name, phone: phone === '' ? null : phone };
}

export async function createSupplier(db: Db, input: SupplierInput): Promise<number> {
  const { name, phone } = cleanSupplier(input);
  const res = await db.runAsync('INSERT INTO suppliers (name, phone) VALUES (?, ?)', [name, phone]);
  return res.lastInsertRowId;
}

export async function updateSupplier(db: Db, id: number, input: SupplierInput): Promise<void> {
  const { name, phone } = cleanSupplier(input);
  const res = await db.runAsync('UPDATE suppliers SET name = ?, phone = ? WHERE id = ?', [
    name,
    phone,
    id,
  ]);
  if (res.changes === 0) {
    throw new UserError('Pemasok tidak ditemukan');
  }
}

export async function setSupplierActive(db: Db, id: number, active: boolean): Promise<void> {
  const res = await db.runAsync('UPDATE suppliers SET active = ? WHERE id = ?', [
    active ? 1 : 0,
    id,
  ]);
  if (res.changes === 0) {
    throw new UserError('Pemasok tidak ditemukan');
  }
}

export async function listSuppliers(
  db: Db,
  opts: ListSuppliersOptions = {},
): Promise<SupplierRow[]> {
  const rows = await db.getAllAsync<{ id: number; name: string; phone: string | null; active: number }>(
    `SELECT id, name, phone, active FROM suppliers
      WHERE (? = 1 OR active = 1)
      ORDER BY name COLLATE NOCASE, id`,
    [opts.includeInactive ? 1 : 0],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, active: r.active === 1 }));
}
