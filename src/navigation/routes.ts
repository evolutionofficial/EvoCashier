// Route names for the root stack. Keep these constants as the only source of
// route-name strings so navigation calls stay type-checked.

export const ROUTES = {
  Beranda: 'Beranda',
  Kasir: 'Kasir',
  KasirKeranjang: 'KasirKeranjang',
  KasirBayar: 'KasirBayar',
  KasirStruk: 'KasirStruk',
  KasirRiwayat: 'KasirRiwayat',
  KasirDetail: 'KasirDetail',
  KasirTutup: 'KasirTutup',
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
  DetailBahan: 'DetailBahan',
  FormBahan: 'FormBahan',
  RiwayatBeli: 'RiwayatBeli',
  FormMenu: 'FormMenu',
} as const;

export type RouteName = (typeof ROUTES)[keyof typeof ROUTES];

export type RootStackParamList = {
  Beranda: undefined;
  Kasir: undefined;
  KasirKeranjang: undefined;
  KasirBayar: undefined;
  KasirStruk: { saleId: number; change?: number };
  KasirRiwayat: undefined;
  KasirDetail: { saleId: number };
  KasirTutup: undefined;
  Stok: undefined;
  Menu: undefined;
  BeliBahan: undefined;
  Opname: undefined;
  BahanRusak: undefined;
  HutangPiutang: undefined;
  Biaya: undefined;
  Laporan: undefined;
  PelangganPemasok: undefined;
  Pengaturan: undefined;
  Backup: undefined;
  DetailBahan: { id: number };
  FormBahan: { id?: number };
  RiwayatBeli: undefined;
  FormMenu: { id?: number };
};

/** Routes that can be opened without parameters (used for the Beranda feature grid). */
export type ParamlessRouteName = {
  [K in keyof RootStackParamList]: undefined extends RootStackParamList[K] ? K : never;
}[keyof RootStackParamList];
