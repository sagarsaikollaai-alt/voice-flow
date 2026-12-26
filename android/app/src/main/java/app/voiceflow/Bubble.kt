package app.voiceflow

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.view.View
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sin

/** The floating button. Still while resting; waves while it listens; three dots while it writes. */
class Bubble(c: Context) : View(c) {
    enum class Mode { CALM, LISTENING, WORKING }
    private val d = resources.displayMetrics.density; val small = (56 * d).toInt(); val large = (116 * d).toInt()
    var mode = Mode.CALM; set(v) { field = v; level = 0f; shown = 0f; contentDescription = when (v) { Mode.CALM -> "Voice Flow, tap to speak"; Mode.LISTENING -> "Listening, tap to finish"; Mode.WORKING -> "Writing your words" }; if (v == Mode.CALM) clock.cancel() else if (!clock.isStarted) clock.start(); invalidate() }
    @Volatile var level = 0f
    private var shown = 0f; private var t = 0f; private val still = ValueAnimator.areAnimatorsEnabled().not()
    private val clock = ValueAnimator.ofFloat(0f, 1f).apply { duration = 1000; repeatCount = ValueAnimator.INFINITE; addUpdateListener { t = (System.nanoTime() / 1_000_000L % 600_000L) / 1000f; invalidate() } }
    private val p = Paint(Paint.ANTI_ALIAS_FLAG); private val accent = 0xFFE0602A.toInt(); private val cream = 0xFFFBEADF.toInt()
    init { mode = Mode.CALM; importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES }
    override fun onDraw(g: Canvas) {
        val x = width / 2f; val y = height / 2f; val r = 24 * d
        if (mode == Mode.LISTENING) {
            shown += (level - shown) * .25f; val loud = minOf(1f, shown * 5f)
            for (i in 0..2) { val k = if (still) i / 3f + .2f else (t / 2.1f + i / 3f) % 1f; p.style = Paint.Style.FILL; p.color = accent; p.alpha = ((1 - k) * (38 + 70 * loud)).toInt(); g.drawCircle(x, y, r + (width / 2f - r) * k * (.62f + .38f * loud), p) }
        }
        p.style = Paint.Style.FILL; p.color = if (mode == Mode.CALM) cream else accent; p.alpha = if (mode == Mode.CALM) 235 else 255; p.setShadowLayer(3 * d, 0f, d, 0x40000000); g.drawCircle(x, y, r, p); p.clearShadowLayer()
        p.color = if (mode == Mode.CALM) accent else 0xFFFFFFFF.toInt(); val w = 3.4f * d
        if (mode == Mode.WORKING) { for (i in 0..2) { p.alpha = if (still) 255 else (110 + 145 * max(0f, sin(t * 2 * PI.toFloat() - i * .9f))).toInt(); g.drawCircle(x + (i - 1) * 9 * d, y, 3.1f * d, p) }; return }
        val rest = floatArrayOf(.34f, .66f, .46f, .78f, .38f)
        for (i in 0..4) { val h = if (mode == Mode.CALM) rest[i] else (.22f + .78f * minOf(1f, shown * 6f + .12f) * (if (still) rest[i] else abs(sin(t * 7f + i * 1.3f)) * .7f + .3f * rest[i])); val hh = h * 27 * d / 2; val cx = x + (i - 2) * 6 * d; g.drawRoundRect(cx - w / 2, y - hh, cx + w / 2, y + hh, w / 2, w / 2, p) }
    }
    override fun onDetachedFromWindow() { clock.cancel(); super.onDetachedFromWindow() }
}
