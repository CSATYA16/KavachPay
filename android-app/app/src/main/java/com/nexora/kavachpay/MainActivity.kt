package com.nexora.kavachpay

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.util.Locale

class MainActivity : AppCompatActivity(), TextToSpeech.OnInitListener {

    private lateinit var webView: WebView
    private lateinit var telemetryMonitor: KavachTelemetryMonitor
    private var splashOverlay: View? = null
    private val splashHandler = Handler(Looper.getMainLooper())
    private var splashDismissRunnable: Runnable? = null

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

        title = getString(R.string.app_branding)

        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#1E1B4B"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        // Wrapper holding the WebView inside safe system bar insets
        val webContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.WHITE)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(Color.WHITE)
        }
        webContainer.addView(webView)
        rootContainer.addView(webContainer)

        // Edge-to-edge native launch splash overlay (fades out after 1.4s while WebView loads underneath)
        val splashView = buildSplashOverlay()
        splashOverlay = splashView
        rootContainer.addView(splashView)

        setContentView(rootContainer)

        // Use light status bar icons while the deep cobalt splash is visible
        val insetsController = WindowInsetsControllerCompat(window, rootContainer)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        // Apply safe system bar padding to webContainer so UPI header/nav never overlap system bars,
        // while the cobalt splash bleeds cleanly edge-to-edge.
        ViewCompat.setOnApplyWindowInsetsListener(webContainer) { view, insets ->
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
        scheduleSplashDismiss(rootContainer, insetsController)
    }

    private fun buildSplashOverlay(): FrameLayout {
        val density = resources.displayMetrics.density
        fun dp(value: Int): Int = (value * density).toInt()

        val backdrop = GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(
                Color.parseColor("#0F172A"),
                Color.parseColor("#1E1B4B"),
                Color.parseColor("#312E81"),
            ),
        )

        val overlay = FrameLayout(this).apply {
            background = backdrop
            isClickable = true
            isFocusable = true
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }

        val centerColumn = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER,
            )
            alpha = 0f
            scaleX = 0.94f
            scaleY = 0.94f
        }

        val emblemFrame = FrameLayout(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#244F46E5"))
                setStroke(dp(1), Color.parseColor("#4D34D399"))
            }
            layoutParams = LinearLayout.LayoutParams(dp(116), dp(116)).apply {
                bottomMargin = dp(20)
            }
        }

        val emblemIcon = ImageView(this).apply {
            setImageResource(R.drawable.ic_launcher_foreground)
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = getString(R.string.app_branding)
            layoutParams = FrameLayout.LayoutParams(dp(100), dp(100), Gravity.CENTER)
        }
        emblemFrame.addView(emblemIcon)
        centerColumn.addView(emblemFrame)

        val titleText = TextView(this).apply {
            text = getString(R.string.app_name)
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 30f)
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            letterSpacing = 0.02f
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                bottomMargin = dp(12)
            }
        }
        centerColumn.addView(titleText)

        // Emerald-accented "Secured by KavachPay" pill
        val badgePill = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(14), dp(7), dp(16), dp(7))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(999).toFloat()
                setColor(Color.parseColor("#2410B981"))
                setStroke(dp(1), Color.parseColor("#8034D399"))
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
        }

        val dotView = View(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#34D399"))
            }
            layoutParams = LinearLayout.LayoutParams(dp(7), dp(7)).apply {
                marginEnd = dp(8)
            }
        }

        val badgeText = TextView(this).apply {
            text = getString(R.string.splash_badge)
            setTextColor(Color.parseColor("#A7F3D0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            letterSpacing = 0.02f
        }

        badgePill.addView(dotView)
        badgePill.addView(badgeText)
        centerColumn.addView(badgePill)

        overlay.addView(centerColumn)

        val footerText = TextView(this).apply {
            text = getString(R.string.splash_tagline)
            setTextColor(Color.parseColor("#A5B4FC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL,
            ).apply {
                bottomMargin = dp(48)
            }
        }
        overlay.addView(footerText)

        // Crisp subtle entrance animation
        centerColumn.animate()
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(320L)
            .start()

        return overlay
    }

    private fun scheduleSplashDismiss(
        rootContainer: FrameLayout,
        insetsController: WindowInsetsControllerCompat,
    ) {
        val dismissTask = Runnable {
            val view = splashOverlay ?: return@Runnable
            rootContainer.setBackgroundColor(Color.WHITE)
            insetsController.isAppearanceLightStatusBars = true
            insetsController.isAppearanceLightNavigationBars = true

            view.animate()
                .alpha(0f)
                .setDuration(260L)
                .withEndAction {
                    rootContainer.removeView(view)
                    splashOverlay = null
                }
                .start()
        }
        splashDismissRunnable = dismissTask
        splashHandler.postDelayed(dismissTask, SPLASH_DURATION_MS)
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
        splashDismissRunnable?.let { splashHandler.removeCallbacks(it) }
        splashDismissRunnable = null
        splashOverlay = null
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
            userAgentString = "$userAgentString BharatFlowAndroid/1.0 KavachPayAndroid/1.0"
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
            .setTitle(getString(R.string.app_branding))
            .setMessage("Switch target server URL for local Wi-Fi or staging demos:")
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
        private const val SPLASH_DURATION_MS = 1400L
    }
}
