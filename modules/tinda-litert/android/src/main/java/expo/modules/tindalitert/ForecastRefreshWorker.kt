package expo.modules.tindalitert

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

/**
 * Android WorkManager background worker that recomputes 7-day demand forecasts
 * asynchronously off the UI thread using LiteRT (for products with >= 14 days
 * of sales history) or weighted moving average fallback (for sparse/new items),
 * and writes results directly into the local `demand_forecasts` SQLite cache.
 */
class ForecastRefreshWorker(
  appContext: Context,
  workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

  companion object {
    const val PERIODIC_WORK_NAME = "tinda_periodic_demand_forecast"
    const val IMMEDIATE_WORK_NAME = "tinda_immediate_demand_forecast"
    const val MIN_HISTORY_DAYS_FOR_LITERT = 14
    const val SAFETY_BUFFER_RATIO = 0.20
    const val KEY_PRODUCTS_UPDATED = "products_updated"
    const val KEY_LITERT_USED = "litert_used"
    const val KEY_COMPLETED_AT = "completed_at"
  }

  private data class ProductRow(
    val id: String,
    val currentStock: Int,
    val lowStockThreshold: Int,
    val costPrice: Double
  )

  override suspend fun doWork(): Result {
    val dbFile = File(applicationContext.filesDir, "SQLite/tindaapp.db")
    if (!dbFile.exists()) {
      return Result.success(
        workDataOf(
          KEY_PRODUCTS_UPDATED to 0,
          KEY_LITERT_USED to 0,
          KEY_COMPLETED_AT to nowIsoUtc()
        )
      )
    }

    val model = runCatching { LiteRtDemandModel(applicationContext) }.getOrNull()
    var db: SQLiteDatabase? = null

    return try {
      db = SQLiteDatabase.openDatabase(
        dbFile.absolutePath,
        null,
        SQLiteDatabase.OPEN_READWRITE
      )
      db.rawQuery("PRAGMA busy_timeout = 5000", null).close()

      // Ensure v2 cache table exists before writing
      if (!tableExists(db, "demand_forecasts")) {
        return Result.success(workDataOf(KEY_PRODUCTS_UPDATED to 0))
      }

      val products = loadProducts(db)
      if (products.isEmpty()) {
        return Result.success(workDataOf(KEY_PRODUCTS_UPDATED to 0))
      }

      val todayUtc = utcStartOfDay(Date())
      val calendar30 = (0 until 30).map { idx ->
        val day = addDays(todayUtc, idx - 29)
        Pair(formatDateKey(day), dayOfWeekZeroSun(day))
      }
      val window30Start = calendar30.first().first
      val window14Start = calendar30[16].first
      val window7Start = calendar30[23].first
      val refDateKey = calendar30.last().first

      val dailySales = loadReconciledDailySales(db, window30Start, refDateKey)
      val earliestDates = loadEarliestSaleDates(db)
      val computedAt = nowIsoUtc()

      var updatedCount = 0
      var litertCount = 0

      db.beginTransaction()
      try {
        val upsertStmt = db.compileStatement(
          """
          INSERT INTO demand_forecasts (
            product_id, predicted_7d_demand, recommended_restock_qty,
            estimated_restock_cost, model_source, history_days,
            avg_daily_7d, avg_daily_14d, avg_daily_30d,
            peak_day_of_week, computed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(product_id) DO UPDATE SET
            predicted_7d_demand = excluded.predicted_7d_demand,
            recommended_restock_qty = excluded.recommended_restock_qty,
            estimated_restock_cost = excluded.estimated_restock_cost,
            model_source = excluded.model_source,
            history_days = excluded.history_days,
            avg_daily_7d = excluded.avg_daily_7d,
            avg_daily_14d = excluded.avg_daily_14d,
            avg_daily_30d = excluded.avg_daily_30d,
            peak_day_of_week = excluded.peak_day_of_week,
            computed_at = excluded.computed_at
          """.trimIndent()
        )

        for (product in products) {
          val byDate = dailySales[product.id] ?: emptyMap()
          val earliest = earliestDates[product.id]
          val historyDays = if (earliest != null) {
            diffDays(earliest, refDateKey) + 1
          } else {
            0
          }

          var total7 = 0
          var total14 = 0
          var total30 = 0
          val dowTotals = IntArray(7)
          val dowCounts = IntArray(7)

          for ((dateKey, dow) in calendar30) {
            val units = byDate[dateKey] ?: 0
            total30 += units
            if (dateKey >= window14Start) total14 += units
            if (dateKey >= window7Start) total7 += units
            if (earliest != null && dateKey >= earliest) {
              dowTotals[dow] += units
              dowCounts[dow] += 1
            }
          }

          val avg7 = if (historyDays > 0) round2(total7.toDouble() / min(7, historyDays)) else 0.0
          val avg14 = if (historyDays > 0) round2(total14.toDouble() / min(14, historyDays)) else 0.0
          val avg30 = if (historyDays > 0) round2(total30.toDouble() / min(30, historyDays)) else 0.0

          var peakDow: Int? = null
          var peakAvg = 0.0
          val dowMultipliers = FloatArray(7) { 1.0f }
          for (d in 0..6) {
            val avg = if (dowCounts[d] > 0) dowTotals[d].toDouble() / dowCounts[d] else 0.0
            if (avg > peakAvg) {
              peakAvg = avg
              peakDow = d
            }
            if (avg30 > 0.0 && dowCounts[d] > 0) {
              dowMultipliers[d] = min(2.2, max(0.4, avg / avg30)).toFloat()
            }
          }

          val daily14 = FloatArray(14) { idx ->
            (byDate[calendar30[16 + idx].first] ?: 0).toFloat()
          }

          val useLiteRt = historyDays >= MIN_HISTORY_DAYS_FOR_LITERT && model != null
          val predicted7d: Double
          val modelSource: String

          if (useLiteRt) {
            val features = FloatArray(LiteRtDemandModel.FEATURE_VECTOR_SIZE)
            for (i in 0 until 14) {
              features[i] = daily14[i]
            }
            val recentAvg = if (avg7 > 0.0) avg7 else avg14
            for (d in 0..6) {
              features[14 + d] = ((dowMultipliers[d] - 1.0f) * recentAvg.toFloat())
            }

            val litertResult = runCatching { model!!.predictNext7Days(features) }.getOrNull()
            if (litertResult != null) {
              predicted7d = round2(litertResult)
              modelSource = "LITERT"
              litertCount += 1
            } else {
              predicted7d = round2(computeWeightedMovingAverage7d(avg7, avg14, avg30, product.lowStockThreshold, historyDays))
              modelSource = "WMA_FALLBACK"
            }
          } else {
            predicted7d = round2(computeWeightedMovingAverage7d(avg7, avg14, avg30, product.lowStockThreshold, historyDays))
            modelSource = "WMA_FALLBACK"
          }

          val safetyTarget = max(
            ceil(predicted7d * (1.0 + SAFETY_BUFFER_RATIO)).toInt(),
            product.lowStockThreshold * 2
          )
          val recommendedQty = if (predicted7d > 0.0 || product.currentStock <= product.lowStockThreshold) {
            max(0, safetyTarget - product.currentStock)
          } else {
            0
          }
          val estimatedCost = round2(recommendedQty * product.costPrice)

          upsertStmt.clearBindings()
          upsertStmt.bindString(1, product.id)
          upsertStmt.bindDouble(2, predicted7d)
          upsertStmt.bindLong(3, recommendedQty.toLong())
          upsertStmt.bindDouble(4, estimatedCost)
          upsertStmt.bindString(5, modelSource)
          upsertStmt.bindLong(6, historyDays.toLong())
          upsertStmt.bindDouble(7, avg7)
          upsertStmt.bindDouble(8, avg14)
          upsertStmt.bindDouble(9, avg30)
          if (peakDow != null) {
            upsertStmt.bindLong(10, peakDow.toLong())
          } else {
            upsertStmt.bindNull(10)
          }
          upsertStmt.bindString(11, computedAt)
          upsertStmt.executeInsert()
          updatedCount += 1
        }

        upsertStmt.close()
        db.setTransactionSuccessful()
      } finally {
        db.endTransaction()
      }

      Result.success(
        workDataOf(
          KEY_PRODUCTS_UPDATED to updatedCount,
          KEY_LITERT_USED to litertCount,
          KEY_COMPLETED_AT to computedAt
        )
      )
    } catch (_: Exception) {
      Result.retry()
    } finally {
      runCatching { db?.close() }
      runCatching { model?.close() }
    }
  }

  private fun computeWeightedMovingAverage7d(
    avg7: Double,
    avg14: Double,
    avg30: Double,
    lowStockThreshold: Int,
    historyDays: Int
  ): Double {
    if (historyDays <= 0) {
      // Brand-new product with zero sales yet: gentle conservative floor
      return max(0.0, lowStockThreshold.toDouble() * 0.5)
    }
    val weightedDaily = (0.55 * avg7) + (0.30 * avg14) + (0.15 * avg30)
    return max(0.0, weightedDaily * 7.0)
  }

  private fun tableExists(db: SQLiteDatabase, name: String): Boolean {
    db.rawQuery(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
      arrayOf(name)
    ).use { cursor ->
      return cursor.moveToFirst()
    }
  }

  private fun loadProducts(db: SQLiteDatabase): List<ProductRow> {
    val rows = mutableListOf<ProductRow>()
    db.rawQuery(
      "SELECT id, current_stock, low_stock_threshold, cost_price FROM products",
      null
    ).use { cursor ->
      while (cursor.moveToNext()) {
        rows.add(
          ProductRow(
            id = cursor.getString(0),
            currentStock = cursor.getInt(1),
            lowStockThreshold = cursor.getInt(2),
            costPrice = cursor.getDouble(3)
          )
        )
      }
    }
    return rows
  }

  private fun loadReconciledDailySales(
    db: SQLiteDatabase,
    startDateKey: String,
    endDateKey: String
  ): Map<String, MutableMap<String, Int>> {
    val result = HashMap<String, MutableMap<String, Int>>()

    fun record(productId: String, dateKey: String, units: Int) {
      val map = result.getOrPut(productId) { HashMap() }
      val prev = map[dateKey] ?: 0
      map[dateKey] = max(prev, units)
    }

    db.rawQuery(
      """
      SELECT si.product_id, substr(s.created_at, 1, 10) AS sale_date, COALESCE(SUM(si.quantity), 0)
      FROM sale_items si
      INNER JOIN sales s ON s.id = si.sale_id
      WHERE substr(s.created_at, 1, 10) BETWEEN ? AND ?
      GROUP BY si.product_id, substr(s.created_at, 1, 10)
      """.trimIndent(),
      arrayOf(startDateKey, endDateKey)
    ).use { c ->
      while (c.moveToNext()) {
        record(c.getString(0), c.getString(1), c.getInt(2))
      }
    }

    db.rawQuery(
      """
      SELECT product_id, substr(created_at, 1, 10) AS sale_date, COALESCE(SUM(ABS(delta_quantity)), 0)
      FROM stock_movements
      WHERE reason = 'SALE' AND substr(created_at, 1, 10) BETWEEN ? AND ?
      GROUP BY product_id, substr(created_at, 1, 10)
      """.trimIndent(),
      arrayOf(startDateKey, endDateKey)
    ).use { c ->
      while (c.moveToNext()) {
        record(c.getString(0), c.getString(1), c.getInt(2))
      }
    }

    return result
  }

  private fun loadEarliestSaleDates(db: SQLiteDatabase): Map<String, String> {
    val result = HashMap<String, String>()
    db.rawQuery(
      """
      SELECT product_id, MIN(sale_date) FROM (
        SELECT si.product_id AS product_id, substr(s.created_at, 1, 10) AS sale_date
        FROM sale_items si
        INNER JOIN sales s ON s.id = si.sale_id
        UNION ALL
        SELECT product_id, substr(created_at, 1, 10) AS sale_date
        FROM stock_movements
        WHERE reason = 'SALE'
      )
      GROUP BY product_id
      """.trimIndent(),
      null
    ).use { c ->
      while (c.moveToNext()) {
        val date = c.getString(1)
        if (!date.isNullOrEmpty()) {
          result[c.getString(0)] = date
        }
      }
    }
    return result
  }

  private fun utcStartOfDay(date: Date): Calendar =
    Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
      time = date
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }

  private fun addDays(base: Calendar, deltaDays: Int): Calendar =
    (base.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, deltaDays) }

  private fun formatDateKey(cal: Calendar): String {
    val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    fmt.timeZone = TimeZone.getTimeZone("UTC")
    return fmt.format(cal.time)
  }

  private fun dayOfWeekZeroSun(cal: Calendar): Int =
    cal.get(Calendar.DAY_OF_WEEK) - 1 // Calendar.SUNDAY == 1 -> 0

  private fun diffDays(earlierKey: String, laterKey: String): Int {
    val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
      timeZone = TimeZone.getTimeZone("UTC")
    }
    val start = fmt.parse(earlierKey)?.time ?: return 0
    val end = fmt.parse(laterKey)?.time ?: return 0
    return max(0, ((end - start) / 86_400_000L).toInt())
  }

  private fun nowIsoUtc(): String {
    val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
    fmt.timeZone = TimeZone.getTimeZone("UTC")
    return fmt.format(Date())
  }

  private fun round2(v: Double): Double = round(v * 100.0) / 100.0
}
