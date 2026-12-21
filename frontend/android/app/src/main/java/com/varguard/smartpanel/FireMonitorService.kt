package com.varguard.smartpanel

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

/**
 * Persistent foreground service that monitors the VARGuard panel fire alarm state
 * over WebSocket (/ws/live) with a lightweight 3-second REST polling fallback (/api/v1/fire/state).
 *
 * When fire_alarm.state transitions to ACTIVE, it fires a High-Priority Full-Screen Intent
 * notification on the dedicated `varguard_fire_alarm_v1` alarm channel with looping `R.raw.siren`,
 * wakes the screen, and launches/focuses MainActivity directly onto `/mobile?tab=safety`.
 *
 * When fire_alarm.state becomes ACKNOWLEDGED or NORMAL, the emergency notification and alarm
 * sound are cancelled automatically.
 */
class FireMonitorService : Service() {

    companion object {
        private const val TAG = "VARGuardFireMonitor"

        const val PREFS_NAME = "varguard_fire_monitor_prefs"
        const val PREF_SERVER_URL = "server_url"
        const val PREF_AUTH_TOKEN = "auth_token"

        const val ACTION_START = "com.varguard.smartpanel.ACTION_START_FIRE_MONITOR"
        const val ACTION_STOP = "com.varguard.smartpanel.ACTION_STOP_FIRE_MONITOR"
        const val ACTION_SILENCE_ALARM = "com.varguard.smartpanel.ACTION_SILENCE_ALARM"

        const val EXTRA_SERVER_URL = "server_url"
        const val EXTRA_AUTH_TOKEN = "auth_token"
        const val EXTRA_ROUTE = "varguard_route"
        const val EXTRA_FIRE_EMERGENCY = "varguard_fire_emergency"

        const val MONITOR_CHANNEL_ID = "varguard_panel_monitor_silent_v1"
        const val FIRE_ALARM_CHANNEL_ID = "varguard_fire_alarm_v1"

        private const val MONITOR_NOTIFICATION_ID = 1001
        internal const val FIRE_ALARM_NOTIFICATION_ID = 9110
        private const val FIRE_SAFETY_ROUTE = "/mobile?tab=safety"

        private const val POLL_INTERVAL_SECONDS = 3L
        private const val PING_INTERVAL_SECONDS = 15L
        private const val WS_CLOSE_SESSION_REVOKED = 4401

        val isRunning = AtomicBoolean(false)
        val isFireAlarmActive = AtomicBoolean(false)

        fun persistConfig(context: Context, serverUrl: String, token: String?) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(PREF_SERVER_URL, serverUrl.trim().trimEnd('/'))
                .putString(PREF_AUTH_TOKEN, token?.trim().orEmpty())
                .apply()
        }

