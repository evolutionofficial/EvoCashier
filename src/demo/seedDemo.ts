// Sample data for the demo database. Uses repository functions only: stock changes go through
// the repos (stockLedger), never through SQL. Pure TypeScript: no react, react-native, or expo imports.
// Numbers and rules: docs/tasks/K16-demo.md.
import type { PaymentMethod } from '../domain/stats';
import type { Db } from '../db/types';
import { createCustomer } from '../repo/customerRepo';
import { createExpense } from '../repo/expenseRepo';
import { createIngredient, listIngredients } from '../repo/ingredientRepo';
import { recordPayment } from '../repo/paymentRepo';
import { createCategory, createProduct } from '../repo/productRepo';
import { createPurchase } from '../repo/purchaseRepo';
import { recordOpname, recordWaste } from '../repo/stockRepo';
import { createSale, voidSale } from '../repo/saleRepo';
import { loadSettings, saveSettings } from '../repo/settingsRepo';
import { closeShift, getShiftSummary, openShift } from '../repo/shiftRepo';
import { createSupplier } from '../repo/supplierRepo';

const SEED = 20261207;
const BUSINESS = {
  name: 'Kedai Contoh',
  footer: 'Terima kasih sudah mampir',
  targetMarginPercent: 40,
};

type IngKey = 'tepung' | 'gula' | 'telur' | 'mentega' | 'coklat' | 'susu' | 'kopi' | 'gelas';
type IngIds = Record<IngKey, number>;

interface IngredientDef {
  key: IngKey;
  name: string;
  baseUnit: 'g' | 'ml' | 'pcs';
  minStock: number;
  units: { unitName: string; factorToBase: number }[];
}

const INGREDIENTS: IngredientDef[] = [
  { key: 'tepung', name: 'Tepung terigu', baseUnit: 'g', minStock: 2000, units: [
    { unitName: 'kg', factorToBase: 1000 },
    { unitName: 'karung', factorToBase: 25000 },
  ] },
  { key: 'gula', name: 'Gula pasir', baseUnit: 'g', minStock: 0, units: [{ unitName: 'kg', factorToBase: 1000 }] },
  { key: 'telur', name: 'Telur', baseUnit: 'pcs', minStock: 20, units: [{ unitName: 'tray', factorToBase: 30 }] },
  { key: 'mentega', name: 'Mentega', baseUnit: 'g', minStock: 0, units: [{ unitName: 'kg', factorToBase: 1000 }] },
  { key: 'coklat', name: 'Coklat batang', baseUnit: 'g', minStock: 0, units: [{ unitName: 'kg', factorToBase: 1000 }] },
  { key: 'susu', name: 'Susu cair', baseUnit: 'ml', minStock: 0, units: [{ unitName: 'liter', factorToBase: 1000 }] },
  { key: 'kopi', name: 'Kopi bubuk', baseUnit: 'g', minStock: 500, units: [{ unitName: 'kg', factorToBase: 1000 }] },
  { key: 'gelas', name: 'Gelas dan tutup', baseUnit: 'pcs', minStock: 30, units: [{ unitName: 'pak', factorToBase: 50 }] },
];

const MENU_KEYS = ['rotiCoklat', 'rotiManis', 'kopiSusu', 'kopiHitam', 'susuCoklat', 'donat'] as const;
type MenuKey = (typeof MENU_KEYS)[number];

interface MenuDef {
  name: string;
  category: 'Roti' | 'Minuman';
  price: number;
  /** Portions produced by one batch of the recipe. */
  yieldQty: number;
  /** Relative chance of being picked for a transaction. */
  weight: number;
  /** Ingredient quantity (base unit) for one batch (yieldQty portions). */
  recipe: Partial<Record<IngKey, number>>;
}

