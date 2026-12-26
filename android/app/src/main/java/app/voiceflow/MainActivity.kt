package app.voiceflow

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.view.WindowInsets
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject

/** The app's screen: the same interface as on a PC, laid out for a phone. */
class MainActivity : Activity(), Core.Listener {
    private lateinit var core: Core; private lateinit var web: WebView
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b); core = Core.get(this); web = WebView(this); web.settings.javaScriptEnabled = true; web.settings.allowFileAccess = true; web.setBackgroundColor(0xFFF6F4EE.toInt()); web.addJavascriptInterface(Bridge(), "Native")
        web.webViewClient = object : WebViewClient() { override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = true }
        web.setOnApplyWindowInsetsListener { v, i -> if (Build.VERSION.SDK_INT >= 30) { val s = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime() or WindowInsets.Type.displayCutout()); (v.parent as? View)?.setPadding(s.left, s.top, s.right, s.bottom) }; i }
        setContentView(web); (web.parent as View).setBackgroundColor(0xFFF6F4EE.toInt()); web.loadUrl(core.url("index.html")); core.listeners.add(this)
    }
    override fun onResume() { super.onResume(); core.refresh() }
    override fun onDestroy() { core.listeners.remove(this); web.destroy(); super.onDestroy() }
    override fun onRequestPermissionsResult(c: Int, p: Array<out String>, r: IntArray) { core.refresh(); if (r.isNotEmpty() && r[0] != 0 && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) details() }
    override fun reload() = web.loadUrl(core.url("index.html"))
    override fun state(json: String) = web.evaluateJavascript("window.fromNative&&fromNative('state',$json)", null)
    override fun answer(id: Int, json: String) = web.evaluateJavascript("answer($id,$json)", null)
    private fun details() = startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
    private inner class Bridge {
        @JavascriptInterface fun ask(id: Int, name: String, args: String) = core.ask(id, name, args)
        @JavascriptInterface fun copy(s: String) = runOnUiThread { (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Voice Flow", s)) }
        @JavascriptInterface fun allow(what: String) = runOnUiThread { when (what) { "mic" -> requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 1); "typing" -> startActivity(Intent(if (BuildConfig.FLOATING) Settings.ACTION_ACCESSIBILITY_SETTINGS else Settings.ACTION_INPUT_METHOD_SETTINGS)); "keyboard" -> (getSystemService(INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager).showInputMethodPicker(); "details" -> details() } }
    }
}
