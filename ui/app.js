const $ = (s, r = document) => r.querySelector(s), view = $('#view');
const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v); e.append(...kids.flat().filter(k => k != null && k !== false)); return e; };
const PC = flow.mac ? 'Mac' : 'PC';
let S, page = 'home', query = '', tab = 'personal', note = null, saveTimer, mics = [];
const toast = t => { const e = $('#toast'); e.textContent = t; e.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(() => e.className = '', 1500); };
const NAME = { dictate: 'Hold to speak', long: 'Long speaking, no holding', command: 'Edit by voice' }, LANG = { en: 'English', hi: 'Hindi', te: 'Telugu' };
const chord = l => l ? l.split(' + ').flatMap((k, i) => [i ? ' + ' : '', h('kbd', {}, k)]) : ['Off'];
let recordingFor = '', recorded = '', recordError = {};
// Click the box, press the keys you want, let go.
async function recordKeys(mode) { recordingFor = mode; recorded = ''; recordError = {}; render(); const r = await flow.shortcut(mode, 'record'); recordingFor = ''; if (r?.error) recordError = { [mode]: r.error }; else if (r?.chord) toast('Shortcut saved'); render(); }
const keyBox = k => recordingFor === k ? h('button', { className: 'keybox rec', onclick: () => flow.shortcut(k, 'cancel') }, recorded || 'Press your keys…') : h('div', { className: 'keyrow' }, h('button', { className: 'keybox', 'aria-label': 'Change shortcut for ' + NAME[k], onclick: e => { e.currentTarget.blur(); recordKeys(k); } }, chord(S.labels[k])), S.labels[k] ? h('button', { className: 'plain', title: 'Turn this shortcut off', 'aria-label': 'Turn off', onclick: () => { recordError = {}; flow.shortcut(k, 'off'); } }, '✕') : h('button', { className: 'plain', onclick: () => { recordError = {}; flow.shortcut(k, 'default'); } }, 'Default'));
const act = (...b) => h('div', { className: 'act' }, b.filter(Boolean).map(([t, f]) => h('button', { onclick: f }, t)));
function streak(days) { let n = 0; const d = new Date(), k = () => d.toLocaleDateString('en-CA'); if (!days[k()]) d.setDate(d.getDate() - 1); while (days[k()]) { n++; d.setDate(d.getDate() - 1); } return n; }
function ask(title, fields, value, done) {
  const d = $('#dlg'), f = h('form', { method: 'dialog', onsubmit: () => done(Object.fromEntries(fields.map(x => [x.k, f.elements[x.k].value.trim()]))) },
    h('h1', {}, title), fields.map(x => h('label', {}, x.label, h(x.long ? 'textarea' : 'input', { name: x.k, value: value[x.k] || '', placeholder: x.hint || '', required: !x.optional }))),
    h('div', { className: 'foot' }, h('button', { type: 'button', className: 'plain', onclick: () => d.close() }, 'Cancel'), h('button', { className: 'btn' }, 'Save')));
  d.replaceChildren(f); d.showModal();
}
const search = () => h('input', { className: 'search', type: 'search', placeholder: 'Search', value: query, 'aria-label': 'Search', oninput: e => { query = e.target.value; const at = e.target.selectionStart; render(); const n = $('.search'); n.focus(); n.setSelectionRange(at, at); } });
const match = (...t) => t.join(' ').toLowerCase().includes(query.toLowerCase());
// macOS has to be told once that Voice Flow may listen and type.
const need = (t, d, what) => h('div', { className: 'need', role: 'alert' }, h('div', {}, h('b', {}, t), h('p', {}, d)), h('button', { className: 'btn', onclick: () => flow.allow(what) }, 'Allow'));
const needs = () => [S.needs?.mic && need('Let Voice Flow hear you', 'Your voice is used only while you dictate and never leaves this Mac.', 'mic'), S.needs?.typing && need('Let Voice Flow type for you', 'In the list that opens, switch on Voice Flow. If it is already on, switch it off and on again.', 'typing')];
function setupPage() {
  const x = S.setup, gb = n => (n / 1e9).toFixed(1), part = x.done / x.total, going = x.step !== 'waiting';
  return h('div', { className: 'setup' }, h('h1', {}, 'Welcome to Voice Flow'), h('p', { className: 'sub' }, 'Speak in English, Hindi or Telugu and it types for you, in any app. Voice Flow needs to download its speech models once. After that it is free, works without internet, and your voice stays on this ' + PC + '.'),
    h('div', { className: 'track', role: 'progressbar', 'aria-valuenow': Math.round(part * 100) }, h('i', { style: 'width:' + (part * 100).toFixed(1) + '%' })), h('p', { className: 'sub', 'aria-live': 'polite' }, going || x.done ? `${going ? x.step : 'Paused'}: ${gb(x.done)} of ${gb(x.total)} GB` : `One download of ${gb(x.total)} GB`), x.error ? h('p', { className: 'err' }, x.error) : null,
    h('button', { className: 'btn', onclick: () => flow.setup(going ? 'pause' : 'start') }, going ? 'Pause' : x.error ? 'Try again' : x.done ? 'Continue' : 'Download and start'));
}
const pages = {
  home() {
    const t = S.totals, hr = new Date().getHours(), rows = S.history.filter(x => match(x.text, x.app)).slice(0, 200), groups = Map.groupBy(rows, x => new Date(x.id).toDateString());
    const today = new Date().toDateString(), yest = new Date(Date.now() - 864e5).toDateString();
    return [h('div', { className: 'head' }, h('h1', {}, hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'), h('div', { className: 'stats' }, h('span', { className: 'stat' }, streak(t.days) + ' day streak'), h('span', { className: 'stat' }, t.words.toLocaleString() + ' words'), h('span', { className: 'stat' }, (t.seconds > 5 ? Math.round(t.words / t.seconds * 60) : 0) + ' words a minute'))),
      h('div', { className: 'hero' }, h('h3', {}, 'Speak in English, Hindi or Telugu'), h('div', { className: 'keys' }, Object.keys(NAME).map(k => h('div', {}, h('div', {}, NAME[k]), ...chord(S.labels[k])))), h('p', { style: 'margin:14px 0 0' }, 'For long speaking, press once to start and again to finish. ', h('kbd', {}, 'Esc'), ' cancels. To translate, start with “Translate this to English”, then speak in Telugu or Hindi.')),
      h('div', { className: 'head', style: 'margin-top:24px;align-items:center' }, h('b', {}, 'Your dictations'), search()),
      rows.length ? [...groups].map(([d, xs]) => [h('h2', {}, d === today ? 'Today' : d === yest ? 'Yesterday' : d), h('div', { className: 'list' }, xs.map(x => h('div', { className: 'row' }, h('small', {}, new Date(x.id).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })), h('div', { className: 't', title: 'Heard: ' + x.raw }, x.text), x.lang && h('small', {}, LANG[x.lang]), act(x.alt && [x.lang === 'en' ? 'Not English?' : 'Was English?', () => flow.swap(x.id).then(() => toast('Switched and copied'))], ['Copy', () => { flow.copy(x.text); toast('Copied'); }], ['Delete', () => flow.remove('history', x.id)]))))]).flat() : h('div', { className: 'empty', style: 'margin-top:14px' }, query ? 'Nothing matches your search.' : 'Click into any app, hold your shortcut and say something. It will show up here.')];
  },
  dictionary: () => listPage('dictionary', 'Dictionary', 'Teach Voice Flow names and words it gets wrong.', 'Add word', [{ k: 'word', label: 'Write it as', hint: 'Hyderabad' }, { k: 'heard', label: 'When it hears (optional)', hint: 'hydra bad', optional: true }], x => [x.word, x.heard && 'replaces "' + x.heard + '"']),
  snippets: () => listPage('snippets', 'Snippets', 'Say a short phrase and get the full text.', 'Add snippet', [{ k: 'trigger', label: 'When I say', hint: 'my email address' }, { k: 'text', label: 'Type this', long: true, hint: 'name@example.com' }], x => [x.trigger, x.text]),
  style() {
    const cats = { personal: ['Personal messages', 'WhatsApp, Telegram, Discord'], work: ['Work messages', 'Slack, Teams'], email: ['Email', 'Gmail, Outlook'], other: ['Everything else', 'All other apps'] };
    const tones = { formal: ['Formal', 'Capitals and full punctuation', 'Hey, are you free for lunch tomorrow? Let’s do 12 if that works for you.'], casual: ['Casual', 'Capitals, no final full stop', 'Hey, are you free for lunch tomorrow? Let’s do 12 if that works for you'], 'very-casual': ['Very casual', 'No capitals, light punctuation', 'hey are you free for lunch tomorrow? let’s do 12 if that works for you'] };
    return [h('h1', {}, 'Style'), h('p', { className: 'sub' }, 'Choose how your words look in different apps.'), h('div', { className: 'tabs' }, Object.keys(cats).map(c => h('button', { className: c === tab ? 'on' : '', onclick: () => { tab = c; render(); } }, cats[c][0]))), h('p', { className: 'sub' }, 'Used in: ' + cats[tab][1]),
      h('div', { className: 'cards' }, Object.entries(tones).map(([k, [n, d, q]]) => h('button', { className: 'card' + (S.tones[tab] === k ? ' on' : ''), 'aria-pressed': S.tones[tab] === k, onclick: () => flow.tone(tab, k) }, h('b', {}, n), h('span', {}, d), h('q', {}, q))))];
  },
  scratchpad() {
    const cur = S.notes.find(n => n.id === note) || S.notes[0]; note = cur?.id ?? null;
    return [h('div', { className: 'head' }, h('h1', {}, 'Scratchpad'), h('div', { className: 'stats' }, cur && h('button', { className: 'plain', onclick: () => { flow.remove('notes', cur.id); note = null; } }, 'Delete note'), h('button', { className: 'btn', onclick: async () => { note = await flow.put('notes', { text: '' }); render(); $('.pad textarea')?.focus(); } }, 'New note'))),
      h('div', { className: 'pad' }, h('aside', {}, S.notes.map(n => h('button', { className: n.id === note ? 'on' : '', onclick: () => { flush(); note = n.id; render(); } }, n.text.split('\n')[0] || 'New note'))), h('textarea', { id: 'pad', 'aria-label': 'Note', value: cur?.text || '', placeholder: 'Click here, then dictate or type.', oninput: e => { clearTimeout(saveTimer); const v = e.target.value; pending = () => flow.put('notes', { id: note, text: v }).then(id => note = id); saveTimer = setTimeout(flush, 500); } }))];
  },
  settings() {
    const s = S.settings, set = p => flow.settings(p), row = (t, d, c, err) => h('div', { className: 'set' }, h('div', {}, t, h('p', {}, d), err ? h('p', { className: 'err', role: 'alert' }, err) : null), c), sw = (k, l) => h('input', { type: 'checkbox', className: 'sw', checked: s[k], 'aria-label': l, onchange: e => set({ [k]: e.target.checked }) });
    return [h('h1', {}, 'Settings'), h('h2', {}, 'Shortcuts'), h('div', { className: 'list' }, Object.keys(NAME).map(k => row(NAME[k], recordingFor === k ? 'Hold down the keys you want, then let go. Esc to cancel' : k === 'command' ? 'Select text, hold, and say how to change it' : k === 'long' ? 'Press once and talk as long as you like. Press again to finish' : 'Hold the keys while you talk, then let go', keyBox(k), recordError[k]))),
      h('h2', {}, 'Dictation'), h('div', { className: 'list' }, row('Microphone', 'Used for all dictation', h('select', { 'aria-label': 'Microphone', onchange: e => set({ mic: e.target.value }) }, h('option', { value: '' }, flow.mac ? 'Mac default' : 'Windows default'), mics.map(m => h('option', { value: m.deviceId, selected: s.mic === m.deviceId }, m.label || 'Microphone')))), row('Language', 'Pick one if you only ever use that', h('select', { 'aria-label': 'Language', onchange: e => set({ language: e.target.value }) }, [['auto', 'Detect automatically'], ['en', 'English only'], ['indic', 'Hindi and Telugu only']].map(([v, t]) => h('option', { value: v, selected: s.language === v }, t)))), row('Start and end sounds', 'A soft tone when recording starts and when it ends', sw('sounds', 'Sounds')), row('Ignore sound from this ' + PC, 'Silences videos and music while you hold the keys, then brings them back', sw('ignorePc', 'Ignore ' + PC + ' sound')), row('Numbers as digits', 'One hundred and seventeen becomes 117. Works in English, Hindi and Telugu', sw('numbers', 'Numbers as digits')), row('Mixed languages', 'When you mix, English words are typed in English and the rest in Telugu or Hindi', sw('mixed', 'Mixed languages')), row('Fix and polish my English', 'Corrects grammar and wrong words, and makes sentences read smoothly', sw('cleanup', 'Fix and polish')), row('Show a small bar when idle', 'Normally the bar appears only while you talk', sw('showBar', 'Show bar'))),
      h('h2', {}, 'App and privacy'), h('div', { className: 'list' }, row(flow.mac ? 'Open when you log in' : 'Start with Windows', flow.mac ? 'Opens quietly in the menu bar' : 'Opens quietly in the tray', sw('startup', 'Start automatically')), row('Save dictation history', 'Text only, kept on this ' + PC + '. Audio is never saved', sw('saveHistory', 'Save history')), row('Delete all history', 'This cannot be undone', h('button', { className: 'plain', onclick: e => { if (e.target.dataset.sure) flow.remove('history', 'all').then(() => toast('History deleted')); else { e.target.dataset.sure = 1; e.target.textContent = 'Click again to delete'; } } }, 'Delete'))),
      h('p', { className: 'sub', style: 'margin:22px 0 0;font-size:12.5px' }, 'Voice Flow ' + S.version + '. Speech: AI4Bharat IndicConformer (MIT), NVIDIA Parakeet TDT 0.6B v2 (CC BY 4.0). Text: Qwen3.5 (Apache 2.0). Translation: AI4Bharat IndicTrans2 (MIT).')];
  },
};
let pending = null; const flush = () => { clearTimeout(saveTimer); const f = pending; pending = null; f?.(); };
function listPage(list, title, sub, add, fields, cells) {
  const edit = x => ask(x ? 'Edit' : add, fields, x || {}, v => flow.put(list, { ...x, ...v })), rows = S[list].filter(x => match(...cells(x)));
  return [h('div', { className: 'head' }, h('div', {}, h('h1', {}, title), h('p', { className: 'sub' }, sub)), h('button', { className: 'btn', onclick: () => edit() }, add)), S[list].length > 0 && h('div', { style: 'margin-bottom:14px' }, search()),
    rows.length ? h('div', { className: 'list' }, rows.map(x => { const [a, b] = cells(x); return h('div', { className: 'row' }, h('div', { className: 't' }, h('b', {}, a), b ? h('div', { style: 'color:var(--soft)' }, b) : null), act(['Edit', () => edit(x)], ['Delete', () => flow.remove(list, x.id)])); })) : h('div', { className: 'empty' }, query ? 'Nothing matches your search.' : 'Nothing here yet.')];
}
function render() {
  for (const b of document.querySelectorAll('nav button')) b.className = b.dataset.p === page ? 'on' : '';
  $('#engine').textContent = { loading: 'Text model loading…', off: 'Grammar fixing unavailable', gpu: 'Ready. Runs on this ' + PC, cpu: 'Ready. Runs on this ' + PC }[S.llm];
  if (S.setup) { $('#engine').textContent = 'Setting up'; view.replaceChildren(...needs().filter(Boolean), setupPage()); return; }
  if (!S.ready) $('#engine').textContent = 'Starting up…';
  view.replaceChildren(...[needs(), pages[page]()].flat(3).filter(Boolean));
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { flush(); page = b.dataset.p; query = ''; render(); view.scrollTop = 0; });
flow.onState(s => { S = s; const f = document.activeElement; if (f?.name === 'cmd' && !f.value) { const y = view.scrollTop; render(); view.scrollTop = y; talkEnd(); $('[name=cmd]')?.focus(); return; }
  if (f && f !== document.body && ['TEXTAREA', 'INPUT', 'SELECT'].includes(f.tagName) && view.contains(f) && f.type !== 'checkbox' && f.tagName !== 'SELECT') return; const y = view.scrollTop; render(); view.scrollTop = y; });
window.addEventListener('beforeunload', flush);
flow.onRecording(t => { recorded = t; const b = $('.keybox.rec'); if (b) b.textContent = t; });
(async () => { S = await flow.state(); render(); mics = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && !['default', 'communications'].includes(d.deviceId)); if (page === 'settings') render(); })();