const MENUS: Record<MenuKey, MenuDef> = {
  rotiCoklat: { name: 'Roti coklat', category: 'Roti', price: 5500, yieldQty: 10, weight: 2,
    recipe: { tepung: 500, gula: 100, telur: 5, mentega: 100, coklat: 150 } },
  rotiManis: { name: 'Roti manis', category: 'Roti', price: 4500, yieldQty: 10, weight: 2,
    recipe: { tepung: 500, gula: 120, telur: 4, mentega: 80 } },
  kopiSusu: { name: 'Kopi susu', category: 'Minuman', price: 15000, yieldQty: 1, weight: 1,
    recipe: { kopi: 15, susu: 120, gula: 10, gelas: 1 } },
  kopiHitam: { name: 'Kopi hitam', category: 'Minuman', price: 10000, yieldQty: 1, weight: 1.5,
    recipe: { kopi: 15, gula: 8, gelas: 1 } },
  susuCoklat: { name: 'Susu coklat', category: 'Minuman', price: 13000, yieldQty: 1, weight: 0.5,
    recipe: { susu: 200, coklat: 20, gelas: 1 } },
  donat: { name: 'Donat', category: 'Roti', price: 4000, yieldQty: 10, weight: 2,
    recipe: { tepung: 400, gula: 80, telur: 4, mentega: 60 } },
};

/** Lines per transaction (1 to 3) and quantity per line (1 to 4), weighted toward small values. */
const LINE_WEIGHTS = [
  { value: 1, weight: 0.6 },
  { value: 2, weight: 0.3 },
  { value: 3, weight: 0.1 },
];
const QTY_WEIGHTS = [
  { value: 1, weight: 0.6 },
  { value: 2, weight: 0.25 },
  { value: 3, weight: 0.1 },
  { value: 4, weight: 0.05 },
];

/** Stock by ingredient id, kept in base units. Used to stop sales from taking stock below zero. */
type Stock = Map<number, number>;

interface Ctx {
  db: Db;
  rnd: () => number;
  ids: IngIds;
  productIds: Record<MenuKey, number>;
  nowIso: string;
}

interface Line {
  menu: MenuKey;
  qty: number;
}

/** Deterministic PRNG (mulberry32). Demo data must not depend on Math.random. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(rnd: () => number, options: readonly { value: T; weight: number }[]): T {
  const total = options.reduce((sum, o) => sum + o.weight, 0);
  let r = rnd() * total;
  for (const o of options) {
    r -= o.weight;
    if (r < 0) return o.value;
  }
  return options[options.length - 1].value;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Local time as the app stores it: YYYY-MM-DDTHH:mm:ss. */
