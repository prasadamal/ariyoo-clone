package app.wayfare.share

import android.content.ClipData
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Shares a picture and a line of text together (Android's ACTION_SEND with both EXTRA_STREAM and
 * EXTRA_TEXT), so WhatsApp, Messages, Gmail and others post the recap image with the journey's link
 * as its caption. expo-sharing can only send the file.
 *
 * The file must be in Wayfare's cache or files folder: it is handed over through expo-sharing's own
 * FileProvider ("<package>.SharingFileProvider", which covers those folders), with read access granted
 * only to the app the person picks. Returns false when there is no screen to show the chooser on.
 */
class WayfareShareModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WayfareShare")

    AsyncFunction("shareImageWithText") { fileUri: String, text: String, title: String ->
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      val path = Uri.parse(fileUri).path ?: return@AsyncFunction false
      val context = activity.applicationContext
      val uri = FileProvider.getUriForFile(context, context.applicationInfo.packageName + ".SharingFileProvider", File(path))
      val send = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        putExtra(Intent.EXTRA_TEXT, text)
        putExtra(Intent.EXTRA_TITLE, title)
        clipData = ClipData.newRawUri(title, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val chooser = Intent.createChooser(send, title).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      activity.startActivity(chooser)
      true
    }.runOnQueue(Queues.MAIN)
  }
}
