// Transcribes while the user is still speaking. Speech is cut at natural pauses; each pause also triggers
// a head-start on the current phrase, so on release the answer is usually already there.
const RATE = 16000, FRAME = 320; // 20 ms
class Stream {
  // decode(samples) -> Promise<result>. minLen/pause: when a finished phrase may be committed (seconds).
  constructor(decode, { minLen = 4, pause = 0.35, maxLen = 22, probe = 0, trim = false } = {}) {
    Object.assign(this, { decode, minLen: minLen * RATE, pause: pause * RATE, maxLen: maxLen * RATE, probe: probe * RATE, trim });
    this.buf = new Float32Array(RATE * 30); this.n = 0; this.scan = 0; this.start = 0; this.lastVoice = -1; this.floor = 0.01; this.top = 0; this.levels = [];
    this.voiced = []; this.pieces = []; this.early = null; this.running = 0;
  }
  push(x) {
    if (this.n + x.length > this.buf.length) { const b = new Float32Array((this.n + x.length) * 2); b.set(this.buf.subarray(0, this.n)); this.buf = b; }
    this.buf.set(x, this.n); this.n += x.length;
    while (this.scan + FRAME <= this.n) { this.frame(); this.scan += FRAME; }
  }
  frame() {
    let s = 0; for (let i = this.scan; i < this.scan + FRAME; i++) s += this.buf[i] * this.buf[i];
    const e = Math.sqrt(s / FRAME), end = this.scan + FRAME;
    this.levels.push(e); if (this.levels.length > 150) this.levels.shift();
    // Quietest tenth of the last 3 s is the room noise.
    if (this.levels.length % 10 === 0 || this.levels.length === 150 && (this.scan / FRAME) % 10 === 0) this.floor = [...this.levels].sort((a, b) => a - b)[this.levels.length / 10 | 0];
    this.top = Math.max(e, this.top * 0.9985); // recent voice level, so quiet microphones work too
    if (e > Math.max(0.0005, Math.min(this.floor * 2.5, this.top * 0.12))) { this.lastVoice = end; this.voiced.push(end / RATE); }
    const quiet = end - this.lastVoice, voiced = this.lastVoice > this.start;
    const len = this.lastVoice - this.start; // the longer the phrase, the shorter the pause needed to cut it
    if (voiced && len >= this.minLen && quiet >= this.pause * (len >= 2 * this.minLen ? 0.85 : 1)) return this.commit(end - (quiet >> 1), quiet);
    if (voiced && quiet >= 0.12 * RATE && !this.gate && this.early?.voice !== this.lastVoice && !this.running) { const x = this.early = { voice: this.lastVoice, from: this.start, to: end, p: this.run(this.start, end) }; x.p.then(r => { this.seen = { from: x.from, to: x.to, r }; this.onResult?.(); }, () => {}); }
    // Early looks at 2.5, 4 and 5.5 s, so the language is known even if the speaker never pauses.
    if (this.probe && voiced && end - this.start >= this.probe && !this.running && !this.gate) {
      this.probe = this.probe < 5 * RATE ? this.probe + 1.5 * RATE : 0; const x = this.early = { voice: this.lastVoice, from: this.start, to: end, p: this.run(this.start, end) }; x.p.then(r => { this.seen = { from: x.from, to: x.to, r }; this.onResult?.(); }, () => {});
    }
    if (this.trim && !voiced && end - this.start > 0.6 * RATE) this.start = end - 0.4 * RATE; // waiting in silence: keep only a short lead-in
    if (end - this.start >= this.maxLen) this.commit(this.quietest(end - this.maxLen * 0.36, end), 0);
  }
  quietest(a, b) { let best = b, low = Infinity; for (let p = Math.max(Math.round(a), this.start + RATE); p + 1600 <= b; p += 800) { let s = 0; for (let i = p; i < p + 1600; i++) s += this.buf[i] * this.buf[i]; if (s < low) { low = s; best = p + 800; } } return best; }
  // While held, committed speech waits its turn so the other model gets the whole processor.
  hold() { if (!this.gate) this.gate = new Promise(r => { this.open = r; }); }
  release() { this.open?.(); this.gate = this.open = null; }
  run(a, b) { this.running++; const x = this.buf.slice(a, b), p = (this.gate ? this.gate.then(() => this.decode(x, a, b)) : this.decode(x, a, b)).finally(() => this.running--); p.catch(() => {}); return p; }
  ready() { return this.early && this.early.from === this.start && this.early.voice === this.lastVoice ? this.early.p : null; }
  commit(at, gap) {
    const piece = { p: (gap && this.ready()) || this.run(this.start, at), gap: gap / RATE, from: this.start, to: at };
    this.pieces.push(piece); this.start = at; this.early = null; piece.p.then(r => { piece.r = r; this.onResult?.(); }, () => {});
  }
  // Longest stretch of actual voice (seconds) for which no word was written, up to a given time.
  unheard(times, until) {
    const T = [...times, until + 0.3]; let i = 0, n = 0, worst = 0, prev = -1;
    for (const v of this.voiced) { if (v > until) break; while (T[i] < v + 0.25) { prev = T[i++]; n = 0; } if (v - prev > 0.7) worst = Math.max(worst, ++n); }
    return worst * FRAME / RATE;
  }
  // Quietest moment between two times (seconds).
  dip(a, b) { let at = b, low = Infinity; const S = 640; for (let p = Math.max(0, a * RATE | 0); p + S <= Math.min(this.n, b * RATE); p += 160) { let s = 0; for (let i = p; i < p + S; i++) s += this.buf[i] * this.buf[i]; if (s < low) { low = s; at = (p + S / 2) / RATE; } } return at; }
  // Listen again to one stretch of the recording (seconds).
  again(a, b) { a = Math.max(0, a * RATE | 0); b = Math.min(this.n, b * RATE | 0); return this.decode(this.buf.slice(a, b), a, b); }
  // Results already in hand, without waiting.
  known() { return [...this.pieces, this.seen?.from === this.start && this.seen].filter(x => x && x.r && x.r.text).map(x => ({ ...x.r, at: x.from / RATE, to: x.to / RATE })); }
  async finish() {
    if (this.lastVoice > this.start) { this.pieces.push({ p: this.ready() || this.run(this.start, this.n), gap: 0, from: this.start, to: this.n }); this.start = this.n; }
    const out = []; for (const x of this.pieces) out.push({ ...(await x.p), gap: x.gap, at: x.from / RATE, to: x.to / RATE }); return out.filter(r => r.text);
  }
}
// Cut a short recording down to the spoken part; one lone word in a second of silence is otherwise missed.
function tight(x) {
  if (x.length > RATE * 2.2) return x; const lv = []; for (let i = 0; i + FRAME <= x.length; i += FRAME) { let s = 0; for (let k = i; k < i + FRAME; k++) s += x[k] * x[k]; lv.push(Math.sqrt(s / FRAME)); }
  const t = Math.max(...lv, 0) * 0.08, a = lv.findIndex(v => v > t); let b = lv.length - 1; while (b > a && lv[b] <= t) b--; return x.slice(Math.max(0, a * FRAME - 1600), Math.min(x.length, (b + 1) * FRAME + 1600));
}
Stream.EN = { minLen: 6, pause: 0.4, maxLen: 14, probe: 2.5 };
Stream.INDIC = { minLen: 2.5, pause: 0.22, maxLen: 7 }; // no early looks: only the English model's confidence decides
module.exports = { tight, Stream, RATE };
