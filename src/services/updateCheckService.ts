import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type { UpdateCheckResult } from '../types/models';

export const APP_VERSION = '1.0.2';

/**
 * GitHub owner/repo derived from `git remote get-url origin`.
 */
export const DEFAULT_GITHUB_REPO = 'Jeysi2405/TindaApp';

/**
 * Public read-only release metadata endpoint checked ONLY when the owner
 * manually taps "Check for Updates" in Settings. No store data is ever
 * transmitted.
 */
export const DEFAULT_UPDATE_MANIFEST_URL = `https://api.github.com/repos/${DEFAULT_GITHUB_REPO}/releases/latest`;
export const DEFAULT_RELEASES_LIST_URL = `https://api.github.com/repos/${DEFAULT_GITHUB_REPO}/releases?per_page=10`;

const SETTING_LAST_UPDATE_CHECK = 'last_update_check_json';

interface SettingRow {
  key: string;
  value: string;
  updated_at: string;
}

interface GitHubReleaseAsset {
  name?: string;
  label?: string | null;
  browser_download_url?: string;
  content_type?: string;
  size?: number;
}

interface GitHubReleasePayload {
  tag_name?: string;
  version?: string;
  name?: string | null;
  body?: string | null;
  html_url?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string | null;
  assets?: GitHubReleaseAsset[];
}

/**
 * Compares two SemVer strings (e.g., "1.0.0" vs "1.0.1").
 * Returns > 0 if `latest` is newer than `current`, 0 if equal, < 0 if older.
 */
export function compareSemver(current: string, latest: string): number {
  const parse = (v: string): [number, number, number] => {
    const cleaned = v.trim().replace(/^v/i, '').split('-')[0];
    const parts = cleaned.split('.').map((n) => Number.parseInt(n, 10) || 0);
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  };

  const a = parse(current);
  const b = parse(latest);
  for (let i = 0; i < 3; i += 1) {
    if (b[i] !== a[i]) {
      return b[i] - a[i];
    }
  }
  return 0;
}

function extractVersionFromRelease(
  payload: GitHubReleasePayload,
  fallbackVersion: string
): string {
  const candidates = [payload.version, payload.tag_name, payload.name];
  for (const raw of candidates) {
    if (!raw) continue;
    const match = /v?(\d+\.\d+\.\d+)/i.exec(raw.trim());
    if (match) {
      return match[1];
    }
  }
  return fallbackVersion.trim().replace(/^v/i, '');
}

function findApkAsset(
  payload: GitHubReleasePayload,
  resolvedVersion: string
): {
  apkDownloadUrl: string | null;
  apkFileName: string | null;
  apkSizeBytes: number | null;
} {
  const assets = Array.isArray(payload.assets) ? payload.assets : [];
  const isApk = (asset: GitHubReleaseAsset): boolean => {
    const name = (asset.name ?? '').toLowerCase();
    const label = (asset.label ?? '').toLowerCase();
    const urlPath = (asset.browser_download_url ?? '').split('?')[0].toLowerCase();
    return (
      name.endsWith('.apk') ||
      label.endsWith('.apk') ||
      urlPath.endsWith('.apk') ||
      asset.content_type === 'application/vnd.android.package-archive'
    );
  };

  const matched = assets.find(isApk);
  if (!matched || !matched.browser_download_url) {
    return { apkDownloadUrl: null, apkFileName: null, apkSizeBytes: null };
  }

  // Preserve already-encoded URLs while safely encoding raw spaces if present.
  const apkDownloadUrl = matched.browser_download_url.replace(/ /g, '%20');
  const rawLabel = matched.label?.trim();
  const rawName = matched.name?.trim();
  let apkFileName: string;
  if (rawLabel && rawLabel.toLowerCase().endsWith('.apk')) {
    apkFileName = rawLabel;
  } else if (rawName) {
    try {
      apkFileName = decodeURIComponent(rawName);
    } catch {
      apkFileName = rawName;
    }
  } else {
    apkFileName = `Tinda App v${resolvedVersion}.apk`;
  }

  return {
    apkDownloadUrl,
    apkFileName,
    apkSizeBytes: typeof matched.size === 'number' ? matched.size : null,
  };
}

function pickNewestPublishedRelease(
  releases: GitHubReleasePayload[]
): GitHubReleasePayload | null {
  const published = releases.filter((r) => !r.draft);
  if (published.length === 0) return null;

  const sorted = [...published].sort((a, b) => {
    const verA = extractVersionFromRelease(a, '0.0.0');
    const verB = extractVersionFromRelease(b, '0.0.0');
    const semverDiff = compareSemver(verA, verB);
    if (semverDiff !== 0) return semverDiff;

    const timeA = a.published_at ? Date.parse(a.published_at) : 0;
    const timeB = b.published_at ? Date.parse(b.published_at) : 0;
    return timeB - timeA;
  });

  return sorted[0] ?? null;
}

function deriveReleasesListUrl(manifestUrl: string): string {
  if (/\/releases\/latest\/?$/i.test(manifestUrl)) {
    return manifestUrl.replace(/\/releases\/latest\/?$/i, '/releases?per_page=10');
  }
  return DEFAULT_RELEASES_LIST_URL;
}

