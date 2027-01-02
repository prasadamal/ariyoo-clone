package app.wayfare.clip

import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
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
import androidx.media3.transformer.ProgressHolder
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

/** How often it is looked at whether the copy still grows, and after how many looks without any change it is given up. */
private const val LOOK_EVERY_MS = 5_000L
private const val STILL_LOOKS = 9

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
      Handler(Looper.getMainLooper()).post { stop() }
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
      val mine = Running(transformer, waiting)
      running = mine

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
        giveUpWhenStuck(mine, target)
      } catch (e: RuntimeException) {
        running = null
        target.delete()
        if (waiting.isActive) waiting.resumeWithException(ClipException("This clip can't be made smaller", e))
      }
    }
  }

  /**
   * The video part of some phones takes a clip and never gives anything back, and Transformer then waits for ever. Looks are
   * counted, not seconds: a phone that stops Wayfare in the background for an hour has not been stuck for an hour.
   */
  private fun giveUpWhenStuck(mine: Running, target: File) {
    val main = Handler(Looper.getMainLooper())
    val holder = ProgressHolder()
    var before = ""
    var still = 0
    val look = object : Runnable {
      override fun run() {
        if (running !== mine) return
        val percent = if (mine.transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) holder.progress else 0
        val now = "$percent% and ${target.length()} bytes"
        still = if (now == before) still + 1 else 0
        before = now
        if (still < STILL_LOOKS) {
          main.postDelayed(this, LOOK_EVERY_MS)
          return
        }
        Log.w("WayfareClip", "Given up: nothing more came after $now")
        stop("The phone's video part is stuck")
        target.delete()
      }
    }
    main.postDelayed(look, LOOK_EVERY_MS)
  }

  private fun stop(why: String = "Stopped") {
    val current = running ?: return
    running = null
    current.transformer.cancel()
    if (current.waiting.isActive) current.waiting.resumeWithException(ClipException(why))
  }
}
