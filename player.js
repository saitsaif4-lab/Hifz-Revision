// Plays ayahs as one continuous recitation. The recordings come as one MP3 per ayah; their frames are joined
// into a single track with a short breath between ayahs, so there is no stop while the next file loads.
const HOSTS = {
  mishary: ['https://everyayah.com/data/Alafasy_64kbps/', 'https://huggingface.co/datasets/maqra-project/mishari-alafasy-64kbps/resolve/main/'],
  maher: ['https://everyayah.com/data/Maher_AlMuaiqly_64kbps/', 'https://huggingface.co/datasets/maqra-project/maher-al-muaiqly-64kbps/resolve/main/'],
};
const BREATH = .4, pad = n => String(n).padStart(3, 0), files = new Map(); let host = 0;
const SIL = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
async function fetchFile(r, name) {
  for (let h = host; h < 2; h++) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
    try { const f = await fetch(HOSTS[r][h] + name, { signal: c.signal }); if (!f.ok) throw 0; const b = new Uint8Array(await f.arrayBuffer()); if (b.length < 500) throw 0; return b; }
    catch { if (!h) host = 1; } finally { clearTimeout(t); }
  }
  throw Error('The recitation did not load. Check your connection and try again.');
}
const RATE = [[11025, 12000, 8000], [], [22050, 24000, 16000], [44100, 48000, 32000]], K1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], K2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
// Reads the frame list of an MP3 (layer 3) and drops tags and the information frame.
export function parse(b) {
  let i = 0; if (b[0] === 73 && b[1] === 68 && b[2] === 51) i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127));
  let from = -1, end = 0, n = 0, key = '', head = null, sr = 0, spf = 0;
  while (i + 4 < b.length) {
    if (b[i] !== 255 || (b[i + 1] & 0xE6) !== 0xE2) { i++; if (n) break; continue; }
    const v = b[i + 1] >> 3 & 3, k = (v === 3 ? K1 : K2)[b[i + 2] >> 4], s = RATE[v][b[i + 2] >> 2 & 3]; if (!k || !s) { i++; continue; }
    const len = Math.floor((v === 3 ? 144000 : 72000) * k / s) + (b[i + 2] >> 1 & 1); if (i + len > b.length + 1) break;
    if (!n && from < 0) { const t = String.fromCharCode(...b.subarray(i, i + 60)); if (/Xing|Info|VBRI/.test(t)) { i += len; from = -2; continue; } }
    if (!n) { from = i; head = b.slice(i, i + 4); sr = s; spf = v === 3 ? 1152 : 576; key = [v, k, s, b[i + 3] >> 6].join(); }
    n++; i += len; end = i;
  }
  if (!n) throw Error('This recitation could not be read.');
  return { data: b.subarray(from, Math.min(end, b.length)), n, dur: n * spf / sr, key, head, sr, spf };
}
export function silence(f, sec) { // silent frames in the same format
  const h = f.head.slice(); h[1] |= 1; h[2] &= 0xFD; const [v, k, s] = f.key.split(',').map(Number), len = Math.floor((v === 3 ? 144000 : 72000) * k / s), n = Math.max(1, Math.round(sec * f.sr / f.spf)), o = new Uint8Array(len * n);
  for (let i = 0; i < n; i++) o.set(h, i * len); return { data: o, dur: n * f.spf / f.sr };
}
function load(r, x) {
  const name = (x.a ? pad(x.s) + pad(x.a) : '001001') + '.mp3', k = r + name; let p = files.get(k); // ayah 0 is the basmala
  if (!p) { p = fetchFile(r, name).then(parse); files.set(k, p); p.catch(() => files.delete(k)); if (files.size > 90) files.delete(files.keys().next().value); }
  return p;
}
export const player = { on: null, onayah() {}, onend() {}, onfail() {}, onstate() {} };
const deck = [new Audio(), new Audio()]; let au = deck[0], P = null, tick = 0, rate = 1;
const other = () => deck[au === deck[0] ? 1 : 0];
deck.forEach(e => { e.preload = 'auto'; e.onended = () => { if (P && e === au && P.now) flip(P); }; e.onerror = () => { if (P && e === au && P.now) stopFor(P, Error('This recitation could not be played.')); }; });
async function track(p, secs) { // the next stretch, as one track
  if (p.i >= p.seq.length) return null; for (const x of p.seq.slice(p.i, p.i + 10)) load(p.r, x).catch(() => {});
  const bits = [], items = []; let t = 0, key = '';
  while (p.i < p.seq.length && t < secs) {
    const x = p.seq[p.i], f = await load(p.r, x); if (P !== p) return null; if (key && f.key !== key) break; key = f.key;
    for (const y of p.seq.slice(p.i + 1, p.i + 9)) load(p.r, y).catch(() => {});
    const q = silence(f, BREATH), t0 = t; bits.push(f.data, q.data); t += f.dur + q.dur; items.push({ ...x, t0, t1: t }); p.i++;
  }
  return { url: URL.createObjectURL(new Blob(bits, { type: 'audio/mpeg' })), items, dur: t };
}
function cue(el, t) { el.src = t.url; el.defaultPlaybackRate = el.playbackRate = rate; el.load(); }
function ready(p) { p.next = track(p, 75).then(t => { if (P === p && t) cue(other(), t); return t; }); p.next.catch(() => {}); }
async function flip(p) {
  if (p.turning) return; p.turning = 1; const old = p.now;
  try {
    const t = await p.next; if (P !== p) return; if (!t) { stop(); player.onend(); return; }
    au = other(); p.now = t; await au.play(); setTimeout(() => URL.revokeObjectURL(old.url), 1000); p.turning = 0; ready(p);
  } catch (e) { if (P === p) stopFor(p, e); }
}
function stopFor(p, e) { if (P !== p) return; stop(); player.onfail(e.name === 'NotAllowedError' ? Error('Your browser paused the recitation. Press Play to carry on.') : e); }
function step() {
  const p = P; if (!p || !p.now || p.turning || au.paused) return; const t = au.currentTime, x = p.now.items.find(x => t < x.t1) || p.now.items.at(-1);
  if (x !== p.at) { p.at = x; player.onayah(x.s, x.a); }
  if (t >= p.now.dur - .06) flip(p);
}
export async function play(r, seq) {
  stop(); const p = P = { r, seq, i: 0 }; player.on = p;
  for (const e of deck) if (!e.ok) { e.ok = 1; e.src = SIL; e.play().catch(() => {}); } // one tap allows both players
  player.onstate('loading');
  try { const t = await track(p, 15); if (P !== p) return; cue(au, t); await au.play(); if (P !== p) return; p.now = t; player.onstate('playing'); clearInterval(tick); tick = setInterval(step, 40); ready(p); }
  catch (e) { stopFor(p, e); }
}
export function stop() { const p = P; P = null; player.on = null; clearInterval(tick); deck.forEach(e => e.pause()); if (p) { if (p.now) URL.revokeObjectURL(p.now.url); player.onstate('stopped'); } }
export function pause() { if (P?.now) { au.pause(); P.held = 1; player.onstate('paused'); } }
export function resume() { if (P?.held) { P.held = 0; au.play().then(() => player.onstate('playing'), e => stopFor(P, e)); } }
export const held = () => !!P?.held, where = () => P?.at || null;
export function speed(v) { rate = v; deck.forEach(e => e.defaultPlaybackRate = e.playbackRate = v); }
export function own(url) { stop(); au.src = url; au.defaultPlaybackRate = au.playbackRate = 1; return au.play(); }
