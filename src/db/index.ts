import type { TransactionalDatabase } from './client';
import { runMigrations } from './migrations';
import { seedInitialProducts } from './seed';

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
 * Applies pragmas, migrates schema, and seeds the 15 sari-sari items on first run.
 */
export async function initializeDatabase(
  db: TransactionalDatabase
): Promise<InitDatabaseResult> {
  const schemaVersion = await runMigrations(db);
  const seededProducts = await seedInitialProducts(db);
  return { schemaVersion, seededProducts };
}
