// Compares what the listener heard with the fixed Quran text. It never writes or changes Quran text.
import { matchWord, phoneticNormalize, normalizeArabicForJudge as norm, lcsRatio } from './asr-core.js';
const LETTER = /[\u0621-\u064A\u0671]/;
// Text -> recited words; pause marks stay attached to the word before them.
export function words(text) {
  const out = [];
  for (const w of text.split(/\s+/)) {
    if (LETTER.test(w)) out.push(w);
    else if (out.length) out[out.length - 1] += '\u00a0' + w;
    else out.push(w); // a leading rub mark joins the next word below
  }
  if (out.length > 1 && !LETTER.test(out[0])) out.splice(0, 2, out[0] + '\u00a0' + out[1]);
  return out;
}
export const SEEK = 'اعوذ بالله من الشيطان الرجيم'.split(' '), BASM = 'بسم الله الرحمن الرحيم'.split(' ');
const LETTERS = new Set(['الم','المص','الر','المر','كهيعص','طه','طسم','طس','يس','ص','حم','عسق','ق','ن']);
const ids = new Map(), sims = new Map(), bare = [];
const id = w => { let n = ids.get(w); if (n === undefined) { ids.set(w, n = bare.length); bare.push(norm(w)); } return n; };
function sim(a, b) { // likeness of two words, 0 to 1
  const k = a * 65536 + b; let v = sims.get(k);
  if (v === undefined) { const x = bare[a], y = bare[b]; sims.set(k, v = x === y ? 1 : Math.max(lcsRatio(x, y), x.length > 2 && phoneticNormalize(x) === phoneticNormalize(y) ? .9 : 0)); }
  return v;
}
/* Follows the reciter through the expected words.
   Leaving out a word costs a little for each word, so one stray sound (a breath, a cough) can never look like a leap down the page.
   A leap forward is believed only once several clear words follow it. `opt` marks words that may be left out freely (isti'adha, basmala).
   Status per word: '' not reached, 'ok', 'maybe', 'miss' (left out), 'bad' (different word). */
export function track(expected, heard, opt = [], final = false, anywhere = false) {
  const n = expected.length, m = heard.length, st = expected.map(() => ''), said = {}, at = {};
  const E = expected.map(id), H = heard.map(id), W = m + 1, D = new Float32Array((n + 1) * W), B = new Uint8Array((n + 1) * W);
  for (let j = 1; j <= m; j++) { D[j] = -.7 * j; B[j] = 2; }
  let best = D[m], end = 0;
  for (let i = 1; i <= n; i++) {
    const del = opt[i - 1] ? 0 : 1.1, o = i * W, p = o - W; D[o] = D[p] - del; B[o] = 1;
    for (let j = 1; j <= m; j++) {
      const v = sim(E[i - 1], H[j - 1]), short = Math.min(bare[E[i - 1]].length, bare[H[j - 1]].length) <= 2;
      const go = D[p + j - 1] + (v === 1 ? (short ? 1 : 2) : short ? -1 : v >= .75 ? 2 * v - .4 : v >= .5 ? -.5 : -1), skip = D[p + j] - del, more = D[o + j - 1] - .7;
      if (go >= skip - 1e-3 && go >= more - 1e-3) { D[o + j] = go; B[o + j] = 0; } else if (more >= skip) { D[o + j] = more; B[o + j] = 2; } else { D[o + j] = skip; B[o + j] = 1; }
    }
    if (D[o + m] > best + 1e-4) { best = D[o + m]; end = i; }
  }
  let pairs = []; for (let i = end, j = m; i > 0 || j > 0;) { const b = B[i * W + j]; if (b === 0) { pairs.push([i - 1, j - 1]); i--; j--; } else if (b === 1) i--; else j--; }
  pairs.reverse();
  const clear = ([i, j]) => bare[E[i]].length > 2 && sim(E[i], H[j]) >= .75;
  for (let k = pairs.length - 1; k >= 0; k--) { // drop a leap that nothing after it supports yet
    let gap = 0; for (let i = (k ? pairs[k - 1][0] : -1) + 1; i < pairs[k][0]; i++) if (!opt[i]) gap++;
    if (gap && pairs.slice(k).filter(clear).length < (final && gap < 3 ? 1 : gap > 3 ? 3 : 2)) pairs = pairs.slice(0, k);
  }
  // While listening, an unclear last word is not shown until what follows settles it.
  if (!final) while (pairs.length && sim(E[pairs.at(-1)[0]], H[pairs.at(-1)[1]]) < .6) pairs.pop();
  const used = new Set(); let reach = -1;
  for (const [i, j] of pairs) { used.add(j); at[i] = j; if (opt[i]) continue; reach = i; const r = matchWord(expected[i], heard[j]).status; st[i] = /correct/.test(r) ? 'ok' : r === 'uncertain' || LETTERS.has(bare[E[i]]) ? 'maybe' : 'bad'; if (st[i] !== 'ok') said[i] = heard[j]; }
  // Beginning partway down a page is a choice, not a mistake; anything after that point counts.
  let from = 0; if (anywhere && pairs.length) { const f = pairs.find(([i]) => !opt[i])?.[0] ?? 0; let gap = 0; for (let i = 0; i < f; i++) if (!opt[i]) gap++; if (gap > 3) from = f; }
  for (let i = from; i < reach; i++) if (!st[i] && !opt[i]) st[i] = 'miss';
  const extra = heard.filter((_, j) => !used.has(j));
  // A word heard as part of its neighbour ("ya ayyuha") was not left out.
  for (let i = 0; i <= reach; i++) if (st[i] === 'miss') {
    const e = bare[E[i]], pool = extra.concat(said[i - 1] || [], said[i + 1] || []);
    if ((e.length < 3 && st[i - 1] !== 'miss' && st[i + 1] !== 'miss') || LETTERS.has(e) || pool.some(x => norm(x).includes(e))) st[i] = 'maybe';
  }
  // Going back over a phrase is normal in revision, so repeats are not extra words.
  const known = expected.concat(SEEK, BASM).map(norm);
  return { st, said, reach, at, solid: pairs.filter(clear).map(x => x[0]), extra: extra.filter(x => norm(x).length > 2 && !known.some(e => lcsRatio(e, norm(x)) >= .75)) };
}
