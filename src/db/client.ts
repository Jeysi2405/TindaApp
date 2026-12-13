export const DATABASE_NAME = 'tindaapp.db';

export type SQLiteBindPrimitive = string | number | null | boolean | Uint8Array;

export interface RunResult {
  readonly changes: number;
  readonly lastInsertRowId: number;
}

/**
 * Minimal async SQLite executor interface satisfied by both expo-sqlite's
 * SQLiteDatabase and Node.js SQLite test adapters.
 */
export interface DatabaseExecutor {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: SQLiteBindPrimitive[]): Promise<RunResult>;
  getFirstAsync<T>(
    source: string,
    ...params: SQLiteBindPrimitive[]
  ): Promise<T | null>;
  getAllAsync<T>(
    source: string,
    ...params: SQLiteBindPrimitive[]
  ): Promise<T[]>;
}

/**
 * Top-level database handle capable of running atomic SQLite transactions.
 */
export interface TransactionalDatabase extends DatabaseExecutor {
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

const writeLocks = new WeakMap<TransactionalDatabase, Promise<void>>();

/**
 * Runs an atomic, serialized SQLite write transaction on the primary connection.
 *
 * 1. Keeps all writes on the initialized connection where PRAGMA foreign_keys = ON,
 *    journal_mode = WAL, and synchronous = FULL are guaranteed active.
 * 2. Serializes concurrent JS-side writes (e.g., rapid POS checkout / restock taps)
 *    so transactions never interleave or fail with SQLITE_BUSY.
 * 3. Rolls back completely on any thrown error, preserving database invariants.
 */
export async function runWriteTransaction<T>(
  db: TransactionalDatabase,
  task: (txn: DatabaseExecutor) => Promise<T>
): Promise<T> {
  const previous = writeLocks.get(db) ?? Promise.resolve();
  let releaseLock!: () => void;
  const current = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });
  const chained = previous.then(() => current);
  writeLocks.set(db, chained);

  await previous;
  let result!: T;
  try {
    await db.withTransactionAsync(async () => {
      result = await task(db);
    });
    return result;
  } finally {
    releaseLock();
  }
}