        fun clearConfig(context: Context) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .clear()
                .apply()
        }
    }

    private lateinit var notificationManager: NotificationManager
    private lateinit var httpClient: OkHttpClient
    private lateinit var scheduler: ScheduledExecutorService

    private val currentServerUrl = AtomicReference("")
    private val currentAuthToken = AtomicReference("")
    private val lastFireState = AtomicReference("NORMAL")
    private val wsConnected = AtomicBoolean(false)
    private val reconnectAttempt = AtomicInteger(0)

    @Volatile
    private var activeWebSocket: WebSocket? = null

    @Volatile
    private var reconnectFuture: ScheduledFuture<*>? = null

    @Volatile
    private var pingFuture: ScheduledFuture<*>? = null

    @Volatile
    private var pollFuture: ScheduledFuture<*>? = null

    override fun onCreate() {
        super.onCreate()
        notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        httpClient = OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS) // required for persistent WebSockets
            .writeTimeout(8, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
        scheduler = Executors.newScheduledThreadPool(2)

        ensureNotificationChannels()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            clearConfig(this)
            cancelFireAlarmNotification()
            MainActivity.clearFireWakeFlagsIfActive()
            stopMonitoringAndSelf()
            return START_NOT_STICKY
        }

        if (intent?.action == ACTION_SILENCE_ALARM) {
            Log.i(TAG, "Silencing active fire alarm notification on user mute request.")
            cancelFireAlarmNotification()
            if (isRunning.get()) {
                return START_STICKY
            }
            stopSelf(startId)
            return START_NOT_STICKY
        }

        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val incomingUrl = intent?.getStringExtra(EXTRA_SERVER_URL)?.trim()?.trimEnd('/')
        val incomingToken = intent?.getStringExtra(EXTRA_AUTH_TOKEN)?.trim()

        val resolvedUrl = if (!incomingUrl.isNullOrBlank()) {
            persistConfig(this, incomingUrl, incomingToken)
            incomingUrl
        } else {
            prefs.getString(PREF_SERVER_URL, "")?.trim()?.trimEnd('/').orEmpty()
        }

        val resolvedToken = if (!incomingUrl.isNullOrBlank()) {
            incomingToken.orEmpty()
        } else {
            prefs.getString(PREF_AUTH_TOKEN, "")?.trim().orEmpty()
        }

        if (resolvedUrl.isBlank()) {
            Log.w(TAG, "FireMonitorService started without serverUrl; stopping cleanly.")
            stopMonitoringAndSelf()
            return START_NOT_STICKY
        }

        val urlChanged = currentServerUrl.getAndSet(resolvedUrl) != resolvedUrl
        val tokenChanged = currentAuthToken.getAndSet(resolvedToken) != resolvedToken

        startAsForeground()
        isRunning.set(true)

        if (urlChanged || tokenChanged || activeWebSocket == null) {
            restartMonitoringLoop()
        }

        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        isRunning.set(false)
        teardownNetwork()
        scheduler.shutdownNow()
        httpClient.dispatcher.executorService.shutdown()
        super.onDestroy()
    }

    private fun startAsForeground() {
        val notification = buildMonitorNotification()
        val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        } else {
            0
        }
        ServiceCompat.startForeground(this, MONITOR_NOTIFICATION_ID, notification, fgsType)
    }

    private fun ensureNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        // 1. Silent low-priority persistent channel for background monitoring status
        val monitorChannel = NotificationChannel(
            MONITOR_CHANNEL_ID,
            "VARGuard Panel Monitor",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Keeps real-time fire safety monitoring active in the background."
            setSound(null, null)
            enableVibration(false)
            enableLights(false)
            setShowBadge(false)
        }
        notificationManager.createNotificationChannel(monitorChannel)

        // 2. High-priority fire emergency alarm channel with custom siren & alarm audio stream
        val sirenUri = Uri.parse("android.resource://$packageName/${R.raw.siren}")
        val alarmAudioAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val fireChannel = NotificationChannel(
            FIRE_ALARM_CHANNEL_ID,
            "VARGuard Fire Emergency Alarm",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Critical full-screen fire emergency siren and lock-screen wake alerts."
            setSound(sirenUri, alarmAudioAttrs)
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 600, 250, 600, 250, 800)
            enableLights(true)
            lightColor = Color.RED
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setBypassDnd(true)
        }
        notificationManager.createNotificationChannel(fireChannel)
    }

    private fun buildMonitorNotification(): Notification {
        val openAppIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentIntent = PendingIntent.getActivity(
            this,
            100,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, MONITOR_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("VARGuard Panel Monitor Active")
            .setContentText("Monitoring live fire safety interlock & panel status")
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(contentIntent)
            .build()
    }

    private fun restartMonitoringLoop() {
        teardownNetwork()
        reconnectAttempt.set(0)
        connectWebSocket()
        startPollingFallback()
    }

    private fun teardownNetwork() {
        reconnectFuture?.cancel(false)
        reconnectFuture = null
        pingFuture?.cancel(false)
        pingFuture = null
        pollFuture?.cancel(false)
        pollFuture = null

        wsConnected.set(false)
        try {
            activeWebSocket?.close(1000, "Restarting monitor")
        } catch (_: Exception) {
        }
        activeWebSocket = null
    }

    private fun buildWsUrl(httpBaseUrl: String): String {
        val trimmed = httpBaseUrl.trim().trimEnd('/')
        val wsBase = when {
            trimmed.startsWith("https://", ignoreCase = true) ->
                "wss://" + trimmed.substring("https://".length)
            trimmed.startsWith("http://", ignoreCase = true) ->
                "ws://" + trimmed.substring("http://".length)
            else -> "wss://$trimmed"
        }
        return "$wsBase/ws/live"
    }

    private fun connectWebSocket() {
        val baseUrl = currentServerUrl.get()
        if (baseUrl.isBlank()) return

        val token = currentAuthToken.get()
        val wsUrl = buildWsUrl(baseUrl)
        val reqBuilder = Request.Builder().url(wsUrl)
        if (token.isNotBlank()) {
            reqBuilder.header("Authorization", "Bearer $token")
        }

        val listener = object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                wsConnected.set(true)
                reconnectAttempt.set(0)
                Log.i(TAG, "Connected to panel WebSocket: $wsUrl")

                pingFuture?.cancel(false)
                pingFuture = scheduler.scheduleWithFixedDelay({
                    if (wsConnected.get()) {
                        try {
                            webSocket.send("ping")
                        } catch (_: Exception) {
                        }
                    }
                }, PING_INTERVAL_SECONDS, PING_INTERVAL_SECONDS, TimeUnit.SECONDS)
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                handleWebSocketFrame(text)
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                if (activeWebSocket === webSocket && code == WS_CLOSE_SESSION_REVOKED) {
                    handleSessionRevoked(reason)
                    return
                }
                webSocket.close(1000, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (activeWebSocket === webSocket) {
                    if (code == WS_CLOSE_SESSION_REVOKED) {
                        handleSessionRevoked(reason)
                        return
                    }
                    wsConnected.set(false)
                    pingFuture?.cancel(false)
                    scheduleWsReconnect()
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (activeWebSocket === webSocket) {
                    wsConnected.set(false)
                    pingFuture?.cancel(false)
                    Log.w(TAG, "WebSocket disconnected (${t.message}); using 3s REST fallback.")
                    scheduleWsReconnect()
                }
            }
        }

        try {
            activeWebSocket = httpClient.newWebSocket(reqBuilder.build(), listener)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to open WebSocket: ${e.message}")
            wsConnected.set(false)
            scheduleWsReconnect()
        }
    }

    private fun scheduleWsReconnect() {
        if (!isRunning.get()) return
        reconnectFuture?.cancel(false)
        val attempt = reconnectAttempt.getAndIncrement().coerceAtMost(5)
        val delaySec = (2L shl attempt).coerceAtMost(30L)
        reconnectFuture = scheduler.schedule({
            if (isRunning.get() && !wsConnected.get()) {
                connectWebSocket()
            }
        }, delaySec, TimeUnit.SECONDS)
    }

    /**
     * Lightweight 3-second REST fallback when WebSocket is disconnected.
     */
    private fun startPollingFallback() {
        pollFuture?.cancel(false)
        pollFuture = scheduler.scheduleWithFixedDelay({
            if (!isRunning.get() || wsConnected.get()) return@scheduleWithFixedDelay
            pollFireStateOnce()
        }, 1L, POLL_INTERVAL_SECONDS, TimeUnit.SECONDS)
    }

    private fun pollFireStateOnce() {
        val baseUrl = currentServerUrl.get()
        if (baseUrl.isBlank()) return

        val reqBuilder = Request.Builder()
            .url("$baseUrl/api/v1/fire/state")
            .header("Accept", "application/json")
        val token = currentAuthToken.get()
        if (token.isNotBlank()) {
            reqBuilder.header("Authorization", "Bearer $token")
        }

        try {
            val pollClient = httpClient.newBuilder()
                .readTimeout(5, TimeUnit.SECONDS)
                .build()
            pollClient.newCall(reqBuilder.build()).execute().use { resp ->
                if (!resp.isSuccessful) return
                val body = resp.body?.string() ?: return
                val json = JSONObject(body)
                val state = json.optString("state", "")
                val zone = json.optString("zone", "").takeIf { it.isNotBlank() && it != "null" }
                val smokePpm = if (json.isNull("smoke_level_ppm")) null else json.optDouble("smoke_level_ppm")
                if (state.isNotBlank()) {
                    evaluateFireState(state, zone, smokePpm)
                }
            }
        } catch (_: Exception) {
            // Silent retry on next 3-second tick
        }
    }

    private fun handleWebSocketFrame(raw: String) {
        try {
            val envelope = JSONObject(raw)
            val event = envelope.optString("event", "")
            val data = envelope.optJSONObject("data") ?: return

            when (event) {
                "snapshot" -> {
                    val fireObj = data.optJSONObject("fire_alarm") ?: return
                    val state = fireObj.optString("state", "")
                    val zone = fireObj.optString("zone", "").takeIf { it.isNotBlank() && it != "null" }
                    val smokePpm = if (fireObj.isNull("smoke_level_ppm")) null else fireObj.optDouble("smoke_level_ppm")
                    if (state.isNotBlank()) {
                        evaluateFireState(state, zone, smokePpm)
                    }
                }

                "fire_alarm_update" -> {
                    val state = data.optString("state", "")
                    val zone = data.optString("zone", "").takeIf { it.isNotBlank() && it != "null" }
                    val smokePpm = if (data.isNull("smoke_level_ppm")) null else data.optDouble("smoke_level_ppm")
                    if (state.isNotBlank()) {
                        evaluateFireState(state, zone, smokePpm)
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Ignored malformed WS payload: ${e.message}")
        }
    }

    private fun evaluateFireState(rawState: String, zone: String?, smokePpm: Double?) {
        val nextState = rawState.trim().uppercase()
        val prevState = lastFireState.getAndSet(nextState)

        when (nextState) {
            "ACTIVE" -> {
                isFireAlarmActive.set(true)
                if (prevState != "ACTIVE") {
                    Log.w(TAG, "CRITICAL FIRE ALARM TRANSITION ($prevState -> ACTIVE) — triggering emergency wake!")
                    triggerFireEmergencyAlert(zone, smokePpm)
                }
            }

            "ACKNOWLEDGED", "NORMAL" -> {
                isFireAlarmActive.set(false)
                if (prevState == "ACTIVE") {
                    Log.i(TAG, "Fire alarm cleared to $nextState — cancelling emergency notification & siren.")
                }
                cancelFireAlarmNotification()
                MainActivity.clearFireWakeFlagsIfActive()
            }
        }
    }

    private fun triggerFireEmergencyAlert(zone: String?, smokePpm: Double?) {
        ensureNotificationChannels()
        wakeDeviceScreen()

        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            putExtra(EXTRA_ROUTE, FIRE_SAFETY_ROUTE)
            putExtra(EXTRA_FIRE_EMERGENCY, true)
        }

        val fullScreenPendingIntent = PendingIntent.getActivity(
            this,
            911,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val zoneText = zone ?: "Main Capacitor Compartment"
        val smokeDetail = if (smokePpm != null && !smokePpm.isNaN()) {
            " • Smoke ${smokePpm.toInt()} ppm"
        } else {
            ""
        }

        val sirenUri = Uri.parse("android.resource://$packageName/${R.raw.siren}")
        val notification = NotificationCompat.Builder(this, FIRE_ALARM_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("CRITICAL FIRE ALARM — VARGuard")
            .setContentText("Zone: $zoneText$smokeDetail — Tap to open Fire Interlock Control")
            .setStyle(
                NotificationCompat.BigTextStyle().bigText(
                    "CRITICAL FIRE EMERGENCY DETECTED ($zoneText$smokeDetail). Immediate intervention required. Open Fire Safety Interlock to acknowledge and silence alarm."
                )
            )
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setSound(sirenUri)
            .setVibrate(longArrayOf(0, 600, 250, 600, 250, 800))
            .setColor(Color.RED)
            .setContentIntent(fullScreenPendingIntent)
            .setFullScreenIntent(fullScreenPendingIntent, true)
            .build()

        // Loop alarm sound & vibration continuously until acknowledged or reset
        notification.flags = notification.flags or Notification.FLAG_INSISTENT or Notification.FLAG_NO_CLEAR

        try {
            notificationManager.notify(FIRE_ALARM_NOTIFICATION_ID, notification)
        } catch (se: SecurityException) {
            Log.e(TAG, "POST_NOTIFICATIONS permission not granted: ${se.message}")
        }

        // Also deliver route to active WebView & bring MainActivity forward when permitted
        FireMonitorPlugin.deliverRoute(FIRE_SAFETY_ROUTE)
        try {
            startActivity(launchIntent)
        } catch (e: Exception) {
            Log.d(TAG, "Background activity launch deferred to FullScreenIntent: ${e.message}")
        }
    }

    private fun cancelFireAlarmNotification() {
        try {
            notificationManager.cancel(FIRE_ALARM_NOTIFICATION_ID)
        } catch (_: Exception) {
        }
    }

    @Suppress("DEPRECATION")
    private fun wakeDeviceScreen() {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            val wakeLock = pm.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK or
                    PowerManager.ACQUIRE_CAUSES_WAKEUP or
                    PowerManager.ON_AFTER_RELEASE,
                "varguard:FireEmergencyWakeLock"
            )
            wakeLock.acquire(10_000L)
        } catch (e: Exception) {
            Log.w(TAG, "Could not acquire wake lock: ${e.message}")
        }
    }

    private fun handleSessionRevoked(reason: String) {
        Log.w(TAG, "WebSocket closed with 4401 (session revoked/deactivated: $reason) — stopping monitor.")
        clearConfig(this)
        cancelFireAlarmNotification()
        MainActivity.clearFireWakeFlagsIfActive()
        stopMonitoringAndSelf()
    }

    private fun stopMonitoringAndSelf() {
        isRunning.set(false)
        isFireAlarmActive.set(false)
        teardownNetwork()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }
}
