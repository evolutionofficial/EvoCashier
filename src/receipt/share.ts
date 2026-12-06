// Sharing wrappers. Thin layer over expo-print, expo-sharing, and react-native Share; not unit tested.

import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import { UserError } from '../repo/errors';
import { buildReceiptHtml } from './receiptHtml';
import { buildReceiptText, type ReceiptData } from './receiptText';

/** Prints the receipt to a PDF file and opens the system share sheet. */
export async function shareReceiptPdf(data: ReceiptData): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new UserError('Berbagi tidak tersedia di perangkat ini');
  }
  const lineCount = buildReceiptText(data).split('\n').length;
  const { uri } = await Print.printToFileAsync({
    html: buildReceiptHtml(data),
    width: 240,
    height: lineCount * 15 + 80,
  });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Bagikan struk' });
}

/** Opens the system share sheet with the receipt as plain text (WhatsApp appears in it on Android). */
export async function shareReceiptText(data: ReceiptData): Promise<void> {
  await Share.share({ message: buildReceiptText(data) });
}
