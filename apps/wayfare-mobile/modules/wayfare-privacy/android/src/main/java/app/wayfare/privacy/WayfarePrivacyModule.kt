package app.wayfare.privacy

import android.os.Build
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * With Wayfare lock on, the app switcher must not show a picture of the open journal. Android takes
 * that picture as the app leaves, often before the app's own cover has been drawn, so on Android 13+
 * the picture is switched off at the source (setRecentsScreenshotEnabled): the switcher shows a plain
 * card instead. Screenshots the person takes themselves still work. Returns false where the phone
 * is older than Android 13 (the in-app cover is all there is) or there is no screen yet.
 */
class WayfarePrivacyModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WayfarePrivacy")

    AsyncFunction("setRecentsPreviewHidden") { hidden: Boolean ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return@AsyncFunction false
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      activity.setRecentsScreenshotEnabled(!hidden)
      true
    }.runOnQueue(Queues.MAIN)
  }
}
