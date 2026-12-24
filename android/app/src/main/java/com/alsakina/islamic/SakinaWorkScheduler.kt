package com.alsakina.islamic

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import org.json.JSONArray
import java.util.concurrent.TimeUnit

/**
 * WorkManager scheduling for non-exact recurring tasks:
 * - Rolling 24h AlarmManager horizon refill
 * - Flexible periodic reminders (Salawat, Tasbih, Quran verse, Islamic occasions)
 * - Catch-up rescheduling after boot, timezone, date, or app-update events
 */
object SakinaWorkScheduler {
    private const val PERIODIC_WORK_NAME = "sakina_periodic_notifications_work"
    private const val RESCHEDULE_WORK_NAME = "sakina_immediate_reschedule_work"

    fun ensurePeriodicWorkScheduled(context: Context) {
        val request = PeriodicWorkRequestBuilder<SakinaPeriodicWorker>(
            12, TimeUnit.HOURS,
            30, TimeUnit.MINUTES
        ).build()

        WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
            PERIODIC_WORK_NAME,
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
    }

    fun enqueueImmediateReschedule(context: Context) {
        val request = OneTimeWorkRequestBuilder<SakinaRescheduleWorker>().build()
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            RESCHEDULE_WORK_NAME,
            ExistingWorkPolicy.REPLACE,
            request
        )
    }

    fun cancelAllWork(context: Context) {
        val wm = WorkManager.getInstance(context.applicationContext)
        wm.cancelUniqueWork(PERIODIC_WORK_NAME)
        wm.cancelUniqueWork(RESCHEDULE_WORK_NAME)
    }
}

class SakinaRescheduleWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {
    override suspend fun doWork(): Result {
        return try {
            NotificationChannels.ensureAllCreated(applicationContext)
            val alertsJson = SakinaNotificationStore.getAlertsJson(applicationContext)
            if (alertsJson.isNotBlank() && alertsJson != "[]") {
                AdhanAlarmScheduler.rescheduleFromJson(applicationContext, alertsJson)
            }
            SakinaWorkScheduler.ensurePeriodicWorkScheduled(applicationContext)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}

class SakinaPeriodicWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {
    override suspend fun doWork(): Result {
        return try {
            NotificationChannels.ensureAllCreated(applicationContext)
            val alertsJson = SakinaNotificationStore.getAlertsJson(applicationContext)
            val now = System.currentTimeMillis()
            val manager =
                applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

            // 1. Dispatch any missed flexible WorkManager reminders within a 60-minute window
            val arr = JSONArray(alertsJson)
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val engine = item.optString("engine", "alarm_manager")
                if (engine != "work_manager") continue

                val triggerMs = item.optLong("triggerMs", 0L)
                val delta = now - triggerMs
                if (delta in 0L..(60L * 60L * 1000L)) {
                    val alertId = item.optString("id", "")
                    if (!SakinaNotificationStore.markAlertFiredIfNew(applicationContext, alertId)) {
                        continue
                    }

                    val title = item.optString("title", "تذكير من السكينة")
                    val body = item.optString("body", "")
                    val category = item.optString("category", "custom")
                    val channelId = item.optString(
                        "channelId",
                        NotificationChannels.channelForCategory(category)
                    )
                    val vibrate = item.optBoolean("vibrate", true)
                    val notifId = (alertId.hashCode() and 0x7fffffff)
                    val launchIntent = applicationContext.packageManager
                        .getLaunchIntentForPackage(applicationContext.packageName)
                        ?.apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                            putExtra("sakina_url", item.optString("url", "/"))
                        }
                    val contentPending = launchIntent?.let {
                        PendingIntent.getActivity(
                            applicationContext,
                            notifId,
                            it,
                            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                        )
                    }

                    val builder = NotificationCompat.Builder(applicationContext, channelId)
                        .setContentTitle(title)
                        .setContentText(body)
                        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                        .setSmallIcon(android.R.drawable.ic_popup_reminder)
                        .setAutoCancel(true)
                        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                        .apply {
                            if (contentPending != null) setContentIntent(contentPending)
                            if (vibrate) setVibrate(longArrayOf(0, 160, 80, 160))
                        }

                    manager.notify(notifId, builder.build())
                }
            }

            // 2. Keep AlarmManager horizon topped up
            AdhanAlarmScheduler.rescheduleFromJson(applicationContext, alertsJson)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
