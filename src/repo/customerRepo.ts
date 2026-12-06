import type { Db } from '../db/types';
import { UserError } from './errors';

export interface CustomerInput {
  name: string;
  phone?: string | null;
}

export interface CustomerRow {
  id: number;
  name: string;
  phone: string | null;
  active: boolean;
  /** Unpaid balance of non-void sales (kasbon), never negative. */
  outstanding: number;
}

export interface ListCustomersOptions {
  includeInactive?: boolean;
  search?: string;
}

function cleanCustomer(input: CustomerInput): { name: string; phone: string | null } {
  const name = input.name.trim();
  if (name === '') {
    throw new UserError('Nama pelanggan tidak boleh kosong');
  }
  const phone = input.phone?.trim() ?? '';
  return { name, phone: phone === '' ? null : phone };
}

export async function createCustomer(db: Db, input: CustomerInput): Promise<number> {
  const { name, phone } = cleanCustomer(input);
  const res = await db.runAsync('INSERT INTO customers (name, phone) VALUES (?, ?)', [name, phone]);
  return res.lastInsertRowId;
}

export async function updateCustomer(db: Db, id: number, input: CustomerInput): Promise<void> {
  const { name, phone } = cleanCustomer(input);
  const res = await db.runAsync('UPDATE customers SET name = ?, phone = ? WHERE id = ?', [
    name,
    phone,
    id,
  ]);
  if (res.changes === 0) {
    throw new UserError('Pelanggan tidak ditemukan');
  }
}

export async function setCustomerActive(db: Db, id: number, active: boolean): Promise<void> {
  const res = await db.runAsync('UPDATE customers SET active = ? WHERE id = ?', [active ? 1 : 0, id]);
  if (res.changes === 0) {
    throw new UserError('Pelanggan tidak ditemukan');
  }
}

/** Customers with their outstanding kasbon. Inactive customers are hidden unless asked for. */
export async function listCustomers(
  db: Db,
  opts: ListCustomersOptions = {},
): Promise<CustomerRow[]> {
  const search = opts.search?.trim() ?? '';
  const rows = await db.getAllAsync<{
    id: number;
    name: string;
    phone: string | null;
    active: number;
    outstanding: number;
  }>(
    `SELECT c.id, c.name, c.phone, c.active,
            COALESCE((
              SELECT SUM(CASE WHEN s.total - paid > 0 THEN s.total - paid ELSE 0 END)
                FROM (
                  SELECT s.id, s.total,
                         (SELECT COALESCE(SUM(p.amount), 0) FROM payments p
                           WHERE p.kind = 'sale' AND p.ref_id = s.id) AS paid
                    FROM sales s
                   WHERE s.customer_id = c.id AND s.status <> 'void'
                ) s
            ), 0) AS outstanding
       FROM customers c
      WHERE (? = 1 OR c.active = 1)
        AND (? = '' OR c.name LIKE '%' || ? || '%')
      ORDER BY c.name COLLATE NOCASE, c.id`,
    [opts.includeInactive ? 1 : 0, search, search],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    active: r.active === 1,
    outstanding: r.outstanding,
  }));
}
