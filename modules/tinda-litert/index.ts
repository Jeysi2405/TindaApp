import { requireOptionalNativeModule } from 'expo-modules-core';

export interface BackgroundForecastStatus {
  immediateState: string;
  periodicState: string;
  lastProductsUpdated: number;
  lastLiteRtUsed: number;
  lastCompletedAt: string;
}

export interface LocalBackupExportResult {
  fileName: string;
  locationLabel: string;
  bytesWritten: number;
  exportedAt: string;
}

interface TindaLiteRTNativeModule {
  isLiteRTAvailableAsync(): Promise<boolean>;
  predictNext7DaysDemandAsync(features: number[]): Promise<number>;
  predictBatchDemandAsync(
    items: Record<string, number[]>
  ): Promise<Record<string, number>>;
  scheduleBackgroundForecastAsync(intervalHours: number): Promise<{
    scheduled: boolean;
    intervalHours: number;
    workName: string;
  }>;
  triggerImmediateBackgroundForecastAsync(): Promise<{
    enqueued: boolean;
    workName: string;
  }>;
  getBackgroundForecastStatusAsync(): Promise<BackgroundForecastStatus>;
  exportSqliteBackupToDownloadsAsync(): Promise<LocalBackupExportResult>;
  exportCsvToDownloadsAsync(
    fileName: string,
    csvContent: string
  ): Promise<LocalBackupExportResult>;
}

const nativeModule =
  requireOptionalNativeModule<TindaLiteRTNativeModule>('TindaLiteRT');

export function isNativeLiteRTLinked(): boolean {
  return nativeModule !== null;
}

export async function isLiteRTAvailableAsync(): Promise<boolean> {
  if (!nativeModule) return false;
  try {
    return await nativeModule.isLiteRTAvailableAsync();
  } catch {
    return false;
  }
}

export async function predictNext7DaysDemandAsync(
  features: number[]
): Promise<number | null> {
  if (!nativeModule) return null;
  try {
    return await nativeModule.predictNext7DaysDemandAsync(features);
  } catch {
    return null;
  }
}

export async function predictBatchDemandAsync(
  items: Record<string, number[]>
): Promise<Record<string, number> | null> {
  if (!nativeModule) return null;
  try {
    return await nativeModule.predictBatchDemandAsync(items);
  } catch {
    return null;
  }
}

export async function scheduleBackgroundForecastAsync(
  intervalHours = 6
): Promise<boolean> {
  if (!nativeModule) return false;
  try {
    const res = await nativeModule.scheduleBackgroundForecastAsync(intervalHours);
    return res.scheduled;
  } catch {
    return false;
  }
}

export async function triggerImmediateBackgroundForecastAsync(): Promise<boolean> {
  if (!nativeModule) return false;
  try {
    const res = await nativeModule.triggerImmediateBackgroundForecastAsync();
    return res.enqueued;
  } catch {
    return false;
  }
}

export async function getBackgroundForecastStatusAsync(): Promise<BackgroundForecastStatus | null> {
  if (!nativeModule) return null;
  try {
    return await nativeModule.getBackgroundForecastStatusAsync();
  } catch {
    return null;
  }
}

export async function exportSqliteBackupToDownloadsAsync(): Promise<LocalBackupExportResult> {
  if (!nativeModule) {
    throw new Error(
      'SQLite file backup to Android Downloads requires the Android native build.'
    );
  }
  return nativeModule.exportSqliteBackupToDownloadsAsync();
}

export async function exportCsvToDownloadsAsync(
  fileName: string,
  csvContent: string
): Promise<LocalBackupExportResult> {
  if (!nativeModule) {
    throw new Error(
      'CSV export to Android Downloads requires the Android native build.'
    );
  }
  return nativeModule.exportCsvToDownloadsAsync(fileName, csvContent);
}
