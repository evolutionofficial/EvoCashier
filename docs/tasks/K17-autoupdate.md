# K17 - Update otomatis (cek, unduh, pasang)

Tujuan: aplikasi mengecek versi baru di GitHub Releases, mengunduh APK-nya sendiri, lalu menawarkan pemasangan. Android selalu meminta konfirmasi pemasangan; itu tidak bisa dilewati.

## Keputusan desain (jangan diubah)
- Sumber: `GET https://api.github.com/repos/evolutionofficial/EvoCashier/releases/latest` (repo publik, tanpa token). Tag rilis berbentuk `v1.0.N` (N = nomor build CI). Aset APK bernama `EvoCashier.apk` (cari aset pertama berakhiran `.apk`).
- Versi terpasang: `Application.nativeApplicationVersion` dari `expo-application` (CI mengisinya `1.0.N`; build lokal berisi `1.0.0`).
- Perbandingan versi: fungsi murni, bandingkan angka per segmen (`1.0.12` > `1.0.9`). Abaikan awalan `v`. Tag yang tidak valid dianggap tidak ada update.
- Semua kegagalan jaringan/API diam saja (aplikasi offline-first). Hanya tombol manual "Periksa update" yang menampilkan pesan.
- Cek otomatis: saat aplikasi dibuka (Beranda tampil pertama kali dalam satu proses), paling sering sekali per 6 jam. Simpan waktu cek terakhir di tabel `settings` lewat `getSetting`/`setSetting` (kunci `last_update_check_at`). Saat mode demo, tetap boleh cek tetapi simpan kuncinya di DB yang sedang aktif (tidak masalah).
- Jika ada versi baru: unduh APK otomatis ke `Paths.cache` (`File.downloadFileAsync(url, new File(Paths.cache, 'EvoCashier-update.apk'))`; hapus berkas lama dengan nama sama lebih dulu). Setelah selesai tampilkan banner "Update siap: versi X" dengan tombol **Pasang sekarang** dan **Nanti**.
- Pasang: `IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: file.contentUri, flags: 1, type: 'application/vnd.android.package-archive' })` dari `expo-intent-launcher`. Jika Android menolak karena izin "pasang aplikasi tidak dikenal", tampilkan pesan: "Izinkan EvoCashier memasang aplikasi pada layar yang terbuka, lalu ketuk Pasang sekarang lagi." dan buka `android.settings.MANAGE_UNKNOWN_APP_SOURCES` dengan `data: 'package:com.evolution.evocashier'`.

## Berkas
1. Dependensi: `npm install expo-application@~58.1.2 expo-intent-launcher@~58.0.3` (versi sesuai `node_modules/expo/bundledNativeModules.json`). Jangan pakai `npx expo install` (diblokir proxy).
2. `app.json`: tambah `"permissions": ["REQUEST_INSTALL_PACKAGES"]` di `expo.android`.
3. `src/update/version.ts` (murni, tanpa import react/expo): `parseVersion(tag: string): number[] | null`, `isNewer(candidate: string, installed: string): boolean`, `pickApkAsset(release: unknown): { version: string; url: string; size: number } | null` (validasi bentuk JSON GitHub: `tag_name` string, `assets` array dengan `name`, `browser_download_url`, `size`; abaikan rilis `draft` atau `prerelease`).
4. `src/update/updater.ts` (lapisan tipis, tidak dites unit): `fetchLatest(): Promise<{version,url,size} | null>` (fetch dengan timeout 8 detik via AbortController), `downloadApk(url): Promise<File>`, `installApk(file): Promise<void>`.
5. `src/update/UpdateContext.tsx`: provider di dalam `DbProvider` di `App.tsx`. State: `status: 'idle' | 'checking' | 'downloading' | 'ready' | 'error'`, `version`, `checkNow(manual: boolean)`, `install()`, `dismiss()`. Cek otomatis sekali saat mount sesuai aturan 6 jam. Hanya satu cek/unduh berjalan sekaligus (ref penjaga).
6. `src/screens/HomeScreen.tsx`: banner biru di bawah banner demo/pengingat backup: saat `downloading` "Mengunduh update versi X..."; saat `ready` "Update siap: versi X" + tombol **Pasang sekarang** dan **Nanti** (Nanti menyembunyikan banner sampai aplikasi dibuka lagi).
7. `src/screens/PengaturanScreen.tsx`: bagian "Versi aplikasi": teks "Versi terpasang: {nativeApplicationVersion}" dan tombol **Periksa update**. Hasil manual: `Alert.alert('Sudah terbaru', ...)` atau lanjut unduh/siap pasang; saat gagal jaringan: `Alert.alert('Tidak bisa memeriksa', 'Pastikan internet aktif.')`.
8. `src/__tests__/update.test.ts`: tes `parseVersion`, `isNewer`, `pickApkAsset`.
9. `README.md`: bagian singkat "Update otomatis".

## Tes (jest)
- `isNewer('v1.0.12','1.0.9')` true; `isNewer('1.0.9','1.0.9')` false; `isNewer('1.0.3','1.0.12')` false; `isNewer('abc','1.0.0')` false; `isNewer('v1.1.0','1.0.99')` true; `isNewer('1.0','1.0.0')` false.
- `pickApkAsset`: rilis valid dengan satu aset `.apk` mengembalikan versi tanpa awalan `v`; `draft: true` atau `prerelease: true` null; tanpa aset apk null; JSON aneh (null, string, `{}`) null.
- `version.ts` tidak meng-import `react`, `react-native`, atau `expo-*`.

## Selesai bila
`npx tsc --noEmit`, `npx jest --ci`, `npm run lint`, `npx expo export --platform android` lolos; tes naik dari 280. Commit di `feat/k17-autoupdate`, jangan push. Jangan ubah `.github/` (dikerjakan terpisah).
