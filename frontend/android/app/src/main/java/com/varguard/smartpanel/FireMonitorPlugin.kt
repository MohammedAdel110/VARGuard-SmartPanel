package com.varguard.smartpanel

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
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
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicReference

@CapacitorPlugin(
    name = "FireMonitor",
    permissions = [
        Permission(
            alias = "notifications",
            strings = [Manifest.permission.POST_NOTIFICATIONS]
        )
    ]
)
class FireMonitorPlugin : Plugin() {

    companion object {
        private val activeInstance = AtomicReference<WeakReference<FireMonitorPlugin>?>(null)
        private val pendingRoute = AtomicReference<String?>(null)

        fun deliverRoute(route: String) {
            val clean = route.trim()
            if (clean.isEmpty()) return
            pendingRoute.set(clean)

            val plugin = activeInstance.get()?.get()
            if (plugin != null) {
                val payload = JSObject()
                payload.put("route", clean)
                plugin.emitFireRoute(payload)
            }
        }
    }

    override fun load() {
        super.load()
        activeInstance.set(WeakReference(this))
    }

    override fun handleOnDestroy() {
        val current = activeInstance.get()?.get()
        if (current === this) {
            activeInstance.set(null)
        }
        super.handleOnDestroy()
    }

    internal fun emitFireRoute(payload: JSObject) {
        notifyListeners("fireRoute", payload, true)
    }

    @PluginMethod
    fun start(call: PluginCall) {
        val serverUrl = call.getString("serverUrl")?.trim()?.trimEnd('/').orEmpty()
        val token = call.getString("token")?.trim().orEmpty()

        if (serverUrl.isBlank()) {
            call.reject("serverUrl is required to start FireMonitorService.")
            return
        }

        val intent = Intent(context, FireMonitorService::class.java).apply {
            action = FireMonitorService.ACTION_START
            putExtra(FireMonitorService.EXTRA_SERVER_URL, serverUrl)
            putExtra(FireMonitorService.EXTRA_AUTH_TOKEN, token)
        }

        try {
            ContextCompat.startForegroundService(context, intent)
            val result = JSObject()
            result.put("running", true)
            call.resolve(result)
        } catch (e: Exception) {
            call.reject("Failed to start FireMonitorService: ${e.message}", e)
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        val intent = Intent(context, FireMonitorService::class.java).apply {
            action = FireMonitorService.ACTION_STOP
        }
        try {
            context.startService(intent)
        } catch (_: Exception) {
            context.stopService(Intent(context, FireMonitorService::class.java))
        }
        FireMonitorService.clearConfig(context)

        val result = JSObject()
        result.put("running", false)
        call.resolve(result)
    }

    @PluginMethod
    fun silenceAlarm(call: PluginCall) {
        val intent = Intent(context, FireMonitorService::class.java).apply {
            action = FireMonitorService.ACTION_SILENCE_ALARM
        }
        try {
            context.startService(intent)
        } catch (_: Exception) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.cancel(FireMonitorService.FIRE_ALARM_NOTIFICATION_ID)
        }

        val result = JSObject()
        result.put("silenced", true)
        call.resolve(result)
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notificationsGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getPermissionState("notifications") == PermissionState.GRANTED &&
                NotificationManagerCompat.from(context).areNotificationsEnabled()
        } else {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        }

        val canUseFullScreenIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            nm.canUseFullScreenIntent()
        } else {
            notificationsGranted
        }

        val result = JSObject()
        result.put("running", FireMonitorService.isRunning.get())
        result.put("notificationsGranted", notificationsGranted)
        result.put("canUseFullScreenIntent", canUseFullScreenIntent)
        result.put("sdkInt", Build.VERSION.SDK_INT)
        result.put("pendingRoute", pendingRoute.get())
        call.resolve(result)
    }

    @PluginMethod
    fun requestNotificationPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            val result = JSObject()
            result.put("granted", NotificationManagerCompat.from(context).areNotificationsEnabled())
            call.resolve(result)
            return
        }

        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            val result = JSObject()
            result.put("granted", true)
            call.resolve(result)
            return
        }

        requestPermissionForAlias("notifications", call, "notificationsPermsCallback")
    }

    @PermissionCallback
    fun notificationsPermsCallback(call: PluginCall) {
        val granted = getPermissionState("notifications") == PermissionState.GRANTED
        val result = JSObject()
        result.put("granted", granted)
        call.resolve(result)
    }

    @PluginMethod
    fun openFullScreenIntentSettings(call: PluginCall) {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
                data = Uri.parse("package:${context.packageName}")
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            }
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${context.packageName}")
            }
        }

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            // Fallback to general app details settings
            try {
                val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(fallback)
                call.resolve()
            } catch (ex: Exception) {
                call.reject("Unable to open Android notification settings: ${ex.message}", ex)
            }
        }
    }

    @PluginMethod
    fun consumePendingRoute(call: PluginCall) {
        val route = pendingRoute.getAndSet(null)
        val result = JSObject()
        result.put("route", route)
        call.resolve(result)
    }
}
