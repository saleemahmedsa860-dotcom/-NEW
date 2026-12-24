package com.alsakina.islamic

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build

object NotificationChannels {
    const val ADHAN = "sakina_adhan_channel"
    const val PRAYER_ENTRY = "sakina_prayer_entry_channel"
    const val ADHKAR = "sakina_adhkar_channel"
    const val SALAWAT = "sakina_salawat_channel"
    const val QURAN = "sakina_quran_channel"
    const val WIRD = "sakina_wird_channel"
    const val TASBIH = "sakina_tasbih_channel"
    const val FRIDAY = "sakina_friday_channel"
    const val OCCASIONS = "sakina_occasions_channel"
    const val CUSTOM = "sakina_custom_channel"

    fun ensureAllCreated(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notificationSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val notifAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val alarmAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()

        val channels = listOf(
            NotificationChannel(
                ADHAN,
                "الأذان الكامل ومواقيت الصلاة",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "تشغيل صوت الأذان كاملاً عند دخول أوقات الصلوات الخمس"
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 300, 150, 300, 150, 300)
                setSound(null, alarmAttrs) // Audio is played by AdhanForegroundService
                setBypassDnd(true)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            },
            NotificationChannel(
                PRAYER_ENTRY,
                "تنبيهات دخول الصلاة وقبل الأذان",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "إشعارات اقتراب وقت الصلاة ودخولها والشروق"
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 180, 90, 180)
                setSound(notificationSound, notifAttrs)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            },
            NotificationChannel(
                ADHKAR,
                "أذكار الصباح والمساء",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "تذكير يومي بأذكار الصباح والمساء"
                enableVibration(true)
                setSound(notificationSound, notifAttrs)
            },
            NotificationChannel(
                SALAWAT,
                "الصلاة على النبي والاستغفار",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "تذكيرات دورية بالصلاة على النبي ﷺ والاستغفار"
                enableVibration(true)
                setSound(notificationSound, notifAttrs)
            },
            NotificationChannel(
                QURAN,
                "آيات القرآن الكريم",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "آية قرآنية يومية للتدبر والتذكير"
                enableVibration(false)
                setSound(notificationSound, notifAttrs)
            },
            NotificationChannel(
                WIRD,
                "تذكير الورد اليومي",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "تذكير بقراءة الورد اليومي من المصحف الشريف"
                enableVibration(true)
                setSound(notificationSound, notifAttrs)
            },
            NotificationChannel(
                TASBIH,
                "تذكيرات التسبيح والذكر",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "تذكيرات دورية بالتسبيح والتحميد والتهليل"
                enableVibration(true)
                setSound(notificationSound, notifAttrs)
            },
            NotificationChannel(
                FRIDAY,
                "تذكيرات يوم الجمعة",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "سورة الكهف وساعة الاستجابة والصلاة على النبي يوم الجمعة"
                enableVibration(true)
                setSound(notificationSound, notifAttrs)
            },
            NotificationChannel(
                OCCASIONS,
                "المناسبات والأيام الإسلامية",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "الأعياد، رمضان، عرفة، عاشوراء والأيام البيض"
                enableVibration(true)
                setSound(notificationSound, notifAttrs)
            },
            NotificationChannel(
                CUSTOM,
                "التذكيرات المخصصة",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "التذكيرات الشخصية التي أضفتها في الإعدادات"
                enableVibration(true)
                setSound(notificationSound, notifAttrs)
            }
        )

        manager.createNotificationChannels(channels)
    }

    fun channelForCategory(category: String): String = when (category) {
        "prayer_adhan", "prayer" -> ADHAN
        "prayer_entry", "pre_prayer" -> PRAYER_ENTRY
        "adhkar_morning", "adhkar_evening", "adhkar" -> ADHKAR
        "salawat_istighfar" -> SALAWAT
        "quran_ayah" -> QURAN
        "daily_wird" -> WIRD
        "tasbih" -> TASBIH
        "friday" -> FRIDAY
        "islamic_occasions" -> OCCASIONS
        else -> CUSTOM
    }
}
