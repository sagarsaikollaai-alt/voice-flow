package app.voiceflow

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.os.Build
import android.util.Base64
import java.io.File
import kotlin.math.PI
import kotlin.math.sin
import kotlin.math.sqrt

/** Records one dictation and passes the sound on. Shared by the keyboard and the floating button. */
class Dictation(private val c: Context, private val core: Core, private val level: (Float) -> Unit, private val full: () -> Unit, private val failed: (String) -> Unit) {
    @Volatile private var recording = false; private var focus: AudioFocusRequest? = null; private var mic: Thread? = null
    private val audio get() = c.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    fun start() {
        core.used(); core.recording = Recording(); core.js("Core.start()")
        if (core.settings.optBoolean("ignorePc", true)) focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE).setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()).build().also { audio.requestAudioFocus(it) }
        chime(587.3, 880.0); recording = true; val rec = core.recording; mic = Thread({ listen(rec) }, "mic").apply { priority = Thread.MAX_PRIORITY; start() }
    }
    /** target: the app being typed into, "package Name". */
    fun finish(target: String, closed: () -> Unit = {}) { core.main.postDelayed({ close(); closed(); chime(880.0, 587.3); core.js("Core.finish(${org.json.JSONObject.quote(target)})") }, 150) }
    fun cancel() { close(); core.js("Core.cancel()") }
    fun close() { recording = false; mic?.join(600); mic = null; focus?.let { audio.abandonAudioFocusRequest(it) }; focus = null }
    companion object { fun space(before: Char?) = if (before == null || before.isWhitespace() || before in "([{\"'“") "" else " " }

    @SuppressLint("MissingPermission")
    private fun listen(rec: Recording) {
        val n = 1280; val x = ShortArray(n); val test = File(c.filesDir, "test.pcm"); var r: AudioRecord? = null
        fun hear(k: Int) { rec.add(x, k); var s = 0.0; val b = ByteArray(k * 2); for (i in 0 until k) { s += x[i] * x[i].toDouble(); b[2 * i] = x[i].toByte(); b[2 * i + 1] = (x[i].toInt() shr 8).toByte() }; level((sqrt(s / k) / 32768).toFloat()); core.js("Core.pcm('${Base64.encodeToString(b, Base64.NO_WRAP)}')") }
        try {
            if (BuildConfig.DEBUG && test.exists()) { // tests only: a recorded voice instead of the microphone
                val raw = test.readBytes(); var i = 0; val t0 = System.nanoTime(); var k = 0
                while (recording) { for (j in 0 until n) { x[j] = if (i + 1 < raw.size) ((raw[i].toInt() and 255) or (raw[i + 1].toInt() shl 8)).toShort() else 0; i += 2 }; hear(n); val w = t0 / 1_000_000 + ++k * 80L - System.nanoTime() / 1_000_000; if (w > 0) Thread.sleep(w) }; return
            }
            r = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), 16000))
            r.startRecording(); if (r.recordingState != AudioRecord.RECORDSTATE_RECORDING) throw IllegalStateException("The microphone is used by another app"); var first = true
            while (recording) { val k = r.read(x, 0, n); if (k < 0) throw IllegalStateException("microphone $k"); if (k > 0) hear(k); if (first) { first = false; core.log("microphone open, blocked: ${Build.VERSION.SDK_INT >= 29 && r.activeRecordingConfiguration?.isClientSilenced == true}") }; if (rec.size > 16000 * 60 * 15) core.main.post { if (recording) full() } }
        } catch (e: Exception) { core.log("mic: ${e.message}"); core.main.post { if (recording) failed(e.message ?: "Microphone problem") } } finally { try { r?.stop() } catch (_: Exception) {}; r?.release() }
    }
    /** Two soft notes, as on the PC. */
    private fun chime(a: Double, b: Double) {
        if (!core.settings.optBoolean("sounds", true)) return
        try { val r = 44100; val x = ShortArray(r * 150 / 1000); for ((i, f) in listOf(a, b).withIndex()) { val s = i * r * 55 / 1000; for (k in 0 until r * 85 / 1000) { val t = k / r.toDouble(); val v = .11 * minOf(1.0, t / .006) * Math.exp(-t * 60) * sin(2 * PI * f * t); val j = s + k; if (j < x.size) x[j] = (x[j] + v * 32767).toInt().coerceIn(-32768, 32767).toShort() } }
            val t = AudioTrack.Builder().setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).build()).setAudioFormat(AudioFormat.Builder().setSampleRate(r).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build()).setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(x.size * 2).build(); t.write(x, 0, x.size); t.play(); core.main.postDelayed({ t.release() }, 500) } catch (_: Exception) {}
    }
}
