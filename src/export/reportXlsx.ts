// Excel workbook for a report document: one sheet, money stored as numbers with a "#,##0" format.
import * as XLSX from 'xlsx';

import type { Cell, ReportDocument } from './reportDocument';

const MONEY_FORMAT = '#,##0';
const MAX_SHEET_NAME = 31;
const MAX_COL_WIDTH = 40;

/** Sheet names cannot contain []:*?/\ and are at most 31 characters. */
export function sheetNameFor(title: string): string {
  return title.replace(/[[\]:*?\/\\]/g, '').trim().slice(0, MAX_SHEET_NAME);
}

interface Built {
  rows: Cell[][];
  moneyCells: { r: number; c: number }[];
}

/** Flattens the document into rows and remembers which cells hold Rupiah. */
function layout(doc: ReportDocument): Built {
  const rows: Cell[][] = [];
  const moneyCells: { r: number; c: number }[] = [];
  const push = (row: Cell[]) => {
    rows.push(row);
    return rows.length - 1;
  };

  push([doc.title]);
  push([doc.businessName]);
  push([doc.periodLabel]);
  push([`Dicetak: ${doc.generatedAt}`]);
  push([]);

  for (const section of doc.sections) {
    push([section.heading]);

    for (const line of section.lines ?? []) {
      const r = push([line.label, line.value]);
      if (line.money && typeof line.value === 'number') moneyCells.push({ r, c: 1 });
    }

    if (section.table) {
      const { headers, rows: body, moneyColumns = [], totalsRow } = section.table;
      push(headers);
      for (const row of body) {
        const r = push(row);
        for (const c of moneyColumns) {
          if (typeof row[c] === 'number') moneyCells.push({ r, c });
        }
      }
      if (totalsRow) {
        const r = push(totalsRow);
        for (const c of moneyColumns) {
          if (typeof totalsRow[c] === 'number') moneyCells.push({ r, c });
        }
      }
    }

    push([]);
  }

  return { rows, moneyCells };
}

/** Column widths from the longest text in each column, capped. */
function columnWidths(rows: Cell[][]): { wch: number }[] {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, c) => {
      const len = cell === null ? 1 : String(cell).length;
      widths[c] = Math.max(widths[c] ?? 0, len);
    });
  }
  return widths.map((w) => ({ wch: Math.min(MAX_COL_WIDTH, w + 2) }));
}

/**
 * Builds the workbook and returns it as base64 (xlsx). Read it back with
 * XLSX.read(base64, { type: 'base64' }).
 */
export function buildReportWorkbookBase64(doc: ReportDocument): string {
  const { rows, moneyCells } = layout(doc);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  for (const { r, c } of moneyCells) {
    const ref = XLSX.utils.encode_cell({ r, c });
    const cell = sheet[ref];
    if (cell) cell.z = MONEY_FORMAT;
  }
  sheet['!cols'] = columnWidths(rows);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetNameFor(doc.title));
  return XLSX.write(workbook, { type: 'base64', bookType: 'xlsx' }) as string;
}
