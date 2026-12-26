// node tools/phone-vocab.js <folder with tokenizer_src.json and tokenizer_tgt.json>  Packs the translation vocabulary into phone/translate.vocab.
const fs = require('fs'), path = require('path'), D = process.argv[2], J = f => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8')).model;
const src = J('tokenizer_src.json'), tgt = J('tokenizer_tgt.json'), out = [], i32 = n => { const b = Buffer.alloc(4); b.writeInt32LE(n); out.push(b); };
const table = v => { const t = []; for (const k in v) t[v[k]] = k; i32(t.length); for (let i = 0; i < t.length; i++) { const b = Buffer.from(t[i] ?? '', 'utf8'), n = Buffer.alloc(2); n.writeUInt16LE(b.length); out.push(n, b); } return t.length; };
const n = table(src.vocab), extra = new Map(); let next = n; const id = s => src.vocab[s] ?? extra.get(s) ?? (extra.set(s, next), next++);
const m = src.merges.map(x => Array.isArray(x) ? x : x.split(' ')); i32(m.length); for (const [a, b] of m) { i32(id(a)); i32(id(b)); i32(id(a + b)); }
const t = table(tgt.vocab), f = path.join(__dirname, '../phone/translate.vocab'); fs.writeFileSync(f, Buffer.concat(out)); console.log('words', n, 'joins', m.length, 'extra', extra.size, 'English', t, 'bytes', fs.statSync(f).size);
