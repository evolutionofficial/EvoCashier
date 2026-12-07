// Update wrappers: fetch the latest release, download the APK, and hand it to Android's installer.
// Thin layer over fetch, expo-file-system and expo-intent-launcher; not unit tested (the logic is in version.ts).
import * as IntentLauncher from 'expo-intent-launcher';
import { File, Paths } from 'expo-file-system';

import { UserError } from '../repo/errors';
import { pickApkAsset, type ApkRelease } from './version';

const LATEST_URL = 'https://api.github.com/repos/evolutionofficial/EvoCashier/releases/latest';
const TIMEOUT_MS = 8000;
const APK_NAME = 'EvoCashier-update.apk';
const PACKAGE_NAME = 'com.evolution.evocashier';
const APK_MIME = 'application/vnd.android.package-archive';
// FLAG_GRANT_READ_URI_PERMISSION, so the installer can read the content URI.
const FLAG_GRANT_READ_URI_PERMISSION = 1;

/** Returns the latest APK release, or null when there is no valid release. Network errors reject. */
export async function fetchLatest(): Promise<ApkRelease | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(LATEST_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    return pickApkAsset(await response.json());
  } finally {
    clearTimeout(timer);
  }
}

/** Downloads the APK into the cache folder, replacing any older copy under the same name. */
export async function downloadApk(url: string): Promise<File> {
  const target = new File(Paths.cache, APK_NAME);
  if (target.exists) {
    target.delete();
  }
  return File.downloadFileAsync(url, target);
}

/**
 * Opens the system installer for the downloaded APK. Android always asks the user to confirm.
 * If the launch is refused (usually because "install unknown apps" is off for EvoCashier), it
 * opens that permission screen and throws a message for the user.
 */
export async function installApk(file: File): Promise<void> {
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: file.contentUri,
      flags: FLAG_GRANT_READ_URI_PERMISSION,
      type: APK_MIME,
    });
  } catch {
    await IntentLauncher.startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', {
      data: `package:${PACKAGE_NAME}`,
    }).catch(() => undefined);
    throw new UserError(
      'Izinkan EvoCashier memasang aplikasi pada layar yang terbuka, lalu ketuk Pasang sekarang lagi.',
    );
  }
}
