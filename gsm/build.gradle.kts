import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Ondertekenen voor release (niet in git): keystore.properties, zie README. Zonder: debug-sleutel.
val sleutels = Properties().apply {
    rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}

android {
    namespace = "io.github.klaasvdb.kaert.gsm"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.klaasvdb.kaert"   // zelfde naam als de horloge-app
        minSdk = 26          // Android 8 en nieuwer
        targetSdk = 34
        versionCode = 300    // gsm: 200 en hoger, horloge: onder 200
        versionName = "0.3.0"
    }

    signingConfigs {
        if (!sleutels.isEmpty) create("release") {
            storeFile = rootProject.file(sleutels.getProperty("storeFile"))
            storePassword = sleutels.getProperty("storePassword")
            keyAlias = sleutels.getProperty("keyAlias")
            keyPassword = sleutels.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName(if (sleutels.isEmpty) "debug" else "release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    // De web-app zelf (map web/) gaat ongewijzigd mee in de app, in lokale modus (web/config.js).
    sourceSets["main"].assets.srcDir("../web")
    androidResources {
        ignoreAssetsPattern = "!sw.js:!manifest.webmanifest:!.*"
    }
}

// Op Windows: bouwen buiten OneDrive/lange paden (in %LOCALAPPDATA%\KaertBuild).
System.getenv("LOCALAPPDATA")?.let { local -> layout.buildDirectory.set(file("$local/KaertBuild/gsm")) }

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
