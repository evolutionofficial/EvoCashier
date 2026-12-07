// Update rules: version parsing, comparison and APK asset selection. Rules: docs/tasks/K17-autoupdate.md.
import fs from 'fs';
import path from 'path';

import { isNewer, parseVersion, pickApkAsset } from '../update/version';

function release(overrides: Record<string, unknown> = {}) {
  return {
    tag_name: 'v1.0.12',
    draft: false,
    prerelease: false,
    assets: [
      {
        name: 'EvoCashier.apk',
        browser_download_url: 'https://example.com/EvoCashier.apk',
        size: 25000000,
      },
    ],
    ...overrides,
  };
}

describe('parseVersion', () => {
  it('reads numeric segments with or without the v prefix', () => {
    expect(parseVersion('v1.0.12')).toEqual([1, 0, 12]);
    expect(parseVersion('1.0.9')).toEqual([1, 0, 9]);
  });

  it('returns null for anything that is not a version', () => {
    expect(parseVersion('abc')).toBeNull();
    expect(parseVersion('')).toBeNull();
    expect(parseVersion('v')).toBeNull();
    expect(parseVersion('1..0')).toBeNull();
    expect(parseVersion('1.0-beta')).toBeNull();
  });
});

describe('isNewer', () => {
  it('compares segment by segment, not as text', () => {
    expect(isNewer('v1.0.12', '1.0.9')).toBe(true);
    expect(isNewer('1.0.3', '1.0.12')).toBe(false);
  });

  it('is false for the same version', () => {
    expect(isNewer('1.0.9', '1.0.9')).toBe(false);
  });

  it('counts a higher middle segment as newer', () => {
    expect(isNewer('v1.1.0', '1.0.99')).toBe(true);
  });

  it('treats missing trailing segments as zero', () => {
    expect(isNewer('1.0', '1.0.0')).toBe(false);
  });

  it('never reports an invalid version as newer', () => {
    expect(isNewer('abc', '1.0.0')).toBe(false);
    expect(isNewer('1.0.5', 'abc')).toBe(false);
    expect(isNewer('1.0.5', '')).toBe(false);
  });
});

describe('pickApkAsset', () => {
  it('returns the version without the v prefix and the first apk asset', () => {
    expect(pickApkAsset(release())).toEqual({
      version: '1.0.12',
      url: 'https://example.com/EvoCashier.apk',
      size: 25000000,
    });
  });

  it('skips non-apk assets', () => {
    const picked = pickApkAsset(
      release({
        assets: [
          { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt', size: 10 },
          { name: 'EvoCashier.apk', browser_download_url: 'https://example.com/a.apk', size: 20 },
        ],
      }),
    );
    expect(picked?.url).toBe('https://example.com/a.apk');
  });

  it('returns null for drafts and prereleases', () => {
    expect(pickApkAsset(release({ draft: true }))).toBeNull();
    expect(pickApkAsset(release({ prerelease: true }))).toBeNull();
  });

  it('returns null when there is no apk asset', () => {
    expect(pickApkAsset(release({ assets: [] }))).toBeNull();
  });

  it('returns null for an invalid tag', () => {
    expect(pickApkAsset(release({ tag_name: 'latest' }))).toBeNull();
  });

  it('returns null for malformed JSON shapes', () => {
    expect(pickApkAsset(null)).toBeNull();
    expect(pickApkAsset('release')).toBeNull();
    expect(pickApkAsset({})).toBeNull();
    expect(pickApkAsset([])).toBeNull();
    expect(pickApkAsset(release({ tag_name: 12 }))).toBeNull();
    expect(pickApkAsset(release({ assets: 'EvoCashier.apk' }))).toBeNull();
    expect(
      pickApkAsset(release({ assets: [{ name: 'EvoCashier.apk', browser_download_url: 5, size: 1 }] })),
    ).toBeNull();
  });
});

describe('version.ts', () => {
  it('does not import react, react-native or expo modules', () => {
    const source = fs.readFileSync(path.join(__dirname, '../update/version.ts'), 'utf8');
    expect(source).not.toMatch(/from\s+['"](react|react-native|expo[^'"]*)['"]/);
  });
});
