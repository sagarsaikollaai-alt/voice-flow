import java.util.Properties
plugins { id("com.android.application") }
val v = Regex("\"version\": \"(\\d+)\\.(\\d+)\\.(\\d+)\"").find(rootDir.resolve("../package.json").readText())!!.groupValues.drop(1).map { it.toInt() }
val engine = Regex("\"phoneEngine\": (\\d+)").find(rootDir.resolve("../package.json").readText())!!.groupValues[1]
val key = System.getenv("VF_KEYSTORE")
android {
    namespace = "app.voiceflow"; compileSdk = 36; ndkVersion = System.getenv("VF_NDK") ?: ndkVersion
    defaultConfig {
        applicationId = "app.voiceflow"; minSdk = 26; targetSdk = 36; versionName = v.joinToString("."); versionCode = v[0] * 10000 + v[1] * 100 + v[2]
        buildConfigField("int", "ENGINE", engine)
        externalNativeBuild { cmake { arguments += listOf("-DANDROID_STL=c++_shared", "-DCMAKE_BUILD_TYPE=Release"); cppFlags += "-O2" } }
    }
    // web: the download on GitHub, a voice keyboard. play: for the Play Store, with the floating button as well.
    flavorDimensions += "shop"
    productFlavors { create("web") { dimension = "shop"; buildConfigField("boolean", "FLOATING", "false") }; create("play") { dimension = "shop"; buildConfigField("boolean", "FLOATING", "true") } }
    signingConfigs { if (key != null) create("own") { storeFile = file(key); storePassword = System.getenv("VF_KEY_PASS"); keyAlias = "voiceflow"; keyPassword = System.getenv("VF_KEY_PASS") } }
    buildTypes {
        debug { ndk { abiFilters += "x86_64" } }
        release { isMinifyEnabled = false; ndk { abiFilters += "arm64-v8a" }; if (key != null) signingConfig = signingConfigs.getByName("own") }
    }
    externalNativeBuild { cmake { path = file("src/main/cpp/CMakeLists.txt") } }
    buildFeatures { buildConfig = true }
    // The text engine picks its fastest processor file from a real folder, so libraries are unpacked at install.
    packaging { jniLibs { useLegacyPackaging = true; pickFirsts += "**/libonnxruntime.so" } }
    sourceSets["main"].jniLibs.directories.add("../deps/jniLibs")
    androidResources { noCompress += "vocab" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
