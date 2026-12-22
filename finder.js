// Finds where in the Quran someone is reciting, from the words heard so far.
import { track, words, SEEK, BASM } from './tracker.js';
import { normalizeArabicForJudge as plain, lcsRatio } from './asr-core.js';
const key = w => { const k = w.replace(/[اويىءه]/g, ''); return k.length > 1 ? k : w; }; // long vowels are spelt differently in the mushaf
const near = (a, b) => a && lcsRatio(plain(a), plain(b)) >= .7;
let W = null, S, A, I, idx;
function build(Q) {
  W = []; S = []; A = []; I = []; idx = new Map();
  for (const r of Q) r.t.forEach((t, a) => words(t).forEach((w, i) => { const x = plain(w), k = key(x); W.push(x); S.push(r.s); A.push(a + 1); I.push(i); let l = idx.get(k); if (!l) idx.set(k, l = []); l.push(W.length - 1); }));
}
export function opening(h) { // how many words of isti'adha and basmala come first
  let n = 0; for (const o of [SEEK, BASM]) if (o.filter((w, i) => near(h[n + i], w)).length >= o.length - 1) n += o.length; return n;
}
/* Returns { s, a, i, skip } or null while it is not yet sure. `skip` is how many heard words came before the place found. */
export function locate(Q, heard, known) {
  if (!W) build(Q); const lead = opening(heard), h = heard.slice(lead, lead + 40).map(plain); if (h.length < 5) return null;
  const votes = new Map(); h.forEach((w, j) => { const l = idx.get(key(w)); if (!l || l.length > 1200) return; const v = 1 / Math.log2(2 + l.length); for (const p of l) { const b = (p - j) >> 3; votes.set(b, (votes.get(b) || 0) + v); } });
  const top = [...votes].map(([b, v]) => [b, v + (votes.get(b + 1) || 0)]).sort((x, y) => y[1] - x[1]).slice(0, 24), seen = new Map();
  for (const [b] of top) {
    const from = Math.max(0, b * 8 - 8), exp = W.slice(from, from + h.length + 34), c = track(exp, h, [], false, true); if (!c.solid.length) continue;
    const first = c.solid[0], g = from + first, wrong = c.st.filter(x => x === 'bad' || x === 'miss').length, score = c.solid.length - .6 * wrong, o = seen.get(g);
    if (!o || score > o.score) seen.set(g, { g, score, solid: c.solid.length, at: c.at[first], end: from + c.reach });
  }
  const L = [...seen.values()].sort((x, y) => y.score - x.score || (known.has(S[y.g]) - known.has(S[x.g])) || x.g - y.g); const z = L[0]; if (!z || z.solid < 4 || z.solid < .6 * h.length) return null;
  const rival = L.find(x => x !== z && Math.abs(x.end - z.end) > 3); // another place with the same words
  if (rival && z.score - rival.score < (h.length < 10 ? 2 : 1.5) && h.length < 16 && !(known.has(S[z.g]) && !known.has(S[rival.g]) && h.length > 7)) return null;
  return { s: S[z.g], a: A[z.g], i: I[z.g], skip: lead + z.at, solid: z.solid };
}
