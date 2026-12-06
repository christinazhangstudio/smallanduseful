plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val mobileVersionCode = providers.gradleProperty("fanYiXiaVersionCode").orElse("1").get()
    .toIntOrNull()?.takeIf { it in 1..2_100_000_000 }
    ?: error("fanYiXiaVersionCode must be an integer between 1 and 2100000000")
val mobileVersionName = providers.gradleProperty("fanYiXiaVersionName").orElse("1.0").get()
    .also {
        require(it.isNotBlank() && it.length <= 64) {
            "fanYiXiaVersionName must be nonblank and at most 64 characters"
        }
    }

android {
    namespace = "dev.lystic.fanyixia"
    compileSdk = 35
    buildToolsVersion = "35.0.0"
    ndkVersion = "27.2.12479018"

    defaultConfig {
        applicationId = "dev.lystic.fanyixia"
        minSdk = 26
        targetSdk = 35
        versionCode = mobileVersionCode
        versionName = mobileVersionName
        ndk { abiFilters += listOf("armeabi-v7a", "arm64-v8a", "x86_64") }
        externalNativeBuild {
            cmake {
                // Optimize both C and C++ speech compute kernels in development APKs too.
                cFlags += listOf("-O3")
                cppFlags += listOf("-std=c++17", "-O3")
                arguments += listOf("-DANDROID_STL=c++_shared", "-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON")
            }
        }
    }
    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildTypes {
        release { isMinifyEnabled = false }
    }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")
    implementation("com.google.mlkit:translate:17.0.3")
}
