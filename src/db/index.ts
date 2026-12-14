import type { TransactionalDatabase } from './client';
import { runMigrations } from './migrations';

export {
  DATABASE_NAME,
  runWriteTransaction,
  type DatabaseExecutor,
  type RunResult,
  type SQLiteBindPrimitive,
  type TransactionalDatabase,
} from './client';
export {
  getDatabaseAsync,
  resetCachedDatabaseHandle,
} from './expoClient';
export { runMigrations } from './migrations';
export {
  DATABASE_PRAGMAS_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_VERSION,
} from './schema';
export {
  SARI_SARI_SEED_PRODUCTS,
  seedInitialProducts,
  type SeedProductInput,
} from './seed';

export interface InitDatabaseResult {
  schemaVersion: number;
  seededProducts: number;
}

/**
 * Single entry point called on app startup (e.g. via SQLiteProvider's onInit).
 * Applies pragmas and migrates schema cleanly with an empty database (no auto-seeded demo data).
 */
export async function initializeDatabase(
  db: TransactionalDatabase
): Promise<InitDatabaseResult> {
  const schemaVersion = await runMigrations(db);
  return { schemaVersion, seededProducts: 0 };
}
