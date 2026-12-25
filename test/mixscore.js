// node test/mixscore.js [show]  Merge quality on the words saved by mixdata.js
const fs = require('fs'), path = require('path'), { merge, text } = require('../src/mix'), T = require('../src/text');
const D = [0, 1].flatMap(p => JSON.parse(fs.readFileSync(path.join(__dirname, `../../speech-test/mix${p}.json`)))), show = process.argv[2];
const by = {}; for (const x of D) {
  const r = merge(x.en.map(([w, t, c]) => ({ w, t, c })), x.ind.map(([w, t]) => ({ w, t }))), out = text(r), E = r.filter(z => z.lang === 'en').flatMap(z => z.words.map(q => q.w.toLowerCase().replace(/[^a-z']/g, ''))), I = r.filter(z => z.lang !== 'en').flatMap(z => z.words);
  const o = by[x.k] ||= { clips: 0, want: 0, got: 0, enOut: 0, indOut: 0, indIn: 0 }; o.clips++; o.enOut += E.length; o.indOut += I.length; o.indIn += x.ind.length;
  if (x.want) { const w = x.want.toLowerCase().split(' ').map(q => q.replace(/[^a-z']/g, '')); o.want += w.length; const bag = [...E]; for (const q of w) { const at = bag.indexOf(q); if (at >= 0) { o.got++; bag.splice(at, 1); } } }
  if (show === x.k) console.log((x.want ? `\nWANT ${x.want}\n` : '\n') + out);
}
console.table(by);
