// Formatting helpers for Rupiah amounts, Indonesian dates and local timestamps.

const MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
] as const;

/** Formats an integer Rupiah amount, e.g. 20000 -> "Rp20.000", -1500 -> "-Rp1.500". */
export function formatRupiah(n: number): string {
  const rounded = Math.round(n);
  const digits = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}Rp${digits}`;
}

/** Percent from a fraction with one decimal and a comma, e.g. 0.375 -> "37,5%", -0.2 -> "-20,0%". */
export function formatPercent(fraction: number): string {
  const tenths = Math.round(fraction * 1000) / 10;
  return `${tenths.toFixed(1).replace('.', ',')}%`;
}

/** Formats the date part of an ISO local string, e.g. "2026-12-06T10:00:00" -> "6 Des 2026". */
export function formatDateID(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) {
    throw new Error(`formatDateID: invalid date "${iso}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    throw new Error(`formatDateID: invalid month in "${iso}"`);
  }
  return `${day} ${MONTHS_ID[month - 1]} ${year}`;
}

/** Date and time of an ISO local string, e.g. "2026-12-06T22:05:09" -> "6 Des 2026 22:05". */
export function formatDateTimeID(iso: string): string {
  const match = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/.exec(iso);
  if (!match) {
    throw new Error(`formatDateTimeID: invalid timestamp "${iso}"`);
  }
  return `${formatDateID(iso)} ${match[1]}:${match[2]}`;
}

/** Current device-local time as "YYYY-MM-DDTHH:mm:ss" (no timezone suffix). */
export function nowIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

/** Period label for reports: "6 Des 2026" for one day, otherwise "1 Des 2026 sampai 6 Des 2026". */
export function formatPeriod(from: string, to: string): string {
  return from === to ? formatDateID(from) : `${formatDateID(from)} sampai ${formatDateID(to)}`;
}
