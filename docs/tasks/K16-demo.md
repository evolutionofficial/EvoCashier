# K16 - Mode demo

Tujuan: pemilik bisa menekan satu tombol untuk mencoba/menunjukkan aplikasi dengan data contoh, tanpa menyentuh data asli.

## Keputusan desain (jangan diubah)
- Demo memakai **berkas database terpisah** `evocashier-demo.db`. Data asli (`evocashier.db`) tidak pernah dibaca atau ditulis saat demo.
- Status mode disimpan di berkas penanda `demo-mode.flag` di `Paths.document` (expo-file-system `File`, pola sama dengan `src/backup/share.ts`: `new File(Paths.document, 'demo-mode.flag')`, `.exists`, `.create({ overwrite: true })`, `.delete()`). Jika berkas ada, aplikasi membuka demo saat start.
- Masuk demo: hapus DB demo lama bila ada, buka DB demo baru, migrate, isi data contoh, tulis penanda. Keluar demo: tutup DB demo, hapus DB demo (`SQLite.deleteDatabaseAsync('evocashier-demo.db')`), hapus penanda, buka DB asli.
- Pergantian mode me-remount seluruh pohon (CartProvider, navigasi, layar) dengan `key={mode}` supaya keranjang dan layar lama tidak bocor.

## Berkas
1. `src/db/types.ts`: tambah `closeAsync(): Promise<void>` ke `Db`. Implementasi: `src/db/expo.ts` (`raw.closeAsync()`), `src/db/testing.ts` (`raw.close()`).
2. `src/db/expo.ts`: `openDb(name = 'evocashier.db')`. Tambah `export const DEMO_DB_NAME = 'evocashier-demo.db'` dan `export async function deleteDb(name)` yang memanggil `SQLite.deleteDatabaseAsync(name)` dan mengabaikan error "tidak ada".
3. `src/demo/demoFlag.ts` (tidak dites unit): `readDemoFlag(): boolean`, `writeDemoFlag(on: boolean): void` memakai File API di atas.
4. `src/demo/seedDemo.ts` (murni, tanpa import react/expo): `export async function seedDemo(db: Db, now: Date): Promise<void>`. Hanya memakai repo yang sudah ada (`createIngredient`, `createSupplier`, `createPurchase`, `createProduct`, `createCustomer`, `openShift`, `createSale`, `voidSale`, `closeShift`, `createExpense`, `recordWaste`, `recordOpname`, `recordPayment`, `saveSettings`/`setSetting`). Lihat `src/__tests__/helpers/scenario.ts` untuk bentuk argumen yang benar. Jangan menulis SQL langsung ke tabel stok; `stock_qty` hanya boleh berubah lewat repo.
5. `src/db/DbProvider.tsx`: provider menyimpan `mode: 'real' | 'demo'` dan `db`. Saat mount: baca penanda, buka DB sesuai mode. Sediakan `useDemo(): { isDemo: boolean; busy: boolean; enterDemo(): Promise<void>; exitDemo(): Promise<void> }`. `useDb()` tetap mengembalikan `Db`. Saat pergantian, tampilkan layar "Memuat..." yang sudah ada. Error saat pergantian: kembali ke mode sebelumnya dan lempar `UserError` agar layar menampilkan pesan (pakai `showError`). Anak provider dibungkus `<Fragment key={mode}>`.
6. `src/screens/PengaturanScreen.tsx`: bagian baru di bawah Simpan, judul "Mode demo".
   - Mode asli: teks "Coba aplikasi dengan data contoh. Data asli Anda tidak berubah dan tidak terlihat selama demo." + tombol **Coba mode demo**. Ketuk -> `Alert.alert('Mulai mode demo?', 'Data asli aman dan tidak tersentuh. Anda bisa keluar kapan saja.', [Batal, Mulai])`.
   - Mode demo: tombol **Keluar dari mode demo**. Ketuk -> `Alert.alert('Keluar dari mode demo?', 'Data contoh akan dihapus dan Anda kembali ke data asli.', [Batal, Keluar])`.
   - Tombol nonaktif dan berlabel "Memproses..." saat `busy`.
7. `src/screens/HomeScreen.tsx`: saat `isDemo`, tampilkan di paling atas kotak oranye "MODE DEMO: data contoh, bukan data asli" dengan tombol kecil **Keluar demo** (konfirmasi sama dengan Pengaturan; ekstrak fungsi bersama bila perlu). Pengingat backup tidak ditampilkan saat demo.
8. `src/screens/BackupScreen.tsx`: saat `isDemo`, tampilkan kartu peringatan "Sedang mode demo. Backup berisi data contoh, bukan data asli." di atas; tombol tetap berfungsi.
9. `src/__tests__/demo.test.ts` dan perbarui `README.md` (bagian singkat "Mode demo").

