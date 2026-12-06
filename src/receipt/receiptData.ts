// Maps a saved sale to the receipt input. Pure function.

import type { SaleDetail } from '../repo/saleRepo';
import type { ReceiptData } from './receiptText';

export function receiptDataFromSale(detail: SaleDetail, change = 0): ReceiptData {
  return {
    businessName: detail.businessName,
    receiptFooter: detail.receiptFooter,
    number: detail.number,
    soldAt: detail.soldAt,
    items: detail.items.map((item) => ({
      name: item.name,
      qty: item.qty,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      note: item.itemNote ?? undefined,
    })),
    subtotal: detail.subtotal,
    discount: detail.discount,
    extraFee: detail.extraFee,
    total: detail.total,
    payments: detail.payments.map((p) => ({ method: p.method, amount: p.amount })),
    change,
    outstanding: detail.outstanding,
    customerName: detail.customerName,
  };
}
