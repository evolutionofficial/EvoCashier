// HTML receipt for printing to PDF. Pure function: the text comes from buildReceiptText and is escaped.

import { buildReceiptText, type ReceiptData } from './receiptText';

/** Escapes the characters that matter in HTML text and attribute values. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Monospace 12px receipt, 232px wide, with the receipt text inside a pre block. */
export function buildReceiptHtml(data: ReceiptData): string {
  const text = escapeHtml(buildReceiptText(data));
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @page { margin: 0; }
  body { margin: 4px; width: 232px; }
  pre { font-family: monospace; font-size: 12px; width: 232px; margin: 0; white-space: pre; }
</style>
</head>
<body><pre>${text}</pre></body>
</html>`;
}
