// Gives the shared interface (ui/app.js) the same "flow" calls it has on a PC.
Map.groupBy ||= (xs, f) => { const m = new Map(); for (const x of xs) { const k = f(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
(() => {
  let n = 0; const wait = new Map(), on = {}, ask = (name, ...args) => new Promise(ok => { wait.set(++n, ok); Native.ask(n, name, JSON.stringify(args)); }), hook = k => f => { on[k] = f; };
  window.fromNative = (k, x) => on[k]?.(x); window.answer = (id, x) => { wait.get(id)?.(x); wait.delete(id); };
  window.flow = { phone: true, mac: false, state: () => ask('state'), settings: p => ask('settings', p), tone: (c, t) => ask('tone', c, t), put: (l, i) => ask('put', l, i), remove: (l, id) => ask('remove', l, id), setup: a => ask('setup', a), copy: async s => Native.copy(String(s)), allow: async w => Native.allow(w), onState: hook('state'), onRecording: hook('recording'), shortcut: async () => ({}), swap: async () => {} };
})();
