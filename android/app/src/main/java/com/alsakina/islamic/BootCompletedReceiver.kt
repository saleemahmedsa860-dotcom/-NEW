package com.alsakina.islamic

import android.app.AlarmManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Automatically reschedules all persisted Al-Sakina notifications and WorkManager jobs after:
 * - Device reboot (BOOT_COMPLETED / LOCKED_BOOT_COMPLETED)
 * - App update (MY_PACKAGE_REPLACED)
 * - Manual time/date change (TIME_SET / DATE_CHANGED)
 * - Timezone change (TIMEZONE_CHANGED)
 * - Exact Alarm permission granted on Android 12–16
 */
class BootCompletedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val handledActions = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_LOCKED_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_DATE_CHANGED,
            AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED
        )

        if (action in handledActions) {
            NotificationChannels.ensureAllCreated(context)
            SakinaWorkScheduler.enqueueImmediateReschedule(context)
        }
    }
}
