package com.alsakina.islamic

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import kotlin.math.abs

/**
 * Exact AlarmManager scheduler supporting Android 13–16 (API 33–36),
 * Doze mode wake-up, clean cancellation to eliminate duplicates, and
 * graceful fallback when exact alarm permission is denied.
 */
object AdhanAlarmScheduler {
    const val ACTION_SAKINA_ALARM = "com.alsakina.islamic.ACTION_SAKINA_ALARM"

    fun schedulePrayerAlarm(
        context: Context,
        requestCode: Int,
        prayerName: String,
        audioAssetOrUrl: String,
        triggerAtMillis: Long,
        kind: String = "prayer_adhan",
        body: String = "تطبيق السكينة – الموسوعة الإسلامية",
        alertId: String = "alarm_$requestCode",
        channelId: String = NotificationChannels.channelForCategory(kind),
        sound: String = "chime",
        volume: Float = 1.0f,
        vibrate: Boolean = true,
        adhanId: String = "",
        url: String = "/?section=prayer"
    ) {
        if (triggerAtMillis <= System.currentTimeMillis() + 500L) return

        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AdhanBroadcastReceiver::class.java).apply {
            action = ACTION_SAKINA_ALARM
            putExtra("alertId", alertId)
            putExtra("prayerName", prayerName)
            putExtra("audioSource", audioAssetOrUrl)
            putExtra("adhanId", adhanId)
            putExtra("kind", kind)
            putExtra("channelId", channelId)
            putExtra("body", body)
            putExtra("sound", sound)
            putExtra("volume", volume.coerceIn(0.1f, 1.0f))
            putExtra("vibrate", vibrate)
            putExtra("url", url)
            putExtra("notifId", requestCode)
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()
        val isAdhan = kind == "prayer_adhan" || kind == "prayer"

        try {
            if (isAdhan && canExact) {
                // AlarmClock guarantees highest Doze-bypass precision on OEM devices
                val showIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
                val showPending = if (showIntent != null) {
                    PendingIntent.getActivity(
                        context,
                        requestCode,
                        showIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                } else {
                    pendingIntent
                }
                val info = AlarmManager.AlarmClockInfo(triggerAtMillis, showPending)
                alarmManager.setAlarmClock(info, pendingIntent)
            } else if (canExact) {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    triggerAtMillis,
                    pendingIntent
                )
            } else {
                alarmManager.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    triggerAtMillis,
                    pendingIntent
                )
            }
        } catch (_: SecurityException) {
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                triggerAtMillis,
                pendingIntent
            )
        }
    }

    fun cancelAlarmByCode(context: Context, requestCode: Int) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AdhanBroadcastReceiver::class.java).apply {
            action = ACTION_SAKINA_ALARM
        }
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent)
            pendingIntent.cancel()
        }
    }

    fun cancelAllScheduledAlarms(context: Context) {
        val codes = SakinaNotificationStore.getScheduledRequestCodes(context)
        for (code in codes) {
            cancelAlarmByCode(context, code)
        }
        SakinaNotificationStore.saveScheduledRequestCodes(context, emptyList())
    }

    /**
     * Atomically cancels previous alarms and schedules the complete fresh V2 list
     * so no duplicate or stale alarms remain after settings, date, or timezone changes.
     */
    fun rescheduleFromJson(context: Context, alertsJson: String): Int {
        NotificationChannels.ensureAllCreated(context)
        cancelAllScheduledAlarms(context)

        val scheduledCodes = mutableListOf<Int>()
        val now = System.currentTimeMillis()
        val array = try {
            JSONArray(alertsJson)
        } catch (_: Exception) {
            return 0
        }

        for (i in 0 until array.length()) {
            val item = array.optJSONObject(i) ?: continue
            val triggerMs = item.optLong("triggerMs", 0L)
            if (triggerMs <= now + 1000L) continue

            val alertId = item.optString("id", "sakina_$i")
            val category = item.optString("category", item.optString("kind", "custom"))
            val engine = item.optString("engine", "alarm_manager")
            val requestCode = if (item.has("requestCode")) {
                abs(item.optInt("requestCode", alertId.hashCode())) and 0x7fffffff
            } else {
                abs(alertId.hashCode()) and 0x7fffffff
            }
            val title = item.optString("title", "تطبيق السكينة")
            val body = item.optString("body", "تذكير من تطبيق السكينة")
            val channelId = item.optString(
                "channelId",
                NotificationChannels.channelForCategory(category)
            )
            val sound = item.optString("sound", "chime")
            val volume = item.optDouble("volume", 1.0).toFloat().coerceIn(0.1f, 1.0f)
            val vibrate = item.optBoolean("vibrate", true)
            val adhanUrl = item.optString("adhanUrl", "")
            val adhanId = item.optString("adhanId", "")
            val mode = item.optString("mode", "notify")
            val url = item.optString("url", "/")

            // Exact alarms use AlarmManager; flexible periodic items are handled by WorkManager
            // (We still schedule near-term reminders <= 24h via AlarmManager if user chose alarm_manager)
            if (engine == "work_manager" && triggerMs - now > 24L * 60L * 60L * 1000L) {
                continue
            }

            val audioSource = if ((category == "prayer_adhan" || category == "prayer") && mode == "adhan") {
                adhanUrl
            } else {
                ""
            }

            schedulePrayerAlarm(
                context = context,
                requestCode = requestCode,
                prayerName = title,
                audioAssetOrUrl = audioSource,
                triggerAtMillis = triggerMs,
                kind = category,
                body = body,
                alertId = alertId,
                channelId = channelId,
                sound = sound,
                volume = volume,
                vibrate = vibrate,
                adhanId = adhanId,
                url = url
            )
            scheduledCodes.add(requestCode)
        }

        SakinaNotificationStore.saveScheduledRequestCodes(context, scheduledCodes)
        return scheduledCodes.size
    }
}
