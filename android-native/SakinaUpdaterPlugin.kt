package com.alsakina.islamic

import android.content.Context
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream

/**
 * Free, zero-server Over-The-Air (OTA) web bundle updater for Capacitor Android.
 * Downloads zipped dist/ bundles over HTTPS from GitHub Releases (or any static host),
 * validates integrity against Zip-Slip attacks, applies them via Bridge.setServerBasePath(),
 * and supports automatic crash-safe rollback to the APK's bundled assets.
 */
@CapacitorPlugin(name = "SakinaUpdater")
class SakinaUpdaterPlugin : Plugin() {
    companion object {
        const val PREFS_NAME = "sakina_ota_v1"
        const val KEY_ACTIVE_PATH = "ota_active_path"
        const val KEY_VERSION = "ota_version"
        const val KEY_BUILD_NUMBER = "ota_build_number"
        const val KEY_BOOT_CONFIRMED = "ota_boot_confirmed"
        const val KEY_BOOT_ATTEMPTS = "ota_boot_attempts"
        const val DEFAULT_MANIFEST_URL =
            "https://github.com/saleemahmedsa860-dotcom/-NEW/releases/latest/download/version.json"
        private const val MAX_BOOT_ATTEMPTS = 2
        private const val MIN_BUNDLE_BYTES = 10_000L

        fun getActiveOtaDirectory(context: Context): File? {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val path = prefs.getString(KEY_ACTIVE_PATH, null) ?: return null
            val dir = File(path)
            val indexFile = File(dir, "index.html")
            if (!dir.exists() || !indexFile.exists() || indexFile.length() == 0L) {
                clearOtaState(context)
                return null
            }

            val confirmed = prefs.getBoolean(KEY_BOOT_CONFIRMED, false)
            val attempts = prefs.getInt(KEY_BOOT_ATTEMPTS, 0)
            if (!confirmed && attempts >= MAX_BOOT_ATTEMPTS) {
                // Automatic rollback to APK built-in assets if an OTA bundle failed to boot twice
                clearOtaState(context)
                return null
            }

            if (!confirmed) {
                prefs.edit().putInt(KEY_BOOT_ATTEMPTS, attempts + 1).apply()
            }
            return dir
        }

        fun clearOtaState(context: Context) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val oldPath = prefs.getString(KEY_ACTIVE_PATH, null)
            prefs.edit()
                .remove(KEY_ACTIVE_PATH)
                .remove(KEY_VERSION)
                .remove(KEY_BUILD_NUMBER)
                .remove(KEY_BOOT_CONFIRMED)
                .remove(KEY_BOOT_ATTEMPTS)
                .apply()
            if (!oldPath.isNullOrBlank()) {
                try {
                    File(oldPath).deleteRecursively()
                } catch (_: Exception) {
                    // ignore cleanup failures
                }
            }
        }
    }

    private fun getPackageBuildNumber(): Int {
        return try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo(context.packageName, 0).versionCode
            }
        } catch (_: Exception) {
            1
        }
    }

    private fun getBundledBuildNumber(): Int {
        return try {
            val raw = context.assets.open("public/version.json").bufferedReader().use { it.readText() }
            JSONObject(raw).optInt("buildNumber", 0)
        } catch (_: Exception) {
            0
        }
    }

    @PluginMethod
    fun getCurrentVersion(call: PluginCall) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val baseBuild = maxOf(getPackageBuildNumber(), getBundledBuildNumber())
        val activePath = prefs.getString(KEY_ACTIVE_PATH, null)
        val usingOta = !activePath.isNullOrBlank() && File(activePath, "index.html").exists()
        val otaBuild = if (usingOta) prefs.getInt(KEY_BUILD_NUMBER, baseBuild) else baseBuild
        val activeBuild = maxOf(baseBuild, otaBuild)
        val activeVersion = if (usingOta && otaBuild >= baseBuild) {
            prefs.getString(KEY_VERSION, "1.0.$activeBuild") ?: "1.0.$activeBuild"
        } else {
            "1.0.$activeBuild"
        }

        call.resolve(
            JSObject().apply {
                put("version", activeVersion)
                put("buildNumber", activeBuild)
                put("isUsingOtaBundle", usingOta)
                put("manifestUrl", DEFAULT_MANIFEST_URL)
            }
        )
    }

    @PluginMethod
    fun confirmBootSuccess(call: PluginCall) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putBoolean(KEY_BOOT_CONFIRMED, true)
            .putInt(KEY_BOOT_ATTEMPTS, 0)
            .apply()
        call.resolve(JSObject().put("confirmed", true))
    }

    @PluginMethod
    fun checkForUpdate(call: PluginCall) {
        val manifestUrl = call.getString("manifestUrl", DEFAULT_MANIFEST_URL) ?: DEFAULT_MANIFEST_URL
        if (!manifestUrl.startsWith("https://")) {
            call.resolve(JSObject().put("status", "error").put("message", "رابط التحديث غير صالح."))
            return
        }

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val baseBuild = maxOf(getPackageBuildNumber(), getBundledBuildNumber())
        val currentBuild = maxOf(baseBuild, prefs.getInt(KEY_BUILD_NUMBER, 0))

        CoroutineScope(Dispatchers.IO).launch {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(manifestUrl).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("Cache-Control", "no-cache")
                    setRequestProperty("User-Agent", "AlSakina-Android-Updater/1.0")
                }
                val code = conn.responseCode
                if (code == 404) {
                    call.resolve(
                        JSObject()
                            .put("status", "private-or-missing")
                            .put("hasUpdate", false)
                            .put("currentBuild", currentBuild)
                    )
                    return@launch
                }
                if (code !in 200..299) {
                    call.resolve(
                        JSObject()
                            .put("status", "error")
                            .put("hasUpdate", false)
                            .put("code", code)
                    )
                    return@launch
                }

                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val remoteBuild = json.optInt("buildNumber", 0)
                val remoteVersion = json.optString("version", "1.0.$remoteBuild")
                val bundleUrl = json.optString("bundleUrl", "")
                val notes = json.optString("notes", "")
                val hasUpdate = remoteBuild > currentBuild && bundleUrl.startsWith("https://")

                call.resolve(
                    JSObject()
                        .put("status", if (hasUpdate) "update-available" else "up-to-date")
                        .put("hasUpdate", hasUpdate)
                        .put("currentBuild", currentBuild)
                        .put("remoteBuild", remoteBuild)
                        .put("remoteVersion", remoteVersion)
                        .put("bundleUrl", bundleUrl)
                        .put("notes", notes)
                )
            } catch (_: Exception) {
                call.resolve(
                    JSObject()
                        .put("status", "error")
                        .put("hasUpdate", false)
                )
            } finally {
                conn?.disconnect()
            }
        }
    }

    @PluginMethod
    fun downloadAndApplyUpdate(call: PluginCall) {
        val bundleUrl = call.getString("bundleUrl", "") ?: ""
        val remoteVersion = call.getString("version", "") ?: ""
        val remoteBuild = call.getInt("buildNumber", 0) ?: 0

        if (!bundleUrl.startsWith("https://") || remoteBuild <= 0) {
            call.resolve(JSObject().put("applied", false).put("error", "بيانات التحديث غير مكتملة."))
            return
        }

        CoroutineScope(Dispatchers.IO).launch {
            val tmpZip = File(context.cacheDir, "sakina_ota_tmp.zip")
            val bundlesRoot = File(context.filesDir, "ota_bundles")
            if (!bundlesRoot.exists()) bundlesRoot.mkdirs()
            val targetDir = File(bundlesRoot, "build_$remoteBuild")
            var conn: HttpURLConnection? = null

            try {
                conn = (URL(bundleUrl).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = 15_000
                    readTimeout = 45_000
                    setRequestProperty("Cache-Control", "no-cache")
                    setRequestProperty("User-Agent", "AlSakina-Android-Updater/1.0")
                }
                if (conn.responseCode !in 200..299) {
                    call.resolve(
                        JSObject()
                            .put("applied", false)
                            .put("error", "تعذر تحميل ملف التحديث من الخادم (${conn.responseCode}).")
                    )
                    return@launch
                }

                conn.inputStream.use { input ->
                    FileOutputStream(tmpZip).use { output ->
                        input.copyTo(output)
                    }
                }

                if (!tmpZip.exists() || tmpZip.length() < MIN_BUNDLE_BYTES) {
                    tmpZip.delete()
                    call.resolve(JSObject().put("applied", false).put("error", "حزمة التحديث غير مكتملة."))
                    return@launch
                }

                if (targetDir.exists()) targetDir.deleteRecursively()
                targetDir.mkdirs()
                val canonicalBase = targetDir.canonicalPath
                val canonicalRoot = canonicalBase + File.separator

                ZipInputStream(BufferedInputStream(tmpZip.inputStream())).use { zis ->
                    var entry = zis.nextEntry
                    while (entry != null) {
                        val outFile = File(targetDir, entry.name)
                        val outCanonical = outFile.canonicalPath
                        // Prevent Zip-Slip path traversal while allowing root "./" entries
                        if (outCanonical != canonicalBase && !outCanonical.startsWith(canonicalRoot)) {
                            throw SecurityException("Invalid ZIP entry path: ${entry.name}")
                        }
                        if (entry.isDirectory) {
                            outFile.mkdirs()
                        } else {
                            outFile.parentFile?.mkdirs()
                            FileOutputStream(outFile).use { fos ->
                                zis.copyTo(fos)
                            }
                        }
                        zis.closeEntry()
                        entry = zis.nextEntry
                    }
                }

                tmpZip.delete()

                val indexFile = File(targetDir, "index.html")
                if (!indexFile.exists() || indexFile.length() == 0L) {
                    targetDir.deleteRecursively()
                    call.resolve(JSObject().put("applied", false).put("error", "ملف التشغيل غير موجود في التحديث."))
                    return@launch
                }

                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val oldPath = prefs.getString(KEY_ACTIVE_PATH, null)

                prefs.edit()
                    .putString(KEY_ACTIVE_PATH, targetDir.absolutePath)
                    .putString(KEY_VERSION, remoteVersion.ifBlank { "1.0.$remoteBuild" })
                    .putInt(KEY_BUILD_NUMBER, remoteBuild)
                    .putBoolean(KEY_BOOT_CONFIRMED, false)
                    .putInt(KEY_BOOT_ATTEMPTS, 0)
                    .apply()

                // Remove obsolete previous OTA bundles
                bundlesRoot.listFiles()?.forEach { child ->
                    if (child.absolutePath != targetDir.absolutePath) {
                        child.deleteRecursively()
                    }
                }
                if (!oldPath.isNullOrBlank() && oldPath != targetDir.absolutePath) {
                    try {
                        File(oldPath).deleteRecursively()
                    } catch (_: Exception) {
                        // ignore
                    }
                }

                call.resolve(
                    JSObject()
                        .put("applied", true)
                        .put("version", remoteVersion.ifBlank { "1.0.$remoteBuild" })
                        .put("buildNumber", remoteBuild)
                )

                activity?.runOnUiThread {
                    bridge?.setServerBasePath(targetDir.absolutePath)
                }
            } catch (_: Exception) {
                tmpZip.delete()
                try {
                    targetDir.deleteRecursively()
                } catch (_: Exception) {
                    // ignore
                }
                call.resolve(JSObject().put("applied", false).put("error", "فشل استخراج التحديث أو تطبيقه."))
            } finally {
                conn?.disconnect()
            }
        }
    }

    @PluginMethod
    fun resetToBundled(call: PluginCall) {
        clearOtaState(context)
        activity?.runOnUiThread {
            bridge?.setServerAssetPath("public")
        }
        call.resolve(JSObject().put("reset", true))
    }
}
