import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';

export type TutorialScreenKey =
  | 'pos'
  | 'inventory'
  | 'restock'
  | 'ledger'
  | 'settings';

export type TutorialSeenMap = Partial<Record<TutorialScreenKey, boolean>>;

const TUTORIAL_SEEN_SETTINGS_KEY = 'screen_tutorials_seen_v1';

const VALID_SCREEN_KEYS: ReadonlySet<string> = new Set<TutorialScreenKey>([
  'pos',
  'inventory',
  'restock',
  'ledger',
  'settings',
]);

export async function getSeenTutorials(
  db: DatabaseExecutor
): Promise<TutorialSeenMap> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    TUTORIAL_SEEN_SETTINGS_KEY
  );
  if (!row?.value) {
    return {};
  }
  try {
    const parsed = JSON.parse(row.value);
    if (!parsed || typeof parsed !== 'object') {
      return {};
    }
    const clean: TutorialSeenMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (VALID_SCREEN_KEYS.has(k) && v === true) {
        clean[k as TutorialScreenKey] = true;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export async function markTutorialSeen(
  db: TransactionalDatabase,
  screen: TutorialScreenKey
): Promise<TutorialSeenMap> {
  return runWriteTransaction(db, async (txn) => {
    const current = await getSeenTutorials(txn);
    const next: TutorialSeenMap = { ...current, [screen]: true };
    const now = new Date().toISOString();
    await txn.runAsync(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      TUTORIAL_SEEN_SETTINGS_KEY,
      JSON.stringify(next),
      now
    );
    return next;
  });
}

export async function resetSeenTutorials(
  db: TransactionalDatabase,
  screen?: TutorialScreenKey
): Promise<TutorialSeenMap> {
  return runWriteTransaction(db, async (txn) => {
    const now = new Date().toISOString();
    if (!screen) {
      await txn.runAsync(
        'DELETE FROM app_settings WHERE key = ?',
        TUTORIAL_SEEN_SETTINGS_KEY
      );
      return {};
    }
    const current = await getSeenTutorials(txn);
    const next: TutorialSeenMap = { ...current };
    delete next[screen];
    await txn.runAsync(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      TUTORIAL_SEEN_SETTINGS_KEY,
      JSON.stringify(next),
      now
    );
    return next;
  });
}
