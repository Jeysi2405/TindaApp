import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from './client';
import {
  DATABASE_PRAGMAS_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_VERSION,
} from './schema';

interface Migration {
  version: number;
  name: string;
  up: (txn: DatabaseExecutor) => Promise<void>;
}

const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_sari_sari_pos_schema',
    up: async (txn) => {
      await txn.execAsync(SCHEMA_V1_SQL);
    },
  },
  {
    version: 2,
    name: 'add_demand_forecasts_and_app_settings',
    up: async (txn) => {
      await txn.execAsync(SCHEMA_V2_SQL);
    },
  },
];

interface UserVersionRow {
  user_version: number;
}

/**
 * Configures required SQLite pragmas (WAL, FK enforcement, durability) on the
 * open connection and runs any pending schema migrations atomically.
 */
export async function runMigrations(db: TransactionalDatabase): Promise<number> {
  await db.execAsync(DATABASE_PRAGMAS_SQL);

  const versionRow = await db.getFirstAsync<UserVersionRow>('PRAGMA user_version');
  let currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion >= SCHEMA_VERSION) {
    return currentVersion;
  }

  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      if (!Number.isInteger(migration.version) || migration.version < 1) {
        throw new Error(`Invalid migration version: ${migration.version}`);
      }
      await runWriteTransaction(db, async (txn) => {
        await migration.up(txn);
        await txn.execAsync(`PRAGMA user_version = ${migration.version}`);
      });
      currentVersion = migration.version;
    }
  }

  return currentVersion;
}
