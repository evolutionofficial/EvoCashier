// Indonesian labels for domain enums, shown in history lists.
import type { PaymentMethod } from '../domain/stats';
import type { MovementType } from '../domain/stock';

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  purchase: 'Pembelian',
  sale: 'Penjualan',
  void: 'Pembatalan',
  waste: 'Bahan rusak',
  opname: 'Opname',
  adjust: 'Penyesuaian',
};

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer',
};

export type SaleStatusKey = 'paid' | 'partial' | 'credit' | 'void';

export const SALE_STATUS_LABEL: Record<SaleStatusKey, string> = {
  paid: 'Lunas',
  partial: 'Sebagian',
  credit: 'Kasbon',
  void: 'Batal',
};
