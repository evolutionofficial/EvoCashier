# EvoCashier — Spesifikasi

Aplikasi Android offline-first untuk usaha kuliner take away: kasir, stok bahan bernilai rupiah, resep (HPP dan margin), hutang piutang, laporan laba rugi dan arus kas. Satu HP, satu pemilik, tanpa login. Bahasa Indonesia, Rupiah.

Stack: Expo (React Native) + TypeScript, SQLite lokal (expo-sqlite), React Navigation (bottom tabs), Jest.

## Konvensi

- Uang (harga, total, bayar, biaya) = bilangan bulat Rupiah (`INTEGER`).
- Biaya per satuan dasar (`avg_cost`, `unit_cost`, `unit_hpp`) = `REAL`, karena bisa pecahan (Rp20 per gram, Rp0,5 per ml). Dibulatkan hanya saat menjadi total uang dengan `roundRp` (`src/domain/money.ts`): bulat setengah menjauhi nol, simetris untuk nilai negatif, tidak pernah `-0`.
- Jumlah bahan = `REAL` dalam satuan dasar (`g`, `ml`, `pcs`).
- Waktu = string ISO lokal perangkat `YYYY-MM-DDTHH:mm:ss`. Tanggal laporan = bagian `YYYY-MM-DD`.
- Kode domain (`src/domain`) adalah fungsi murni TypeScript: tanpa import React, expo, atau database. Semua aturan hitung ada di sini dan wajib dites.

## Aturan hitung

**Nilai stok dan harga rata-rata**

- Nilai stok = `roundRp(stockQty * avgCost)`.
- Contoh wajib: tepung beli 1 kg (1000 g) Rp20.000 → avgCost 20 per gram. Sisa 500 g → nilai Rp10.000.
- Beli baru: `newAvg = (stockQty * avgCost + totalPrice) / (stockQty + qtyBase)`. Jika `stockQty <= 0`, nilai lama diabaikan: `newAvg = totalPrice / qtyBase`. `qtyBase <= 0` → lempar error.
- Satuan beli punya `factor_to_base` (1 kg = 1000 g). `qtyBase = qty * factor`.

**HPP dan margin**

- `hppPerPortion = sum(item.qtyBase * item.avgCost) / yieldQty` (tidak dibulatkan).
- `margin = (price - hpp) / price`, 0 jika `price <= 0`.
- `suggestPrice = ceil(hpp / (1 - targetMargin) / roundUpTo - 1e-9) * roundUpTo`, `roundUpTo` default 100 (epsilon `1e-9` mencegah galat pecahan desimal membulatkan ke atas tanpa perlu). `targetMargin >= 1` atau `< 0` → error.

**Penjualan**

- Pemakaian bahan per bahan = `sum(saleQty * recipeItem.qtyBase / recipe.yieldQty)`.
- Setiap bahan terpakai menjadi satu pergerakan stok `type='sale'`, `qty_base` negatif, `unit_cost` = avgCost saat itu.
- `sale_items.unit_hpp` menyimpan HPP per porsi saat transaksi (snapshot). `sales.hpp_total = roundRp(sum(qty * unit_hpp))`.
- Stok minus diperbolehkan (tidak memblokir kasir).
- Void: pergerakan kebalikan, `type='void'`, `qty_base` dibalik tanda, `unit_cost` sama dengan yang asli.

**Opname dan bahan rusak**

- Opname: `diff = counted - systemQty`. Jika 0 tidak ada pergerakan. Selain itu pergerakan `type='opname'`, `qty_base = diff`, `unit_cost = avgCost`. Nilai = `roundRp(diff * avgCost)` (negatif = rugi).
- Bahan rusak: pergerakan `type='waste'`, `qty_base = -qty` (qty harus > 0), `unit_cost = avgCost`, `reason` wajib.

**Laba rugi (akrual)**

- `netSales = sum(sale.total)` untuk penjualan yang bukan void (`total` sudah memuat diskon dan biaya tambahan).
- `cogs = sum(sale.hppTotal)`.
- `grossProfit = netSales - cogs`.
- `wasteLoss = sum(abs(nilai pergerakan waste))`.
- `opnameNet = sum(nilai pergerakan opname)` (bertanda).
- `operatingExpenses = sum(expense.amount)`.
- `netProfit = grossProfit - wasteLoss + opnameNet - operatingExpenses`.
- Pembelian bahan bukan biaya langsung (masuk persediaan).

**Arus kas (tunai)**

- `cashIn = sum(payments.amount where kind='sale')`.
- `cashOut = sum(payments.amount where kind='purchase') + sum(expense.paid_amount)`.
- `net = cashIn - cashOut`.
- `payments.amount` adalah jumlah yang diterapkan ke tagihan, bukan uang yang diserahkan (kembalian tidak dihitung).

**Hutang dan piutang**

- `outstanding = total - sum(payments untuk tagihan itu)`, minimal 0.
- Status penjualan: `paid` jika lunas, `partial` jika ada bayar tapi belum lunas, `credit` jika belum bayar sama sekali, `void` jika dibatalkan.

