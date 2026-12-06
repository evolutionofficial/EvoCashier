// Plain-text receipt, 32 columns wide by default. Pure function: no react, expo, or database imports.
// Used for the on-screen preview, text sharing, and the HTML/PDF receipt.

import { formatDateTimeID } from '../utils/format';
import { groupThousands } from '../utils/numbers';

export interface ReceiptData {
  businessName: string;
  receiptFooter: string;
  number: string;
  soldAt: string;
  items: { name: string; qty: number; unitPrice: number; lineTotal: number; note?: string }[];
  subtotal: number;
  discount: number;
  extraFee: number;
  total: number;
  payments: { method: 'cash' | 'qris' | 'transfer'; amount: number }[];
  /** Change handed back to the customer; 0 when none. */
  change: number;
  /** Remaining credit (kasbon); 0 when fully paid. */
  outstanding: number;
  customerName?: string | null;
}

const METHOD_LABEL: Record<ReceiptData['payments'][number]['method'], string> = {
  cash: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer',
};

/** Whole number with dot thousands separators and no "Rp" prefix, e.g. 20000 -> "20.000". */
function formatNumber(n: number): string {
  const r = Math.round(n);
  return `${r < 0 ? '-' : ''}${groupThousands(String(Math.abs(r)))}`;
}

/** Left text, then right text flush to the right edge. The left text is cut to keep one space. */
function row(left: string, right: string, width: number): string {
  const maxLeft = Math.max(0, width - right.length - 1);
  const l = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, width - l.length - right.length);
  return l + ' '.repeat(spaces) + right;
}

/** Splits text on spaces so that no line is longer than width. Words longer than a line are cut. */
function wrap(text: string, width: number, firstPrefix: string, restPrefix: string): string[] {
  const words = text.split(/\s+/).filter((w) => w !== '');
  const lines: string[] = [];
  let line = firstPrefix;
  let hasWord = false;

  const flush = () => {
    lines.push(line);
    line = restPrefix;
    hasWord = false;
  };

  for (const word of words) {
    let rest = word;
    while (rest.length > 0) {
      const sep = hasWord ? ' ' : '';
      const avail = width - line.length - sep.length;
      if (avail >= rest.length) {
        line += sep + rest;
        hasWord = true;
        rest = '';
      } else if (hasWord) {
        flush();
      } else {
        const take = Math.max(1, width - line.length);
        line += rest.slice(0, take);
        hasWord = true;
        rest = rest.slice(take);
        flush();
      }
    }
  }
  if (hasWord || lines.length === 0) {
    lines.push(line);
  }
  return lines;
}

/** Centered text, cut to the width when longer. */
function centerCut(text: string, width: number): string {
  const t = text.length > width ? text.slice(0, width) : text;
  return ' '.repeat(Math.floor((width - t.length) / 2)) + t;
}

/** Centered text that wraps onto several lines when longer than the width. */
function centerWrap(text: string, width: number): string[] {
  return wrap(text, width, '', '').map((l) => ' '.repeat(Math.floor((width - l.length) / 2)) + l);
}

/** Label such as "No   : " followed by a value that wraps under the label. */
function labelled(label: string, value: string, width: number): string[] {
  return wrap(value, width, label, ' '.repeat(label.length));
}

/**
 * Builds the receipt as text. Every line is at most `width` characters and has no trailing spaces.
 * Lines are joined with "\n" and there is no trailing newline.
 */
export function buildReceiptText(data: ReceiptData, width = 32): string {
  const divider = '-'.repeat(width);
  const out: string[] = [];

  out.push(centerCut(data.businessName.trim(), width));
  out.push(divider);
  out.push(...labelled('No   : ', data.number, width));
  out.push(...labelled('Waktu: ', formatDateTimeID(data.soldAt), width));
  if (data.customerName && data.customerName.trim() !== '') {
    out.push(...labelled('Plgn : ', data.customerName.trim(), width));
  }
  out.push(divider);

  for (const item of data.items) {
    out.push(...wrap(item.name, width, '', ''));
    if (item.note && item.note.trim() !== '') {
      out.push(...wrap(item.note.trim(), width, '  * ', '    '));
    }
    out.push(
      row(`  ${item.qty} x ${formatNumber(item.unitPrice)}`, formatNumber(item.lineTotal), width),
    );
  }
  out.push(divider);

  out.push(row('Subtotal', formatNumber(data.subtotal), width));
  if (data.discount > 0) {
    out.push(row('Diskon', `-${formatNumber(data.discount)}`, width));
  }
  if (data.extraFee > 0) {
    out.push(row('Biaya tambahan', formatNumber(data.extraFee), width));
  }
  out.push(row('TOTAL', formatNumber(data.total), width));
  out.push(divider);

  // The first cash line shows the amount handed over (applied amount + change), as the cashier counted it.
  let changeApplied = false;
  for (const payment of data.payments) {
    let amount = payment.amount;
    if (!changeApplied && payment.method === 'cash' && data.change > 0) {
      amount += data.change;
      changeApplied = true;
    }
    out.push(row(METHOD_LABEL[payment.method], formatNumber(amount), width));
  }
  if (data.change > 0) {
    out.push(row('Kembalian', formatNumber(data.change), width));
  }
  if (data.outstanding > 0) {
    out.push(row('Sisa (kasbon)', formatNumber(data.outstanding), width));
  }
  out.push(divider);

  const footer = data.receiptFooter.trim();
  if (footer !== '') {
    out.push(...centerWrap(footer, width));
  }

  return out.map((line) => line.replace(/\s+$/, '')).join('\n');
}
