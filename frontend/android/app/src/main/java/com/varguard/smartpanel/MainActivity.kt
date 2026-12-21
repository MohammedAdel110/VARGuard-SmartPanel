package com.varguard.smartpanel

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import com.getcapacitor.BridgeActivity
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicReference

class MainActivity : BridgeActivity() {

    companion object {
        private val activeInstance = AtomicReference<WeakReference<MainActivity>?>(null)

        /**
         * Clears lock-screen wake and keep-screen-on flags immediately on the UI thread
         * when FireMonitorService observes a transition to ACKNOWLEDGED or NORMAL.
         */
        fun clearFireWakeFlagsIfActive() {
            val activity = activeInstance.get()?.get() ?: return
            activity.runOnUiThread {
                if (!activity.isFinishing && !activity.isDestroyed) {
                    activity.clearFireWakeFlags()
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // Register custom native FireMonitor plugin before Capacitor initializes the bridge
        registerPlugin(FireMonitorPlugin::class.java)
        super.onCreate(savedInstanceState)
        activeInstance.set(WeakReference(this))

        applyFireWakeFlags(intent)
        dispatchRouteIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)

        applyFireWakeFlags(intent)
        dispatchRouteIntent(intent)
    }

    override fun onDestroy() {
        val current = activeInstance.get()?.get()
        if (current === this) {
            activeInstance.set(null)
        }
        super.onDestroy()
    }

    /**
     * Wakes the screen and shows VARGuard above the lock screen during active fire emergencies.
     * Uses API 27+ setShowWhenLocked / setTurnScreenOn with legacy window flags fallback.
     */
    private fun applyFireWakeFlags(targetIntent: Intent?) {
        val isEmergencyIntent =
            targetIntent?.getBooleanExtra(FireMonitorService.EXTRA_FIRE_EMERGENCY, false) == true
        val shouldWake = isEmergencyIntent || FireMonitorService.isFireAlarmActive.get()

        if (shouldWake) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setShowWhenLocked(true)
                setTurnScreenOn(true)
                val keyguardManager = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
                keyguardManager?.requestDismissKeyguard(this, null)
            } else {
                @Suppress("DEPRECATION")
                window.addFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                        WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                        WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
                )
            }
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            clearFireWakeFlags()
        }
    }

    private fun clearFireWakeFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(false)
            setTurnScreenOn(false)
        } else {
            @Suppress("DEPRECATION")
            window.clearFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        intent?.removeExtra(FireMonitorService.EXTRA_FIRE_EMERGENCY)
    }

    private fun dispatchRouteIntent(targetIntent: Intent?) {
        val route = targetIntent?.getStringExtra(FireMonitorService.EXTRA_ROUTE)
        if (!route.isNullOrBlank()) {
            FireMonitorPlugin.deliverRoute(route)
        }
    }
}
