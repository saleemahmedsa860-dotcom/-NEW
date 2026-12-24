package com.alsakina.islamic

import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(SakinaNotificationsPlugin::class.java)
        registerPlugin(SakinaUpdaterPlugin::class.java)
        super.onCreate(savedInstanceState)

        // Apply verified Over-The-Air (OTA) web bundle if present; falls back safely to APK assets
        val activeOtaDir = SakinaUpdaterPlugin.getActiveOtaDirectory(this)
        if (activeOtaDir != null) {
            bridge?.setServerBasePath(activeOtaDir.absolutePath)
        }

        // Create all 10 notification channels and ensure WorkManager periodic scheduler is registered
        NotificationChannels.ensureAllCreated(this)
        SakinaWorkScheduler.ensurePeriodicWorkScheduled(this)

        // Attach backward-compatible JS bridge for WebView calls
        bridge?.webView?.addJavascriptInterface(SakinaJsBridge(this), "SakinaAndroid")
    }
}
