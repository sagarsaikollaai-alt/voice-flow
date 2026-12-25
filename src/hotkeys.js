// Hold-to-talk state machine. Pure logic: feed it key snapshots, it emits events.
const { EventEmitter } = require('events');
const HOLD_MS = 150, UPGRADE_MS = 700, MIN_MS = 400, RELEASE_MS = 40, DOUBLE_MS = 450;
const chordOf = (m, key) => [...['ctrl', 'alt', 'shift', 'win'].filter(x => m[x]), key].filter(Boolean).join('+');
class Hotkeys extends EventEmitter {
  constructor(chords) { super(); this.setChords(chords); this.reset(); }
  setChords(c) { this.map = Object.fromEntries(Object.entries(c).filter(([, v]) => v).map(([k, v]) => [v, k])); }
  reset() { this.state = 'idle'; this.mode = null; this.since = 0; this.lost = 0; this.tapped = -1e9; this.blocked = false; }
  // Long speaking: one press starts, the next one ends. Nothing is held.
  free() { this.mode = 'dictate'; this.state = 'locking'; this.emit('start', 'dictate'); this.emit('lock', true); }
  // s: {mods, key, space, esc, other}, now: ms. "key" is the ordinary key of a shortcut such as Ctrl+Space, while it is down.
  tick(s, now) {
    const chord = chordOf(s.mods, s.key), mode = this.map[chord];
    if (this.blocked) { if (!chord) this.blocked = false; return; }
    switch (this.state) {
      case 'idle':
        if (mode && !s.other) { this.state = 'armed'; this.mode = mode; this.since = now; this.emit('arm', mode);
          // Pressed twice quickly: keep listening without holding.
          if (now - this.tapped < DOUBLE_MS) { this.tapped = -1e9; this.state = 'locking'; this.emit('start', mode); this.emit('lock'); } }
        else if (chord && s.other) this.blocked = true;
        break;
      case 'armed':
        if (s.other) return this.end('disarm');
        if (this.mode === 'long' && (mode !== 'long' ? !mode : now - this.since >= 120)) return this.free();
        if (mode !== this.mode) {
          if (mode) { this.mode = mode; this.since = now; } else { this.state = 'idle'; this.tapped = now; this.emit('disarm'); }
        } else if (now - this.since >= HOLD_MS) { this.state = 'held'; this.lost = 0; this.emit('start', mode); }
        break;
      case 'held':
        if (s.esc || s.other) return this.end('cancel');
        const mine = Object.keys(this.map).find(c => this.map[c] === this.mode)?.split('+') || [];
        if (mode && mode !== this.mode && (now - this.since < UPGRADE_MS || mine.every(k => chord.split('+').includes(k)))) { if (mode === 'long') { this.mode = 'dictate'; this.state = 'locking'; this.emit('mode', 'dictate'); this.emit('lock', true); return; } this.mode = mode; this.emit('mode', mode); return; }
        if (s.space && !mine.includes('space')) { this.state = 'locking'; this.emit('lock'); return; }
        // Only letting go of the chord ends it: extra modifiers and one-tick glitches do not.
        if (mine.every(k => s.mods[k] || s.key === k)) { this.lost = 0; break; }
        this.lost ||= now;
        if (now - this.lost >= RELEASE_MS) { const short = this.lost - this.since < MIN_MS; if (short) this.tapped = now; this.end(short ? 'cancel' : 'stop'); }
        break;
      case 'locking': if (!chord && !s.space) this.state = 'locked'; break;
      case 'locked':
        if (s.esc) return this.end('cancel');
        if (mode) this.end('stop');
        break;
    }
  }
  end(ev) { this.state = 'idle'; this.blocked = true; const m = this.mode; this.mode = null; this.emit(ev, m); }
}
module.exports = { Hotkeys, chordOf };
