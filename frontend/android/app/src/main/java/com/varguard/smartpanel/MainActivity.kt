package com.varguard.smartpanel

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        // Register custom native FireMonitor plugin before Capacitor initializes the bridge
        registerPlugin(FireMonitorPlugin::class.java)
        super.onCreate(savedInstanceState)

        applyFireWakeFlags(intent)
        dispatchRouteIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)

        applyFireWakeFlags(intent)
        dispatchRouteIntent(intent)
    }

    /**
     * Wakes the screen and shows VARGuard above the lock screen during active fire emergencies.
     * Uses API 27+ setShowWhenLocked / setTurnScreenOn with legacy window flags fallback.
     */
    private fun applyFireWakeFlags(targetIntent: Intent?) {
        val isEmergencyIntent =
            targetIntent?.getBooleanExtra(FireMonitorService.EXTRA_FIRE_EMERGENCY, false) == true
        val shouldWake = isEmergencyIntent || FireMonitorService.isFireAlarmActive.get()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(shouldWake)
            setTurnScreenOn(shouldWake)
            if (shouldWake) {
                val keyguardManager = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
                keyguardManager?.requestDismissKeyguard(this, null)
            }
        } else {
            @Suppress("DEPRECATION")
            val legacyFlags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            if (shouldWake) {
                window.addFlags(legacyFlags)
            } else {
                window.clearFlags(legacyFlags)
            }
        }

        if (shouldWake) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun dispatchRouteIntent(targetIntent: Intent?) {
        val route = targetIntent?.getStringExtra(FireMonitorService.EXTRA_ROUTE)
        if (!route.isNullOrBlank()) {
            FireMonitorPlugin.deliverRoute(route)
        }
    }
}
