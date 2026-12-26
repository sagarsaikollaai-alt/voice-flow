package app.voiceflow

import android.app.Activity
import android.os.Bundle
import android.util.Log
import android.widget.EditText

/** Tests only: a text field in a process of its own, like another app. Every change is written to the phone's log. */
class Pad : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b); val e = EditText(this); e.textSize = 20f; e.gravity = 48; e.setPadding(40, 120, 40, 40); e.hint = "Message"; e.setText(intent.getStringExtra("text") ?: ""); intent.getIntExtra("cursor", -1).let { e.setSelection(if (it < 0) e.text.length else it) }; setContentView(e); e.requestFocus()
        e.addTextChangedListener(object : android.text.TextWatcher { override fun afterTextChanged(s: android.text.Editable) { Log.i("Pad", "[" + s.toString().replace("\n", "\\n") + "]") } ; override fun beforeTextChanged(s: CharSequence?, a: Int, c: Int, d: Int) {} ; override fun onTextChanged(s: CharSequence?, a: Int, c: Int, d: Int) {} })
    }
}
