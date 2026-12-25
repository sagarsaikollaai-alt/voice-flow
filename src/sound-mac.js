// Silences the Mac's speakers while the user dictates, then puts them back exactly as they were.
const koffi = require('koffi'), fs = require('fs'), ca = koffi.load('/System/Library/Frameworks/CoreAudio.framework/CoreAudio');
koffi.struct('VfAudioAddress', { sel: 'uint32_t', scope: 'uint32_t', el: 'uint32_t' });
const Has = ca.func('uint8_t AudioObjectHasProperty(uint32_t id, const VfAudioAddress *a)');
const Settable = ca.func('int32_t AudioObjectIsPropertySettable(uint32_t id, const VfAudioAddress *a, _Out_ uint8_t *out)');
const Size = ca.func('int32_t AudioObjectGetPropertyDataSize(uint32_t id, const VfAudioAddress *a, uint32_t qn, void *q, _Out_ uint32_t *size)');
const Get = ca.func('int32_t AudioObjectGetPropertyData(uint32_t id, const VfAudioAddress *a, uint32_t qn, void *q, _Inout_ uint32_t *size, void *data)');
const Set = ca.func('int32_t AudioObjectSetPropertyData(uint32_t id, const VfAudioAddress *a, uint32_t qn, void *q, uint32_t size, void *data)');
const cc = s => Buffer.from(s, 'latin1').readUInt32BE(0), at = (sel, scope = 'glob', el = 0) => ({ sel: cc(sel), scope: cc(scope), el });
const ok = e => { if (e) throw new Error('audio ' + e); };
const read = (id, a, bytes = 4) => { const b = Buffer.alloc(bytes); ok(Get(id, a, 0, null, [bytes], b)); return b; };
const write = (id, a, b) => ok(Set(id, a, 0, null, b.length, b)), num = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }, flt = v => { const b = Buffer.alloc(4); b.writeFloatLE(v); return b; };
const can = (id, a) => { if (!Has(id, a)) return false; const o = [0]; return Settable(id, a, o) === 0 && !!o[0]; };
const speakers = () => { const id = read(1, at('dOut')).readUInt32LE(0); if (!id) throw new Error('no speakers'); return id; };
const MUTE = at('mute', 'outp'), volume = el => at('volm', 'outp', el);
const isMuted = () => { const d = speakers(); return Has(d, MUTE) ? !!read(d, MUTE).readUInt32LE(0) : false; };
// Some speakers have no mute switch, so their volume goes to zero instead. Returns what is needed to undo it.
function silence() {
  const device = speakers(); if (can(device, MUTE)) { write(device, MUTE, num(1)); return { device, mute: 1 }; }
  const vol = {}; for (const el of [0, 1, 2]) if (can(device, volume(el))) { const v = read(device, volume(el)).readFloatLE(0); if (v > 0) { vol[el] = v; } }
  return { device, vol };
}
function undo(s) {
  const d = s.device && (Has(s.device, MUTE) || Has(s.device, volume(0)) || Has(s.device, volume(1))) ? s.device : speakers();
  if (s.mute) { if (can(d, MUTE)) write(d, MUTE, num(0)); return; }
  for (const [el, v] of Object.entries(s.vol || {})) if (can(d, volume(+el)) && read(d, volume(+el)).readFloatLE(0) < .001) write(d, volume(+el), flt(v));
}
// Is another app making sound? macOS 14.2 and later can say; before that the answer is always no.
let own = () => [process.pid];
const isPlaying = () => {
  try {
    const list = at('prs#'); if (!Has(1, list)) return false; const n = [0]; ok(Size(1, list, 0, null, n)); const b = read(1, list, n[0]), mine = own();
    for (let i = 0; i + 4 <= b.length; i += 4) { const p = b.readUInt32LE(i); try { if (read(p, at('piro')).readUInt32LE(0) && !mine.includes(read(p, at('ppid')).readInt32LE(0))) return true; } catch {} }
  } catch {} return false;
};
// "flag" remembers what we changed on disk, so a crash can never leave the Mac silent.
class Quiet {
  constructor(flag, log = () => {}) { this.flag = flag; this.log = log; this.was = null; if (fs.existsSync(flag)) { try { this.was = JSON.parse(fs.readFileSync(flag, 'utf8')); } catch {} this.restore(); fs.rmSync(flag, { force: true }); } }
  start() {
    if (this.was) return;
    try { if (isMuted()) return; const s = silence(); this.was = s; fs.writeFileSync(this.flag, JSON.stringify(s)); if (s.vol) for (const el in s.vol) write(s.device, volume(+el), flt(0)); }
    catch (e) { this.log('mute', e.message); }
  }
  restore() { if (!this.was) return; const s = this.was; this.was = null; try { undo(s); } catch (e) { this.log('unmute', e.message); } fs.rmSync(this.flag, { force: true }); }
}
module.exports = { Quiet, isPlaying, isMuted, ownProcesses: f => { own = f; } };
