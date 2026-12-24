package com.alsakina.islamic

import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(SakinaNotificationsPlugin::class.java)
        super.onCreate(savedInstanceState)

        // Create all 10 notification channels and ensure WorkManager periodic scheduler is registered
        NotificationChannels.ensureAllCreated(this)
        SakinaWorkScheduler.ensurePeriodicWorkScheduled(this)

        // Attach backward-compatible JS bridge for WebView calls
        bridge?.webView?.addJavascriptInterface(SakinaJsBridge(this), "SakinaAndroid")
    }
}
