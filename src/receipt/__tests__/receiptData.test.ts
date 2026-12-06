import type { SaleDetail } from '../../repo/saleRepo';
import { receiptDataFromSale } from '../receiptData';

const detail: SaleDetail = {
  id: 7,
  number: '261206-001',
  soldAt: '2026-12-06T22:30:00',
  status: 'paid',
  customerName: 'Budi',
  note: null,
  subtotal: 15000,
  discount: 1500,
  extraFee: 1000,
  total: 14500,
  hppTotal: 6450,
  items: [
    { productId: 1, name: 'Roti Coklat', qty: 3, unitPrice: 5000, lineTotal: 15000, itemNote: 'tanpa gula' },
    { productId: 2, name: 'Kopi', qty: 1, unitPrice: 8000, lineTotal: 8000, itemNote: null },
  ],
  payments: [{ method: 'cash', amount: 14500, paidAt: '2026-12-06T22:30:00' }],
  paidTotal: 14500,
  outstanding: 0,
  businessName: 'Toko Roti Enak',
  receiptFooter: 'Terima kasih',
};

describe('receiptDataFromSale', () => {
  it('maps the sale, items, payments and settings to receipt data', () => {
    const r = receiptDataFromSale(detail, 5500);
    expect(r.businessName).toBe('Toko Roti Enak');
    expect(r.receiptFooter).toBe('Terima kasih');
    expect(r.number).toBe('261206-001');
    expect(r.soldAt).toBe('2026-12-06T22:30:00');
    expect(r.subtotal).toBe(15000);
    expect(r.discount).toBe(1500);
    expect(r.extraFee).toBe(1000);
    expect(r.total).toBe(14500);
    expect(r.change).toBe(5500);
    expect(r.outstanding).toBe(0);
    expect(r.customerName).toBe('Budi');
    expect(r.payments).toEqual([{ method: 'cash', amount: 14500 }]);
  });

  it('turns a missing item note into undefined and keeps the note text', () => {
    const r = receiptDataFromSale(detail);
    expect(r.items[0].note).toBe('tanpa gula');
    expect(r.items[1].note).toBeUndefined();
    expect(r.change).toBe(0);
  });
});