## Skema database (versi 1)

Salin persis ke migrasi 1. `PRAGMA foreign_keys = ON` dijalankan setiap kali database dibuka.

```sql
CREATE TABLE ingredients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  base_unit TEXT NOT NULL CHECK (base_unit IN ('g','ml','pcs')),
  stock_qty REAL NOT NULL DEFAULT 0,
  avg_cost REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE ingredient_units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  unit_name TEXT NOT NULL,
  factor_to_base REAL NOT NULL CHECK (factor_to_base > 0),
  UNIQUE (ingredient_id, unit_name)
);

CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchased_at TEXT NOT NULL,
  supplier_id INTEGER REFERENCES suppliers(id),
  total INTEGER NOT NULL,
  paid_amount INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE purchase_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  qty REAL NOT NULL,
  unit_name TEXT NOT NULL,
  qty_base REAL NOT NULL,
  total_price INTEGER NOT NULL
);

CREATE TABLE categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category_id INTEGER REFERENCES categories(id),
  price INTEGER NOT NULL,
  yield_qty REAL NOT NULL DEFAULT 1 CHECK (yield_qty > 0),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE recipe_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  qty_base REAL NOT NULL CHECK (qty_base > 0),
  UNIQUE (product_id, ingredient_id)
);

CREATE TABLE customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opened_at TEXT NOT NULL,
  opening_cash INTEGER NOT NULL DEFAULT 0,
  closed_at TEXT,
  expected_cash INTEGER,
  counted_cash INTEGER
);

CREATE TABLE sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL UNIQUE,
  sold_at TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id),
  shift_id INTEGER REFERENCES shifts(id),
  subtotal INTEGER NOT NULL,
  discount INTEGER NOT NULL DEFAULT 0,
  extra_fee INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  hpp_total INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('paid','partial','credit','void')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now','localtime'))
);

CREATE TABLE sale_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL CHECK (qty > 0),
  unit_price INTEGER NOT NULL,
  unit_hpp REAL NOT NULL DEFAULT 0,
  item_note TEXT
);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('sale','purchase')),
  ref_id INTEGER NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','qris','transfer')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  paid_at TEXT NOT NULL,
  note TEXT
);

CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  spent_at TEXT NOT NULL,
  category TEXT NOT NULL,
  amount INTEGER NOT NULL,
  paid_amount INTEGER NOT NULL DEFAULT 0,
  note TEXT
);

CREATE TABLE stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  type TEXT NOT NULL CHECK (type IN ('purchase','sale','void','waste','opname','adjust')),
  qty_base REAL NOT NULL,
  unit_cost REAL NOT NULL,
  ref_id INTEGER,
  moved_at TEXT NOT NULL,
  reason TEXT
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX idx_sales_sold_at ON sales(sold_at);
CREATE INDEX idx_sale_items_sale ON sale_items(sale_id);
CREATE INDEX idx_payments_ref ON payments(kind, ref_id);
CREATE INDEX idx_movements_ingredient ON stock_movements(ingredient_id);
CREATE INDEX idx_movements_moved_at ON stock_movements(moved_at);

INSERT INTO settings (key, value) VALUES
  ('business_name', 'Usaha Saya'),
  ('receipt_footer', 'Terima kasih'),
  ('target_margin', '0.4'),
  ('low_stock_alert', '1');
```

Aturan integritas: `ingredients.stock_qty` hanya berubah bersamaan dengan penambahan baris `stock_movements` dalam satu transaksi database. Bahan, menu, pelanggan, pemasok yang punya riwayat dinonaktifkan (`active = 0`), tidak dihapus.

## Layar (ringkas)

Struktur navigasi: stack, tanpa tab bawah.

- **Beranda (dashboard)** adalah layar akar: tombol besar Buka Kasir, ringkasan hari ini, grafik progres toko, peringatan stok menipis, dan grid pilihan fitur.
- **Kasir** adalah halaman penuh sendiri (tanpa header dan tanpa navigasi lain) dengan alur: buka kasir, pilih menu, keranjang, bayar, struk, riwayat hari ini, tutup kasir. Tombol keluar mengembalikan ke Beranda.
- Fitur lain dibuka dari grid Beranda: Stok, Menu dan Resep, Beli Bahan, Stok Opname, Bahan Rusak, Hutang dan Piutang, Biaya, Laporan, Pelanggan dan Pemasok, Pengaturan, Backup. Daftar pilihan dibuat dari satu konfigurasi `FEATURES`.
- Grafik di Beranda: penjualan dan laba kotor 7 atau 30 hari (garis atau batang), perbandingan dengan periode sebelumnya (persen naik atau turun), menu terlaris, komposisi metode bayar. Dihitung dari `src/domain/stats.ts`, digambar dengan komponen sederhana berbasis `react-native-svg`.

Task card di `docs/tasks/`.
