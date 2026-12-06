import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Eigen instellingen (niet in git): local.properties in de hoofdmap van de repo.
//   kaert.server=https://kaarten.example.com   -> standaardadres van je server in de app
// Ondertekenen voor release (niet in git): keystore.properties, zie README.
val lokaal = Properties().apply {
    rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}
val sleutels = Properties().apply {
    rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}

android {
    namespace = "io.github.klaasvdb.kaert"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.klaasvdb.kaert"
        minSdk = 30          // Wear OS 3 en nieuwer
        targetSdk = 34
        versionCode = 4
        versionName = "0.3.1"
        buildConfigField("String", "STANDAARD_SERVER", "\"${lokaal.getProperty("kaert.server", "")}\"")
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
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

// Op Windows: bouwen buiten OneDrive/lange paden (in %LOCALAPPDATA%\KaertBuild).
System.getenv("LOCALAPPDATA")?.let { local -> layout.buildDirectory.set(file("$local/KaertBuild/wear")) }

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.wear.compose:compose-material:1.4.0")
    implementation("androidx.wear.compose:compose-foundation:1.4.0")
    implementation("androidx.wear.compose:compose-navigation:1.4.0")
    implementation("androidx.wear:wear-input:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    // Tegel (Tiles) naast de wijzerplaat
    implementation("androidx.wear.tiles:tiles:1.4.1")
    implementation("androidx.wear.protolayout:protolayout:1.2.1")
    implementation("androidx.wear.protolayout:protolayout-material:1.2.1")
    implementation("androidx.concurrent:concurrent-futures:1.2.0")
    // Barcodes tekenen (Apache-2.0)
    implementation("com.google.zxing:core:3.5.3")
}
