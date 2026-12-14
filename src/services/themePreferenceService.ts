import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type { ThemeMode } from '../theme/colors';

const SETTING_THEME_MODE_KEY = 'ui_theme_mode_v1';

interface SettingRow {
  value: string;
}

/**
 * Reads the persisted UI theme mode from the existing `app_settings` table.
 * Defaults to `'dark'` (Pitch Black Dark).
 */
export async function getSavedThemeMode(
  db: DatabaseExecutor
): Promise<ThemeMode> {
  const row = await db.getFirstAsync<SettingRow>(
    'SELECT value FROM app_settings WHERE key = ?',
    SETTING_THEME_MODE_KEY
  );
  if (row?.value === 'light' || row?.value === 'dark') {
    return row.value;
  }
  return 'dark';
}

/**
 * Persists the user's selected UI theme mode in `app_settings`.
 */
export async function saveThemeMode(
  db: TransactionalDatabase,
  mode: ThemeMode
): Promise<void> {
  const now = new Date().toISOString();
  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      SETTING_THEME_MODE_KEY,
      mode,
      now
    );
  });
}
