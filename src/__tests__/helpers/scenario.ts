// Shared test scenario: one full working day, driven through the repositories only (no UI).
// Numbers are the ones in docs/tasks/K14-K15.md. Callers run migrate(db) first.
import type { Db } from '../../db/types';
import { createCustomer } from '../../repo/customerRepo';
import { createExpense } from '../../repo/expenseRepo';
import { createIngredient } from '../../repo/ingredientRepo';
import { createProduct } from '../../repo/productRepo';
import { createPurchase } from '../../repo/purchaseRepo';
import { recordPayment } from '../../repo/paymentRepo';
import { createSale, voidSale } from '../../repo/saleRepo';
import { closeShift, openShift } from '../../repo/shiftRepo';
import { recordOpname, recordWaste } from '../../repo/stockRepo';

export const PURCHASE_AT = '2026-12-01T09:00:00';
export const SHIFT_OPENED_AT = '2026-12-06T08:00:00';
export const DAY = '2026-12-06';

export interface ScenarioIds {
  tepung: number;
  telur: number;
  gula: number;
  roti: number;
  budi: number;
  shiftId: number;
  s1: number;
  s2: number;
  s3: number;
  s4: number;
}

/** Everything from the morning purchase until the expense of 14:30. Stops before the debt settlement. */
export async function buildScenario(db: Db): Promise<ScenarioIds> {
  const tepung = await createIngredient(db, {
    name: 'Tepung',
    baseUnit: 'g',
    units: [{ unitName: 'kg', factorToBase: 1000 }],
  });
  const telur = await createIngredient(db, { name: 'Telur', baseUnit: 'pcs' });
  const gula = await createIngredient(db, { name: 'Gula', baseUnit: 'g' });

  // 09:00 2026-12-01: tepung 1 kg Rp20.000, telur 10 pcs Rp20.000, gula 1000 g Rp15.000, paid in full in cash.
  await createPurchase(db, {
    purchasedAt: PURCHASE_AT,
    items: [
      { ingredientId: tepung, qty: 1, unitName: 'kg', totalPrice: 20000 },
      { ingredientId: telur, qty: 10, unitName: 'pcs', totalPrice: 20000 },
      { ingredientId: gula, qty: 1000, unitName: 'g', totalPrice: 15000 },
    ],
    payment: { method: 'cash', amount: 55000 },
  });

  // Roti: 10 porsi, tepung 500 g, telur 5 pcs, gula 100 g, price 5.000 (HPP 2.150).
  const roti = await createProduct(db, {
    name: 'Roti',
    price: 5000,
    yieldQty: 10,
    recipe: [
      { ingredientId: tepung, qtyBase: 500 },
      { ingredientId: telur, qtyBase: 5 },
      { ingredientId: gula, qtyBase: 100 },
    ],
  });

  const budi = await createCustomer(db, { name: 'Budi' });
  const shiftId = await openShift(db, { openingCash: 100000, at: SHIFT_OPENED_AT });

  const s1 = await createSale(db, {
    soldAt: `${DAY}T09:00:00`,
    shiftId,
    items: [{ productId: roti, qty: 3 }],
    payments: [{ method: 'cash', amount: 15000 }],
  });

  const s2 = await createSale(db, {
    soldAt: `${DAY}T10:00:00`,
    shiftId,
    items: [{ productId: roti, qty: 4 }],
    payments: [{ method: 'qris', amount: 20000 }],
  });

  // Kasbon: 2 roti = 10.000, DP 4.000 by transfer, balance 6.000 stays open.
  const s3 = await createSale(db, {
    soldAt: `${DAY}T11:00:00`,
    shiftId,
    customerId: budi,
    items: [{ productId: roti, qty: 2 }],
    payments: [{ method: 'transfer', amount: 4000 }],
  });

  const s4 = await createSale(db, {
    soldAt: `${DAY}T12:00:00`,
    shiftId,
    items: [{ productId: roti, qty: 1 }],
    payments: [{ method: 'cash', amount: 5000 }],
  });
  await voidSale(db, { saleId: s4.saleId, at: `${DAY}T12:05:00`, reason: 'Salah input' });

  await recordWaste(db, {
    ingredientId: tepung,
    qty: 30,
    unitName: 'g',
    reason: 'Tumpah',
    at: `${DAY}T13:00:00`,
  });

  await recordOpname(db, {
    at: `${DAY}T14:00:00`,
    counts: [{ ingredientId: tepung, countedQty: 500 }],
  });

  await createExpense(db, {
    spentAt: `${DAY}T14:30:00`,
    category: 'Listrik dan air',
    amount: 50000,
    paidAmount: 50000,
    note: 'Listrik',
  });

  return {
    tepung,
    telur,
    gula,
    roti,
    budi,
    shiftId,
    s1: s1.saleId,
    s2: s2.saleId,
    s3: s3.saleId,
    s4: s4.saleId,
  };
}

/** Debt settlement at 15:00 (cash 6.000 for S3) and closing the shift at 16:00 with 120.000 counted. */
export async function finishScenario(db: Db, ids: ScenarioIds) {
  await recordPayment(db, {
    kind: 'sale',
    refId: ids.s3,
    method: 'cash',
    amount: 6000,
    paidAt: `${DAY}T15:00:00`,
  });
  return closeShift(db, { shiftId: ids.shiftId, countedCash: 120000, at: `${DAY}T16:00:00` });
}
