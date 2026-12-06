import { migrate } from '../../db/migrate';
import { createTestDb } from '../../db/testing';
import type { Db } from '../../db/types';
import { UserError } from '../errors';
import { createIngredient } from '../ingredientRepo';
import { createProduct, setProductActive } from '../productRepo';
import { createPurchase } from '../purchaseRepo';
import { createSale, getSaleDetail, listSales, listSellableProducts, voidSale } from '../saleRepo';
import { recordOpname } from '../stockRepo';

let db: Db;
let tepung: number;
let telur: number;
let gula: number;
let roti: number;

const PURCHASE_AT = '2026-12-01T09:00:00';
const SOLD_AT = '2026-12-06T22:30:00';

beforeEach(async () => {
  db = await createTestDb();
  await migrate(db);
  tepung = await createIngredient(db, {
    name: 'Tepung',
    baseUnit: 'g',
    units: [{ unitName: 'kg', factorToBase: 1000 }],
  });
  telur = await createIngredient(db, { name: 'Telur', baseUnit: 'pcs' });
  gula = await createIngredient(db, { name: 'Gula', baseUnit: 'g' });

  // tepung 1000 g @20, telur 10 pcs @2.000, gula 1000 g @15
  await createPurchase(db, {
    purchasedAt: PURCHASE_AT,
    items: [
      { ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 },
      { ingredientId: telur, qty: 10, unitName: 'pcs', totalPrice: 20000 },
      { ingredientId: gula, qty: 1000, unitName: 'g', totalPrice: 15000 },
    ],
  });

  // Roti: 10 porsi, tepung 500 g, telur 5 pcs, gula 100 g, harga 5.000 (HPP 2.150)
  roti = await createProduct(db, {
    name: 'Roti',
    price: 5000,
    yieldQty: 10,
    recipe: [
      { ingredientId: tepung, qtyBase: 500 },
      { ingredientId: telur, qtyBase: 5 },
      { ingredientId: gula, qtyBase: 100 },
    ],
  });
});

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(sql, params);
  return row?.n ?? 0;
}

async function stockOf(id: number): Promise<number> {
  const row = await db.getFirstAsync<{ stock_qty: number }>(
    'SELECT stock_qty FROM ingredients WHERE id = ?',
    [id],
  );
  return row?.stock_qty ?? NaN;
}

async function numberOf(saleId: number): Promise<string> {
  const row = await db.getFirstAsync<{ number: string }>('SELECT number FROM sales WHERE id = ?', [saleId]);
  return row?.number ?? '';
}

/** For every ingredient, the sum of movements must equal stock_qty. */
async function expectStockInvariant(): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; stock_qty: number; moved: number }>(
    `SELECT i.id, i.stock_qty,
            COALESCE((SELECT SUM(m.qty_base) FROM stock_movements m WHERE m.ingredient_id = i.id), 0) AS moved
       FROM ingredients i`,
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) {
    expect(r.moved).toBeCloseTo(r.stock_qty, 9);
  }
}

