# Credential Manager finds its Google Play services provider by reflection (Google's documented rule).
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** {
  *;
}
