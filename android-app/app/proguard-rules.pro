# Preserve JavascriptInterface methods for KavachPay WebView bridge
-keepclassmembers class com.nexora.kavachpay.MainActivity$KavachAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
