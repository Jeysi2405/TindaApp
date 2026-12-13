import {
  downloadUpdateApkAsync,
  exportCsvToDownloadsAsync,
  exportSqliteBackupToDownloadsAsync,
  getBackgroundForecastStatusAsync,
  installDownloadedApkAsync,
  isLiteRTAvailableAsync,
  isNativeLiteRTLinked,
  predictBatchDemandAsync,
  scheduleBackgroundForecastAsync,
  subscribeApkDownloadProgress,
  triggerImmediateBackgroundForecastAsync,
  type ApkDownloadProgressEvent,
  type ApkDownloadResult,
  type ApkInstallResult,
  type BackgroundForecastStatus,
  type LocalBackupExportResult,
} from '../../modules/tinda-litert';
import type { LiteRtInferenceBackend } from './forecastService';

/**
 * Android native LiteRT backend wrapping the local `TindaLiteRT` Expo Module.
 * Gracefully reports unavailable on non-Android platforms so WMA fallback runs.
 */
export const androidLiteRtBackend: LiteRtInferenceBackend = {
  isAvailable: () => isLiteRTAvailableAsync(),
  predictBatch: (featureMap) => predictBatchDemandAsync(featureMap),
};

export {
  downloadUpdateApkAsync,
  exportCsvToDownloadsAsync,
  exportSqliteBackupToDownloadsAsync,
  getBackgroundForecastStatusAsync,
  installDownloadedApkAsync,
  isLiteRTAvailableAsync,
  isNativeLiteRTLinked,
  scheduleBackgroundForecastAsync,
  subscribeApkDownloadProgress,
  triggerImmediateBackgroundForecastAsync,
  type ApkDownloadProgressEvent,
  type ApkDownloadResult,
  type ApkInstallResult,
  type BackgroundForecastStatus,
  type LocalBackupExportResult,
};