## Data contoh (seedDemo)
Usaha: "Kedai Contoh" (`business_name`), footer "Terima kasih sudah mampir", target margin 40.
Hari = tanggal `now` (waktu lokal). Semua stempel waktu format ISO lokal `YYYY-MM-DDTHH:mm:ss` seperti di scenario.
- Bahan (satuan dasar, satuan beli): Tepung terigu (g; kg=1000; karung=25000), Gula pasir (g; kg=1000), Telur (pcs; tray=30), Mentega (g; kg=1000), Coklat batang (g; kg=1000), Susu cair (ml; liter=1000), Kopi bubuk (g; kg=1000), Gelas dan tutup (pcs; pak=50).
- Batas minimum: tepung 2000 g, telur 20 pcs, kopi 500 g, gelas 30 pcs, lainnya 0.
- Pemasok: "Toko Sumber Rejeki" (telepon 081200000001), "Pasar Pagi Bu Ratna".
- Pembelian 15 hari lalu pukul 08:00, lunas tunai, harga wajar: tepung 2 karung = Rp 560.000; gula 5 kg = 75.000; telur 4 tray = 160.000; mentega 2 kg = 180.000; coklat 1 kg = 120.000; susu 10 liter = 150.000; kopi 2 kg = 260.000; gelas 4 pak = 80.000.
- Pembelian ke-2 7 hari lalu: telur 3 tray dan gelas 2 pak, dibayar sebagian (hutang tersisa 50.000) ke "Pasar Pagi Bu Ratna".
- Menu (hasil porsi; harga): Roti coklat (10; 5.500: tepung 500, gula 100, telur 5, mentega 100, coklat 150), Roti manis (10; 4.500: tepung 500, gula 120, telur 4, mentega 80), Kopi susu (1; 15.000: kopi 15, susu 120, gula 10, gelas 1), Kopi hitam (1; 10.000: kopi 15, gula 8, gelas 1), Susu coklat (1; 13.000: susu 200, coklat 20, gelas 1), Donat (10; 4.000: tepung 400, gula 80, telur 4, mentega 60). Kategori "Roti" (roti coklat, roti manis, donat) dan "Minuman" (sisanya) lewat API kategori yang sudah ada di `productRepo`.
- Pelanggan: "Bu Sari" (081200000002), "Pak Andi", "Kantor Maju Jaya".
- Penjualan: untuk setiap hari dari 13 hari lalu sampai kemarin, buka shift pukul 07:30 (modal 100.000), buat 8 sampai 14 transaksi antara 08:00 dan 17:00, tutup shift pukul 18:00 dengan uang fisik = seharusnya (tanpa selisih, kecuali satu hari acak selisih -5.000). Hari ini: buka shift pukul 07:30 dan buat 4 sampai 6 transaksi dengan waktu <= `now` (jika `now` sebelum 08:00, tetap beri waktu 07:31..07:55 secukupnya; semua waktu tidak boleh melewati `now`). Shift hari ini dibiarkan terbuka. Jumlah transaksi akhir pekan lebih banyak sedikit. Isi per transaksi: 1 sampai 3 menu, qty 1 sampai 4. Cara bayar: sekitar 60% tunai, 25% QRIS, 15% transfer.
- Acak harus **deterministik**: pakai PRNG sederhana (mulberry32) dengan seed tetap 20261207, jangan `Math.random`.
- Tambahan khusus: (a) 3 hari lalu satu penjualan kasbon "Bu Sari" total 60.000 dengan DP 20.000, sisa 40.000 belum dibayar; (b) 9 hari lalu satu kasbon "Kantor Maju Jaya" 90.000 yang dilunasi bertahap lewat `recordPayment` (50.000 lalu 40.000); (c) satu transaksi dibatalkan dengan `voidSale` 5 hari lalu alasan "Salah input"; (d) bahan rusak: telur 3 pcs "Rusak" 6 hari lalu, susu 500 ml "Kadaluarsa" 2 hari lalu; (e) stok opname 7 hari lalu untuk tepung (hitungan = stok sistem - 200 g); (f) biaya: "Sewa" 1.500.000 lunas 12 hari lalu, "Listrik dan air" 350.000 lunas 8 hari lalu, "Gas" 90.000 sebagian (dibayar 40.000) 4 hari lalu.
- Pastikan setelah seed ada minimal satu bahan di bawah batas minimum (sesuaikan volume jual atau tambah satu transaksi besar agar kopi bubuk < 500 g) dan stok tidak ada yang negatif.
- Jika suatu langkah gagal karena aturan repo, perbaiki data contohnya, jangan melonggarkan repo.

## Tes (src/__tests__/demo.test.ts, jest)
Pakai `createTestDb`, `migrate`, lalu `seedDemo(db, new Date('2026-12-07T10:00:00'))`.
1. Ada 8 bahan, 6 menu, 3 pelanggan, 2 pemasok.
2. Transaksi terjadi pada >= 14 tanggal berbeda; tidak ada transaksi dengan `sold_at` setelah `2026-12-07T10:00:00`.
3. Invarian: untuk setiap bahan `SUM(stock_movements.qty_base) = stock_qty`; tidak ada `stock_qty < 0`.
4. Ada >= 1 transaksi status void, >= 1 piutang berjalan (jumlah sisa > 0), >= 1 hutang pembelian (sisa 50.000), >= 1 bahan di bawah batas minimum.
5. Deterministik: dua DB baru yang di-seed menghasilkan `SELECT COUNT(*)` dan `SUM(total)` penjualan yang sama.
6. Shift hari ini terbuka; shift sebelumnya semua tertutup.
7. Laporan: `reportRepo` untuk 7 hari terakhir menghasilkan penjualan bersih > 0 dan laba kotor > 0 (gunakan fungsi yang sudah ada; baca `src/repo/reportRepo.ts` untuk namanya).
8. `seedDemo.ts` tidak meng-import `react`, `react-native`, atau `expo-*` (cek isi berkas dengan `fs.readFileSync`).

## Selesai bila
`npx tsc --noEmit`, `npx jest --ci`, `npm run lint` semua lolos; jumlah tes naik dari 272; hanya `stockLedger.ts` yang meng-UPDATE `stock_qty` (cek `grep -rn "UPDATE ingredients SET stock_qty" src`); `npx expo export --platform android` sukses. Commit di branch `feat/k16-demo`, jangan push.
