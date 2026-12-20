package com.nexora.kavachpay

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.util.Locale

class MainActivity : AppCompatActivity(), TextToSpeech.OnInitListener {

    private lateinit var webView: WebView
    private lateinit var telemetryMonitor: KavachTelemetryMonitor
    private var textToSpeech: TextToSpeech? = null
    private var ttsReady: Boolean = false
    private var pageLoaded: Boolean = false

    @Volatile
    private var latestSnapshot: KavachTelemetryMonitor.TelemetrySnapshot =
        KavachTelemetryMonitor.TelemetrySnapshot(
            activeCall = false,
            callLabel = "",
            screenSharing = false,
            screenLabel = "",
        )

    private val phoneStatePermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) {
        // Regardless of grant/deny, AudioManager + DisplayManager + API 35 callbacks continue cleanly
        telemetryMonitor.pushSnapshotNow()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.WHITE)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(Color.WHITE)
        }
        rootContainer.addView(webView)
        setContentView(rootContainer)

        // Apply safe edge-to-edge padding so system bars never overlap the UPI header/bottom nav
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(
                systemBars.left,
                systemBars.top,
                systemBars.right,
                systemBars.bottom,
            )
            insets
        }

        textToSpeech = TextToSpeech(this, this)

        telemetryMonitor = KavachTelemetryMonitor(this) { snapshot ->
            latestSnapshot = snapshot
            pushTelemetryToWebView(snapshot)
        }

        configureWebView()
        requestPhoneStatePermissionIfNeeded()

        // Subtle debug shortcut: long-press the WebView to switch target server URL (e.g. local LAN Wi-Fi)
        webView.setOnLongClickListener {
            showDebugUrlDialog()
            true
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )

        webView.loadUrl(getConfiguredAppUrl())
    }

    override fun onStart() {
        super.onStart()
        telemetryMonitor.start()
    }

    override fun onStop() {
        telemetryMonitor.stop()
        super.onStop()
    }

    override fun onDestroy() {
        telemetryMonitor.stop()
        textToSpeech?.stop()
        textToSpeech?.shutdown()
        textToSpeech = null
        webView.removeJavascriptInterface(BRIDGE_NAME)
        webView.destroy()
        super.onDestroy()
    }

    override fun onInit(status: Int) {
        ttsReady = status == TextToSpeech.SUCCESS
        if (ttsReady) {
            textToSpeech?.language = Locale("en", "IN")
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            userAgentString = "$userAgentString KavachPayAndroid/1.0"
        }

        webView.addJavascriptInterface(KavachAndroidBridge(), BRIDGE_NAME)
        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?,
            ): Boolean = false

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pageLoaded = true
                telemetryMonitor.pushSnapshotNow()
            }
        }
    }

    private fun pushTelemetryToWebView(snapshot: KavachTelemetryMonitor.TelemetrySnapshot) {
        if (!pageLoaded) return
        val jsonPayload = snapshot.toJsonString()
        val js =
            "window.kavachUpdateNativeTelemetry && window.kavachUpdateNativeTelemetry($jsonPayload);"
        runOnUiThread {
            webView.evaluateJavascript(js, null)
        }
    }

    private fun requestPhoneStatePermissionIfNeeded() {
        val granted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.READ_PHONE_STATE,
        ) == PackageManager.PERMISSION_GRANTED
        if (!granted) {
            phoneStatePermissionLauncher.launch(Manifest.permission.READ_PHONE_STATE)
        }
    }

    private fun getConfiguredAppUrl(): String {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(PREF_APP_URL, DEFAULT_APP_URL) ?: DEFAULT_APP_URL
    }

    private fun showDebugUrlDialog() {
        val input = EditText(this).apply {
            setText(getConfiguredAppUrl())
            hint = DEFAULT_APP_URL
            setSingleLine(true)
            setPadding(48, 32, 48, 32)
        }

        AlertDialog.Builder(this)
            .setTitle("KavachPay Server URL")
            .setMessage("Switch target URL for local Wi-Fi or staging demos:")
            .setView(input)
            .setPositiveButton("Load") { _, _ ->
                val url = input.text.toString().trim().ifEmpty { DEFAULT_APP_URL }
                getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(PREF_APP_URL, url)
                    .apply()
                pageLoaded = false
                webView.loadUrl(url)
            }
            .setNeutralButton("Reset Default") { _, _ ->
                getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .remove(PREF_APP_URL)
                    .apply()
                pageLoaded = false
                webView.loadUrl(DEFAULT_APP_URL)
                Toast.makeText(this, "Reset to production URL", Toast.LENGTH_SHORT).show()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun speakNative(text: String, langCode: String) {
        if (!ttsReady || text.isBlank()) return
        val locale = when (langCode.lowercase(Locale.ROOT)) {
            "hi", "hi-in" -> Locale("hi", "IN")
            "mr", "mr-in" -> Locale("mr", "IN")
            else -> Locale("en", "IN")
        }
        runOnUiThread {
            textToSpeech?.apply {
                stop()
                language = locale
                setSpeechRate(0.96f)
                speak(text, TextToSpeech.QUEUE_FLUSH, null, "kavach_alert_${System.currentTimeMillis()}")
            }
        }
    }

    private fun stopNativeSpeech() {
        runOnUiThread {
            textToSpeech?.stop()
        }
    }

    inner class KavachAndroidBridge {

        @JavascriptInterface
        fun isNativeApp(): Boolean = true

        @JavascriptInterface
        fun speak(text: String, lang: String) {
            speakNative(text, lang)
        }

        @JavascriptInterface
        fun stopSpeaking() {
            stopNativeSpeech()
        }

        @JavascriptInterface
        fun getLatestTelemetryJson(): String = latestSnapshot.toJsonString()
    }

    companion object {
        private const val BRIDGE_NAME = "KavachAndroidBridge"
        private const val DEFAULT_APP_URL = "https://kavach-pay-one.vercel.app/?mode=mobile"
        private const val PREFS_NAME = "kavachpay_prefs"
        private const val PREF_APP_URL = "app_url"
    }
}
