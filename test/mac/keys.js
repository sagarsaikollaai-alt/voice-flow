// Presses real keys on a Mac, like a person would.
const koffi = require('koffi'), as = koffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices');
const Source = as.func('void *CGEventSourceCreate(int32_t state)'), Key = as.func('void *CGEventCreateKeyboardEvent(void *s, uint16_t key, bool down)'), Flags = as.func('void CGEventSetFlags(void *e, uint64_t f)'), Post = as.func('void CGEventPost(uint32_t tap, void *e)');
const src = Source(1), M = { ctrl: [59, 0x40001], alt: [58, 0x80020], win: [55, 0x100008] }, held = new Set();
const flags = () => [...held].reduce((f, k) => f | M[k][1], 0);
const mod = (k, on) => { on ? held.add(k) : held.delete(k); const e = Key(src, M[k][0], on); Flags(e, flags()); Post(0, e); };
const tap = c => { for (const on of [true, false]) { const e = Key(src, c, on); Flags(e, flags()); Post(0, e); } };
module.exports = { hold: ks => ks.forEach(k => mod(k, true)), release: ks => ks.forEach(k => mod(k, false)), tap };
