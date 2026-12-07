// Pure update helpers: version parsing, comparison and picking the APK from a GitHub release.
// No imports from react, react-native or expo, so these run in plain Jest.

export interface ApkRelease {
  /** Version without the leading "v", e.g. "1.0.12". */
  version: string;
  url: string;
  size: number;
}

/** Splits "v1.0.12" or "1.0.12" into numeric segments. Returns null when the text is not a version. */
export function parseVersion(tag: string): number[] | null {
  const text = tag.startsWith('v') ? tag.slice(1) : tag;
  if (!/^\d+(\.\d+)*$/.test(text)) {
    return null;
  }
  return text.split('.').map(Number);
}

/** True when `candidate` is a newer valid version than `installed`. Invalid input is never newer. */
export function isNewer(candidate: string, installed: string): boolean {
  const next = parseVersion(candidate);
  const current = parseVersion(installed);
  if (!next || !current) {
    return false;
  }
  const length = Math.max(next.length, current.length);
  for (let i = 0; i < length; i++) {
    const a = next[i] ?? 0;
    const b = current[i] ?? 0;
    if (a !== b) {
      return a > b;
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads the JSON of GitHub's "latest release" response and returns the first .apk asset.
 * Drafts, prereleases, malformed shapes and invalid tags all give null.
 */
export function pickApkAsset(release: unknown): ApkRelease | null {
  if (!isRecord(release)) {
    return null;
  }
  if (release.draft === true || release.prerelease === true) {
    return null;
  }
  const tag = release.tag_name;
  if (typeof tag !== 'string' || parseVersion(tag) === null) {
    return null;
  }
  const assets = release.assets;
  if (!Array.isArray(assets)) {
    return null;
  }
  for (const asset of assets) {
    if (!isRecord(asset)) continue;
    const { name, browser_download_url: url, size } = asset;
    if (
      typeof name === 'string' &&
      name.toLowerCase().endsWith('.apk') &&
      typeof url === 'string' &&
      typeof size === 'number' &&
      Number.isFinite(size)
    ) {
      return { version: tag.startsWith('v') ? tag.slice(1) : tag, url, size };
    }
  }
  return null;
}
