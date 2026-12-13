package expo.modules.tindalitert

import android.content.Context
import org.tensorflow.lite.Interpreter
import java.io.Closeable
import java.io.FileInputStream
import java.nio.MappedByteBuffer
import java.nio.channels.FileChannel
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import kotlin.math.max

/**
 * Thread-confined LiteRT (TensorFlow Lite) on-device inference wrapper.
 *
 * Loads `demand_forecaster.tflite` via zero-copy memory mapping from APK assets
 * and confines all Interpreter initialization, inference, and cleanup to a single
 * background thread so the POS UI thread never lags.
 */
class LiteRtDemandModel(
  private val appContext: Context,
  private val assetModelName: String = DEFAULT_MODEL_ASSET
) : Closeable {

  companion object {
    const val DEFAULT_MODEL_ASSET = "demand_forecaster.tflite"
    const val FEATURE_VECTOR_SIZE = 21
  }

  private val executor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "tinda-litert-inference").apply { isDaemon = true }
  }

  private var interpreter: Interpreter? = null
  @Volatile
  private var closed = false

  private fun loadMappedModelBuffer(): MappedByteBuffer {
    appContext.assets.openFd(assetModelName).use { afd ->
      FileInputStream(afd.fileDescriptor).use { inputStream ->
        return inputStream.channel.map(
          FileChannel.MapMode.READ_ONLY,
          afd.startOffset,
          afd.declaredLength
        )
      }
    }
  }

  private fun ensureInitializedOnWorkerThread() {
    if (closed) {
      throw IllegalStateException("LiteRtDemandModel has already been closed")
    }
    if (interpreter != null) {
      return
    }
    val modelBuffer = loadMappedModelBuffer()
    val options = Interpreter.Options().apply {
      setNumThreads(2)
    }
    interpreter = Interpreter(modelBuffer, options)
  }

  fun isReady(): Boolean {
    if (closed) return false
    return try {
      executor.submit(Callable {
        ensureInitializedOnWorkerThread()
        true
      }).get()
    } catch (_: Exception) {
      false
    }
  }

  /**
   * Runs synchronous LiteRT inference on the dedicated worker thread and returns
   * the predicted 7-day total unit demand (>= 0.0).
   */
  fun predictNext7Days(features: FloatArray): Double {
    require(features.size == FEATURE_VECTOR_SIZE) {
      "Expected $FEATURE_VECTOR_SIZE features, received ${features.size}"
    }

    return executor.submit(Callable {
      ensureInitializedOnWorkerThread()
      val engine = interpreter!!
      val input = arrayOf(features)
      val output = Array(1) { FloatArray(1) }
      engine.run(input, output)
      val predicted = output[0][0]
      if (predicted.isFinite()) max(0.0, predicted.toDouble()) else 0.0
    }).get()
  }

  /**
   * Batch inference helper that processes multiple products sequentially on the
   * single LiteRT background thread in a single bridge round-trip.
   */
  fun predictBatch(items: Map<String, FloatArray>): Map<String, Double> {
    if (items.isEmpty()) return emptyMap()
    return executor.submit(Callable {
      ensureInitializedOnWorkerThread()
      val engine = interpreter!!
      val output = Array(1) { FloatArray(1) }

      val results = LinkedHashMap<String, Double>(items.size)
      for ((productId, features) in items) {
        if (features.size != FEATURE_VECTOR_SIZE) continue
        output[0][0] = 0f
        engine.run(arrayOf(features), output)
        val predicted = output[0][0]
        results[productId] = if (predicted.isFinite()) {
          max(0.0, predicted.toDouble())
        } else {
          0.0
        }
      }
      results
    }).get()
  }

  override fun close() {
    if (closed) return
    closed = true
    try {
      executor.submit {
        runCatching { interpreter?.close() }
        interpreter = null
      }.get()
    } catch (_: Exception) {
      // Ignore cleanup exceptions during shutdown
    } finally {
      executor.shutdown()
    }
  }
}
