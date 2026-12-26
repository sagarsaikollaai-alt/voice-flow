package app.voiceflow

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/** The sound of one dictation. Grows while the person speaks; engines read stretches of it. */
class Recording {
    @Volatile var data = FloatArray(16000 * 30); @Volatile var size = 0
    fun add(x: ShortArray, n: Int) { if (size + n > data.size) data = data.copyOf(maxOf(data.size * 2, size + n)); for (i in 0 until n) data[size + i] = x[i] / 32768f; size += n }
}

/** One per app: runs the shared rules (assets/core.js) in a hidden page, and does for them what a page cannot: engines, files, downloads. */
@SuppressLint("StaticFieldLeak", "SetJavaScriptEnabled")
class Core private constructor(private val app: Context) {
    companion object { private var one: Core? = null; fun get(c: Context) = one ?: Core(c.applicationContext).also { one = it }; const val TAG = "VoiceFlow" }

    interface Listener { fun state(json: String) {} ; fun answer(id: Int, json: String) {} ; fun finished(text: String, error: String) {} ; fun reload() {} }
    val listeners = LinkedHashSet<Listener>()
    val main = Handler(Looper.getMainLooper())
    @Volatile var settings = JSONObject(); private set
    @Volatile var recording = Recording()
    var typing = false
    private var page: WebView? = null; private var up = false; private val early = ArrayList<String>()
    private val memory = ActivityManager.MemoryInfo().also { (app.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(it) }.totalMem
    val models = File(app.filesDir, "models").apply { mkdirs() }
    private val dataFile = File(app.filesDir, "data.json"); private val logFile = File(app.filesDir, "voiceflow.log")
    private val english = Executors.newSingleThreadExecutor(); private val native = Executors.newSingleThreadExecutor(); private val heavy = Executors.newSingleThreadExecutor(); private val net = Executors.newSingleThreadExecutor(); private val small = Executors.newSingleThreadExecutor()
    private val handles = HashMap<String, Long>()
    // Fast processor cores only: the slow ones hold the others up.
    private val threads = run { val f = (0 until Runtime.getRuntime().availableProcessors()).map { try { File("/sys/devices/system/cpu/cpu$it/cpufreq/cpuinfo_max_freq").readText().trim().toLong() } catch (e: Exception) { 0L } }; val top = f.maxOrNull() ?: 0L; (if (top == 0L) f.size / 2 else f.count { it >= top * 0.8 }).coerceIn(2, 4) }

    private var web: File? = Updates.choose(app) // a newer version of the pages, if one was fetched
    val version get() = web?.name ?: BuildConfig.VERSION_NAME
    fun url(page: String) = web?.let { "file://" + File(it, page).path } ?: "file:///android_asset/$page"
    private fun data(n: String) = web?.let { File(it, n) }?.takeIf { it.exists() }?.readBytes() ?: app.assets.open(n).readBytes()
    /** Starts the pages again from the newest version on the phone. */
    private fun again() { main.post { web = Updates.choose(app); page?.destroy(); open(); for (l in listeners.toList()) l.reload() } }

    init { open() }
    private fun open() {
        up = false; page = WebView(app).apply {
            settings.javaScriptEnabled = true; settings.allowFileAccess = true; addJavascriptInterface(Bridge(), "Native")
            setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
            webViewClient = object : WebViewClient() { override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { log("page restarted"); v.destroy(); if (page === v) { open(); for (l in listeners.toList()) l.finished("", "Please say that again") }; return true } }
            loadUrl(url("core.html"))
        }
        // A fetched version that does not start is dropped.
        val now = page; if (web != null) main.postDelayed({ if (page === now && !up) { log("version $version did not start"); Updates.drop(app); web = null; page?.destroy(); open(); for (l in listeners.toList()) l.reload() } }, 15_000L)
    }
    fun js(code: String) { main.post { if (up) page?.evaluateJavascript(code, null) else synchronized(early) { early.add(code) } } }
    private fun q(s: String) = JSONObject.quote(s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    fun log(s: String) { Log.i(TAG, s); try { if (logFile.length() > 500_000) logFile.delete(); logFile.appendText("${java.time.Instant.now()} $s\n") } catch (_: Exception) {} }

    /** Tells the rules what this phone allows and which downloads are here. */
    fun refresh() {
        val imm = app.getSystemService(Context.INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager; val keys = try { imm.enabledInputMethodList.any { it.packageName == app.packageName } } catch (e: Exception) { false }
        val mic = app.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        net.execute {
            val own = try { unpackEnglish(); true } catch (e: Exception) { log("english: ${e.message}"); false }
            val list = JSONArray(String(data("models.json"))); val missing = JSONArray()
            for (i in 0 until list.length()) { val f = list.getJSONObject(i); if (File(models, f.getString("to")).length() != f.optLong("raw", f.getLong("size"))) missing.put(f.getString("to")) }
            js("Core.update(" + JSONObject().put("memory", memory).put("mic", mic).put("typing", if (BuildConfig.FLOATING) typing else keys).put("floating", BuildConfig.FLOATING).put("missing", missing).put("english", own).put("version", version) + ")")
        }
    }
    /** English comes inside the app. The engine needs real files, so it is unpacked once. */
    private fun unpackEnglish() {
        val own = JSONObject(String(app.assets.open("english.json").readBytes()))
        for (n in own.keys()) { val f = File(models, n); if (f.length() == own.getLong(n)) continue; f.parentFile!!.mkdirs(); val t = File(f.path + ".tmp"); app.assets.open(n).use { i -> t.outputStream().use { o -> i.copyTo(o, 1 shl 18) } }; if (t.length() != own.getLong(n) || !t.renameTo(f)) throw java.io.IOException("not enough space on this phone") }
    }
    fun ask(id: Int, name: String, args: String) = js("Core.ask($id,${q(name)},${q(args)})")

    // ---- engines: loaded when first needed, let go after a while so the phone gets its memory back ----
    private fun handle(what: String): Long = synchronized(handles) { handles[what] } ?: run {
        val t = System.currentTimeMillis(); fun d(n: String) = File(models, n).absolutePath.toByteArray()
        val h = when (what) { "translate" -> Engine.translateLoad(d("translate"), app.assets.open("translate.vocab").readBytes(), threads); "write" -> Engine.writerLoad(d("write/qwen3.5-0.8b-q4.gguf"), app.applicationInfo.nativeLibraryDir.toByteArray(), threads); else -> Engine.speechLoad(d(what), what == "en", threads) }
        synchronized(handles) { handles[what] = h }; log("loaded $what in ${System.currentTimeMillis() - t} ms"); h
    }
    private fun lane(what: String) = when (what) { "en" -> english; "te", "hi" -> native; else -> heavy }
    private fun drop(what: String) = lane(what).execute { val h = synchronized(handles) { handles.remove(what) } ?: return@execute; when (what) { "translate" -> Engine.translateFree(h); "write" -> Engine.writerFree(h); else -> Engine.speechFree(h) }; log("released $what") }
    private val rest = Runnable { for (w in listOf("en", "te", "hi", "translate", "write")) drop(w) }
    private val lighter = Runnable { drop("write"); drop("translate") } // the largest ones go first on a small phone
    fun used() { main.removeCallbacks(lighter); if (memory < 5_000_000_000) main.postDelayed(lighter, 45_000L); main.removeCallbacks(rest); main.postDelayed(rest, if (memory < 5_000_000_000) 4 * 60_000L else 20 * 60_000L) }
    /** The person put the cursor in a text field: get the speech models ready, so the first words come fast. */
    fun warm() { used(); val packs = settings.optJSONArray("packs") ?: return; if (!settings.optBoolean("ready")) return; for (i in 0 until packs.length()) { val p = packs.getString(i); if (p == "en" || p == "te" || p == "hi") lane(p).execute { try { handle(p) } catch (e: Throwable) { log("load $p: ${e.message}") } } } }

    private var pausing = false
    private fun run(id: Int, what: String, a: JSONObject) {
        val role = a.optString("role"); val rec = recording; val where = when (what) { "speech" -> lane(role); "download" -> net; "check", "update", "open" -> small; "remove" -> lane(a.getString("pack")); else -> heavy }
        where.execute {
            var out = "null"; var error = ""
            try {
                when (what) {
                    "speech" -> out = q(String(Engine.speechRun(handle(role), rec.data, a.getInt("from").coerceAtLeast(0), a.getInt("to").coerceAtMost(rec.size), a.getInt("lead"), a.getInt("tail"))))
                    "translate" -> { if (memory < 5_000_000_000) drop("write"); out = q(String(Engine.translateRun(handle("translate"), a.getString("text").toByteArray(), a.getInt("tag")))) }
                    "write" -> { val h = if (synchronized(handles) { handles["write"] } == null) { if (memory < 5_000_000_000) synchronized(handles) { handles.remove("translate") }?.let { Engine.translateFree(it) }; handle("write") } else handle("write"); out = q(String(Engine.writerRun(h, a.getString("system").toByteArray(), a.getString("prompt").toByteArray(), a.getInt("max"), a.getLong("ms")))) }
                    "check" -> out = if (BuildConfig.FLOATING) "null" else Updates.check(app, version)?.toString() ?: "null" // the Play Store brings its own updates
                    "update" -> { Updates.fetch(app, a) { n -> js("Core.updating($n)") }; log("update ready ${a.getString("version")}") }
                    "open" -> app.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(Updates.HOME)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
                    "remove" -> { val p = a.getString("pack"); synchronized(handles) { handles.remove(p) }?.let { when (p) { "translate" -> Engine.translateFree(it); "write" -> Engine.writerFree(it); else -> Engine.speechFree(it) } }; val fs = a.getJSONArray("files"); for (i in 0 until fs.length()) for (x in listOf("", ".part", ".tmp")) File(models, fs.getString(i) + x).delete(); refresh() }
                    "download" -> { pausing = false; Downloads.fetch(models, a.getJSONArray("files"), a.getLong("before"), { pausing }) { n, step -> js("Core.progress($n,${q(step)})") }; refresh() }
                }
            } catch (e: Throwable) { error = e.message ?: e.toString(); log("$what: $error") }
            js("Core.done($id,$out,${q(error)})")
        }
    }

    private inner class Bridge {
        @JavascriptInterface fun load() = try { dataFile.readText() } catch (e: Exception) { "" }
        @JavascriptInterface fun save(s: String) { val t = File(dataFile.path + ".tmp"); t.writeText(s); t.renameTo(dataFile) }
        @JavascriptInterface fun asset(n: String) = String(data(n))
        @JavascriptInterface fun restart() = again()
        @JavascriptInterface fun log(s: String) = this@Core.log(s)
        @JavascriptInterface fun call(id: Int, what: String, args: String) = run(id, what, JSONObject(args))
        @JavascriptInterface fun pause() { pausing = true }
        @JavascriptInterface fun ready() { main.post { up = true; Updates.started(app); log("running $version"); val e = synchronized(early) { early.toList().also { early.clear() } }; refresh(); e.forEach { js(it) } } }
        @JavascriptInterface fun settings(s: String) { settings = JSONObject(s) }
        @JavascriptInterface fun emit(ch: String, s: String) { main.post { for (l in listeners.toList()) l.state(s) } }
        @JavascriptInterface fun answer(id: Int, s: String) { main.post { for (l in listeners.toList()) l.answer(id, s) } }
        @JavascriptInterface fun finished(text: String, error: String) { main.post { used(); for (l in listeners.toList()) l.finished(text, error) } }
    }
}
