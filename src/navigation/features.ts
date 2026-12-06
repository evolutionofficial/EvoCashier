import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

import { ROUTES, type ParamlessRouteName } from './routes';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

export interface Feature {
  route: Exclude<ParamlessRouteName, typeof ROUTES.Beranda | typeof ROUTES.Kasir>;
  label: string;
  icon: IoniconName;
}

/**
 * Feature grid shown on the Beranda screen. Add or remove entries here only;
 * the grid and the placeholder screens are derived from this list.
 */
export const FEATURES: readonly Feature[] = [
  { route: ROUTES.Stok, label: 'Stok', icon: 'cube-outline' },
  { route: ROUTES.Menu, label: 'Menu dan Resep', icon: 'restaurant-outline' },
  { route: ROUTES.BeliBahan, label: 'Beli Bahan', icon: 'cart-outline' },
  { route: ROUTES.Opname, label: 'Stok Opname', icon: 'clipboard-outline' },
  { route: ROUTES.BahanRusak, label: 'Bahan Rusak', icon: 'trash-outline' },
  { route: ROUTES.HutangPiutang, label: 'Hutang dan Piutang', icon: 'swap-horizontal-outline' },
  { route: ROUTES.Biaya, label: 'Biaya', icon: 'wallet-outline' },
  { route: ROUTES.Laporan, label: 'Laporan', icon: 'bar-chart-outline' },
  { route: ROUTES.PelangganPemasok, label: 'Pelanggan dan Pemasok', icon: 'people-outline' },
  { route: ROUTES.Pengaturan, label: 'Pengaturan', icon: 'settings-outline' },
  { route: ROUTES.Backup, label: 'Backup', icon: 'cloud-upload-outline' },
];
