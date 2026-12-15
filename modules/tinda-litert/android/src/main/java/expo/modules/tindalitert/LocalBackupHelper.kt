package expo.modules.tindalitert

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Exports local TindaPOS backups (WAL-checkpointed SQLite `.db` snapshots and
 * UTF-8 `.csv` reports) directly to Android's public `Downloads/TindaPOS/`
 * folder using Scoped Storage (`MediaStore.Downloads`) on Android 10+.
 *
 * 100% offline — never transmits data off the device.
 */
object LocalBackupHelper {
  private const val DOWNLOAD_SUBFOLDER = "TindaPOS"

  data class ExportResult(
    val fileName: String,
    val locationLabel: String,
    val bytesWritten: Long,
    val exportedAt: String
  )

  fun exportSqliteDatabaseToDownloads(context: Context): ExportResult {
    val dbFile = File(context.filesDir, "SQLite/tindaapp.db")
    require(dbFile.exists()) { "Local SQLite database not found yet." }

    // Flush all WAL journal pages into the main .db file for a clean standalone copy
    var db: SQLiteDatabase? = null
    try {
      db = SQLiteDatabase.openDatabase(
        dbFile.absolutePath,
        null,
        SQLiteDatabase.OPEN_READWRITE
      )
      db.rawQuery("PRAGMA wal_checkpoint(TRUNCATE)", null).use { cursor ->
        cursor.moveToFirst()
      }
    } finally {
      runCatching { db?.close() }
    }

    val stamp = fileTimestamp()
    val fileName = "tindapos_backup_$stamp.db"
    val bytes = writeStreamToDownloads(
      context = context,
      fileName = fileName,
      mimeType = "application/vnd.sqlite3"
    ) { output ->
      FileInputStream(dbFile).use { input ->
        input.copyTo(output)
      }
    }

    return ExportResult(
      fileName = fileName,
      locationLabel = "Downloads/$DOWNLOAD_SUBFOLDER/$fileName",
      bytesWritten = bytes,
      exportedAt = nowIsoUtc()
    )
  }

  fun exportCsvToDownloads(
    context: Context,
    requestedFileName: String,
    csvContent: String
  ): ExportResult {
    // Sanitize filename to prevent path separators or traversal characters
    val cleanBase = requestedFileName
      .replace(Regex("[^A-Za-z0-9._-]"), "_")
      .trimStart('.')
      .ifEmpty { "tindapos_export_${fileTimestamp()}.csv" }
    val finalName = if (cleanBase.endsWith(".csv", ignoreCase = true)) {
      cleanBase
    } else {
      "$cleanBase.csv"
    }

    val utf8Bytes = csvContent.toByteArray(Charsets.UTF_8)
    val bytes = writeStreamToDownloads(
      context = context,
      fileName = finalName,
      mimeType = "text/csv"
    ) { output ->
      output.write(utf8Bytes)
      utf8Bytes.size.toLong()
    }

    return ExportResult(
      fileName = finalName,
      locationLabel = "Downloads/$DOWNLOAD_SUBFOLDER/$finalName",
      bytesWritten = bytes,
      exportedAt = nowIsoUtc()
    )
  }

  private fun writeStreamToDownloads(
    context: Context,
    fileName: String,
    mimeType: String,
    writer: (java.io.OutputStream) -> Long
  ): Long {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val resolver = context.contentResolver
      val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, fileName)
        put(MediaStore.Downloads.MIME_TYPE, mimeType)
        put(
          MediaStore.Downloads.RELATIVE_PATH,
          "${Environment.DIRECTORY_DOWNLOADS}/$DOWNLOAD_SUBFOLDER"
        )
        put(MediaStore.Downloads.IS_PENDING, 1)
      }

      val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
        ?: throw IllegalStateException("Failed to create file in Android Downloads.")

      var bytesWritten = 0L
      try {
        resolver.openOutputStream(uri)?.use { out ->
          bytesWritten = writer(out)
          out.flush()
        } ?: throw IllegalStateException("Unable to open Downloads output stream.")

        val doneValues = ContentValues().apply {
          put(MediaStore.Downloads.IS_PENDING, 0)
        }
        resolver.update(uri, doneValues, null, null)
      } catch (e: Exception) {
        runCatching { resolver.delete(uri, null, null) }
        throw e
      }
      return bytesWritten
    }

    // Legacy fallback for Android 7–9 (API 24–28)
    @Suppress("DEPRECATION")
    val downloadsDir = Environment.getExternalStoragePublicDirectory(
      Environment.DIRECTORY_DOWNLOADS
    )
    val targetDir = File(downloadsDir, DOWNLOAD_SUBFOLDER).apply { mkdirs() }
    val targetFile = File(targetDir, fileName)
    return FileOutputStream(targetFile).use { out ->
      val written = writer(out)
      out.flush()
      written
    }
  }

  private fun fileTimestamp(): String {
    val fmt = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US)
    return fmt.format(Date())
  }

  private fun nowIsoUtc(): String {
    val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
    fmt.timeZone = TimeZone.getTimeZone("UTC")
    return fmt.format(Date())
  }
}
