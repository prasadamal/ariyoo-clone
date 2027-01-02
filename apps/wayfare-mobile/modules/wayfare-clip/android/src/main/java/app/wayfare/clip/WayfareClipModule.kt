package app.wayfare.clip

import android.media.MediaMetadataRetriever
import android.net.Uri
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

private class ClipException(message: String, cause: Throwable? = null) : CodedException(message, cause)

/**
 * Makes a video clip smaller: phones record a minute in Full HD with 130 MB and in 4K with 400, far more than it takes to
 * watch it again on a phone. The phone's own video chip does the work (Google's Media3 Transformer). The clip it reads is never
 * touched; what becomes of the smaller copy is decided in JavaScript (src/lib/clipShrink.ts).
 */
@OptIn(UnstableApi::class)
class WayfareClipModule : Module() {
  /** The copy that is being written. Only ever touched on the main thread, where Transformer wants to live. */
  private var running: Running? = null

  private class Running(val transformer: Transformer, val waiting: CancellableContinuation<Long>)

  override fun definition() = ModuleDefinition {
    Name("WayfareClip")

    AsyncFunction("look") { uri: String -> look(pathOf(uri)) }

    AsyncFunction("shrink") Coroutine { from: String, to: String, shortSide: Int, bitrate: Int ->
      withContext(Dispatchers.Main) { shrink(pathOf(from), pathOf(to), shortSide, bitrate) }
    }

    AsyncFunction("stop") Coroutine { ->
      withContext(Dispatchers.Main) { stop() }
    }

    OnDestroy {
      android.os.Handler(android.os.Looper.getMainLooper()).post { stop() }
    }
  }

  private fun pathOf(uri: String) = Uri.parse(uri).path ?: throw ClipException("Not a file: $uri")

  private fun look(path: String): Map<String, Any> {
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(path)
      val number = { key: Int -> retriever.extractMetadata(key)?.toLongOrNull() ?: 0L }
      val width = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
      val height = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
      val onItsSide = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION) % 180 != 0L
      return mapOf(
        "width" to if (onItsSide) height else width,
        "height" to if (onItsSide) width else height,
        "durationMs" to number(MediaMetadataRetriever.METADATA_KEY_DURATION),
        "bitrate" to number(MediaMetadataRetriever.METADATA_KEY_BITRATE)
      )
    } catch (e: RuntimeException) {
      throw ClipException("This clip can't be read", e)
    } finally {
      retriever.release()
    }
  }

  private suspend fun shrink(from: String, to: String, shortSide: Int, bitrate: Int): Long {
    if (running != null) throw ClipException("Another clip is being made smaller")
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val target = File(to)
    target.parentFile?.mkdirs()
    target.delete()

    return suspendCancellableCoroutine { waiting ->
      val encoder = DefaultEncoderFactory.Builder(context)
        .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(bitrate).build())
        .build()
      val transformer = Transformer.Builder(context)
        .setVideoMimeType(MimeTypes.VIDEO_H264)
        .setAudioMimeType(MimeTypes.AUDIO_AAC)
        .setEncoderFactory(encoder)
        .addListener(object : Transformer.Listener {
          override fun onCompleted(composition: Composition, exportResult: ExportResult) {
            running = null
            Log.i("WayfareClip", "${File(from).length()} bytes became ${target.length()}")
            if (waiting.isActive) waiting.resume(target.length())
          }

          override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
            running = null
            target.delete()
            Log.w("WayfareClip", exportException.errorCodeName)
            if (waiting.isActive) waiting.resumeWithException(ClipException(exportException.errorCodeName, exportException))
          }
        })
        .build()
      running = Running(transformer, waiting)

      try {
        val smaller = if (shortSide > 0) listOf(Presentation.createForShortSide(shortSide)) else emptyList()
        val clip = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(File(from))))
          .setEffects(Effects(emptyList(), smaller))
          .build()
        // Clips in HDR get ordinary colours: not every screen and browser shows HDR, and it takes more room.
        val composition = Composition.Builder(EditedMediaItemSequence.withAudioAndVideoFrom(listOf(clip)))
          .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
          .build()
        transformer.start(composition, target.path)
      } catch (e: RuntimeException) {
        running = null
        target.delete()
        if (waiting.isActive) waiting.resumeWithException(ClipException("This clip can't be made smaller", e))
      }
    }
  }

  private fun stop() {
    val current = running ?: return
    running = null
    current.transformer.cancel()
    if (current.waiting.isActive) current.waiting.resumeWithException(ClipException("Stopped"))
  }
}
