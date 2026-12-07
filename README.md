# EvoCashier

Aplikasi kasir dan stok untuk usaha kuliner take away di Android. Berjalan offline di satu HP: kasir, stok bahan bernilai rupiah, resep dengan HPP dan margin, hutang piutang, biaya, serta laporan laba rugi dan arus kas.

Spesifikasi lengkap ada di [docs/SPEC.md](docs/SPEC.md). Task card per tahap ada di `docs/tasks/`.

## Fitur

- **Beranda**: tombol Buka Kasir, ringkasan hari ini, grafik penjualan dan laba kotor 7 atau 30 hari, menu terlaris, metode bayar, dan pengingat backup.
- **Kasir**: keranjang, diskon, biaya tambahan, pembayaran tunai, QRIS, atau transfer (termasuk DP), kasbon pelanggan, struk digital (teks, PDF, atau bagikan), pembatalan transaksi, riwayat hari ini, dan tutup kasir dengan selisih uang.
- **Stok**: bahan dengan satuan beli, pembelian dan riwayat beli, stok opname, bahan rusak, dan nilai persediaan.
- **Menu dan resep**: HPP per porsi, margin, dan saran harga jual berdasarkan target margin.
- **Hutang dan piutang**: kasbon pelanggan dan hutang ke pemasok, dengan pencatatan pembayaran.
- **Biaya**: biaya operasional per kategori, termasuk yang belum lunas.
- **Laporan**: laba rugi, arus kas, penjualan, dan stok, dengan ekspor PDF atau Excel.
- **Pelanggan dan pemasok**, **Pengaturan** (nama usaha, footer struk, target margin), dan **Backup** (ekspor dan pulihkan seluruh data dalam satu berkas JSON).

## Menjalankan

```bash
npm install
npx expo start
```

Skrip lain:

```bash
npm test             # tes unit dan repo (Jest)
npm run typecheck    # tsc --noEmit
npm run lint         # expo lint
```

## Struktur folder

- `src/domain`: aturan hitung murni (HPP, stok, laba rugi, arus kas). Tanpa React atau database, dan wajib dites.
- `src/repo`: akses data SQLite. Semua SQL ada di sini. Perubahan stok hanya lewat `stockLedger.ts`.
- `src/db`: pembukaan database, migrasi, dan adaptor untuk tes.
- `src/screens`: layar. Hanya memanggil repo.
- `src/components`: komponen UI bersama dan grafik.
- `src/export`: laporan PDF dan Excel. `src/receipt`: struk.
- `src/backup`: backup dan restore berkas JSON.
- `src/demo`: mode demo (data contoh dan penanda mode).

## Membuat APK

Butuh akun Expo gratis. Perintah berikut membangun APK untuk dipasang langsung:

```bash
npx eas-cli build -p android --profile preview
```

Hasilnya berupa tautan unduh APK. Profil `production` membuat app bundle untuk Play Store.

## Data dan backup

Semua data tersimpan di HP ini saja. Tidak ada server atau login. Karena itu buat backup secara berkala lewat menu Backup, lalu simpan berkasnya ke Google Drive atau kirim ke WhatsApp sendiri. Aplikasi akan mengingatkan bila sudah 7 hari sejak backup terakhir.

## Mode demo

Di Pengaturan, tombol **Coba mode demo** membuka data contoh (usaha "Kedai Contoh") di berkas database terpisah `evocashier-demo.db`. Data asli di `evocashier.db` tidak dibaca dan tidak ditulis selama demo. Beranda menampilkan kotak oranye selama demo. Tombol **Keluar dari mode demo** menghapus data contoh dan mengembalikan Anda ke data asli. Status demo disimpan di berkas penanda `demo-mode.flag`.

## Update otomatis

Saat aplikasi dibuka, aplikasi memeriksa rilis terbaru di GitHub (paling sering sekali per 6 jam). Jika ada versi lebih baru, APK-nya diunduh di latar belakang dan Beranda menampilkan **Pasang sekarang**. Android tetap meminta konfirmasi sebelum memasang. Tombol **Periksa update** di Pengaturan memeriksa sekarang dan menampilkan hasilnya. Tanpa internet, pemeriksaan dilewati diam-diam.


## Build APK lewat GitHub Actions (tanpa akun Expo)

Setiap push ke `main`, atau manual lewat tab **Actions → Build APK Android → Run workflow**,
GitHub membangun APK. Unduh artifact `EvoCashier-apk`, ekstrak, lalu:

- BlueStacks: seret berkas `.apk` ke jendela BlueStacks, atau `adb connect 127.0.0.1:5555` lalu `adb install app-release.apk`.
- HP: `adb install app-release.apk`.

APK ditandatangani dengan kunci debug bawaan, cukup untuk uji coba. Untuk Play Store pakai profil `production` di EAS.
