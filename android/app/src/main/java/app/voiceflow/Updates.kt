package app.voiceflow

import android.content.Context
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.zip.GZIPInputStream

/** Small updates inside the app: only the pages and rules (well under 1 MB), signed by Voice Flow. The engines come with the installed app; a version that needs newer ones is a full download. */
object Updates {
    const val HOME = "https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest"
    private fun dir(c: Context) = File(c.filesDir, "web").apply { mkdirs() }
    private fun note(c: Context) = File(dir(c), "current.json")
    // The test build can read a folder on the phone instead of GitHub.
    private fun from(c: Context): String { val f = File(c.filesDir, "updates-from"); return if (BuildConfig.DEBUG && f.exists()) f.readText().trim() else "$HOME/download/" }
    fun newer(a: String, b: String): Boolean { val x = a.split(".").map { it.toIntOrNull() ?: 0 }; val y = b.split(".").map { it.toIntOrNull() ?: 0 }; for (i in 0 until 3) { val p = x.getOrElse(i) { 0 }; val q = y.getOrElse(i) { 0 }; if (p != q) return p > q }; return false }

    /** The folder to run from, or null for what came with the app. Two failed starts in a row, or a newer installed app, end a fetched version. */
    fun choose(c: Context): File? {
        try {
            if (!note(c).exists()) return null; val n = JSONObject(note(c).readText()); val v = n.getString("version"); val d = File(dir(c), v)
            if (n.getInt("engine") != BuildConfig.ENGINE || !newer(v, BuildConfig.VERSION_NAME) || n.optInt("tries") >= 2 || !File(d, "core.html").exists()) { drop(c); return null }
            note(c).writeText(n.put("tries", n.optInt("tries") + 1).toString()); return d
        } catch (e: Exception) { drop(c); return null }
    }
    fun started(c: Context) { try { if (note(c).exists()) note(c).writeText(JSONObject(note(c).readText()).put("tries", 0).toString()) } catch (_: Exception) {} }
    fun drop(c: Context) { dir(c).deleteRecursively() }

    private fun read(url: String, most: Long, tell: (Long) -> Unit = {}): ByteArray {
        val c = URL(url).openConnection(); c.connectTimeout = 20000; c.readTimeout = 30000; c.useCaches = false
        if (c is HttpURLConnection && c.responseCode != 200) throw IOException("The download server answered ${c.responseCode}")
        val out = ByteArrayOutputStream(); c.getInputStream().use { s -> val b = ByteArray(1 shl 14); while (true) { val n = s.read(b); if (n < 0) break; out.write(b, 0, n); if (out.size() > most) throw IOException("The update is larger than expected"); tell(out.size().toLong()) } }; return out.toByteArray()
    }
    /** What is new, or null. Nothing about the person is sent. */
    fun check(c: Context, running: String): JSONObject? {
        val text = read(from(c) + "update.json", 100_000); val sig = Base64.decode(read(from(c) + "update.json.sig", 10_000), Base64.DEFAULT)
        val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.decode(JSONObject(String(c.assets.open("update-key.json").readBytes())).getString("key"), Base64.DEFAULT)))
        if (!Signature.getInstance("SHA256withECDSA").run { initVerify(key); update(text); verify(sig) }) throw IOException("The update is not signed by Voice Flow")
        val m = JSONObject(String(text)); val v = m.getString("version"); if (!newer(v, running)) return null; val p = m.getJSONObject("phone"); val engine = m.getJSONObject("engine").getInt("phone")
        return JSONObject().put("version", v).put("notes", m.optString("notes").take(600)).put("full", engine != BuildConfig.ENGINE).put("engine", engine).put("file", p.getString("file")).put("size", p.getLong("size")).put("sha", p.getString("sha"))
    }
    fun fetch(c: Context, u: JSONObject, tell: (Long) -> Unit) {
        val v = u.getString("version"); if (!Regex("\\d+\\.\\d+\\.\\d+").matches(v)) throw IOException("bad version")
        val z = read(from(c) + u.getString("file"), u.getLong("size"), tell); if (MessageDigest.getInstance("SHA-256").digest(z).joinToString("") { "%02x".format(it) } != u.getString("sha")) throw IOException("The update arrived damaged. Try again.")
        val files = JSONObject(String(GZIPInputStream(z.inputStream()).readBytes())); val d = File(dir(c), v); val t = File(d.path + ".tmp"); t.deleteRecursively(); d.deleteRecursively()
        for (n in files.keys()) { val f = File(t, n); if (!f.canonicalPath.startsWith(t.canonicalPath + File.separator)) throw IOException("bad file in the update"); f.parentFile!!.mkdirs(); f.writeBytes(Base64.decode(files.getString(n), Base64.DEFAULT)) }
        if (!t.renameTo(d)) throw IOException("Could not save the update"); note(c).writeText(JSONObject().put("version", v).put("engine", u.getInt("engine")).put("tries", 0).toString())
        dir(c).listFiles()?.forEach { if (it.name != v && it.name != "current.json") it.deleteRecursively() }
    }
}
