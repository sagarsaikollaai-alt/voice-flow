// Silences the PC's speakers while the user dictates, then puts them back exactly as they were.
const koffi = require('koffi'), fs = require('fs'), ole = koffi.load('ole32.dll');
const CoInitializeEx = ole.func('int32 __stdcall CoInitializeEx(void *r, uint32 f)');
const CoCreateInstance = ole.func('int32 __stdcall CoCreateInstance(void *clsid, void *outer, uint32 ctx, void *iid, _Out_ void **out)');
const guid = s => { const h = s.replace(/-/g, ''), b = Buffer.from(h, 'hex'); return Buffer.from([b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6], ...b.subarray(8)]); };
const Release = koffi.proto('uint32 __stdcall SndRelease(void *self)');
const GetDefault = koffi.proto('int32 __stdcall SndGetDefault(void *self, int flow, int role, _Out_ void **dev)');
const Activate = koffi.proto('int32 __stdcall SndActivate(void *self, void *iid, uint32 ctx, void *params, _Out_ void **out)');
const SetMute = koffi.proto('int32 __stdcall SndSetMute(void *self, int mute, void *ctx)');
const GetMute = koffi.proto('int32 __stdcall SndGetMute(void *self, _Out_ int *mute)');
const call = (obj, slot, proto, ...args) => koffi.call(koffi.decode(koffi.decode(obj, 'void *'), slot * 8, 'void *'), proto, obj, ...args);
const GetPeak = koffi.proto('int32 __stdcall SndGetPeak(void *self, _Out_ float *peak)');
const ok = hr => { if (hr < 0) throw new Error('audio 0x' + (hr >>> 0).toString(16)); };
let started = false;
const VOLUME = '5CDF2C82-841E-4546-9722-0CF74078229A', METER = 'C02216F6-8C67-4B5B-9D00-D008E73E0064';
function withDevice(iid, fn) {
  if (!started) { CoInitializeEx(null, 2); started = true; }
  const a = [null], b = [null], c = [null];
  ok(CoCreateInstance(guid('BCDE0395-E52F-467C-8E3D-C4579291692E'), null, 23, guid('A95664D2-9614-4F35-A746-DE8DB63617E6'), a));
  try { ok(call(a[0], 4, GetDefault, 0, 1, b)); ok(call(b[0], 3, Activate, guid(iid), 23, null, c)); return fn(c[0]); }
  finally { for (const x of [c, b, a]) if (x[0]) call(x[0], 2, Release); }
}
const isPlaying = () => { try { return withDevice(METER, m => { const p = [0]; ok(call(m, 3, GetPeak, p)); return p[0] > 0.0005; }); } catch { return false; } };
const isMuted = () => withDevice(VOLUME, v => { const m = [0]; ok(call(v, 15, GetMute, m)); return !!m[0]; });
const setMuted = on => withDevice(VOLUME, v => ok(call(v, 14, SetMute, on ? 1 : 0, null)));
// "flag" remembers our mute on disk, so a crash can never leave the PC silent.
class Quiet {
  constructor(flag, log = () => {}) { this.flag = flag; this.log = log; this.on = false; if (fs.existsSync(flag)) this.restore(true); }
  start() { if (this.on) return; try { if (isMuted()) return; fs.writeFileSync(this.flag, '1'); setMuted(true); this.on = true; } catch (e) { this.log('mute', e.message); } }
  restore(force) { if (!this.on && !force) return; try { setMuted(false); this.on = false; fs.rmSync(this.flag, { force: true }); } catch (e) { this.log('unmute', e.message); } }
}
module.exports = { Quiet, isPlaying, isMuted, setMuted };
