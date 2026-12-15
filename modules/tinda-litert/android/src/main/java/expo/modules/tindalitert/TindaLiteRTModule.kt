package expo.modules.tindalitert

import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit
import kotlin.math.max

/**
 * Expo Native Module exposing on-device LiteRT demand forecasting and
 * Android WorkManager background scheduling to TindaPOS's React Native layer.
 */
class TindaLiteRTModule : Module() {
  private var demandModel: LiteRtDemandModel? = null

  private fun getOrCreateModel(): LiteRtDemandModel {
    val existing = demandModel
    if (existing != null) return existing
    val context = appContext.reactContext
      ?: throw IllegalStateException("Android application context is unavailable")
    return LiteRtDemandModel(context.applicationContext).also {
      demandModel = it
    }
  }

  override fun definition() = ModuleDefinition {
    Name("TindaLiteRT")

    Events("onApkDownloadProgress")

    AsyncFunction("isLiteRTAvailableAsync") {
      try {
        getOrCreateModel().isReady()
      } catch (_: Exception) {
        false
      }
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("predictNext7DaysDemandAsync") { features: List<Double> ->
      val floatInput = FloatArray(features.size) { idx -> features[idx].toFloat() }
      getOrCreateModel().predictNext7Days(floatInput)
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("predictBatchDemandAsync") { items: Map<String, List<Double>> ->
      val converted = LinkedHashMap<String, FloatArray>(items.size)
      for ((productId, values) in items) {
        converted[productId] = FloatArray(values.size) { idx -> values[idx].toFloat() }
      }
      getOrCreateModel().predictBatch(converted)
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("scheduleBackgroundForecastAsync") { intervalHours: Double ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable")
      val hours = max(1L, intervalHours.toLong())

      // 100% offline: no network constraint, only avoids draining a critically low battery
      val constraints = Constraints.Builder()
        .setRequiresBatteryNotLow(true)
        .build()

      val request = PeriodicWorkRequestBuilder<ForecastRefreshWorker>(
        hours,
        TimeUnit.HOURS
      )
        .setConstraints(constraints)
        .build()

      WorkManager.getInstance(context.applicationContext)
        .enqueueUniquePeriodicWork(
          ForecastRefreshWorker.PERIODIC_WORK_NAME,
          ExistingPeriodicWorkPolicy.UPDATE,
          request
        )

      mapOf(
        "scheduled" to true,
        "intervalHours" to hours,
        "workName" to ForecastRefreshWorker.PERIODIC_WORK_NAME
      )
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("triggerImmediateBackgroundForecastAsync") {
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable")

      val request = OneTimeWorkRequestBuilder<ForecastRefreshWorker>()
        .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        .build()

      WorkManager.getInstance(context.applicationContext)
        .enqueueUniqueWork(
          ForecastRefreshWorker.IMMEDIATE_WORK_NAME,
          ExistingWorkPolicy.REPLACE,
          request
        )

      mapOf(
        "enqueued" to true,
        "workName" to ForecastRefreshWorker.IMMEDIATE_WORK_NAME
      )
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("getBackgroundForecastStatusAsync") {
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable")
      val wm = WorkManager.getInstance(context.applicationContext)

      val immediate = wm.getWorkInfosForUniqueWork(
        ForecastRefreshWorker.IMMEDIATE_WORK_NAME
      ).get().firstOrNull()

      val periodic = wm.getWorkInfosForUniqueWork(
        ForecastRefreshWorker.PERIODIC_WORK_NAME
      ).get().firstOrNull()

      mapOf(
        "immediateState" to (immediate?.state?.name ?: "NOT_SCHEDULED"),
        "periodicState" to (periodic?.state?.name ?: "NOT_SCHEDULED"),
        "lastProductsUpdated" to (
          immediate?.outputData?.getInt(ForecastRefreshWorker.KEY_PRODUCTS_UPDATED, 0)
            ?: periodic?.outputData?.getInt(ForecastRefreshWorker.KEY_PRODUCTS_UPDATED, 0)
            ?: 0
          ),
        "lastLiteRtUsed" to (
          immediate?.outputData?.getInt(ForecastRefreshWorker.KEY_LITERT_USED, 0)
            ?: periodic?.outputData?.getInt(ForecastRefreshWorker.KEY_LITERT_USED, 0)
            ?: 0
          ),
        "lastCompletedAt" to (
          immediate?.outputData?.getString(ForecastRefreshWorker.KEY_COMPLETED_AT)
            ?: periodic?.outputData?.getString(ForecastRefreshWorker.KEY_COMPLETED_AT)
            ?: ""
          )
      )
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("exportSqliteBackupToDownloadsAsync") {
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable")
      val result = LocalBackupHelper.exportSqliteDatabaseToDownloads(context.applicationContext)
      mapOf(
        "fileName" to result.fileName,
        "locationLabel" to result.locationLabel,
        "bytesWritten" to result.bytesWritten,
        "exportedAt" to result.exportedAt
      )
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("exportCsvToDownloadsAsync") { fileName: String, csvContent: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable")
      val result = LocalBackupHelper.exportCsvToDownloads(
        context.applicationContext,
        fileName,
        csvContent
      )
      mapOf(
        "fileName" to result.fileName,
        "locationLabel" to result.locationLabel,
        "bytesWritten" to result.bytesWritten,
        "exportedAt" to result.exportedAt
      )
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("downloadUpdateApkAsync") { url: String, fileName: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable")
      val result = ApkUpdateManager.downloadApk(
        context = context.applicationContext,
        urlString = url,
        requestedFileName = fileName
      ) { bytesDownloaded, totalBytes, progress, bytesPerSecond ->
        sendEvent(
          "onApkDownloadProgress",
          mapOf(
            "bytesDownloaded" to bytesDownloaded,
            "totalBytes" to totalBytes,
            "progress" to progress,
            "bytesPerSecond" to bytesPerSecond
          )
        )
      }
      mapOf(
        "filePath" to result.filePath,
        "fileName" to result.fileName,
        "bytesDownloaded" to result.bytesDownloaded
      )
    }.runOnQueue(Queues.DEFAULT)

    AsyncFunction("installDownloadedApkAsync") { filePath: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable")
      val result = ApkUpdateManager.installApk(context.applicationContext, filePath)
      mapOf(
        "launched" to result.launched,
        "needsPermission" to result.needsPermission
      )
    }.runOnQueue(Queues.DEFAULT)

    OnDestroy {
      demandModel?.close()
      demandModel = null
    }
  }
}
