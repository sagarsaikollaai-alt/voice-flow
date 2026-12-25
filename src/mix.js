// Speech that mixes languages: put the English words back in English letters, and keep the rest in its own letters.
// Works for every language in languages.js; an alphabet it cannot compare by sound still gets whole English phrases right.
// Both models hear everything. The English model is almost certain (confidence near 0) on real English and unsure on anything else.
const fs = require('fs'), path = require('path'), { LANGS, indian, toHindi, script } = require('./languages');
let list; const known = w => (list ||= new Set(fs.readFileSync(path.join(__dirname, 'english.txt'), 'utf8').split('\n'))).has(w.toLowerCase().replace(/[’]/g, "'").replace(/^[^a-z]+|[^a-z]+$/g, ''));
// Rough sound of a word, consonants only, so "carpenters" and "కార్పెంటర్స్" compare equal.
const INDIC = { क: 'K', ख: 'K', ग: 'K', घ: 'K', च: 'S', छ: 'S', ज: 'S', झ: 'S', श: 'S', ष: 'S', स: 'S', ट: 'T', ठ: 'T', ड: 'T', ढ: 'T', त: 'T', थ: 'T', द: 'T', ध: 'T', ङ: 'N', ञ: 'N', ण: 'N', न: 'N', म: 'M', 'ं': 'N', प: 'P', फ: 'P', ब: 'P', भ: 'P', व: 'P', र: 'R', ऱ: 'R', ल: 'L', ळ: 'L' };
const dict = w => /\d/.test(w) || known(w) || /[-']/.test(w) && w.split(/[-']/).filter(Boolean).every(known);
function sound(w) {
  if ([...w].some(indian)) return [...w].map(c => INDIC[toHindi(c)] || '').join('').replace(/(.)\1+/g, '$1');
  if (!/[a-z]/i.test(w)) return null; // some other alphabet
  return w.toLowerCase().replace(/[^a-z]/g, '').replace(/[ts]ion/g, 'sn').replace(/tch|ch|sh|sch/g, 's').replace(/ph/g, 'p').replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/th/g, 't').replace(/igh/g, 'i').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/g(?=[ey])/g, 's').replace(/x/g, 'ks')
    .replace(/[aeiouyh]/g, '').replace(/[cqgk]/g, 'K').replace(/[sjz]/g, 'S').replace(/[td]/g, 'T').replace(/n/g, 'N').replace(/m/g, 'M').replace(/[pbfvw]/g, 'P').replace(/r/g, 'R').replace(/l/g, 'L').replace(/(.)\1+/g, '$1');
}
function alike(a, b, strict) { // 0 to 1; strict: M and N count as different ("member" is not నంబర, "number")
  if (a === null || b === null || !a && !b) return 0.6; if (!strict) [a, b] = [a, b].map(x => x.replace(/M/g, 'N').replace(/N+/g, 'N')); const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const q = d[j]; d[j] = Math.min(d[j] + (b[j - 1] === 'R' ? .4 : 1), d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } }
  return Math.max(0, 1 - d[b.length] / Math.max(a.length, b.length));
}
const size = w => Math.min(8, w.replace(/[^\p{L}\p{M}\p{N}]/gu, '').length) / 4;
// Telugu heard as English gives words that are in no dictionary ("chala mandi"); names inside a real English sentence are carried by their neighbours.
const sure = e => (Math.max(-3, Math.min(1, (e.c + 0.15) / 0.15)) - (dict(e.w) ? 0 : 1.2)) * size(e.w);
// On its own, a word with only two consonant sounds proves nothing: "logo" is also लोगों (people). Only everyday borrowed words are taken.
const SHORT = new Set('video radio phone photo file office email movie car bus call cab app mail bill code data page site shop show team time date bank'.split(' '));
const FUNC = new Set('for the a an of in on to my is and or not no all with at this that it'.split(' ')), bare = w => w.toLowerCase().replace(/[^a-z']/g, '');
// A native word that merely sounds like an English one.
const own = x => x.ind.length > 0 && x.ind.every(y => LANGS[script(y.w, '')]?.own?.includes(y.w.replace(/[.।]$/, '')));
const near = x => !own(x) && (!x.ind.length || x.en.length > 0 && alike(sound(x.en.map(e => e.w).join('')), sound(x.ind.map(y => y.w).join('')), true) >= .7 || !!ending(x));
const alone = e => dict(e.w) && size(e.w) >= .75 && (sound(e.w)?.length >= 3 || SHORT.has(e.w.toLowerCase().replace(/[^a-z]/g, '')));
const SWITCH = 1.3;
// en: [{w, t, c}] words with start time and confidence. ind: [{w, t}]. Returns [{lang: 'en' | 'in', words: [...]}] in spoken order.
function merge(en, ind) {
  const n = en.length, m = ind.length, W = m + 1, S = [new Float64Array((n + 1) * W).fill(-1e9), new Float64Array((n + 1) * W).fill(-1e9)], B = [[], []];
  const es = en.map(e => sound(e.w)), is = ind.map(x => sound(x.w)), g = en.map(sure); S[0][0] = S[1][0] = 0;
  const go = (i, j, s, score, a, b) => { const k = (i + a) * W + j + b; if (score > S[s][k]) { S[s][k] = score; B[s][k] = [a, b, s]; } };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const k = i * W + j; for (const s of [0, 1]) if (S[1 - s][k] - SWITCH > S[s][k]) { S[s][k] = S[1 - s][k] - SWITCH; B[s][k] = [0, 0, 1 - s]; }
    for (const s of [0, 1]) { // 0: English, 1: Telugu or Hindi
      const v = S[s][k]; if (v < -1e8) continue;
      if (i < n) go(i, j, s, v + (s ? 0 : g[i] - .5), 1, 0);
      if (j < m) go(i, j, s, v - (s ? 0 : 1.3 * size(ind[j].w)), 0, 1);
      for (let a = 1; a <= 2 && i + a <= n; a++) for (let b = 1; b <= 3 && j + b <= m; b++) {
        if (Math.abs(en[i].t - ind[j].t) > .9 || a > 1 && b > 1) continue;
        const blind = is.slice(j, j + b).includes(null); // no sounds to compare: go by when the words were spoken
        const like = (blind ? .4 - 1.5 * Math.abs(en[i].t - ind[j].t) - .3 * (b - 1) : alike(es.slice(i, i + a).join(''), is.slice(j, j + b).join('')) - .5) * (size(en[i].w) + (a > 1 ? size(en[i + 1].w) : 0));
        go(i, j, s, v + (s ? .3 * like : g[i] + (a > 1 ? g[i + 1] : 0) + like), a, b);
      }
    }
  }
  const steps = []; let i = n, j = m, s = S[0][n * W + m] > S[1][n * W + m] ? 0 : 1;
  while (i || j) { const [a, b, from] = B[s][i * W + j]; if (a || b) steps.push({ s, en: en.slice(i - a, i), ind: ind.slice(j - b, j) }); i -= a; j -= b; s = from; }
  const runs = []; for (const x of steps.reverse()) { if (runs.at(-1)?.s !== x.s) runs.push({ s: x.s, steps: [] }); runs.at(-1).steps.push(x); }
  const out = [], add = (lang, words) => { if (!words.length) return; if (out.at(-1)?.lang !== lang) out.push({ lang, words: [] }); out.at(-1).words.push(...words); };
  for (const r of runs) {
    const E = r.steps.flatMap(x => x.en);
    // One or two English words on their own must be real English words.
    if (!r.s && (E.length > 2 && E.filter(e => dict(e.w)).length >= E.length * .6 || !ind.length || E.every(e => alone(e) || FUNC.has(bare(e.w))) && E.some(alone) && r.steps.every(near))) { for (const x of r.steps) { if (ind.length && E.length <= 6 && runs.length > 1 && own(x)) { add('in', x.ind); continue; } const tail = ending(x); add('en', tail ? x.en.map((e, i) => i === x.en.length - 1 ? { ...e, w: e.w.replace(/[.,?!]+$/, '') } : e) : x.en); if (tail) add('in', [{ w: tail, t: x.ind.at(-1).t }]); } continue; }
    for (const x of r.steps.flatMap(x => x.ind)) { const hit = loan(x, en); hit ? add('en', [hit]) : add('in', [x]); if (hit?.tail) add('in', [{ w: hit.tail, t: x.t }]); }
  }
  return out;
}
// A single English word inside a sentence in another language, perhaps with an ending attached: "గేమ్స్లో" is "games లో".
const tailOf = w => { const e = LANGS[script(w, '')]?.endings; return e ? w.match(e)?.[0] : ''; };
// The ending left over when a Telugu word is an English one plus "లో", "కి" and so on.
function ending({ en, ind }) {
  if (!en.length || !ind.length) return ''; const w = ind.at(-1).w, tail = tailOf(w); if (!tail) return '';
  const es = sound(en.map(e => e.w).join('')), all = sound(ind.map(x => x.w).join('')), cut = sound(ind.map(x => x.w).join('').slice(0, -tail.length));
  return cut?.length > 1 && alike(es, cut) >= .8 && alike(es, cut) > alike(es, all) ? tail : '';
}
function loan(x, en) {
  let best = null, top = .74; const stop = x.w.match(/[.।]$/)?.[0] || '', w = stop ? x.w.slice(0, -1) : x.w, tail = tailOf(w), forms = [[sound(w), ''], ...(tail ? [[sound(w.slice(0, -tail.length)), tail]] : [])];
  for (const e of en) { if (e.c < -.13 || Math.abs(e.t - x.t) > .6 || !alone(e) || own({ ind: [x] })) continue; const es = sound(e.w); if (es.length < 2) continue; for (const [f, t] of forms) { const v = alike(es, f, true); if (v > top) { top = v; best = { ...e, w: e.w.replace(/[.,?!]+$/, '') + (t ? '' : stop), tail: t && t + stop }; } } }
  return best;
}
function text(runs) {
  return runs.map((r, i) => {
    let t = r.words.map(x => x.w).join(' '); if (r.lang !== 'en') return t;
    if (r.words.length <= 3) { if (i < runs.length - 1) t = t.replace(/[.,?!]+$/, ''); if (i && !/\b(?:[A-Z]{2,}|I)\b/.test(t)) t = t.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()); }
    return t;
  }).join(' ');
}
// Does an English result contain a stretch the English model could not really make sense of?
function doubtful(en) {
  let weak = 0, sum = 0; for (let i = 0; i < en.length; i++) { const e = en[i]; if (e.c < -.12 && !dict(e.w) || e.c < -.45) { weak++; sum += size(e.w); if (weak >= 2 && sum >= 2.5) return true; } else if (size(e.w) >= .75) weak = sum = 0; }
  return false;
}
module.exports = { doubtful, merge, text, alike, sound };
