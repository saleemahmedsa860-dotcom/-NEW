package com.alsakina.islamic

import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import java.io.File

/**
 * Dedicated mediaPlayback Foreground Service for reliable, full-length Adhan playback
 * even when the app is swiped away from Recents or the device screen is turned off.
 *
 * Compliant with Android 13, 14, 15, and 16 (API 33–36) foreground service restrictions.
 */
class AdhanForegroundService : Service() {
    companion object {
        const val ACTION_STOP_ADHAN = "com.alsakina.islamic.STOP_ADHAN"
        const val NOTIFICATION_ID = 1001
        private const val WAKE_LOCK_TIMEOUT_MS = 6L * 60L * 1000L // max 6 minutes safety cap
    }

    private var mediaPlayer: MediaPlayer? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP_ADHAN || intent?.action == "STOP_ADHAN") {
            stopPlaybackAndFinish()
            return START_NOT_STICKY
        }

        val prayerName = intent?.getStringExtra("prayerName") ?: "الصلاة"
        val audioSource = intent?.getStringExtra("audioSource") ?: ""
        val adhanId = intent?.getStringExtra("adhanId") ?: ""
        val body = intent?.getStringExtra("body") ?: "تطبيق السكينة – الموسوعة الإسلامية"
        val volume = (intent?.getFloatExtra("volume", 1.0f) ?: 1.0f).coerceIn(0.1f, 1.0f)
        val vibrate = intent?.getBooleanExtra("vibrate", true) ?: true

        NotificationChannels.ensureAllCreated(this)

        val stopIntent = Intent(this, AdhanForegroundService::class.java).apply {
            action = ACTION_STOP_ADHAN
        }
        val stopPending = PendingIntent.getService(
            this,
            NOTIFICATION_ID,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            this.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("sakina_url", "/?section=prayer")
        }
        val openPending = launchIntent?.let {
            PendingIntent.getActivity(
                this,
                NOTIFICATION_ID + 1,
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        val displayTitle = if (prayerName.contains("صلاة") || prayerName.contains("الشروق")) {
            prayerName
        } else {
            "حان الآن وقت صلاة $prayerName"
        }

        val builder = NotificationCompat.Builder(this, NotificationChannels.ADHAN)
            .setContentTitle(displayTitle)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .addAction(android.R.drawable.ic_media_pause, "إيقاف الأذان", stopPending)
            .apply {
                if (openPending != null) setContentIntent(openPending)
                if (vibrate) {
                    setVibrate(longArrayOf(0, 300, 150, 300, 150, 300))
                } else {
                    setVibrate(null)
                }
            }

        val notification = builder.build()

        // Android 14–16 requires explicit foregroundServiceType
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }

        acquireWakeLock()
        requestAlarmAudioFocus()
        startAdhanAudio(audioSource, adhanId, volume)

        return START_NOT_STICKY
    }

    private fun acquireWakeLock() {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock?.release()
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "alsakina:adhan_playback").apply {
                setReferenceCounted(false)
                acquire(WAKE_LOCK_TIMEOUT_MS)
            }
        } catch (_: Exception) {
            // WakeLock failure must not abort notification
        }
    }

    private fun requestAlarmAudioFocus() {
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build()
            audioFocusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(attrs)
                .setAcceptsDelayedFocusGain(false)
                .build()
                .also { req -> audioManager?.requestAudioFocus(req) }
        } else {
            @Suppress("DEPRECATION")
            audioManager?.requestAudioFocus(
                null,
                AudioManager.STREAM_ALARM,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
            )
        }
    }

    private fun startAdhanAudio(remoteUrl: String, adhanId: String, volume: Float = 1.0f) {
        val localFile: File? = if (adhanId.isNotBlank()) {
            SakinaNotificationStore.getCachedAdhanFile(this, adhanId)
        } else {
            null
        }

        val resolvedSource = when {
            localFile != null -> localFile.absolutePath
            remoteUrl.startsWith("https://") -> remoteUrl
            else -> ""
        }

        if (resolvedSource.isEmpty()) {
            playFallbackAlarmTone(volume)
            return
        }

        val clampedVolume = volume.coerceIn(0.1f, 1.0f)

        try {
            mediaPlayer?.release()
            mediaPlayer = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                setWakeMode(applicationContext, PowerManager.PARTIAL_WAKE_LOCK)
                setVolume(clampedVolume, clampedVolume)
                setDataSource(resolvedSource)
                setOnPreparedListener { start() }
                setOnCompletionListener { stopPlaybackAndFinish() }
                setOnErrorListener { _, _, _ ->
                    playFallbackAlarmTone(clampedVolume)
                    true
                }
                prepareAsync()
            }
        } catch (_: Exception) {
            playFallbackAlarmTone(clampedVolume)
        }
    }

    private fun playFallbackAlarmTone(volume: Float = 1.0f) {
        val clampedVolume = volume.coerceIn(0.1f, 1.0f)
        try {
            val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            mediaPlayer?.release()
            mediaPlayer = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                setVolume(clampedVolume, clampedVolume)
                setDataSource(applicationContext, alarmUri)
                setOnPreparedListener { start() }
                setOnCompletionListener { stopPlaybackAndFinish() }
                setOnErrorListener { _, _, _ ->
                    stopPlaybackAndFinish()
                    true
                }
                prepareAsync()
            }
        } catch (_: Exception) {
            stopPlaybackAndFinish()
        }
    }

    private fun stopPlaybackAndFinish() {
        try {
            mediaPlayer?.stop()
        } catch (_: Exception) {
            // ignore
        }
        mediaPlayer?.release()
        mediaPlayer = null

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest?.let { audioManager?.abandonAudioFocusRequest(it) }
        }
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {
            // ignore
        }
        wakeLock = null

        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        try {
            mediaPlayer?.release()
        } catch (_: Exception) {
            // ignore
        }
        mediaPlayer = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest?.let { audioManager?.abandonAudioFocusRequest(it) }
        }
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {
            // ignore
        }
        wakeLock = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
