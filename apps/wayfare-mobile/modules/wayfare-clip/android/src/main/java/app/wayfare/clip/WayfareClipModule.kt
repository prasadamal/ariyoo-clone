package app.wayfare.clip

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.HandlerThread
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
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import kotlin.coroutines.resumeWithException

/** How often it is looked at whether the copy still grows, and after how many looks without any change it is given up. */
private const val LOOK_EVERY_MS = 5_000L
private const val STILL_LOOKS = 9

/** How long stop() waits until nothing is written any more. */
private const val STOP_WAIT_MS = 2_000L

/** The code is written out: R8 renames classes, and Expo would make the code from the name. */
private class ClipException(message: String, cause: Throwable? = null, code: String = "ERR_CLIP") : CodedException(code, message, cause)

/**
 * Makes a video clip smaller: phones record a minute in Full HD with 130 MB and in 4K with 400, far more than it takes to
 * watch it again on a phone. The phone's own video chip does the work (Google's Media3 Transformer). The clip it reads is never
 * touched; what becomes of the smaller copy is decided in JavaScript (src/lib/clipShrink.ts).
 */
@OptIn(UnstableApi::class)
class WayfareClipModule : Module() {
  private val main = Handler(Looper.getMainLooper())

  /** The copy that is being written. Only ever touched on the main thread. */
  private var running: Running? = null

  /**
   * Transformer gets a thread of its own. It lets whoever asks it something wait for its inner thread, and that one could hang with
   * the phone's video part: on the main thread the whole app would stand still. Whatever goes wrong on this thread ends the copy, never
   * the app: a clip that stays large is no reason to close Wayfare.
   */
  private class Running(val target: File, val waiting: CancellableContinuation<Long>) {
    val thread = HandlerThread("WayfareClip")
    val work: Handler by lazy { Handler(thread.looper) }

    /** Only touched on its thread. */
    var transformer: Transformer? = null

    /** How far it says it is. */
    @Volatile var percent = 0

    /** Nothing is written any more. */
    val over = CompletableDeferred<Unit>()
  }

  override fun definition() = ModuleDefinition {
    Name("WayfareClip")

    AsyncFunction("look") { uri: String -> look(pathOf(uri)) }

    AsyncFunction("shrink") Coroutine { from: String, to: String, shortSide: Int, bitrate: Int ->
      withContext(Dispatchers.Main) { shrink(pathOf(from), pathOf(to), shortSide, bitrate) }
    }

    AsyncFunction("stop") Coroutine { ->
      val stopped = withContext(Dispatchers.Main) { stop(ClipException("Stopped")) }
      withTimeoutOrNull(STOP_WAIT_MS) { stopped?.over?.await() }
      Unit
    }

    OnDestroy {
      main.post { stop(ClipException("Stopped")) }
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
      val mine = Running(target, waiting)
      running = mine
      val broke = { e: Throwable ->
        Log.e("WayfareClip", "This clip can't be made smaller", e)
        end(mine, Result.failure(ClipException("This clip can't be made smaller", e)))
      }
      // For what happens later, in Transformer's own messages to this thread.
      mine.thread.setUncaughtExceptionHandler { _, e -> broke(e) }
      mine.thread.start()
      mine.work.post {
        try {
          begin(mine, context, from, shortSide, bitrate)
        } catch (e: Throwable) {
          broke(e)
        }
      }
      giveUpWhenStuck(mine)
    }
  }

  /** On the copy's own thread. */
  private fun begin(mine: Running, context: Context, from: String, shortSide: Int, bitrate: Int) {
    val encoder = DefaultEncoderFactory.Builder(context)
      .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(bitrate).build())
      .build()
    val transformer = Transformer.Builder(context)
      .setLooper(mine.thread.looper)
      .setVideoMimeType(MimeTypes.VIDEO_H264)
      .setAudioMimeType(MimeTypes.AUDIO_AAC)
      .setEncoderFactory(encoder)
      .addListener(object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          Log.i("WayfareClip", "${File(from).length()} bytes became ${mine.target.length()}")
          end(mine, Result.success(mine.target.length()))
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
          Log.w("WayfareClip", exportException.errorCodeName)
          end(mine, Result.failure(ClipException(exportException.errorCodeName, exportException)))
        }
      })
      .build()
    mine.transformer = transformer

    val smaller = if (shortSide > 0) listOf(Presentation.createForShortSide(shortSide)) else emptyList()
    val clip = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(File(from))))
      .setEffects(Effects(emptyList(), smaller))
      .build()
    // Clips in HDR get ordinary colours: not every screen and browser shows HDR, and it takes more room.
    val composition = Composition.Builder(EditedMediaItemSequence.withAudioAndVideoFrom(listOf(clip)))
      .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
      .build()
    transformer.start(composition, mine.target.path)

    val holder = ProgressHolder()
    val ask = object : Runnable {
      override fun run() {
        if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) mine.percent = holder.progress
        mine.work.postDelayed(this, LOOK_EVERY_MS)
      }
    }
    mine.work.postDelayed(ask, LOOK_EVERY_MS)
  }

  /** What became of it. Nothing happens if it was stopped or given up meanwhile. */
  private fun end(mine: Running, answer: Result<Long>) {
    main.post {
      if (running !== mine) return@post
      running = null
      if (answer.isFailure) mine.target.delete()
      mine.over.complete(Unit)
      mine.thread.quitSafely()
      if (mine.waiting.isActive) mine.waiting.resumeWith(answer)
    }
  }

  /**
   * The video part of some phones takes a clip and never gives anything back, and Transformer then waits for ever. Looks are
   * counted, not seconds: a phone that stops Wayfare in the background for an hour has not been stuck for an hour. Transformer
   * itself isn't asked from here (see Running).
   */
  private fun giveUpWhenStuck(mine: Running) {
    var before = ""
    var still = 0
    val look = object : Runnable {
      override fun run() {
        if (running !== mine) return
        val now = "${mine.percent}% and ${mine.target.length()} bytes"
        still = if (now == before) still + 1 else 0
        before = now
        if (still < STILL_LOOKS) {
          main.postDelayed(this, LOOK_EVERY_MS)
          return
        }
        Log.w("WayfareClip", "Given up: nothing more came after $now")
        stop(ClipException("The phone's video part is stuck", code = "ERR_CLIP_STUCK"))
      }
    }
    main.postDelayed(look, LOOK_EVERY_MS)
  }

  /** Answers at once. The rest happens on the copy's own thread; if that hangs, the thread is left behind until Wayfare is closed. */
  private fun stop(why: ClipException): Running? {
    val current = running ?: return null
    running = null
    current.work.post {
      try {
        current.transformer?.cancel()
      } catch (e: Throwable) {
        Log.w("WayfareClip", "Could not be stopped", e)
      }
      current.target.delete()
      current.over.complete(Unit)
    }
    current.thread.quitSafely()
    current.target.delete()
    if (current.waiting.isActive) current.waiting.resumeWithException(why)
    return current
  }
}