describe('createSale', () => {
  it('sells 3 roti for cash 15000 with the exact HPP, snapshots, stock and number', async () => {
    const result = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });

    expect(result.total).toBe(15000);
    expect(result.status).toBe('paid');
    expect(result.number).toBe('261206-001');

    const sale = await db.getFirstAsync<{ hpp_total: number; number: string }>(
      'SELECT hpp_total, number FROM sales WHERE id = ?',
      [result.saleId],
    );
    expect(sale?.hpp_total).toBe(6450);
    expect(sale?.number).toBe('261206-001');

    const item = await db.getFirstAsync<{ unit_hpp: number; unit_price: number }>(
      'SELECT unit_hpp, unit_price FROM sale_items WHERE sale_id = ?',
      [result.saleId],
    );
    expect(item?.unit_hpp).toBe(2150);
    expect(item?.unit_price).toBe(5000);

    expect(await stockOf(tepung)).toBe(850);
    expect(await stockOf(telur)).toBe(8.5);
    expect(await stockOf(gula)).toBe(970);

    const pays = await db.getAllAsync<{ method: string; amount: number }>(
      "SELECT method, amount FROM payments WHERE kind = 'sale' AND ref_id = ?",
      [result.saleId],
    );
    expect(pays).toEqual([{ method: 'cash', amount: 15000 }]);
  });

  it('numbers sales per day, keeps numbers of voids, and grows past 999', async () => {
    const payOne = { soldAt: SOLD_AT, items: [{ productId: roti, qty: 1 }], payments: [{ method: 'cash' as const, amount: 5000 }] };

    const a = await createSale(db, payOne);
    const b = await createSale(db, payOne);
    expect(await numberOf(a.saleId)).toBe('261206-001');
    expect(await numberOf(b.saleId)).toBe('261206-002');

    const nextDay = await createSale(db, { ...payOne, soldAt: '2026-12-07T09:00:00' });
    expect(await numberOf(nextDay.saleId)).toBe('261207-001');

    // A voided sale keeps its number, so the next number on that day still goes up.
    await db.runAsync("UPDATE sales SET status = 'void' WHERE id = ?", [b.saleId]);
    const c = await createSale(db, payOne);
    expect(await numberOf(c.saleId)).toBe('261206-003');

    // Past 999 the number has four digits.
    await db.runAsync(
      "INSERT INTO sales (number, sold_at, subtotal, total, status) VALUES ('261206-999', ?, 0, 0, 'paid')",
      [SOLD_AT],
    );
    const big = await createSale(db, payOne);
    expect(await numberOf(big.saleId)).toBe('261206-1000');
  });

  it('applies percent 10 (discount 1500, total 13500), amount 2000 (total 13000) and extra fee 1000 (total 16000)', async () => {
    const percent = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      discount: { type: 'percent', value: 10 },
      payments: [{ method: 'cash', amount: 13500 }],
    });
    const p = await db.getFirstAsync<{ discount: number; total: number }>(
      'SELECT discount, total FROM sales WHERE id = ?',
      [percent.saleId],
    );
    expect(p).toEqual({ discount: 1500, total: 13500 });

    const amount = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      discount: { type: 'amount', value: 2000 },
      payments: [{ method: 'cash', amount: 13000 }],
    });
    expect((await getSaleDetail(db, amount.saleId)).total).toBe(13000);

    const fee = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      extraFee: 1000,
      payments: [{ method: 'cash', amount: 16000 }],
    });
    expect((await getSaleDetail(db, fee.saleId)).total).toBe(16000);
  });

  it('keeps the HPP snapshot of earlier sales after the average cost rises', async () => {
    const first = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });

    await createPurchase(db, {
      purchasedAt: '2026-12-05T09:00:00',
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 30000 }],
    });

    const second = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 2 }],
      payments: [{ method: 'cash', amount: 10000 }],
    });

    const oldItem = await db.getFirstAsync<{ unit_hpp: number }>(
      'SELECT unit_hpp FROM sale_items WHERE sale_id = ?',
      [first.saleId],
    );
    const newItem = await db.getFirstAsync<{ unit_hpp: number }>(
      'SELECT unit_hpp FROM sale_items WHERE sale_id = ?',
      [second.saleId],
    );
    expect(oldItem?.unit_hpp).toBe(2150);
    expect(newItem?.unit_hpp).toBeGreaterThan(2150);
    expect(newItem?.unit_hpp).toBeCloseTo(2420.27, 1);
  });

  it('partial payment needs a customer; with one it is partial; without payment it is credit with no payment row', async () => {
    await expect(
      createSale(db, {
        soldAt: SOLD_AT,
        items: [{ productId: roti, qty: 3 }],
        payments: [{ method: 'cash', amount: 5000 }],
      }),
    ).rejects.toThrow(UserError);

    await db.runAsync("INSERT INTO customers (name) VALUES ('Budi')");
    const customer = await db.getFirstAsync<{ id: number }>("SELECT id FROM customers WHERE name = 'Budi'");
    const customerId = customer?.id ?? null;

    const partial = await createSale(db, {
      soldAt: SOLD_AT,
      customerId,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 5000 }],
    });
    expect(partial.status).toBe('partial');

    const credit = await createSale(db, {
      soldAt: SOLD_AT,
      customerId,
      items: [{ productId: roti, qty: 3 }],
      payments: [],
    });
    expect(credit.status).toBe('credit');
    expect(
      await count("SELECT COUNT(*) AS n FROM payments WHERE kind = 'sale' AND ref_id = ?", [credit.saleId]),
    ).toBe(0);
  });

  it('rejects an overpayment and a zero payment', async () => {
    await expect(
      createSale(db, {
        soldAt: SOLD_AT,
        items: [{ productId: roti, qty: 3 }],
        payments: [{ method: 'cash', amount: 15001 }],
      }),
    ).rejects.toThrow(UserError);
    await expect(
      createSale(db, {
        soldAt: SOLD_AT,
        items: [{ productId: roti, qty: 3 }],
        payments: [{ method: 'cash', amount: 0 }],
      }),
    ).rejects.toThrow(UserError);
  });

  it('allows negative stock: selling 100 roti takes flour to -4000', async () => {
    await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 100 }],
      payments: [{ method: 'cash', amount: 500000 }],
    });
    expect(await stockOf(tepung)).toBe(-4000);
  });

  it('is atomic: a missing product on the second line leaves no rows behind', async () => {
    await expect(
      createSale(db, {
        soldAt: SOLD_AT,
        items: [
          { productId: roti, qty: 1 },
          { productId: 9999, qty: 1 },
        ],
        payments: [{ method: 'cash', amount: 5000 }],
      }),
    ).rejects.toThrow(UserError);

    expect(await count('SELECT COUNT(*) AS n FROM sales')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM sale_items')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM payments')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM stock_movements')).toBe(3);
    expect(await stockOf(tepung)).toBe(1000);
  });

  it('rejects an inactive menu, qty 0, qty 1.5, an empty cart and a closed shift', async () => {
    await setProductActive(db, roti, false);
    await expect(
      createSale(db, {
        soldAt: SOLD_AT,
        items: [{ productId: roti, qty: 1 }],
        payments: [],
      }),
    ).rejects.toThrow(UserError);
    await setProductActive(db, roti, true);

    await expect(
      createSale(db, { soldAt: SOLD_AT, items: [{ productId: roti, qty: 0 }], payments: [] }),
    ).rejects.toThrow(UserError);
    await expect(
      createSale(db, { soldAt: SOLD_AT, items: [{ productId: roti, qty: 1.5 }], payments: [] }),
    ).rejects.toThrow(UserError);
    await expect(createSale(db, { soldAt: SOLD_AT, items: [], payments: [] })).rejects.toThrow(UserError);

    await db.runAsync('INSERT INTO shifts (opened_at, closed_at) VALUES (?, ?)', [
      '2026-12-06T08:00:00',
      '2026-12-06T17:00:00',
    ]);
    const shift = await db.getFirstAsync<{ id: number }>('SELECT id FROM shifts LIMIT 1');
    await expect(
      createSale(db, {
        soldAt: SOLD_AT,
        shiftId: shift?.id ?? null,
        items: [{ productId: roti, qty: 1 }],
        payments: [{ method: 'cash', amount: 5000 }],
      }),
    ).rejects.toThrow(UserError);
  });

  it('writes one sale movement per ingredient with the average cost at the time and ref_id', async () => {
    const result = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    const moves = await db.getAllAsync<{ type: string; qty_base: number; unit_cost: number; ref_id: number }>(
      "SELECT type, qty_base, unit_cost, ref_id FROM stock_movements WHERE type = 'sale' ORDER BY ingredient_id",
    );
    expect(moves).toEqual([
      { type: 'sale', qty_base: -150, unit_cost: 20, ref_id: result.saleId },
      { type: 'sale', qty_base: -1.5, unit_cost: 2000, ref_id: result.saleId },
      { type: 'sale', qty_base: -30, unit_cost: 15, ref_id: result.saleId },
    ]);
  });

  it('keeps SUM(qty_base) equal to stock_qty after sales, purchases and opname', async () => {
    await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    await createPurchase(db, {
      purchasedAt: '2026-12-05T09:00:00',
      items: [{ ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 30000 }],
    });
    await recordOpname(db, { at: SOLD_AT, counts: [{ ingredientId: gula, countedQty: 900 }] });
    await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 100 }],
      payments: [{ method: 'cash', amount: 500000 }],
    });
    await expectStockInvariant();
  });
});

