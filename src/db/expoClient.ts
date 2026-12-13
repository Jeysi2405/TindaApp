import * as SQLite from 'expo-sqlite';
import { DATABASE_NAME } from './client';

let cachedDatabasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Opens (or returns the singleton) embedded SQLite database on the device.
 */
export function getDatabaseAsync(): Promise<SQLite.SQLiteDatabase> {
  if (!cachedDatabasePromise) {
    cachedDatabasePromise = SQLite.openDatabaseAsync(DATABASE_NAME);
  }
  return cachedDatabasePromise;
}

export function resetCachedDatabaseHandle(): void {
  cachedDatabasePromise = null;
}
