import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type { UpdateCheckResult } from '../types/models';

export const APP_VERSION = '1.0.0';

/**
 * Public read-only release metadata endpoint checked ONLY when the owner
 * manually taps "Check for App Updates" in Settings. No store data is ever
 * transmitted.
 */
export const DEFAULT_UPDATE_MANIFEST_URL =
  'https://api.github.com/repos/tindaapp/tindaapp-releases/releases/latest';

const SETTING_LAST_UPDATE_CHECK = 'last_update_check_json';

interface SettingRow {
  key: string;
  value: string;
  updated_at: string;
}

/**
 * Compares two SemVer strings (e.g., "1.0.0" vs "1.2.0").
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
 * - Gracefully handles offline phones without disrupting any local functionality.
 */
export async function checkForAppUpdatesManual(
  db: TransactionalDatabase,
  options?: ManualUpdateCheckOptions
): Promise<UpdateCheckResult> {
  const currentVersion = options?.currentVersion ?? APP_VERSION;
  const manifestUrl = options?.manifestUrl ?? DEFAULT_UPDATE_MANIFEST_URL;
  const timeoutMs = options?.timeoutMs ?? 6000;
  const fetchFn = options?.fetchImpl ?? fetch;
  const checkedAt = new Date().toISOString();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let result: UpdateCheckResult;

  try {
    const response = await fetchFn(manifestUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': `TindaApp/${currentVersion}`,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      result = {
        status: 'OFFLINE_OR_UNREACHABLE',
        currentVersion,
        latestVersion: null,
        updateAvailable: false,
        checkedAt,
        message: `Update server returned HTTP ${response.status}. All store data remains safely offline on your phone.`,
      };
    } else {
      const payload = (await response.json()) as {
        tag_name?: string;
        version?: string;
      };
      const rawLatest = payload.version ?? payload.tag_name ?? currentVersion;
      const latestVersion = rawLatest.trim().replace(/^v/i, '');
      const isNewer = compareSemver(currentVersion, latestVersion) > 0;

      result = isNewer
        ? {
            status: 'UPDATE_AVAILABLE',
            currentVersion,
            latestVersion,
            updateAvailable: true,
            checkedAt,
            message: `TindaApp v${latestVersion} is available (installed: v${currentVersion}).`,
          }
        : {
            status: 'UP_TO_DATE',
            currentVersion,
            latestVersion,
            updateAvailable: false,
            checkedAt,
            message: `You are running the latest version (v${currentVersion}).`,
          };
    }
  } catch {
    result = {
      status: 'OFFLINE_OR_UNREACHABLE',
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      checkedAt,
      message:
        'No internet connection detected. TindaApp works 100% offline — try again when connected.',
    };
  } finally {
    clearTimeout(timer);
  }

  await saveUpdateCheckResult(db, result);
  return result;
}
