// Compares what the listener heard with the fixed Quran text. It never writes or changes Quran text.
import { judgeAttempt, normalizeArabicForJudge as norm, lcsRatio } from './asr-core.js';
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
const OPEN = ['اعوذ بالله من الشيطان الرجيم', 'بسم الله الرحمن الرحيم'].map(s => s.split(' '));
const near = (a, b) => lcsRatio(norm(a || ''), norm(b)) >= .7;
export function stripOpening(heard, expected) {
  let h = heard.slice();
  for (const o of OPEN) {
    if (o.filter((w, i) => near(expected[i], w)).length >= 3) continue;
    if (o.filter((w, i) => near(h[i], w)).length >= o.length - 1) h = h.slice(o.length);
  }
  return h;
}
const LETTERS = new Set(['الم','المص','الر','المر','كهيعص','طه','طسم','طس','يس','ص','حم','عسق','ق','ن']);
// status per expected word: '' not reached, 'ok', 'maybe', 'miss' (left out), 'bad' (different word)
export function check(expected, heard) {
  const h = stripOpening(heard, expected), st = expected.map(() => ''), said = {};
  if (!h.length) return { st, said, reach: -1, extra: [] };
  const extra = []; let reach = -1;
  for (const w of judgeAttempt(expected, h).words) {
    if (w.expectedIndex == null) { extra.push(w.observed); continue; }
    const i = w.expectedIndex, letters = LETTERS.has(norm(expected[i]).replace(/\s.*/, ''));
    if (w.operation === 'unattempted') continue;
    st[i] = w.judgment === 'correct' ? 'ok' : w.judgment === 'uncertain' || letters ? 'maybe' : w.operation === 'omission' ? 'miss' : 'bad';
    if (w.operation !== 'omission') { reach = i; if (st[i] !== 'ok') said[i] = w.observed; }
  }
  // A word heard as part of its neighbour ("ya ayyuha") is not an omission.
  for (let i = 0; i < st.length; i++) if (st[i] === 'miss') {
    const e = norm(expected[i]), pool = extra.concat(said[i - 1] || [], said[i + 1] || []);
    if (e.length < 3 && (st[i - 1] !== 'miss' && st[i + 1] !== 'miss')) st[i] = 'maybe';
    else if (pool.some(x => norm(x).includes(e))) st[i] = 'maybe';
  }
  // Going back over a phrase is normal in revision, so repeats are not extras.
  const all = expected.concat(OPEN.flat()).map(norm);
  return { st, said, reach, extra: extra.filter(x => norm(x).length > 2 && !all.some(e => lcsRatio(e, norm(x)) >= .75)) };
}
