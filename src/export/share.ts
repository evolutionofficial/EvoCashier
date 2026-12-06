// Share wrappers for report exports. Thin layer over expo-print, expo-file-system and expo-sharing.
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { UserError } from '../repo/errors';
import { buildReportHtml } from './reportHtml';
import { exportFileName, type ReportDocument } from './reportDocument';
import { buildReportWorkbookBase64 } from './reportXlsx';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function assertSharingAvailable(): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new UserError('Berbagi tidak tersedia di perangkat ini');
  }
}

/** Prints the report to an A4 PDF and opens the share sheet. */
export async function shareReportPdf(doc: ReportDocument): Promise<void> {
  await assertSharingAvailable();
  // expo-print defaults to US Letter; A4 is 595 x 842 points.
  const { uri } = await Print.printToFileAsync({ html: buildReportHtml(doc), width: 595, height: 842 });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: doc.title });
}

/** Writes the workbook to the cache folder under its file name and opens the share sheet. */
export async function shareReportXlsx(doc: ReportDocument): Promise<void> {
  await assertSharingAvailable();
  const file = new File(Paths.cache, exportFileName(doc, 'xlsx'));
  file.create({ overwrite: true });
  await file.write(buildReportWorkbookBase64(doc), { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, { mimeType: XLSX_MIME, dialogTitle: doc.title });
}
