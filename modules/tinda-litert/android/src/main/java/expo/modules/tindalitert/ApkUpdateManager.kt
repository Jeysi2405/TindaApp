package expo.modules.tindalitert

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.max

/**
 * Streams release APK downloads directly to internal app cache and triggers
 * the Android system package installer via FileProvider.
 */
object ApkUpdateManager {
  private const val UPDATES_SUBDIR = "updates"
  private const val CONNECT_TIMEOUT_MS = 10_000
  private const val READ_TIMEOUT_MS = 30_000
  private const val BUFFER_SIZE = 65_536
  private const val MAX_REDIRECTS = 6
  private const val PROGRESS_THROTTLE_MS = 65L

  data class DownloadResult(
    val filePath: String,
    val fileName: String,
    val bytesDownloaded: Long
  )

  data class InstallResult(
    val launched: Boolean,
    val needsPermission: Boolean
  )

  fun downloadApk(
    context: Context,
    urlString: String,
    requestedFileName: String,
    onProgress: (bytesDownloaded: Long, totalBytes: Long, progress: Double, bytesPerSecond: Long) -> Unit
  ): DownloadResult {
    require(urlString.startsWith("https://") || urlString.startsWith("http://")) {
      "Invalid update download URL."
    }

    val safeName = sanitizeApkFileName(requestedFileName)
    val updatesDir = File(context.cacheDir, UPDATES_SUBDIR).apply { mkdirs() }
    // Remove stale APKs from previous update attempts
    updatesDir.listFiles()?.forEach { existing ->
      if (existing.isFile) {
        runCatching { existing.delete() }
      }
    }

    val partFile = File(updatesDir, "$safeName.part")
    val finalFile = File(updatesDir, safeName)

    val connection = openConnectionFollowingRedirects(urlString)
    try {
      val status = connection.responseCode
      if (status !in 200..299) {
        throw IllegalStateException("Download failed (HTTP $status).")
      }

      val totalBytes = connection.contentLengthLong
      val startTimeMs = System.currentTimeMillis()
      var lastEmitMs = 0L
      var downloaded = 0L

      BufferedInputStream(connection.inputStream, BUFFER_SIZE).use { input ->
        FileOutputStream(partFile).use { output ->
          val buffer = ByteArray(BUFFER_SIZE)
          while (true) {
            val read = input.read(buffer)
            if (read == -1) break
            output.write(buffer, 0, read)
            downloaded += read

            val now = System.currentTimeMillis()
            if (now - lastEmitMs >= PROGRESS_THROTTLE_MS) {
              lastEmitMs = now
              val elapsedMs = max(1L, now - startTimeMs)
              val speed = (downloaded * 1000L) / elapsedMs
              val progress = if (totalBytes > 0L) {
                (downloaded.toDouble() / totalBytes.toDouble()).coerceIn(0.0, 1.0)
              } else {
                -1.0
              }
              onProgress(downloaded, totalBytes, progress, speed)
            }
          }
          output.flush()
        }
      }

      val totalElapsedMs = max(1L, System.currentTimeMillis() - startTimeMs)
      val finalSpeed = (downloaded * 1000L) / totalElapsedMs
      onProgress(downloaded, if (totalBytes > 0L) totalBytes else downloaded, 1.0, finalSpeed)

      if (finalFile.exists()) {
        finalFile.delete()
      }
      if (!partFile.renameTo(finalFile)) {
        partFile.copyTo(finalFile, overwrite = true)
        partFile.delete()
      }

      return DownloadResult(
        filePath = finalFile.absolutePath,
        fileName = safeName,
        bytesDownloaded = downloaded
      )
    } catch (e: Exception) {
      runCatching { partFile.delete() }
      throw e
    } finally {
      connection.disconnect()
    }
  }

  fun installApk(context: Context, filePath: String): InstallResult {
    val updatesDir = File(context.cacheDir, UPDATES_SUBDIR).canonicalFile
    val apkFile = File(filePath).canonicalFile
    require(apkFile.exists() && apkFile.isFile) {
      "Downloaded APK file not found."
    }
    require(apkFile.parentFile == updatesDir) {
      "Invalid APK path."
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
      !context.packageManager.canRequestPackageInstalls()
    ) {
      val permIntent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${context.packageName}")
      ).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(permIntent)
      return InstallResult(launched = false, needsPermission = true)
    }

    val contentUri = FileProvider.getUriForFile(
      context,
      "${context.packageName}.fileprovider",
      apkFile
    )

    val installIntent = Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(contentUri, "application/vnd.android.package-archive")
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(installIntent)
    return InstallResult(launched = true, needsPermission = false)
  }

  private fun openConnectionFollowingRedirects(initialUrl: String): HttpURLConnection {
    var currentUrl = initialUrl
    for (hop in 0 until MAX_REDIRECTS) {
      val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        connectTimeout = CONNECT_TIMEOUT_MS
        readTimeout = READ_TIMEOUT_MS
        requestMethod = "GET"
        setRequestProperty("User-Agent", "TindaApp")
      }
      val code = conn.responseCode
      if (code in listOf(
          HttpURLConnection.HTTP_MOVED_PERM,
          HttpURLConnection.HTTP_MOVED_TEMP,
          HttpURLConnection.HTTP_SEE_OTHER,
          307,
          308
        )
      ) {
        val location = conn.getHeaderField("Location")
        conn.disconnect()
        if (location.isNullOrBlank()) {
          throw IllegalStateException("Redirect location missing while downloading update.")
        }
        currentUrl = URL(URL(currentUrl), location).toString()
        continue
      }
      return conn
    }
    throw IllegalStateException("Too many redirects while downloading update.")
  }

  private fun sanitizeApkFileName(requested: String): String {
    val cleaned = requested
      .replace(Regex("[\\\\/:*?\"<>|]"), "_")
      .trim()
      .trimStart('.')
      .ifEmpty { "Tinda App Update.apk" }
    return if (cleaned.endsWith(".apk", ignoreCase = true)) {
      cleaned
    } else {
      "$cleaned.apk"
    }
  }
}
