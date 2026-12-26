package app.voiceflow

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.inputmethodservice.InputMethodService
import android.os.Build
import android.text.InputType
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/** The voice keyboard: tap the button, speak, tap again, and the words are typed. Being a keyboard, it needs no special permission to type. */
class Keyboard : InputMethodService(), Core.Listener {
    private lateinit var core: Core; private lateinit var voice: Dictation; private var bubble: Bubble? = null; private var says: TextView? = null; private var target = ""; private var secret = false
    private val d get() = resources.displayMetrics.density
    override fun onCreate() { super.onCreate(); core = Core.get(this); core.listeners.add(this); voice = Dictation(this, core, { bubble?.level = it }, { stop() }, { cancel(); say(it) }) }
    override fun onDestroy() { voice.close(); core.listeners.remove(this); super.onDestroy() }
    override fun onEvaluateFullscreenMode() = false

    // ---- the keys ----
    private fun key(t: String, name: String, w: Float, act: () -> Unit) = TextView(this).apply {
        text = t; contentDescription = name; textSize = 18f; gravity = Gravity.CENTER; setTextColor(0xFF1D1C19.toInt()); typeface = Typeface.DEFAULT_BOLD; isClickable = true; isFocusable = true
        background = RippleDrawable(ColorStateList.valueOf(0x33C4521F), GradientDrawable().apply { cornerRadius = 10 * d; setColor(0xFFFFFFFF.toInt()) }, null)
        layoutParams = LinearLayout.LayoutParams(0, (48 * d).toInt(), w).apply { val m = (3 * d).toInt(); setMargins(m, m, m, m) }; setOnClickListener { performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP); act() }
    }
    @SuppressLint("ClickableViewAccessibility")
    override fun onCreateInputView(): View {
        @Suppress("DEPRECATION") window?.window?.let { it.navigationBarColor = 0xFFECE8DD.toInt(); it.decorView.systemUiVisibility = it.decorView.systemUiVisibility or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR }
        val b = Bubble(this).also { bubble = it }; b.setOnClickListener { tap() }
        val t = TextView(this).also { says = it }.apply { textSize = 14f; gravity = Gravity.CENTER; setTextColor(0xFF6D6A61.toInt()); accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        val back = key("⌫", "Delete", 1.4f) { erase() }; val again = object : Runnable { override fun run() { erase(); core.main.postDelayed(this, 60) } } // held down, it keeps deleting
        back.setOnTouchListener { v, e -> when (e.actionMasked) { MotionEvent.ACTION_DOWN -> { v.isPressed = true; core.main.postDelayed(again, 450) }; MotionEvent.ACTION_UP -> { v.isPressed = false; core.main.removeCallbacks(again); if (e.eventTime - e.downTime < 450) v.performClick() }; MotionEvent.ACTION_CANCEL -> { v.isPressed = false; core.main.removeCallbacks(again) } }; true }
        val row = LinearLayout(this).apply { addView(key("ABC", "Back to your keyboard", 1.5f) { leave() }); addView(key(",", "Comma", .9f) { type(",") }); addView(key("space", "Space", 3f) { type(" ") }.apply { textSize = 14f }); addView(key(".", "Full stop", .9f) { type(".") }); addView(back); addView(key("↵", "Enter", 1.4f) { enter() }) }
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setBackgroundColor(0xFFECE8DD.toInt()); val p = (6 * d).toInt(); setPadding(p, p, p, p)
            addView(t, LinearLayout.LayoutParams(-1, -2).apply { topMargin = (8 * d).toInt() }); addView(FrameLayout(context).apply { addView(b, FrameLayout.LayoutParams(b.large, b.large, Gravity.CENTER)) }, LinearLayout.LayoutParams(-1, (128 * d).toInt())); addView(row)
            setOnApplyWindowInsetsListener { v, i -> val low = if (Build.VERSION.SDK_INT >= 30) i.getInsets(WindowInsets.Type.navigationBars()).bottom else 0; v.setPadding(p, p, p, p + low); i }
        }
    }
    override fun onStartInputView(i: EditorInfo, again: Boolean) {
        super.onStartInputView(i, again); val k = i.inputType and InputType.TYPE_MASK_VARIATION; val text = i.inputType and InputType.TYPE_MASK_CLASS == InputType.TYPE_CLASS_TEXT
        secret = text && (k == InputType.TYPE_TEXT_VARIATION_PASSWORD || k == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD || k == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD) || i.inputType and InputType.TYPE_MASK_CLASS == InputType.TYPE_CLASS_NUMBER && k == InputType.TYPE_NUMBER_VARIATION_PASSWORD
        val p = i.packageName ?: ""; target = p + " " + try { packageManager.getApplicationLabel(packageManager.getApplicationInfo(p, 0)) } catch (e: Exception) { "" }
        if (bubble?.mode == Bubble.Mode.CALM) say(""); core.warm(); bubble?.let { b -> b.postDelayed({ if (b.isShown) { val a = IntArray(2); b.getLocationOnScreen(a); core.log("keyboard shown at ${a[0] + b.width / 2} ${a[1] + b.height / 2}") } }, 600) }
    }
    override fun onWindowHidden() { super.onWindowHidden(); if (bubble?.mode == Bubble.Mode.LISTENING) cancel(); core.log("keyboard hidden") }
    private fun say(s: String) { says?.text = s.ifEmpty { if (secret) "Voice typing is off in password fields" else when (bubble?.mode) { Bubble.Mode.LISTENING -> "Listening. Tap to finish"; Bubble.Mode.WORKING -> "Writing your words"; else -> "Tap and speak" } } }
    private fun mode(m: Bubble.Mode) { bubble?.mode = m; say("") }

    // ---- one dictation ----
    private fun tap() { bubble?.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); when (bubble?.mode) { Bubble.Mode.CALM -> start(); Bubble.Mode.LISTENING -> stop(); else -> {} } }
    private fun start() {
        if (secret) return; if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return }
        if (!core.settings.optBoolean("ready")) { say("Getting ready, one moment"); core.refresh(); return }; mode(Bubble.Mode.LISTENING); voice.start()
    }
    private fun stop() { if (bubble?.mode != Bubble.Mode.LISTENING) return; mode(Bubble.Mode.WORKING); voice.finish(target) }
    private fun cancel() { voice.cancel(); mode(Bubble.Mode.CALM) }
    override fun finished(text: String, error: String) {
        if (bubble?.mode != Bubble.Mode.WORKING) return; mode(Bubble.Mode.CALM); if (text.isEmpty()) return say(error); val c = currentInputConnection
        if (c != null && isInputViewShown && !secret) { c.beginBatchEdit(); c.commitText(Dictation.space(c.getTextBeforeCursor(1, 0)?.lastOrNull()) + text, 1); c.endBatchEdit(); core.log("typed by keyboard") }
        else { (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Voice Flow", text)); core.log("typed by copy"); android.widget.Toast.makeText(this, "Copied. Hold the text field and choose Paste", android.widget.Toast.LENGTH_LONG).show() }
    }
    private fun type(s: String) { currentInputConnection?.commitText(s, 1) }
    private fun erase() { val c = currentInputConnection ?: return; if (!c.getSelectedText(0).isNullOrEmpty()) c.commitText("", 1) else sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL) }
    private fun enter() { val i = currentInputEditorInfo; val a = i?.imeOptions?.and(EditorInfo.IME_MASK_ACTION) ?: 0; if (i != null && i.imeOptions and EditorInfo.IME_FLAG_NO_ENTER_ACTION == 0 && a != EditorInfo.IME_ACTION_NONE && a != EditorInfo.IME_ACTION_UNSPECIFIED) currentInputConnection?.performEditorAction(a) else type("\n") }
    /** Back to the keyboard the person normally uses. */
    private fun leave() { if (Build.VERSION.SDK_INT >= 28 && (switchToPreviousInputMethod() || switchToNextInputMethod(false))) return; (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).showInputMethodPicker() }
}
