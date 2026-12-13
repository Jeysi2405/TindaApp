import {
  exportCsvToDownloadsAsync,
  exportSqliteBackupToDownloadsAsync,
  getBackgroundForecastStatusAsync,
  isLiteRTAvailableAsync,
  isNativeLiteRTLinked,
  predictBatchDemandAsync,
  scheduleBackgroundForecastAsync,
  triggerImmediateBackgroundForecastAsync,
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
  exportCsvToDownloadsAsync,
  exportSqliteBackupToDownloadsAsync,
  getBackgroundForecastStatusAsync,
  isLiteRTAvailableAsync,
  isNativeLiteRTLinked,
  scheduleBackgroundForecastAsync,
  triggerImmediateBackgroundForecastAsync,
  type BackgroundForecastStatus,
  type LocalBackupExportResult,
};
