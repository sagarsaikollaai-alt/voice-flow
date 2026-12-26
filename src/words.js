// Words with start time and confidence from what the speech engine returns. scale: evens out how sure different English models sound.
function words(r, english, lead = 0, scale = 1) {
  const text = r.text.trim(), p = r.ys_log_probs || [], out = [];
  (r.tokens || []).forEach((t, i) => { const c = (p[i] ?? 0) * scale; if (/^[ ▁]/.test(t) || !out.length) out.push({ w: t.replace(/[ ▁]/g, ''), t: r.timestamps[i] - lead, c, n: 1 }); else { const x = out.at(-1); x.w += t.replace(/[ ▁]/g, ''); x.c = (x.c * x.n + c) / ++x.n; } });
  return english ? { text, words: out, tokens: p.length, conf: p.length ? scale * p.reduce((a, b) => a + b, 0) / p.length : -9 } : { text, words: out };
}
module.exports = { words };
