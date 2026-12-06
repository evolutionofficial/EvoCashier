import { buildReceiptHtml } from '../receiptHtml';
import type { ReceiptData } from '../receiptText';

const data: ReceiptData = {
  businessName: 'A&B <Toko>',
  receiptFooter: 'Terima kasih',
  number: '261206-001',
  soldAt: '2026-12-06T22:30:00',
  items: [{ name: 'Roti "Coklat"', qty: 3, unitPrice: 5000, lineTotal: 15000 }],
  subtotal: 15000,
  discount: 0,
  extraFee: 0,
  total: 15000,
  payments: [{ method: 'cash', amount: 15000 }],
  change: 0,
  outstanding: 0,
};

describe('buildReceiptHtml', () => {
  it('escapes the business name', () => {
    const html = buildReceiptHtml(data);
    expect(html).toContain('A&amp;B &lt;Toko&gt;');
    expect(html).not.toContain('A&B <Toko>');
  });

  it('escapes quotes in item names', () => {
    expect(buildReceiptHtml(data)).toContain('Roti &quot;Coklat&quot;');
  });

  it('includes the receipt number and the formatted total', () => {
    const html = buildReceiptHtml(data);
    expect(html).toContain('261206-001');
    expect(html).toContain('15.000');
  });

  it('puts the receipt in a monospace pre block 232px wide', () => {
    const html = buildReceiptHtml(data);
    expect(html).toContain('<pre>');
    expect(html).toContain('font-family: monospace');
    expect(html).toContain('font-size: 12px');
    expect(html).toContain('width: 232px');
  });
});
