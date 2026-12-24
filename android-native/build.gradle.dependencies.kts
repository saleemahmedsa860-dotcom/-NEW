// Add these dependencies inside android/app/build.gradle.kts (or Groovy equivalent):
dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}

// Required SDK versions for Android 13–16 compliance:
// compileSdk = 36
// targetSdk = 36
// minSdk = 24