export async function getLastUpdateCheckResult(
  db: DatabaseExecutor
): Promise<UpdateCheckResult | null> {
  const row = await db.getFirstAsync<SettingRow>(
    'SELECT key, value, updated_at FROM app_settings WHERE key = ?',
    SETTING_LAST_UPDATE_CHECK
  );
  if (!row) return null;
  try {
    return JSON.parse(row.value) as UpdateCheckResult;
  } catch {
    return null;
  }
}

async function saveUpdateCheckResult(
  db: TransactionalDatabase,
  result: UpdateCheckResult
): Promise<void> {
  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      SETTING_LAST_UPDATE_CHECK,
      JSON.stringify(result),
      result.checkedAt
    );
  });
}

export interface ManualUpdateCheckOptions {
  currentVersion?: string;
  manifestUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Performs an explicit, user-initiated read-only check for app updates.
 * - Never called automatically on startup or in the background.
 * - Sends zero store/sales/inventory data.
 * - Uses a snappy 5-second timeout and automatically falls back from
 *   `/releases/latest` to `/releases` when 404 is returned.
 */
export async function checkForAppUpdatesManual(
  db: TransactionalDatabase,
  options?: ManualUpdateCheckOptions
): Promise<UpdateCheckResult> {
  const currentVersion = options?.currentVersion ?? APP_VERSION;
  const manifestUrl = options?.manifestUrl ?? DEFAULT_UPDATE_MANIFEST_URL;
  const timeoutMs = options?.timeoutMs ?? 5000;
  const fetchFn = options?.fetchImpl ?? fetch;
  const checkedAt = new Date().toISOString();

  const requestHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TindaApp',
  };

  const fetchWithTimeout = async (url: string): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchFn(url, {
        method: 'GET',
        headers: requestHeaders,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let result: UpdateCheckResult;

  try {
    let selectedRelease: GitHubReleasePayload | null = null;
    const latestRes = await fetchWithTimeout(manifestUrl);

    if (latestRes.ok) {
      selectedRelease = (await latestRes.json()) as GitHubReleasePayload;
    } else if (latestRes.status === 404) {
      // Fallback to /releases when /releases/latest returns 404 (e.g. only pre-release or tagged release exists)
      const listUrl = deriveReleasesListUrl(manifestUrl);
      const listRes = await fetchWithTimeout(listUrl);

      if (listRes.ok) {
        const listPayload = (await listRes.json()) as unknown;
        if (Array.isArray(listPayload)) {
          selectedRelease = pickNewestPublishedRelease(
            listPayload as GitHubReleasePayload[]
          );
        }
        if (!selectedRelease) {
          result = {
            status: 'OFFLINE_OR_UNREACHABLE',
            currentVersion,
            latestVersion: null,
            updateAvailable: false,
            checkedAt,
            message:
              'No published releases are available yet. Your store data remains safely offline.',
          };
          await saveUpdateCheckResult(db, result);
          return result;
        }
      } else if (listRes.status === 404) {
        result = {
          status: 'OFFLINE_OR_UNREACHABLE',
          currentVersion,
          latestVersion: null,
          updateAvailable: false,
          checkedAt,
          message:
            'No published release found (the repository may be private or has no releases yet). Your data remains offline.',
        };
        await saveUpdateCheckResult(db, result);
        return result;
      } else {
        result = {
          status: 'OFFLINE_OR_UNREACHABLE',
          currentVersion,
          latestVersion: null,
          updateAvailable: false,
          checkedAt,
          message: "Couldn't reach update server. Your data remains offline.",
        };
        await saveUpdateCheckResult(db, result);
        return result;
      }
    } else {
      result = {
        status: 'OFFLINE_OR_UNREACHABLE',
        currentVersion,
        latestVersion: null,
        updateAvailable: false,
        checkedAt,
        message: "Couldn't reach update server. Your data remains offline.",
      };
      await saveUpdateCheckResult(db, result);
      return result;
    }

    const latestVersion = extractVersionFromRelease(
      selectedRelease,
      currentVersion
    );
    const isNewer = compareSemver(currentVersion, latestVersion) > 0;
    const { apkDownloadUrl, apkFileName, apkSizeBytes } = findApkAsset(
      selectedRelease,
      latestVersion
    );
    const releaseTitle =
      selectedRelease.name?.trim() || `Tinda App v${latestVersion}`;

    result = isNewer
      ? {
          status: 'UPDATE_AVAILABLE',
          currentVersion,
          latestVersion,
          updateAvailable: true,
          checkedAt,
          message: `${releaseTitle} is available (installed: v${currentVersion}).`,
          releaseTitle,
          releaseNotes: selectedRelease.body?.trim() || null,
          releaseUrl: selectedRelease.html_url ?? null,
          apkDownloadUrl,
          apkFileName,
          apkSizeBytes,
        }
      : {
          status: 'UP_TO_DATE',
          currentVersion,
          latestVersion,
          updateAvailable: false,
          checkedAt,
          message: `You are running the latest version (v${currentVersion}).`,
          releaseTitle,
          releaseNotes: selectedRelease.body?.trim() || null,
          releaseUrl: selectedRelease.html_url ?? null,
          apkDownloadUrl,
          apkFileName,
          apkSizeBytes,
        };
  } catch {
    result = {
      status: 'OFFLINE_OR_UNREACHABLE',
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      checkedAt,
      message:
        "Couldn't reach update server. Your data remains offline.",
    };
  }

  await saveUpdateCheckResult(db, result);
  return result;
}
