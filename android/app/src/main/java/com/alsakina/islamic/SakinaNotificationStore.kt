package com.alsakina.islamic

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.TimeZone

/**
 * Local SharedPreferences storage for notification schedules, settings,
 * prayer configuration, offline Adhan cache paths, and deduplication ledger.
 */
object SakinaNotificationStore {
    private const val PREFS_NAME = "sakina_notifications_v2"
    private const val KEY_SETTINGS_JSON = "settings_json"
    private const val KEY_ALERTS_JSON = "alerts_json"
    private const val KEY_PRAYER_CONFIG_JSON = "prayer_config_json"
    private const val KEY_REQUEST_CODES_JSON = "scheduled_request_codes"
    private const val KEY_FIRED_LEDGER_JSON = "fired_alerts_ledger"
    private const val KEY_LAST_SYNC_MS = "last_sync_ms"
    private const val KEY_TIMEZONE = "last_timezone"
    private const val LEDGER_TTL_MS = 7L * 24L * 60L * 60L * 1000L

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun saveBundle(
        context: Context,
        settingsJson: String,
        alertsJson: String,
        prayerConfigJson: String
    ) {
        prefs(context).edit()
            .putString(KEY_SETTINGS_JSON, settingsJson)
            .putString(KEY_ALERTS_JSON, alertsJson)
            .putString(KEY_PRAYER_CONFIG_JSON, prayerConfigJson)
            .putLong(KEY_LAST_SYNC_MS, System.currentTimeMillis())
            .putString(KEY_TIMEZONE, TimeZone.getDefault().id)
            .apply()
    }

    fun getSettingsJson(context: Context): String =
        prefs(context).getString(KEY_SETTINGS_JSON, "{}") ?: "{}"

    fun getAlertsJson(context: Context): String =
        prefs(context).getString(KEY_ALERTS_JSON, "[]") ?: "[]"

    fun getPrayerConfigJson(context: Context): String =
        prefs(context).getString(KEY_PRAYER_CONFIG_JSON, "{}") ?: "{}"

    fun getLastSyncMs(context: Context): Long =
        prefs(context).getLong(KEY_LAST_SYNC_MS, 0L)

    fun getSavedTimezone(context: Context): String =
        prefs(context).getString(KEY_TIMEZONE, TimeZone.getDefault().id) ?: TimeZone.getDefault().id

    fun saveScheduledRequestCodes(context: Context, codes: List<Int>) {
        val arr = JSONArray()
        codes.distinct().forEach { arr.put(it) }
        prefs(context).edit().putString(KEY_REQUEST_CODES_JSON, arr.toString()).apply()
    }

    fun getScheduledRequestCodes(context: Context): List<Int> {
        val raw = prefs(context).getString(KEY_REQUEST_CODES_JSON, "[]") ?: "[]"
        val out = mutableListOf<Int>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                out.add(arr.getInt(i))
            }
        } catch (_: Exception) {
            // ignore corrupted JSON
        }
        return out
    }

    fun getScheduledCount(context: Context): Int = getScheduledRequestCodes(context).size

    /**
     * Returns true ONLY if this alert ID has not fired yet within the TTL window,
     * atomically marking it as fired to prevent duplicate notifications.
     */
    @Synchronized
    fun markAlertFiredIfNew(context: Context, alertId: String): Boolean {
        if (alertId.isBlank()) return true
        val now = System.currentTimeMillis()
        val cutoff = now - LEDGER_TTL_MS
        val raw = prefs(context).getString(KEY_FIRED_LEDGER_JSON, "{}") ?: "{}"
        val next = JSONObject()
        var alreadyFired = false

        try {
            val existing = JSONObject(raw)
            val keys = existing.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val ts = existing.optLong(k, 0L)
                if (ts >= cutoff) {
                    next.put(k, ts)
                    if (k == alertId) {
                        alreadyFired = true
                    }
                }
            }
        } catch (_: Exception) {
            // Reset malformed ledger
        }

        if (alreadyFired) return false

        next.put(alertId, now)
        prefs(context).edit().putString(KEY_FIRED_LEDGER_JSON, next.toString()).apply()
        return true
    }

    fun getCachedAdhanFile(context: Context, adhanId: String): File? {
        if (adhanId.isBlank() || !adhanId.matches(Regex("^[a-zA-Z0-9_-]+$"))) return null
        val dir = File(context.applicationContext.filesDir, "adhans")
        val file = File(dir, "$adhanId.mp3")
        return if (file.exists() && file.length() > 10_000L) file else null
    }

    fun getAdhanCacheTarget(context: Context, adhanId: String): File? {
        if (adhanId.isBlank() || !adhanId.matches(Regex("^[a-zA-Z0-9_-]+$"))) return null
        val dir = File(context.applicationContext.filesDir, "adhans")
        if (!dir.exists()) dir.mkdirs()
        return File(dir, "$adhanId.mp3")
    }
}
