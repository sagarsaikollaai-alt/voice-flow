// Thin macOS layer: key state polling, synthetic keys, active app lookup. Same functions as win32.js.
const koffi = require('koffi'), K = require('./mac-keys'), fw = n => koffi.load(`/System/Library/Frameworks/${n}.framework/${n}`);
const as = fw('ApplicationServices'), cf = fw('CoreFoundation'), objc = koffi.load('/usr/lib/libobjc.A.dylib');
const FlagsState = as.func('uint64_t CGEventSourceFlagsState(int32_t state)');
const KeyState = as.func('bool CGEventSourceKeyState(int32_t state, uint16_t key)');
const NewSource = as.func('void *CGEventSourceCreate(int32_t state)');
const KeyEvent = as.func('void *CGEventCreateKeyboardEvent(void *source, uint16_t key, bool down)');
const SetFlags = as.func('void CGEventSetFlags(void *event, uint64_t flags)');
const Post = as.func('void CGEventPost(uint32_t tap, void *event)');
const AXApp = as.func('void *AXUIElementCreateApplication(int32_t pid)');
const AXTimeout = as.func('int32_t AXUIElementSetMessagingTimeout(void *el, float seconds)');
const AXGet = as.func('int32_t AXUIElementCopyAttributeValue(void *el, void *name, _Out_ void **value)');
const CFRelease = cf.func('void CFRelease(void *x)'), CFHash = cf.func('uint64_t CFHash(void *x)');
const CFStr = cf.func('void *CFStringCreateWithCString(void *alloc, const char *s, uint32_t enc)');
const CFText = cf.func('bool CFStringGetCString(void *s, _Out_ uint8_t *buf, int64_t size, uint32_t enc)');
const Class = objc.func('void *objc_getClass(const char *name)'), Sel = objc.func('void *sel_registerName(const char *name)');
const send = objc.func('objc_msgSend', 'void *', ['void *', 'void *']), sendInt = objc.func('objc_msgSend', 'int32_t', ['void *', 'void *']), sendStr = objc.func('objc_msgSend', 'const char *', ['void *', 'void *']);
const poolPush = objc.func('void *objc_autoreleasePoolPush()'), poolPop = objc.func('void objc_autoreleasePoolPop(void *p)');

const UTF8 = 0x08000100, HID = 1, VK = { ctrl: 0x11, alt: 0x12, shift: 0x10, space: 0x20, esc: 0x1b };
const down = vk => vk in K.CODE && KeyState(HID, K.CODE[vk]);
const mods = () => K.mods(Number(FlagsState(HID)));
const OTHER = [8, 9, 13, 46]; for (let v = 0x21; v <= 0x28; v++) OTHER.push(v); for (let v = 0x30; v <= 0x5a; v++) OTHER.push(v); for (let v = 0x60; v <= 0x7b; v++) OTHER.push(v);
const otherKeyDown = (skip = []) => OTHER.some(v => !skip.includes(v) && down(v));
// Command + a key, sent to whatever app is in front. Command is pressed and let go like on a real keyboard, from a
// source of our own and after the hardware level, so the Mac never believes the person is still holding it.
let source; const COMMAND = 55, SESSION = 1, PRIVATE = -1;
function command(code) {
  source ||= NewSource(PRIVATE);
  for (const [key, on, flags] of [[COMMAND, true, K.FLAG.win], [code, true, K.FLAG.win], [code, false, K.FLAG.win], [COMMAND, false, 0]]) { const e = KeyEvent(source, key, on); if (!e) return; SetFlags(e, flags); Post(SESSION, e); CFRelease(e); }
}
const NAMES = {}; const attr = (el, name) => { const out = [null]; return AXGet(el, NAMES[name] ||= CFStr(null, name, UTF8), out) === 0 ? out[0] : null; };
// The window in front, by title. Needs the Accessibility permission; without it only the app is known.
function windowOf(pid) {
  const el = AXApp(pid); if (!el) return { id: '', title: '' };
  try {
    AXTimeout(el, 0.25); const w = attr(el, 'AXFocusedWindow'); if (!w) return { id: '', title: '' };
    try { AXTimeout(w, 0.25); const t = attr(w, 'AXTitle'), b = Buffer.alloc(2048); let title = ''; if (t) { if (CFText(t, b, b.length, UTF8)) title = b.toString('utf8', 0, b.indexOf(0)); CFRelease(t); } return { id: String(CFHash(w)), title }; } finally { CFRelease(w); }
  } finally { CFRelease(el); }
}
function activeApp() {
  const pool = poolPush();
  try {
    const app = send(send(Class('NSWorkspace'), Sel('sharedWorkspace')), Sel('frontmostApplication')); if (!app) return { hwnd: '', exe: '', title: '' };
    const pid = sendInt(app, Sel('processIdentifier')), n = send(app, Sel('localizedName')), exe = n ? sendStr(n, Sel('UTF8String')) || '' : '';
    // Asking our own window about itself would wait on ourselves.
    const w = pid === process.pid ? { id: 'own', title: 'Voice Flow' } : windowOf(pid); return { hwnd: w.id, pid, exe, title: w.title };
  } finally { poolPop(pool); }
}
// Did the person go to another window since they started speaking? Some apps never say which window it is.
const moved = (then, now) => !!then?.pid && (now.pid !== then.pid || !!then.hwnd && !!now.hwnd && now.hwnd !== then.hwnd);
module.exports = { moved, VK, down, mods, otherKeyDown, activeApp, neutralKey: () => {}, ctrlV: () => command(9), ctrlC: () => command(8) };
