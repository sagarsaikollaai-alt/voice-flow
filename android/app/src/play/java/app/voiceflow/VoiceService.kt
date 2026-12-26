package app.voiceflow

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.Toast
import kotlin.math.abs

/** Shows the floating button when a text field is in use, records while it is on, and types the result where the cursor is. */
class VoiceService : AccessibilityService(), Core.Listener {
    private lateinit var core: Core; private lateinit var wm: WindowManager; private lateinit var bubble: Bubble; private lateinit var at: WindowManager.LayoutParams
    private var on = false; private var target = ""; private val look = Runnable { look() }
    private lateinit var voice: Dictation
    private val prefs by lazy { getSharedPreferences("bubble", MODE_PRIVATE) }

    override fun onServiceConnected() {
        core = Core.get(this); core.typing = true; core.listeners.add(this); core.refresh(); wm = getSystemService(WINDOW_SERVICE) as WindowManager; bubble = Bubble(this)
        voice = Dictation(this, core, { bubble.level = it }, { stop() }, { cancel(); note(it) })
        at = WindowManager.LayoutParams(bubble.small, bubble.small, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT).apply { gravity = Gravity.TOP or Gravity.START }
        touch(); look(); core.log("floating button ready")
    }
    override fun onAccessibilityEvent(e: AccessibilityEvent?) { if (!::core.isInitialized) return; core.main.removeCallbacks(look); core.main.postDelayed(look, 120) }
    override fun onInterrupt() {}
    override fun onUnbind(i: Intent?): Boolean { if (::core.isInitialized) { stopMic(); hide(); core.typing = false; core.listeners.remove(this); core.refresh() }; return super.onUnbind(i) }
    override fun onConfigurationChanged(c: Configuration) { super.onConfigurationChanged(c); if (::core.isInitialized) core.main.postDelayed(look, 300) }

