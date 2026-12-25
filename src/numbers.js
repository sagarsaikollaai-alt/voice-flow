// Spoken numbers to digits, by rule: "one hundred and seventeen" -> 117, "एक सौ सत्रह" -> 117, "నూట పదిహేడు" -> 117.
const EN = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const EN_BIG = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, million: 1e6, crore: 1e7, crores: 1e7, billion: 1e9 };
const ORD = { eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, hundredth: 100 }, ORD1 = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9 };
const HI_W = 'शून्य एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'.split(' ');
const flat = s => s.normalize('NFD').replace(/\u093c/g, '').normalize('NFC').replace(/[\u200b-\u200d]/g, '').replace(/ँ/g, 'ं').replace(/ं+/g, 'ं'), HI = Object.fromEntries(HI_W.map((w, i) => [flat(w), i]));
Object.assign(HI, { छः: 6, छ: 6, छे: 6, पन्द्रह: 15, सतरह: 17, अट्ठारह: 18, इक्कीस: 21, अठाईस: 28, अठ्ठाईस: 28, चवालीस: 44, चौंवालीस: 44, छयालीस: 46, अठ्ठावन: 58, अठावन: 58, छयासठ: 66, नवे: 90, निन्यानबे: 99 }); const HI_BIG = { सौ: 100, हजार: 1e3, लाख: 1e5, करोड: 1e7, अरब: 1e9 };
const TE = { సున్నా: 0, ఒకటి: 1, ఒక: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, అయిదు: 5, ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9, పది: 10, పదకొండు: 11, పన్నెండు: 12, పదమూడు: 13, పద్నాలుగు: 14, పధ్నాలుగు: 14, పదిహేను: 15, పదహైదు: 15, పదహారు: 16, పదిహేడు: 17, పదహేడు: 17, పద్దెనిమిది: 18, పంతొమ్మిది: 19, పందొమ్మిది: 19, ఇరవై: 20, ముప్పై: 30, ముప్ఫై: 30, నలభై: 40, యాభై: 50, అరవై: 60, డెబ్బై: 70, డబ్బై: 70, ఎనభై: 80, తొంభై: 90 };
const TE_BIG = { వంద: 100, వందల: 100, వందలు: 100, నూట: 100, నూరు: 100, వెయ్యి: 1e3, వెయ్యిన్నూట: 1100, వేయి: 1e3, వేల: 1e3, వేలు: 1e3, లక్ష: 1e5, లక్షల: 1e5, లక్షలు: 1e5, కోటి: 1e7, కోట్ల: 1e7, కోట్లు: 1e7 };
// Small numbers are often ordinary words ("दो" also means "give"), so alone they change only before a unit.
const UNIT = { en: /^(?:percent|per|rupees?|dollars?|a\.?m|p\.?m|o'?clock|minutes?|hours?|seconds?|days?|weeks?|months?|years?|kg|kilos?|kilograms?|grams?|litres?|liters?|km|kilometres?|kilometers?|metres?|meters?|gb|mb|degrees?|slides?|pages?)\b/i, hi: /^(?:बजे|बजकर|रुपये|रुपए|रुपया|प्रतिशत|फीसदी|मिनट|घंटे|घंटा|दिन|दिनों|हफ्ते|महीने|साल|किलो|किलोमीटर|मीटर|लीटर|ग्राम)/, te: /^(?:గంట|రూపాయ|శాతం|నిమిష|రోజు|వారా|నెల|సంవత్సర|కిలో|మీటర్|లీటర్)/ };
const NAMED = /\b(?:number|page|chapter|option|step|version|room|flat|level|grade|class|figure|table|slide|day|week|phase|part|section|item|question|season|episode)\s+$/i;
const show = n => n >= 1e4 && Number.isInteger(n) ? n.toLocaleString('en-IN') : String(+n.toFixed(6));

function convert(text, lang) {
  const L = { en: [EN, EN_BIG], hi: [HI, HI_BIG], te: [TE, TE_BIG] }[lang]; if (!L) return text; const [ONES, BIG] = L, key = w => lang === 'en' ? w.toLowerCase() : flat(w);
  const tok = [...text.matchAll(/[\p{L}\p{M}]+(?:'[\p{L}]+)?|[^\p{L}\p{M}]+/gu)].map(m => m[0]), isW = i => i < tok.length && /^[\p{L}\p{M}]/u.test(tok[i]), glue = i => /^(?:\s+|\s*-\s*)$/.test(tok[i] || '');
  const at = i => { if (!isW(i)) return null; const k = key(tok[i]); return Object.hasOwn(ONES, k) ? { v: ONES[k] } : Object.hasOwn(BIG, k) ? { b: BIG[k] } : null; }; let out = '', i = 0;
  while (i < tok.length) {
    const first = at(i), article = lang === 'en' && /^an?$/i.test(tok[i]) && glue(i + 1) && at(i + 2)?.b; if (!first && !article) { out += tok[i++]; continue; }
    if (lang === 'en' && first?.b && /^(?:hundred|thousand|lakhs?|lac|million|crores?|billion)$/i.test(tok[i]) && /\d\s*$/.test(out)) { out += tok[i++]; continue; } // "5 lakh" stays as written
    // collect the run of number words, with "and" only inside one number ("hundred and seventeen")
    const run = []; let j = article ? i + 2 : i, end = i, point = '';
    for (;;) { const n = at(j); if (!n) break; run.push(n); end = j + 1; if (!glue(j + 1)) break; let k = j + 2; if (lang === 'en' && /^and$/i.test(tok[k] || '') && run.at(-1).b && glue(k + 1) && at(k + 2)?.v !== undefined) k += 2; j = k; }
    if (lang === 'en' && glue(end) && /^point$/i.test(tok[end + 1] || '') && glue(end + 2)) { let k = end + 3, d = ''; while (at(k)?.v !== undefined && at(k).v < 10) { d += at(k).v; end = k + 1; if (!glue(k + 1)) break; k += 2; } point = d; }
    const small = run.every(r => r.v !== undefined && r.v < 10), before = out, next = tok.slice(end).join('').replace(/^\s+/, ''); let s = '';
    if (run.length >= 3 && small && !point) s = run.map(r => r.v).join(''); // phone numbers and codes, digit by digit
    else {
      const parts = []; let total = 0, cur = 0, open = false, last = 0; const close = () => { if (open) parts.push(total + cur); total = cur = 0; open = false; last = 0; };
      for (const r of run) {
        if (r.b) { if (r.b === 100) cur = (cur || 1) * 100; else { total += (cur || 1) * r.b; cur = 0; } open = true; last = r.b; continue; }
        const fits = !open || last >= 100 || (lang !== 'hi' && last >= 20 && last % 10 === 0 && last < 100 && r.v < 10 && r.v > 0); if (!fits) { const y = total + cur; if (lang === 'en' && !total && y >= 13 && y <= 20 && r.v >= 10) { cur = y * 100 + r.v; last = r.v; continue; } close(); } // "twenty twenty six" is a year
        cur += r.v; open = true; last = r.v;
      } close(); const time = lang === 'en' && parts.length === 2 && parts[0] <= 12 && parts[1] >= 10 && parts[1] < 60 && /^[ap]\.?\s?m\b/i.test(next);
      s = time ? parts[0] + ':' + parts[1] : parts.map(show).join(' ') + (point ? '.' + point : '');
      if (run.length === 1 && !point && !article) { const v = run[0].v ?? run[0].b, unit = UNIT[lang].test(next), named = lang === 'en' && NAMED.test(before); if (lang === 'en' ? (v === 1 && !unit && !named) || (run[0].b && /^(?:thousand|million|billion|lakh|crore)$/i.test(tok[i])) || (/\bone\s+(?:or|and|to)\s+$/i.test(before) && !unit) : v < 10 && !unit) { out += tok.slice(i, end).join(''); i = end; continue; } }
      if (article && run.length === 1 && !unitAfter(next)) { out += tok.slice(i, end).join(''); i = end; continue; }
    }
    if (lang === 'en' && glue(end)) { // twenty first -> 21st
      const o = ORD1[(tok[end + 1] || '').toLowerCase()], base = +s; if (o && run.length && base % 10 === 0 && base >= 20 && (base % 100 >= 20 || base % 100 === 0)) { s = String(base + o) + ({ 1: 'st', 2: 'nd', 3: 'rd' }[o] || 'th'); end += 2; }
      else if (/^percent\b/i.test(next)) { s += '%'; end += 2; }
    }
    out += s; i = end;
  }
  if (lang === 'en') out = out.replace(/\b(eleven|twelf|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twentie|thirtie|fortie|fiftie)th\b/gi, m => ORD[m.toLowerCase()] + 'th');
  return out;
}
const unitAfter = n => /^(?:percent|rupees?|dollars?|people|times|days?|years?|km|kilomet|met(?:er|re)s?|videos?|posts?|clients?|leads?)/i.test(n);
module.exports = { convert };
