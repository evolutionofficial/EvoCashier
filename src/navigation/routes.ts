// Route names for the root stack. Keep these constants as the only source of
// route-name strings so navigation calls stay type-checked.

export const ROUTES = {
  Beranda: 'Beranda',
  Kasir: 'Kasir',
  Stok: 'Stok',
  Menu: 'Menu',
  BeliBahan: 'BeliBahan',
  Opname: 'Opname',
  BahanRusak: 'BahanRusak',
  HutangPiutang: 'HutangPiutang',
  Biaya: 'Biaya',
  Laporan: 'Laporan',
  PelangganPemasok: 'PelangganPemasok',
  Pengaturan: 'Pengaturan',
  Backup: 'Backup',
} as const;

export type RouteName = (typeof ROUTES)[keyof typeof ROUTES];

export type RootStackParamList = Record<RouteName, undefined>;
