plugins { id("com.android.application") }

// Release signing key, kept outside Git: the same key must sign every update, or the phone refuses it.
val keystore: String? = System.getenv("CEA_KEYSTORE")

android {
  namespace = "com.cantin.esthetiqueauto"
  compileSdk = 36
  defaultConfig {
    applicationId = "com.cantin.esthetiqueauto"
    minSdk = 30
    targetSdk = 36
    // Minutes since 2025: every build has a higher number, so the phone installs it as an update.
    versionCode = (System.currentTimeMillis() / 60_000 - 29_000_000).toInt()
    versionName = "0.1.0"
  }
  signingConfigs {
    if (keystore != null) {
      create("release") {
        storeFile = file(keystore)
        storePassword = System.getenv("CEA_KEYSTORE_PASSWORD")
        keyAlias = "cea"
        keyPassword = System.getenv("CEA_KEYSTORE_PASSWORD")
      }
    }
  }
  buildTypes {
    release { signingConfig = signingConfigs.getByName(if (keystore != null) "release" else "debug") }
  }
  // The screens and the main code (npm run android:web) and the database migrations.
  sourceSets["main"].assets.srcDir("../../out/android")
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
}
