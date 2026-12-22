package app.wayfare.googlecredential

import androidx.credentials.Credential
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * "Continue with Google" without a browser. Android's Credential Manager shows the Google accounts
 * already on the phone ("Continue as …"); the chosen account's Google ID token goes to Supabase
 * (signInWithIdToken), which checks it.
 *
 * Never throws to JavaScript: the answer is one of
 *   { status: "signed-in", idToken, rawNonce }   Google answered; hand both to Supabase
 *   { status: "cancelled", message }             the sheet closed (by the person, or Google refused)
 *   { status: "failed", code, message }          anything else; the app opens Google in a browser
 *
 * The nonce: Google puts SHA-256(rawNonce) in the token; Supabase is given rawNonce and checks they
 * match, so a token can't be replayed from elsewhere.
 */
class GoogleCredentialModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WayfareGoogleCredential")

    AsyncFunction("signIn") Coroutine { webClientId: String ->
      val activity = appContext.currentActivity
        ?: return@Coroutine failed("no-activity", "Wayfare isn't in the foreground")
      val manager = CredentialManager.create(activity)
      val rawNonce = randomNonce()
      val hashedNonce = sha256Hex(rawNonce)

      // Google's "Sign in with Google" sheet, made for a sign-in button: the Google accounts already
      // on the phone ("Continue as …"), and "Add another account" for anyone whose account isn't.
      val option = GetSignInWithGoogleOption.Builder(webClientId).setNonce(hashedNonce).build()
      val request = GetCredentialRequest.Builder().addCredentialOption(option).build()

      // The sheet is UI: ask for it from the main thread (the call suspends; nothing blocks).
      val credential: Credential = try {
        withContext(Dispatchers.Main) { manager.getCredential(activity, request).credential }
      } catch (e: GetCredentialCancellationException) {
        // Google also reports some setup problems this way ("[16] Account reauth failed" when this
        // copy's signing key isn't registered with Google): pass the reason on so the app can tell.
        return@Coroutine mapOf("status" to "cancelled", "message" to (e.errorMessage?.toString() ?: "").take(300))
      } catch (e: GetCredentialException) {
        // For example no Google Play services, or this app's signing key isn't registered with
        // Google ("developer console is not set up correctly").
        return@Coroutine failed(e.type, e.errorMessage?.toString() ?: e.javaClass.simpleName)
      } catch (e: CancellationException) {
        throw e // the call itself was cancelled (app closing): let the coroutine end
      } catch (e: Exception) {
        return@Coroutine failed(e.javaClass.simpleName, e.message ?: "")
      }

      if (credential !is CustomCredential || credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
        return@Coroutine failed("unexpected-credential", credential.type)
      }
      try {
        val google = GoogleIdTokenCredential.createFrom(credential.data)
        mapOf("status" to "signed-in", "idToken" to google.idToken, "rawNonce" to rawNonce)
      } catch (e: GoogleIdTokenParsingException) {
        failed("bad-token", e.message ?: "Google's answer could not be read")
      }
    }
  }

  private fun failed(code: String, message: String) =
    mapOf("status" to "failed", "code" to code, "message" to message.take(300))

  private fun randomNonce(): String {
    val bytes = ByteArray(32)
    SecureRandom().nextBytes(bytes)
    return bytes.joinToString("") { "%02x".format(it) }
  }

  private fun sha256Hex(value: String): String =
    MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }
}
