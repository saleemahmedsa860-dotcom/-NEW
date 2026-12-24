package com.alsakina.islamic

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.TimeZone

@CapacitorPlugin(
    name = "SakinaNotifications",
    permissions = [
        Permission(
            alias = "notifications",
            strings = [Manifest.permission.POST_NOTIFICATIONS]
        )
    ]
)
class SakinaNotificationsPlugin : Plugin() {
    override fun load() {
        super.load()
        NotificationChannels.ensureAllCreated(context)
        SakinaWorkScheduler.ensurePeriodicWorkScheduled(context)
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val notifEnabled = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED &&
                NotificationManagerCompat.from(context).areNotificationsEnabled()
        } else {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        }

        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val exactGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()

        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val batteryIgnored = Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
            pm.isIgnoringBatteryOptimizations(context.packageName)

        val result = JSObject().apply {
            put("platform", "android-capacitor")
            put("isNativeAndroid", true)
            put("sdkInt", Build.VERSION.SDK_INT)
            put("notificationsGranted", notifEnabled)
            put("exactAlarmsGranted", exactGranted)
            put("batteryOptimizationIgnored", batteryIgnored)
            put("channelsReady", true)
            put("scheduledCount", SakinaNotificationStore.getScheduledCount(context))
            put("lastSyncAt", SakinaNotificationStore.getLastSyncMs(context))
            put("timezone", TimeZone.getDefault().id)
        }
        call.resolve(result)
    }

    @PluginMethod
    override fun requestPermissions(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (getPermissionState("notifications") != PermissionState.GRANTED) {
                requestPermissionForAlias("notifications", call, "notificationsPermCallback")
                return
            }
        }
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val exactGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()
        val out = JSObject().apply {
            put("notificationsGranted", NotificationManagerCompat.from(context).areNotificationsEnabled())
            put("exactAlarmsGranted", exactGranted)
        }
        call.resolve(out)
    }

    @PermissionCallback
    private fun notificationsPermCallback(call: PluginCall) {
        val granted = getPermissionState("notifications") == PermissionState.GRANTED &&
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val exactGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()
        val out = JSObject().apply {
            put("notificationsGranted", granted)
            put("exactAlarmsGranted", exactGranted)
        }
        call.resolve(out)
    }

    @PluginMethod
    fun openExactAlarmSettings(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (_: Exception) {
                val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(fallback)
            }
        }
        call.resolve()
    }

    @PluginMethod
    fun openBatteryOptimizationSettings(call: PluginCall) {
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
        call.resolve()
    }

    @PluginMethod
    fun openNotificationChannelSettings(call: PluginCall) {
        val channelId = call.getString("channelId", NotificationChannels.ADHAN)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                val intent = Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    putExtra(Settings.EXTRA_CHANNEL_ID, channelId)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                call.resolve()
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
        call.resolve()
    }

    @PluginMethod
    fun saveSettingsAndSchedule(call: PluginCall) {
        val settingsJson = call.getString("settingsJson", "{}") ?: "{}"
        val alertsJson = call.getString("alertsJson", "[]") ?: "[]"
        val prayerConfigJson = call.getString("prayerConfigJson", "{}") ?: "{}"

        SakinaNotificationStore.saveBundle(context, settingsJson, alertsJson, prayerConfigJson)
        val count = AdhanAlarmScheduler.rescheduleFromJson(context, alertsJson)
        SakinaWorkScheduler.ensurePeriodicWorkScheduled(context)

        val result = JSObject().apply {
            put("scheduledCount", count)
        }
        call.resolve(result)
    }

    @PluginMethod
    fun cacheAdhanAudio(call: PluginCall) {
        val adhanId = call.getString("adhanId", "") ?: ""
        val urlStr = call.getString("url", "") ?: ""
        if (adhanId.isBlank() || !urlStr.startsWith("https://")) {
            call.resolve(JSObject().put("cached", false))
            return
        }

        val targetFile = SakinaNotificationStore.getAdhanCacheTarget(context, adhanId)
        if (targetFile == null) {
            call.resolve(JSObject().put("cached", false))
            return
        }
        if (targetFile.exists() && targetFile.length() > 10_000L) {
            call.resolve(JSObject().put("cached", true).put("path", targetFile.absolutePath))
            return
        }

        CoroutineScope(Dispatchers.IO).launch {
            try {
                val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 15_000
                    readTimeout = 30_000
                    instanceFollowRedirects = true
                }
                if (conn.responseCode in 200..299) {
                    val tmpFile = java.io.File(targetFile.parentFile, "$adhanId.tmp")
                    conn.inputStream.use { input ->
                        FileOutputStream(tmpFile).use { output ->
                            input.copyTo(output)
                        }
                    }
                    if (tmpFile.length() > 10_000L) {
                        tmpFile.renameTo(targetFile)
                        call.resolve(JSObject().put("cached", true).put("path", targetFile.absolutePath))
                        return@launch
                    }
                    tmpFile.delete()
                }
                call.resolve(JSObject().put("cached", false))
            } catch (_: Exception) {
                call.resolve(JSObject().put("cached", false))
            }
        }
    }

    @PluginMethod
    fun cancelAll(call: PluginCall) {
        AdhanAlarmScheduler.cancelAllScheduledAlarms(context)
        SakinaWorkScheduler.cancelAllWork(context)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancelAll()
        call.resolve()
    }

    @PluginMethod
    fun stopAdhan(call: PluginCall) {
        val intent = Intent(context, AdhanForegroundService::class.java).apply {
            action = AdhanForegroundService.ACTION_STOP_ADHAN
        }
        context.startService(intent)
        call.resolve()
    }

    @PluginMethod
    fun testNotification(call: PluginCall) {
        val category = call.getString("category", "custom") ?: "custom"
        val channelId = call.getString("channelId", NotificationChannels.channelForCategory(category))
            ?: NotificationChannels.CUSTOM
        val title = call.getString("title", "تجربة إشعار السكينة") ?: "تجربة إشعار السكينة"
        val body = call.getString("body", "يعمل الإشعار الأصلي على Android بنجاح") ?: ""
        val adhanUrl = call.getString("adhanUrl", "") ?: ""
        val sound = call.getString("sound", "chime") ?: "chime"
        val volume = (call.getDouble("volume", 1.0) ?: 1.0).toFloat().coerceIn(0.1f, 1.0f)
        val vibrate = call.getBoolean("vibrate", true) ?: true

        val intent = Intent(context, AdhanBroadcastReceiver::class.java).apply {
            action = AdhanAlarmScheduler.ACTION_SAKINA_ALARM
            putExtra("alertId", "") // bypass dedup for manual test taps
            putExtra("prayerName", title)
            putExtra("audioSource", adhanUrl)
            putExtra("kind", category)
            putExtra("channelId", channelId)
            putExtra("body", body)
            putExtra("sound", sound)
            putExtra("volume", volume)
            putExtra("vibrate", vibrate)
            putExtra("notifId", (System.currentTimeMillis() and 0x7fff).toInt())
        }
        context.sendBroadcast(intent)
        call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun hasVibrator(call: PluginCall) {
        val supported = SakinaJsBridge(context).hasVibrator()
        call.resolve(JSObject().put("supported", supported))
    }

    @PluginMethod
    fun vibratePattern(call: PluginCall) {
        val arr = call.getArray("durations")
        val json = arr?.toString() ?: "[45]"
        val amplitude = call.getInt("amplitude", -1) ?: -1
        val ok = SakinaJsBridge(context).vibrateWithIntensity(json, amplitude)
        call.resolve(JSObject().put("ok", ok))
    }
}