describe('listSellableProducts', () => {
  it('flags roti as out of stock only when flour is below one portion (50 g)', async () => {
    const before = await listSellableProducts(db);
    expect(before.find((p) => p.id === roti)?.outOfStock).toBe(false);

    await recordOpname(db, { at: SOLD_AT, counts: [{ ingredientId: tepung, countedQty: 30 }] });
    const after = await listSellableProducts(db);
    expect(after.find((p) => p.id === roti)?.outOfStock).toBe(true);
  });

  it('a menu without a recipe is never out of stock', async () => {
    const air = await createProduct(db, { name: 'Air Mineral', price: 3000, yieldQty: 1, recipe: [] });
    await recordOpname(db, { at: SOLD_AT, counts: [{ ingredientId: tepung, countedQty: 0 }] });
    const rows = await listSellableProducts(db);
    expect(rows.find((p) => p.id === air)?.outOfStock).toBe(false);
  });
});

describe('getSaleDetail', () => {
  it('returns item names, payments, zero outstanding, and the settings for the receipt', async () => {
    const result = await createSale(db, {
      soldAt: SOLD_AT,
      note: 'Pesanan meja depan',
      items: [{ productId: roti, qty: 3, itemNote: 'tanpa gula' }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    const d = await getSaleDetail(db, result.saleId);

    expect(d.number).toBe('261206-001');
    expect(d.total).toBe(15000);
    expect(d.note).toBe('Pesanan meja depan');
    expect(d.items).toEqual([
      { productId: roti, name: 'Roti', qty: 3, unitPrice: 5000, lineTotal: 15000, itemNote: 'tanpa gula' },
    ]);
    expect(d.payments).toEqual([{ method: 'cash', amount: 15000, paidAt: SOLD_AT }]);
    expect(d.paidTotal).toBe(15000);
    expect(d.outstanding).toBe(0);
    expect(d.businessName).toBe('Usaha Saya');
    expect(d.receiptFooter).toBe('Terima kasih');
  });

  it('throws UserError for an unknown sale', async () => {
    await expect(getSaleDetail(db, 999)).rejects.toThrow(UserError);
  });
});

describe('voidSale and listSales', () => {
  it('voids sale A: stock comes back, status and note change, totals and HPP stay', async () => {
    const a = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 4 }],
      payments: [{ method: 'qris', amount: 20000 }],
    });
    expect(await stockOf(tepung)).toBe(650);

    await voidSale(db, { saleId: a.saleId, at: SOLD_AT, reason: 'Salah input' });

    const sale = await db.getFirstAsync<{ status: string; note: string; total: number; hpp_total: number }>(
      'SELECT status, note, total, hpp_total FROM sales WHERE id = ?',
      [a.saleId],
    );
    expect(sale).toEqual({ status: 'void', note: 'Batal: Salah input', total: 15000, hpp_total: 6450 });
    expect(await stockOf(tepung)).toBe(800);

    const voidRows = await db.getAllAsync<{ ingredient_id: number; qty_base: number; ref_id: number }>(
      "SELECT ingredient_id, qty_base, ref_id FROM stock_movements WHERE type = 'void' AND ref_id = ?",
      [a.saleId],
    );
    expect(voidRows.length).toBe(3);
    await expectStockInvariant();
  });

  it('per ingredient, sale and void movements of A add up to zero', async () => {
    const a = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    await voidSale(db, { saleId: a.saleId, at: SOLD_AT });
    const net = await db.getAllAsync<{ ingredient_id: number; net: number }>(
      `SELECT ingredient_id, SUM(qty_base) AS net FROM stock_movements
        WHERE ref_id = ? AND type IN ('sale', 'void') GROUP BY ingredient_id`,
      [a.saleId],
    );
    expect(net.length).toBe(3);
    for (const row of net) {
      expect(row.net).toBeCloseTo(0, 9);
    }
  });

  it('rejects a second void and a sale that does not exist, without new movements', async () => {
    const a = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    await voidSale(db, { saleId: a.saleId, at: SOLD_AT });
    await expect(voidSale(db, { saleId: a.saleId, at: SOLD_AT })).rejects.toBeInstanceOf(UserError);

    const before = await count('SELECT COUNT(*) AS n FROM stock_movements');
    await expect(voidSale(db, { saleId: 9999, at: SOLD_AT })).rejects.toBeInstanceOf(UserError);
    expect(await count('SELECT COUNT(*) AS n FROM stock_movements')).toBe(before);
  });

  it('lists one day newest first, includes voids, and leaves other days out', async () => {
    const earlier = await createSale(db, {
      soldAt: '2026-12-06T21:00:00',
      items: [{ productId: roti, qty: 4 }],
      payments: [{ method: 'qris', amount: 20000 }],
    });
    const later = await createSale(db, {
      soldAt: SOLD_AT,
      items: [{ productId: roti, qty: 3 }],
      payments: [{ method: 'cash', amount: 15000 }],
    });
    await createSale(db, {
      soldAt: '2026-12-07T09:00:00',
      items: [{ productId: roti, qty: 1 }],
      payments: [{ method: 'cash', amount: 5000 }],
    });
    await voidSale(db, { saleId: later.saleId, at: SOLD_AT });

    const rows = await listSales(db, { date: '2026-12-06' });
    expect(rows.map((r) => [r.id, r.status])).toEqual([
      [later.saleId, 'void'],
      [earlier.saleId, 'paid'],
    ]);
    expect(rows[0]).toMatchObject({ number: '261206-002', total: 15000, methods: ['cash'] });
    expect(rows[1].methods).toEqual(['qris']);
    expect(await listSales(db, { date: '2026-12-07' })).toHaveLength(1);
    await expectStockInvariant();
  });
});
