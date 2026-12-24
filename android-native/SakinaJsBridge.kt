package com.alsakina.islamic

import android.Manifest
import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

class SakinaJsBridge(private val context: Context) {
    @JavascriptInterface
    fun schedulePrayersJson(jsonPayload: String) {
        try {
            NotificationChannels.ensureAllCreated(context)
            AdhanAlarmScheduler.rescheduleFromJson(context, jsonPayload)
            SakinaWorkScheduler.ensurePeriodicWorkScheduled(context)
        } catch (_: Exception) {
            // Ignore malformed bridge payloads safely
        }
    }

    @JavascriptInterface
    fun scheduleNotificationsV2(
        settingsJson: String,
        alertsJson: String,
        prayerConfigJson: String
    ) {
        try {
            SakinaNotificationStore.saveBundle(context, settingsJson, alertsJson, prayerConfigJson)
            AdhanAlarmScheduler.rescheduleFromJson(context, alertsJson)
            SakinaWorkScheduler.ensurePeriodicWorkScheduled(context)
        } catch (_: Exception) {
            // Ignore malformed payloads safely
        }
    }

    @JavascriptInterface
    fun cancelAllAlarms() {
        AdhanAlarmScheduler.cancelAllScheduledAlarms(context)
        SakinaWorkScheduler.cancelAllWork(context)
    }

    @JavascriptInterface
    fun stopAdhanService() {
        val intent = Intent(context, AdhanForegroundService::class.java).apply {
            action = AdhanForegroundService.ACTION_STOP_ADHAN
        }
        context.startService(intent)
    }

    @JavascriptInterface
    fun isBatteryOptimizationIgnored(): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
            pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    @JavascriptInterface
    fun canScheduleExactAlarms(): Boolean {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
    }

    @JavascriptInterface
    fun areNotificationsEnabled(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED &&
                NotificationManagerCompat.from(context).areNotificationsEnabled()
        } else {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        }
    }

    @JavascriptInterface
    fun getAndroidSdkInt(): Int = Build.VERSION.SDK_INT

    @JavascriptInterface
    fun getScheduledAlarmCount(): Int = SakinaNotificationStore.getScheduledCount(context)

    @JavascriptInterface
    fun openBatteryOptimizationSettings() {
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        } catch (_: Exception) {
            val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(fallback)
        }
    }

    @JavascriptInterface
    fun openExactAlarmSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (_: Exception) {
                openNotificationSettings(NotificationChannels.ADHAN)
            }
        }
    }

    @JavascriptInterface
    fun openNotificationSettings(channelId: String?) {
        val cid = channelId?.takeIf { it.isNotBlank() } ?: NotificationChannels.ADHAN
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                val intent = Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    putExtra(Settings.EXTRA_CHANNEL_ID, cid)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                return
            } catch (_: Exception) {
                // fallback below
            }
        }
        val fallback = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(fallback)
    }

    @JavascriptInterface
    fun triggerTestNotification(payloadJson: String) {
        try {
            val obj = JSONObject(payloadJson)
            val category = obj.optString("category", "custom")
            val intent = Intent(context, AdhanBroadcastReceiver::class.java).apply {
                putExtra("alertId", "")
                putExtra("prayerName", obj.optString("title", "تجربة إشعار السكينة"))
                putExtra("audioSource", obj.optString("adhanUrl", ""))
                putExtra("kind", category)
                putExtra("channelId", obj.optString("channelId", NotificationChannels.channelForCategory(category)))
                putExtra("body", obj.optString("body", ""))
                putExtra("sound", obj.optString("sound", "chime"))
                putExtra("vibrate", obj.optBoolean("vibrate", true))
                putExtra("notifId", (System.currentTimeMillis() and 0x7fff).toInt())
            }
            context.sendBroadcast(intent)
        } catch (_: Exception) {
            // ignore
        }
    }

    private fun getVibrator(): Vibrator? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    @JavascriptInterface
    fun hasVibrator(): Boolean {
        return try {
            getVibrator()?.hasVibrator() == true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun vibratePattern(durationsJson: String) {
        vibrateWithIntensity(durationsJson, VibrationEffect.DEFAULT_AMPLITUDE)
    }

    @JavascriptInterface
    fun vibrateWithIntensity(durationsJson: String, amplitude: Int): Boolean {
        return try {
            val vibrator = getVibrator()
            if (vibrator == null || !vibrator.hasVibrator()) return false

            val array = JSONArray(durationsJson)
            if (array.length() == 0) return false

            val timings = LongArray(array.length() + 1)
            timings[0] = 0L
            for (i in 0 until array.length()) {
                val raw = array.optLong(i, 40L)
                timings[i + 1] = if (i % 2 == 0) raw.coerceIn(15L, 1000L) else raw.coerceIn(20L, 1000L)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val resolvedAmp = if (vibrator.hasAmplitudeControl() && amplitude in 1..255) {
                    amplitude
                } else {
                    VibrationEffect.DEFAULT_AMPLITUDE
                }

                val effect = if (timings.size == 2) {
                    VibrationEffect.createOneShot(timings[1], resolvedAmp)
                } else if (resolvedAmp != VibrationEffect.DEFAULT_AMPLITUDE) {
                    val amps = IntArray(timings.size) { idx ->
                        if (idx > 0 && idx % 2 == 1) resolvedAmp else 0
                    }
                    VibrationEffect.createWaveform(timings, amps, -1)
                } else {
                    VibrationEffect.createWaveform(timings, -1)
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    val attrs = VibrationAttributes.Builder()
                        .setUsage(VibrationAttributes.USAGE_TOUCH)
                        .build()
                    vibrator.vibrate(effect, attrs)
                } else {
                    @Suppress("DEPRECATION")
                    val audioAttrs = AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                        .build()
                    @Suppress("DEPRECATION")
                    vibrator.vibrate(effect, audioAttrs)
                }
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(timings, -1)
            }
            true
        } catch (_: Exception) {
            false
        }
    }
}