    // ---- when and where the button shows ----
    private fun field(): AccessibilityNodeInfo? = try { findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable } } catch (e: Exception) { null }
    private fun look() {
        if (bubble.mode != Bubble.Mode.CALM) return
        val keyboard = try { windows.firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD } } catch (e: Exception) { null }; val f = field(); val typed = resources.configuration.keyboard != Configuration.KEYBOARD_NOKEYS
        val want = core.settings.optBoolean("ready") && f?.isPassword != true && (core.settings.optBoolean("always") || keyboard != null || typed && f != null); if (want) { place(keyboard) ; show() } else hide()
    }
    private fun screen(): Rect = if (Build.VERSION.SDK_INT >= 30) wm.currentWindowMetrics.bounds else resources.displayMetrics.let { Rect(0, 0, it.widthPixels, it.heightPixels) }
    private var cx = 0; private var cy = 0 // middle of the button
    private fun place(keyboard: AccessibilityWindowInfo?) {
        val s = screen(); val h = bubble.small / 2; val m = (4 * resources.displayMetrics.density).toInt(); cx = if (prefs.getBoolean("left", false)) h + m else s.width() - h - m; cy = (prefs.getFloat("y", .42f) * s.height()).toInt()
        val k = Rect(); keyboard?.getBoundsInScreen(k); val bottom = if (keyboard != null && k.top > s.height() / 4) k.top else s.height() - 2 * h; cy = cy.coerceIn(3 * h, maxOf(3 * h, bottom - h - m)); move()
    }
    private fun move() { val size = if (bubble.mode == Bubble.Mode.LISTENING) bubble.large else bubble.small; at.width = size; at.height = size; at.x = cx - size / 2; at.y = cy - size / 2; if (on) wm.updateViewLayout(bubble, at) }
    private fun show() { if (on) return; try { wm.addView(bubble, at); on = true; core.warm(); core.log("button shown at $cx $cy") } catch (e: Exception) { core.log("button: ${e.message}") } }
    private fun hide() { if (!on) return; on = false; try { wm.removeView(bubble) } catch (_: Exception) {}; core.log("button hidden") }
    private fun mode(m: Bubble.Mode) { bubble.mode = m; move(); if (m == Bubble.Mode.CALM) { core.main.removeCallbacks(look); core.main.postDelayed(look, 200) } }

    @SuppressLint("ClickableViewAccessibility")
    private fun touch() {
        var x0 = 0f; var y0 = 0f; var bx = 0; var by = 0; var drag = false; var held = false; val slop = 10 * resources.displayMetrics.density
        val long = Runnable { if (bubble.mode == Bubble.Mode.LISTENING) { held = true; bubble.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); cancel() } }
        bubble.setOnClickListener { tap() }
        bubble.setOnTouchListener { v, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { x0 = e.rawX; y0 = e.rawY; bx = cx; by = cy; drag = false; held = false; core.main.postDelayed(long, 700) }
                MotionEvent.ACTION_MOVE -> { if (!drag && (abs(e.rawX - x0) > slop || abs(e.rawY - y0) > slop)) { drag = true; core.main.removeCallbacks(long) }; if (drag) { cx = bx + (e.rawX - x0).toInt(); cy = by + (e.rawY - y0).toInt(); move() } }
                MotionEvent.ACTION_UP -> { core.main.removeCallbacks(long); if (drag) { val s = screen(); val left = cx < s.width() / 2; prefs.edit().putBoolean("left", left).putFloat("y", cy.toFloat() / s.height()).apply(); val h = bubble.small / 2; val m = (4 * resources.displayMetrics.density).toInt(); cx = if (left) h + m else s.width() - h - m; move() } else if (!held) v.performClick() }
                MotionEvent.ACTION_CANCEL -> core.main.removeCallbacks(long)
            }; true
        }
    }
    private fun tap() { bubble.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); when (bubble.mode) { Bubble.Mode.CALM -> start(); Bubble.Mode.LISTENING -> stop(); Bubble.Mode.WORKING -> {} } }

    // ---- one dictation ----
    private fun start() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return }
        val p = field()?.packageName?.toString() ?: rootInActiveWindow?.packageName?.toString() ?: ""; target = p + " " + try { packageManager.getApplicationLabel(packageManager.getApplicationInfo(p, 0)) } catch (e: Exception) { "" }
        mode(Bubble.Mode.LISTENING); foreground(true); voice.start()
    }
    private fun stop() { mode(Bubble.Mode.WORKING); voice.finish(target) { foreground(false) } }
    private fun cancel() { voice.cancel(); foreground(false); mode(Bubble.Mode.CALM); note("Cancelled") }
    private fun stopMic() { voice.close(); foreground(false) }

    override fun finished(text: String, error: String) { if (bubble.mode != Bubble.Mode.WORKING) return; mode(Bubble.Mode.CALM); if (text.isEmpty()) note(error) else { val how = insert(text); core.log("typed by $how"); if (how == "copy") note("Copied. Hold the text field and choose Paste") } }

    /** Types at the cursor. Newest phones let us act as the keyboard; on older ones the field's text is changed, and copying is the last resort. */
    private fun insert(text: String): String {
        if (Build.VERSION.SDK_INT >= 33) try { val c = if (inputMethod?.currentInputStarted == true) inputMethod?.currentInputConnection else null; if (c != null) { val b = c.getSurroundingText(1, 0, 0); val before = b?.text?.let { s -> if (b.selectionStart in 1..s.length) s[b.selectionStart - 1] else null }; c.commitText(Dictation.space(before) + text, 1, null); return "keyboard" } } catch (e: Exception) { core.log("keyboard: ${e.message}") }
        val f = field()
        if (f != null) {
            val old = if (f.isShowingHintText) "" else f.text?.toString() ?: ""; val a = f.textSelectionStart.let { if (it < 0) old.length else minOf(it, old.length) }; val b = f.textSelectionEnd.let { if (it < 0) old.length else minOf(it, old.length) }; val from = minOf(a, b); val add = Dictation.space(old.getOrNull(from - 1)) + text
            val all = old.substring(0, from) + add + old.substring(maxOf(a, b))
            if (f.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, all) })) { val end = from + add.length; f.refresh(); f.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION, Bundle().apply { putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, end); putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, end) }); return "field" }
        }
        (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Voice Flow", text)); return if (f?.performAction(AccessibilityNodeInfo.ACTION_PASTE) == true) "paste" else "copy"
    }
    private fun note(s: String) { if (s.isNotEmpty()) Toast.makeText(this, s, Toast.LENGTH_LONG).show() }

    /** While listening, Android shows a small notice, and keeps the microphone open for us. */
    private fun foreground(go: Boolean) {
        try {
            if (!go) { @Suppress("DEPRECATION") if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE) else stopForeground(true); return }
            (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(NotificationChannel("mic", "Listening", NotificationManager.IMPORTANCE_LOW)); val n = Notification.Builder(this, "mic").setSmallIcon(R.drawable.bars).setContentTitle("Voice Flow is listening").setOngoing(true).build()
            if (Build.VERSION.SDK_INT >= 30) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE) else startForeground(1, n)
        } catch (e: Exception) { core.log("notice: ${e.message}") }
    }
}
