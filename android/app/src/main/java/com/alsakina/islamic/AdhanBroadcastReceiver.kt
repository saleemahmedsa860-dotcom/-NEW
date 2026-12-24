package com.alsakina.islamic

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * Receives exact AlarmManager broadcasts for all 10+ notification categories,
 * enforces persistent deduplication, routes Adhan prayers to AdhanForegroundService,
 * and posts rich RTL Arabic notifications on the appropriate NotificationChannel.
 */
class AdhanBroadcastReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val alertId = intent.getStringExtra("alertId") ?: ""
        val prayerName = intent.getStringExtra("prayerName") ?: "الصلاة"
        val audioSource = intent.getStringExtra("audioSource") ?: ""
        val adhanId = intent.getStringExtra("adhanId") ?: ""
        val kind = intent.getStringExtra("kind") ?: "prayer_adhan"
        val channelId = intent.getStringExtra("channelId")
            ?: NotificationChannels.channelForCategory(kind)
        val body = intent.getStringExtra("body") ?: "تطبيق السكينة – الموسوعة الإسلامية"
        val sound = intent.getStringExtra("sound") ?: "chime"
        val volume = intent.getFloatExtra("volume", 1.0f).coerceIn(0.1f, 1.0f)
        val vibrate = intent.getBooleanExtra("vibrate", true)
        val url = intent.getStringExtra("url") ?: "/"
        val notifId = intent.getIntExtra("notifId", 2001)

        // Prevent duplicate notifications even if alarms overlap across reboot/timezone shifts
        if (alertId.isNotBlank() && !SakinaNotificationStore.markAlertFiredIfNew(context, alertId)) {
            return
        }

        NotificationChannels.ensureAllCreated(context)

        val isAdhanPlayback = (kind == "prayer_adhan" || kind == "prayer") &&
            sound != "silent" &&
            audioSource.isNotEmpty()

        if (isAdhanPlayback) {
            val serviceIntent = Intent(context, AdhanForegroundService::class.java).apply {
                putExtra("prayerName", prayerName)
                putExtra("audioSource", audioSource)
                putExtra("adhanId", adhanId)
                putExtra("body", body)
                putExtra("volume", volume)
                putExtra("vibrate", vibrate)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }
            return
        }

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("sakina_url", url)
            putExtra("sakina_category", kind)
        }
        val contentPending = launchIntent?.let {
            PendingIntent.getActivity(
                context,
                notifId,
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        val priority = when (kind) {
            "prayer_adhan", "prayer_entry", "adhkar_morning", "adhkar_evening", "daily_wird", "friday" ->
                NotificationCompat.PRIORITY_HIGH
            else -> NotificationCompat.PRIORITY_DEFAULT
        }

        val builder = NotificationCompat.Builder(context, channelId)
            .setContentTitle(prayerName)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setSmallIcon(
                if (kind.startsWith("prayer")) android.R.drawable.ic_lock_idle_alarm
                else android.R.drawable.ic_popup_reminder
            )
            .setPriority(priority)
            .setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .apply {
                if (contentPending != null) setContentIntent(contentPending)
                if (sound == "silent") {
                    setSilent(true)
                } else {
                    setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
                }
                if (vibrate) {
                    setVibrate(longArrayOf(0, 180, 90, 180))
                } else {
                    setVibrate(null)
                }
            }

        manager.notify(notifId, builder.build())
    }
}
