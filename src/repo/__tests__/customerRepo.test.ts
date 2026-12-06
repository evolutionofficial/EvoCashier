import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import { createCustomer, listCustomers, setCustomerActive, updateCustomer } from '../customerRepo';
import { createIngredient } from '../ingredientRepo';
import { createProduct } from '../productRepo';
import { createSale } from '../saleRepo';

let db: Db;
let roti: number;
const SOLD_AT = '2026-12-06T22:30:00';

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
  const tepung = await createIngredient(db, { name: 'Tepung', baseUnit: 'g' });
  roti = await createProduct(db, {
    name: 'Roti',
    price: 5000,
    yieldQty: 10,
    recipe: [{ ingredientId: tepung, qtyBase: 50 }],
  });
});

describe('customerRepo', () => {
  it('rejects a blank name and trims the rest', async () => {
    await expect(createCustomer(db, { name: '   ' })).rejects.toBeInstanceOf(UserError);
    const id = await createCustomer(db, { name: '  Bu Sari ', phone: ' ' });
    await updateCustomer(db, id, { name: 'Bu Sari', phone: '0812' });
    expect(await listCustomers(db)).toEqual([
      { id, name: 'Bu Sari', phone: '0812', active: true, outstanding: 0 },
    ]);
  });

  it('lists the kasbon balance per customer and hides inactive customers by default', async () => {
    const sari = await createCustomer(db, { name: 'Bu Sari' });
    await createCustomer(db, { name: 'Pak Ali' });
    await createSale(db, {
      soldAt: SOLD_AT,
      customerId: sari,
      items: [{ productId: roti, qty: 3 }],
      payments: [],
    });
    const rows = await listCustomers(db);
    expect(rows.map((r) => [r.name, r.outstanding])).toEqual([
      ['Bu Sari', 15000],
      ['Pak Ali', 0],
    ]);

    await setCustomerActive(db, sari, false);
    expect((await listCustomers(db)).map((r) => r.name)).toEqual(['Pak Ali']);
    expect((await listCustomers(db, { includeInactive: true })).length).toBe(2);
    expect((await listCustomers(db, { search: 'ali' })).map((r) => r.name)).toEqual(['Pak Ali']);
  });

  it('refuses an inactive customer for a new kasbon sale', async () => {
    const id = await createCustomer(db, { name: 'Bu Sari' });
    await setCustomerActive(db, id, false);
    await expect(
      createSale(db, {
        soldAt: SOLD_AT,
        customerId: id,
        items: [{ productId: roti, qty: 1 }],
        payments: [],
      }),
    ).rejects.toBeInstanceOf(UserError);
  });
});
