const { contextBridge, ipcRenderer: r } = require('electron');
const on = ch => f => { r.on(ch, (_, d) => f(d)); };
contextBridge.exposeInMainWorld('flow', {
  mac: process.platform === 'darwin', allow: w => r.invoke('allow', w),
  state: () => r.invoke('state'), update: a => r.invoke('update', a), pack: (p, a) => r.invoke('pack', p, a), shortcut: (m, a) => r.invoke('shortcut', m, a), onRecording: on('recording'), settings: p => r.invoke('settings', p), tone: (c, t) => r.invoke('tone', c, t),
  put: (l, i) => r.invoke('put', l, i), remove: (l, id) => r.invoke('remove', l, id), copy: s => r.invoke('copy', s),
  onState: on('state'), onBar: on('bar'), onMic: on('mic'), onGuess: on('guess'), micLost: why => r.send('mic-lost', why), onChime: on('chime'), swap: id => r.invoke('swap', id), pcm: b => r.send('pcm', b), end: d => r.send('audio-end', d), action: a => r.send('bar-action', a),
});
