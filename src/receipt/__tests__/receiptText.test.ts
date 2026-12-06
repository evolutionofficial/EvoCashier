import { buildReceiptText, type ReceiptData } from '../receiptText';

const base: ReceiptData = {
  businessName: 'Toko Roti Enak',
  receiptFooter: 'Terima kasih',
  number: '261206-001',
  soldAt: '2026-12-06T22:30:00',
  items: [{ name: 'Roti Coklat', qty: 3, unitPrice: 5000, lineTotal: 15000 }],
  subtotal: 15000,
  discount: 1500,
  extraFee: 1000,
  total: 14500,
  payments: [{ method: 'cash', amount: 14500 }],
  change: 5500,
  outstanding: 0,
};

describe('buildReceiptText', () => {
  it('matches the card output exactly at width 32', () => {
    const expected = [
    "         Toko Roti Enak",
    "--------------------------------",
    "No   : 261206-001",
    "Waktu: 6 Des 2026 22:30",
    "--------------------------------",
    "Roti Coklat",
    "  3 x 5.000               15.000",
    "--------------------------------",
    "Subtotal                  15.000",
    "Diskon                    -1.500",
    "Biaya tambahan             1.000",
    "TOTAL                     14.500",
    "--------------------------------",
    "Tunai                     20.000",
    "Kembalian                  5.500",
    "--------------------------------",
    "          Terima kasih",
    ].join('\n');
    expect(buildReceiptText(base)).toBe(expected);
  });

  it('leaves out discount and extra fee rows when they are zero', () => {
    const text = buildReceiptText({ ...base, discount: 0, extraFee: 0, total: 15000, change: 0 });
    expect(text).not.toContain('Diskon');
    expect(text).not.toContain('Biaya tambahan');
    expect(text).not.toContain('Kembalian');
    expect(text).toContain('TOTAL');
  });

  it('never produces a line longer than 32 characters or with trailing spaces', () => {
    const text = buildReceiptText({
      ...base,
      businessName: 'Usaha Makanan dan Minuman Sejahtera Bersama Keluarga',
      customerName: 'Bapak Abdurrahman Wijayakusuma Setiawan Sutanto',
      items: [
        {
          name: 'Roti Coklat Keju Susu Kental Manis Spesial Edisi Akhir Tahun',
          qty: 3,
          unitPrice: 5000,
          lineTotal: 15000,
          note: 'tanpa gula, extra keju, dipotong dua bagian, bungkus kertas coklat dan pita merah',
        },
      ],
      receiptFooter: 'Terima kasih atas kunjungan Anda, silakan datang kembali lagi lain waktu',
      number: '261206-1000',
    });
    const lines = text.split('\n');
    expect(lines.length).toBeGreaterThan(20);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(32);
      expect(line).toBe(line.replace(/\s+$/, ''));
    }
  });

  it('adds a "Sisa (kasbon)" row when there is an outstanding amount', () => {
    const text = buildReceiptText({ ...base, payments: [{ method: 'cash', amount: 10000 }], change: 0, outstanding: 5000 });
    expect(text).toContain('Sisa (kasbon)');
    expect(text.split('\n').find((l) => l.startsWith('Sisa (kasbon)'))).toMatch(/5\.000$/);
  });

  it('adds a "Plgn" row only when a customer name is given', () => {
    expect(buildReceiptText(base)).not.toContain('Plgn');
    const text = buildReceiptText({ ...base, customerName: 'Budi' });
    expect(text).toContain('Plgn : Budi');
  });

  it('labels QRIS and Transfer payments', () => {
    const text = buildReceiptText({
      ...base,
      payments: [
        { method: 'qris', amount: 10000 },
        { method: 'transfer', amount: 4500 },
      ],
      change: 0,
    });
    const lines = text.split('\n');
    expect(lines.find((l) => l.startsWith('QRIS'))).toMatch(/10\.000$/);
    expect(lines.find((l) => l.startsWith('Transfer'))).toMatch(/4\.500$/);
  });

  it('prints the item note under the name, indented with an asterisk', () => {
    const text = buildReceiptText({
      ...base,
      items: [{ name: 'Roti Coklat', qty: 1, unitPrice: 5000, lineTotal: 5000, note: 'tanpa gula' }],
    });
    expect(text).toContain('  * tanpa gula');
  });
});