function localIso(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Adds days to a YYYY-MM-DD date. UTC arithmetic on a calendar date avoids DST shifts. */
function shiftDate(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

function isWeekend(day: string): boolean {
  const [y, m, d] = day.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** Timestamp for a day at a minute of the day (0 to 1439). */
function at(day: string, minute: number): string {
  return `${day}T${pad(Math.floor(minute / 60))}:${pad(minute % 60)}:00`;
}

function sumPrice(lines: Line[]): number {
  return lines.reduce((sum, l) => sum + l.qty * MENUS[l.menu].price, 0);
}

async function readStock(db: Db): Promise<Stock> {
  const rows = await listIngredients(db, { includeInactive: true });
  return new Map(rows.map((r) => [r.id, r.stockQty]));
}

function recipeKeys(menu: MenuDef): IngKey[] {
  return Object.keys(menu.recipe) as IngKey[];
}

/**
 * Stock kept back from random sales. Fixed sales and waste entries do not pass this guard, so each
 * reserve covers what those fixed entries take from the ingredient (and then some).
 */
const STOCK_RESERVE: Partial<Record<IngKey, number>> = {
  tepung: 200,
  gula: 200,
  telur: 20,
  mentega: 150,
  coklat: 200,
  susu: 1500,
  kopi: 200,
  gelas: 10,
};

/** Largest quantity up to `want` (at least 1) that keeps every ingredient at its reserve or above. 0 if none. */
function fitQty(menu: MenuDef, want: number, stock: Stock, ids: IngIds): number {
  for (let q = want; q >= 1; q -= 1) {
    const ok = recipeKeys(menu).every((k) => {
      const perPortion = (menu.recipe[k] ?? 0) / menu.yieldQty;
      return (stock.get(ids[k]) ?? 0) - perPortion * q >= (STOCK_RESERVE[k] ?? 0) - 1e-9;
    });
    if (ok) return q;
  }
  return 0;
}

function consume(menu: MenuDef, qty: number, stock: Stock, ids: IngIds): void {
  for (const k of recipeKeys(menu)) {
    const perPortion = (menu.recipe[k] ?? 0) / menu.yieldQty;
    stock.set(ids[k], (stock.get(ids[k]) ?? 0) - perPortion * qty);
  }
}

/** Random lines for one transaction, limited by the stock that is still left. */
function pickLines(ctx: Ctx, stock: Stock): Line[] {
  const count = pickWeighted(ctx.rnd, LINE_WEIGHTS);
  const used = new Set<MenuKey>();
  const lines: Line[] = [];
  for (let i = 0; i < count; i += 1) {
    const pool = MENU_KEYS.filter((k) => !used.has(k)).map((k) => ({ value: k, weight: MENUS[k].weight }));
    const key = pickWeighted(ctx.rnd, pool);
    used.add(key);
    const qty = fitQty(MENUS[key], pickWeighted(ctx.rnd, QTY_WEIGHTS), stock, ctx.ids);
    if (qty > 0) {
      consume(MENUS[key], qty, stock, ctx.ids);
      lines.push({ menu: key, qty });
    }
  }
  return lines;
}

interface Pay {
  method: PaymentMethod;
  amount: number;
}

function paidInFull(method: PaymentMethod, lines: Line[]): Pay[] {
  return [{ method, amount: sumPrice(lines) }];
}

async function sell(
  ctx: Ctx,
  soldAt: string,
  shiftId: number,
  lines: Line[],
  payments: Pay[],
  customerId: number | null = null,
) {
  return createSale(ctx.db, {
    soldAt,
    shiftId,
    customerId,
    items: lines.map((l) => ({ productId: ctx.productIds[l.menu], qty: l.qty })),
    payments,
  });
}

/** One ordinary transaction. Stock is read from the database first so the guard sees every earlier sale. */
async function randomSale(ctx: Ctx, soldAt: string, shiftId: number): Promise<void> {
  const lines = pickLines(ctx, await readStock(ctx.db));
  if (lines.length === 0) return;
  const r = ctx.rnd();
  const method: PaymentMethod = r < 0.6 ? 'cash' : r < 0.85 ? 'qris' : 'transfer';
  await sell(ctx, soldAt, shiftId, lines, paidInFull(method, lines));
}

/** Random transactions for one day, between startMin and endMin, never after the current time. */
async function runDay(ctx: Ctx, day: string, shiftId: number, count: number, startMin: number, endMin: number) {
  const minutes = Array.from(
    { length: count },
    () => startMin + Math.floor(ctx.rnd() * (endMin - startMin)),
  ).sort((a, b) => a - b);
  for (const m of minutes) {
    const soldAt = at(day, m);
    await randomSale(ctx, soldAt > ctx.nowIso ? ctx.nowIso : soldAt, shiftId);
  }
}

/** Seeds the demo database. Expects an empty, migrated database. `now` decides "today". */
export async function seedDemo(db: Db, now: Date): Promise<void> {
  const nowIso = localIso(now);
  const today = nowIso.slice(0, 10);
  const nowMinute = now.getHours() * 60 + now.getMinutes();
  const rnd = mulberry32(SEED);

  const settings = await loadSettings(db);
  await saveSettings(db, {
    businessName: BUSINESS.name,
    receiptFooter: BUSINESS.footer,
    targetMarginPercent: BUSINESS.targetMarginPercent,
    lowStockAlert: settings.lowStockAlert,
  });

  const ids = {} as IngIds;
  for (const def of INGREDIENTS) {
    ids[def.key] = await createIngredient(db, {
      name: def.name,
      baseUnit: def.baseUnit,
      minStock: def.minStock,
      units: def.units,
    });
  }

  const supplierRejeki = await createSupplier(db, { name: 'Toko Sumber Rejeki', phone: '081200000001' });
  const supplierRatna = await createSupplier(db, { name: 'Pasar Pagi Bu Ratna' });

  const catRoti = await createCategory(db, 'Roti');
  const catMinuman = await createCategory(db, 'Minuman');
  const productIds = {} as Record<MenuKey, number>;
  for (const key of MENU_KEYS) {
    const m = MENUS[key];
    productIds[key] = await createProduct(db, {
      name: m.name,
      categoryId: m.category === 'Roti' ? catRoti : catMinuman,
      price: m.price,
      yieldQty: m.yieldQty,
      recipe: recipeKeys(m).map((k) => ({ ingredientId: ids[k], qtyBase: m.recipe[k] ?? 0 })),
    });
  }

  const budi = await createCustomer(db, { name: 'Bu Sari', phone: '081200000002' });
  await createCustomer(db, { name: 'Pak Andi' });
  const kantor = await createCustomer(db, { name: 'Kantor Maju Jaya' });

  const ctx: Ctx = { db, rnd, ids, productIds, nowIso };

  const day = (n: number) => shiftDate(today, n);

  // Purchase 15 days ago, paid in full in cash.
  await createPurchase(db, {
    purchasedAt: at(day(-15), 480),
    supplierId: supplierRejeki,
    items: [
      { ingredientId: ids.tepung, qty: 2, unitName: 'karung', totalPrice: 560000 },
      { ingredientId: ids.gula, qty: 5, unitName: 'kg', totalPrice: 75000 },
      { ingredientId: ids.telur, qty: 4, unitName: 'tray', totalPrice: 160000 },
      { ingredientId: ids.mentega, qty: 2, unitName: 'kg', totalPrice: 180000 },
      { ingredientId: ids.coklat, qty: 1, unitName: 'kg', totalPrice: 120000 },
      { ingredientId: ids.susu, qty: 10, unitName: 'liter', totalPrice: 150000 },
      { ingredientId: ids.kopi, qty: 2, unitName: 'kg', totalPrice: 260000 },
      { ingredientId: ids.gelas, qty: 4, unitName: 'pak', totalPrice: 80000 },
    ],
    payment: { method: 'cash', amount: 1585000 },
  });

  // Day offset k runs from -13 to -1 (13 days). Today is handled after the loop.
  // One of these days closes 5.000 short (random day, chosen by the seeded PRNG).
  const shortDay = 1 + Math.floor(rnd() * 13);
  let kantorSaleId = 0;

  for (let k = 13; k >= 1; k -= 1) {
    const d = day(-k);

    if (k === 7) {
      // Second purchase: part paid, 50.000 left owing to Pasar Pagi Bu Ratna.
      await createPurchase(db, {
        purchasedAt: at(d, 480),
        supplierId: supplierRatna,
        items: [
          { ingredientId: ids.telur, qty: 3, unitName: 'tray', totalPrice: 120000 },
          { ingredientId: ids.gelas, qty: 2, unitName: 'pak', totalPrice: 40000 },
        ],
        payment: { method: 'cash', amount: 110000 },
      });
    }

    const shiftId = await openShift(db, { openingCash: 100000, at: at(d, 450) });
    const weekend = isWeekend(d);
    const count = 8 + Math.floor(rnd() * 7) + (weekend ? 2 : 0);
    await runDay(ctx, d, shiftId, count, 480, 1020);

    if (k === 9) {
      // Kasbon 90.000 for Kantor Maju Jaya, nothing paid up front, paid later in two parts.
      const credit = await sell(
        ctx,
        at(d, 630),
        shiftId,
        [
          { menu: 'kopiSusu', qty: 3 },
          { menu: 'rotiCoklat', qty: 5 },
          { menu: 'susuCoklat', qty: 1 },
          { menu: 'rotiManis', qty: 1 },
        ],
        [],
        kantor,
      );
      kantorSaleId = credit.saleId;
    }
    if (k === 8) {
      await recordPayment(db, { kind: 'sale', refId: kantorSaleId, method: 'cash', amount: 50000, paidAt: at(d, 900) });
      await recordPayment(db, { kind: 'sale', refId: kantorSaleId, method: 'qris', amount: 40000, paidAt: at(d, 960) });
      await createExpense(db, {
        spentAt: at(d, 540),
        category: 'Listrik dan air',
        amount: 350000,
        paidAmount: 350000,
        note: 'Listrik dan air',
      });
    }
    if (k === 12) {
      await createExpense(db, { spentAt: at(d, 540), category: 'Sewa', amount: 1500000, paidAmount: 1500000 });
    }
    if (k === 7) {
      // Stock count for flour: 200 g less than the system.
      const stock = await readStock(db);
      await recordOpname(db, {
        at: at(d, 840),
        counts: [{ ingredientId: ids.tepung, countedQty: (stock.get(ids.tepung) ?? 0) - 200 }],
      });
    }
    if (k === 6) {
      await recordWaste(db, { ingredientId: ids.telur, qty: 3, unitName: 'pcs', reason: 'Rusak', at: at(d, 780) });
    }
    if (k === 5) {
      const lines: Line[] = [{ menu: 'rotiManis', qty: 1 }];
      const sale = await sell(ctx, at(d, 660), shiftId, lines, paidInFull('cash', lines));
      await voidSale(db, { saleId: sale.saleId, at: at(d, 665), reason: 'Salah input' });
    }
    if (k === 4) {
      await createExpense(db, {
        spentAt: at(d, 540),
        category: 'Gas dan bahan bakar',
        amount: 90000,
        paidAmount: 40000,
        note: 'Gas',
      });
    }
    if (k === 3) {
      // Kasbon 60.000 for Bu Sari with a 20.000 down payment by transfer; 40.000 stays open.
      await sell(
        ctx,
        at(d, 720),
        shiftId,
        [
          { menu: 'rotiCoklat', qty: 4 },
          { menu: 'kopiSusu', qty: 2 },
          { menu: 'donat', qty: 2 },
        ],
        [{ method: 'transfer', amount: 20000 }],
        budi,
      );
    }
    if (k === 2) {
      await recordWaste(db, { ingredientId: ids.susu, qty: 500, unitName: 'ml', reason: 'Kadaluarsa', at: at(d, 780) });
    }
    if (k === 1) {
      // One large transaction of black coffee so that kopi bubuk ends below its minimum (500 g).
      const stock = await readStock(db);
      const kopi = stock.get(ids.kopi) ?? 0;
      if (kopi > 450) {
        const qty = fitQty(MENUS.kopiHitam, Math.ceil((kopi - 400) / 15), stock, ids);
        if (qty > 0) {
          const lines: Line[] = [{ menu: 'kopiHitam', qty }];
          await sell(ctx, at(d, 990), shiftId, lines, paidInFull('cash', lines));
        }
      }
    }

    const closeAt = at(d, 1080);
    const summary = await getShiftSummary(db, shiftId, closeAt);
    const counted = k === shortDay ? summary.expectedCash - 5000 : summary.expectedCash;
    await closeShift(db, { shiftId, countedCash: counted, at: closeAt });
  }

  // Today: shift stays open. Times never pass the current time.
  const openAt = nowIso < at(today, 450) ? nowIso : at(today, 450);
  const shiftToday = await openShift(db, { openingCash: 100000, at: openAt });
  const startMin = nowMinute >= 480 ? 480 : 451;
  const endMin = Math.max(startMin + 1, Math.min(1020, nowMinute));
  await runDay(ctx, today, shiftToday, 4 + Math.floor(rnd() * 3), startMin, endMin);
}
