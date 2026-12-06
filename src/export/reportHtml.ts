// HTML version of a report document for A4 portrait printing. Every text is HTML-escaped.
import { formatRupiah } from '../utils/format';
import { formatQty } from '../utils/numbers';
import type { Cell, ReportDocument, ReportTable } from './reportDocument';

/** Escapes the five characters that matter in HTML text and attribute values. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cellText(value: Cell, money: boolean): string {
  if (value === null) return '-';
  if (typeof value === 'number') return money ? formatRupiah(value) : formatQty(value);
  return escapeHtml(value);
}

function isNumeric(value: Cell): boolean {
  return typeof value === 'number';
}

function renderTable(table: ReportTable): string {
  const money = new Set(table.moneyColumns ?? []);
  const head = `<tr>${table.headers
    .map((h, i) => `<th class="${money.has(i) ? 'num' : ''}">${escapeHtml(h)}</th>`)
    .join('')}</tr>`;
  const body = table.rows
    .map(
      (row) =>
        `<tr>${row
          .map((cell, i) => `<td class="${isNumeric(cell) ? 'num' : ''}">${cellText(cell, money.has(i))}</td>`)
          .join('')}</tr>`,
    )
    .join('');
  const totals = table.totalsRow
    ? `<tr class="total">${table.totalsRow
        .map((cell, i) => `<td class="${isNumeric(cell) ? 'num' : ''}">${cellText(cell, money.has(i))}</td>`)
        .join('')}</tr>`
    : '';
  return `<table><thead>${head}</thead><tbody>${body}${totals}</tbody></table>`;
}

const CSS = `
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: sans-serif; font-size: 11px; color: #1B1F24; margin: 0; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .meta { color: #6B7280; margin: 1px 0; }
  .business { font-size: 13px; font-weight: bold; margin: 0; }
  h2 { font-size: 13px; margin: 16px 0 6px; border-bottom: 1px solid #E2E5EA; padding-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border-bottom: 1px solid #E2E5EA; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { font-weight: bold; color: #6B7280; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  tr.total td { font-weight: bold; border-top: 1px solid #1B1F24; }
  tr.bold td { font-weight: bold; }
`;

/** A4 portrait HTML document: title, business name, period, print time, then each section. */
export function buildReportHtml(doc: ReportDocument): string {
  const sections = doc.sections
    .map((section) => {
      const parts: string[] = [`<h2>${escapeHtml(section.heading)}</h2>`];
      if (section.lines && section.lines.length > 0) {
        const rows = section.lines
          .map((line) => {
            const cls = line.bold ? 'bold' : '';
            const value = cellText(line.value, line.money === true);
            return `<tr class="${cls}"><td>${escapeHtml(line.label)}</td><td class="num">${value}</td></tr>`;
          })
          .join('');
        parts.push(`<table>${rows}</table>`);
      }
      if (section.table) {
        parts.push(renderTable(section.table));
      }
      return parts.join('');
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(doc.title)}</title>
  <style>${CSS}</style>
</head>
<body>
  <p class="business">${escapeHtml(doc.businessName)}</p>
  <h1>${escapeHtml(doc.title)}</h1>
  <p class="meta">Periode: ${escapeHtml(doc.periodLabel)}</p>
  <p class="meta">Dicetak: ${escapeHtml(doc.generatedAt)}</p>
  ${sections}
</body>
</html>`;
}
