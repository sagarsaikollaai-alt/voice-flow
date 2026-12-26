package app.voiceflow

import org.json.JSONArray
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.zip.GZIPInputStream

/** Optional downloads. Every file is pinned and checked; it can stop at any moment and carries on where it was. */
object Downloads {
    fun fetch(dir: File, files: JSONArray, before: Long, stop: () -> Boolean, tell: (Long, String) -> Unit) {
        var done = before; var need = 0L
        for (i in 0 until files.length()) { val f = files.getJSONObject(i); need += f.getLong("size") + f.optLong("raw") - File(dir, f.getString("to") + ".part").length() }
        if (dir.usableSpace < need + 200_000_000) throw IOException("Not enough space. Free up ${(need + 200_000_000 - dir.usableSpace) / 100_000_000 / 10.0 + 0.1} GB and try again.")
        for (i in 0 until files.length()) {
            val f = files.getJSONObject(i); val out = File(dir, f.getString("to")); val part = File(out.path + ".part"); val size = f.getLong("size"); out.parentFile!!.mkdirs(); var tries = 0
            while (part.length() < size) {
                try { piece(f.getString("url"), part, size, stop) { tell(done + part.length(), "Downloading") }; tries = 0 }
                catch (e: IOException) { if (stop()) throw IOException("paused"); if (++tries > 5) throw IOException("No internet connection. Check it and try again."); tell(done + part.length(), "Reconnecting"); Thread.sleep(1500L * tries) }
            }
            tell(done + size, "Checking"); val h = MessageDigest.getInstance("SHA-256"); part.inputStream().use { s -> val b = ByteArray(1 shl 18); while (true) { val n = s.read(b); if (n < 0) break; h.update(b, 0, n) } }
            if (part.length() != size || h.digest().joinToString("") { "%02x".format(it) } != f.getString("sha")) { part.delete(); throw IOException("A file arrived damaged. Try again.") }
            if (f.has("raw")) { val t = File(out.path + ".tmp"); GZIPInputStream(part.inputStream(), 1 shl 16).use { i -> t.outputStream().use { o -> i.copyTo(o, 1 shl 18) } }; if (t.length() != f.getLong("raw") || !t.renameTo(out)) throw IOException("Could not save a file"); part.delete() } else if (!part.renameTo(out)) throw IOException("Could not save a file"); done += size; tell(done, "Downloading")
        }
    }
    private fun piece(url: String, part: File, size: Long, stop: () -> Boolean, tick: () -> Unit) {
        val c = URL(url).openConnection() as HttpURLConnection; c.connectTimeout = 20000; c.readTimeout = 30000; val have = part.length(); if (have > 0) c.setRequestProperty("Range", "bytes=$have-")
        try {
            val code = c.responseCode; if (code != 200 && code != 206) throw IOException("server answered $code"); var last = 0L
            c.inputStream.use { s -> FileOutputStream(part, have > 0 && code == 206).use { o -> val b = ByteArray(1 shl 16); while (true) { if (stop()) throw IOException("paused"); val n = s.read(b); if (n < 0) break; o.write(b, 0, n); if (System.currentTimeMillis() - last > 250) { last = System.currentTimeMillis(); o.flush(); tick() } } } }
            if (part.length() > size) part.delete()
        } finally { c.disconnect() }
    }
}
