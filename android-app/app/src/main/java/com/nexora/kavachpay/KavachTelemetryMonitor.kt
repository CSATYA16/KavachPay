package com.nexora.kavachpay

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.telecom.TelecomManager
import android.view.Display
import android.view.WindowManager
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.function.Consumer

/**
 * Monitors real Android OS coercion & remote-access signals:
 *  - Active Cellular / VoIP calls via AudioManager.getMode() + TelecomManager.isInCall()
 *  - Active Screen Recording on Android 15+ (API 35+) via WindowManager.addScreenRecordingCallback
 *  - Active Virtual / Presentation / Screen-Mirror displays via DisplayManager.getDisplays()
 */
class KavachTelemetryMonitor(
    private val activity: Activity,
    private val onTelemetryChanged: (TelemetrySnapshot) -> Unit,
) {

    data class TelemetrySnapshot(
        val activeCall: Boolean,
        val callLabel: String,
        val screenSharing: Boolean,
        val screenLabel: String,
        val sdkVersion: Int = Build.VERSION.SDK_INT,
    ) {
        fun toJsonString(): String {
            return JSONObject().apply {
                put("activeCall", activeCall)
                put("callLabel", callLabel)
                put("screenSharing", screenSharing)
                put("screenLabel", screenLabel)
                put("sdkVersion", sdkVersion)
            }.toString()
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val audioManager =
        activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val telecomManager =
        activity.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
    private val displayManager =
        activity.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
    private val windowManager = activity.windowManager

    @Volatile
    private var isScreenRecordingApi35: Boolean = false
    private var screenRecordingCallback: Consumer<Int>? = null

    private var isRunning: Boolean = false
    private var lastEmitted: TelemetrySnapshot? = null

    private val displayListener = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) = emitCurrentState(force = true)
        override fun onDisplayRemoved(displayId: Int) = emitCurrentState(force = true)
        override fun onDisplayChanged(displayId: Int) = emitCurrentState(force = false)
    }

    private val pollRunnable = object : Runnable {
        override fun run() {
            if (!isRunning) return
            emitCurrentState(force = false)
            mainHandler.postDelayed(this, POLL_INTERVAL_MS)
        }
    }

    fun start() {
        if (isRunning) return
        isRunning = true

        displayManager.registerDisplayListener(displayListener, mainHandler)
        registerScreenRecordingCallbackIfSupported()

        // Emit immediate snapshot and start lightweight 1.5s lifecycle-aware poller
        emitCurrentState(force = true)
        mainHandler.postDelayed(pollRunnable, POLL_INTERVAL_MS)
    }

    fun stop() {
        if (!isRunning) return
        isRunning = false
        mainHandler.removeCallbacks(pollRunnable)
        try {
            displayManager.unregisterDisplayListener(displayListener)
        } catch (_: IllegalArgumentException) {
            // Listener already unregistered
        }
        unregisterScreenRecordingCallbackIfSupported()
    }

    fun sampleCurrent(): TelemetrySnapshot {
        val (callActive, callLabel) = detectActiveCall()
        val (screenActive, screenLabel) = detectScreenSharingOrRecording()
        return TelemetrySnapshot(
            activeCall = callActive,
            callLabel = callLabel,
            screenSharing = screenActive,
            screenLabel = screenLabel,
            sdkVersion = Build.VERSION.SDK_INT,
        )
    }

    fun pushSnapshotNow() {
        val snapshot = sampleCurrent()
        lastEmitted = snapshot
        onTelemetryChanged(snapshot)
    }

    private fun emitCurrentState(force: Boolean) {
        val snapshot = sampleCurrent()
        if (force || snapshot != lastEmitted) {
            lastEmitted = snapshot
            onTelemetryChanged(snapshot)
        }
    }

    private fun detectActiveCall(): Pair<Boolean, String> {
        val mode = audioManager.mode
        val modeSignal: Pair<Boolean, String>? = when (mode) {
            AudioManager.MODE_IN_CALL -> true to "Cellular Call"
            AudioManager.MODE_IN_COMMUNICATION -> true to "VoIP / WhatsApp Call"
            else -> null
        }

        val telecomInCall = isTelecomInCallSafely()
        return when {
            modeSignal != null -> modeSignal
            telecomInCall -> true to "Cellular Call"
            else -> false to ""
        }
    }

    @SuppressLint("MissingPermission")
    private fun isTelecomInCallSafely(): Boolean {
        val hasPermission = ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.READ_PHONE_STATE,
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasPermission || telecomManager == null) return false

        return try {
            telecomManager.isInCall
        } catch (_: SecurityException) {
            false
        }
    }

    private fun detectScreenSharingOrRecording(): Pair<Boolean, String> {
        if (isScreenRecordingApi35) {
            return true to "Screen Recording (API 35)"
        }

        val displays = displayManager.displays ?: return false to ""
        val secondaryDisplay = displays.firstOrNull { display ->
            display.displayId != Display.DEFAULT_DISPLAY
        }
        if (secondaryDisplay != null) {
            val isVirtualOrPresentation =
                (secondaryDisplay.flags and Display.FLAG_PRESENTATION) != 0 ||
                    secondaryDisplay.name.contains("virtual", ignoreCase = true) ||
                    secondaryDisplay.name.contains("cast", ignoreCase = true) ||
                    secondaryDisplay.name.contains("mirror", ignoreCase = true)
            val label = if (isVirtualOrPresentation) {
                "Virtual / Cast Display"
            } else {
                "Secondary Display Active"
            }
            return true to label
        }

        return false to ""
    }

    private fun registerScreenRecordingCallbackIfSupported() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return

        val callback = Consumer<Int> { state ->
            isScreenRecordingApi35 =
                state == WindowManager.SCREEN_RECORDING_STATE_VISIBLE
            emitCurrentState(force = true)
        }
        screenRecordingCallback = callback

        try {
            val initialState = windowManager.addScreenRecordingCallback(
                activity.mainExecutor,
                callback,
            )
            isScreenRecordingApi35 =
                initialState == WindowManager.SCREEN_RECORDING_STATE_VISIBLE
        } catch (_: SecurityException) {
            // Permission unavailable on non-standard ROM; DisplayManager fallback remains active
            screenRecordingCallback = null
        }
    }

    private fun unregisterScreenRecordingCallbackIfSupported() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return
        val callback = screenRecordingCallback ?: return
        try {
            windowManager.removeScreenRecordingCallback(callback)
        } catch (_: Exception) {
            // Safe cleanup
        } finally {
            screenRecordingCallback = null
        }
    }

    companion object {
        private const val POLL_INTERVAL_MS = 1500L
    }
}
