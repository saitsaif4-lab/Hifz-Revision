import { track, words, SEEK, BASM } from './tracker.js';
import { overlapMerge, normalizeArabicForJudge as plain } from './asr-core.js';
const $ = i => document.getElementById(i), LSK = 'hifz-revision-v1';
const KNOWN = [2,3,12,14,17,18,19,20,23,25,30,31,32,36,39,44, ...Array.from({ length: 67 }, (_, i) => 48 + i)];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const day = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, 0) + '-' + String(d.getDate()).padStart(2, 0);
const ago = (n, d = new Date()) => day(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n));
const gap = d => Math.round((new Date(day() + 'T12:00') - new Date(d + 'T12:00')) / 864e5);
const said = d => { const g = gap(d); return g <= 0 ? 'today' : g === 1 ? 'yesterday' : g + ' days ago'; };
const G = ['', 'Weak', 'Fair', 'Strong'];

/* ---------- Saved progress: on this device, with a backup file to move or keep it ---------- */
let S = { set: { pace: 4, reciter: 'mishary', known: KNOWN, at: 0 }, seg: {}, miss: {}, days: {}, plan: null };
try { const o = JSON.parse(localStorage.getItem(LSK)); if (o && o.set) S = { ...S, ...o }; } catch {}
const note = t => { $('sv').textContent = t; };
const local = () => { try { localStorage.setItem(LSK, JSON.stringify(S)); } catch { note('This browser is not letting the app save. Private browsing can cause this.'); } };
const saveS = local, savePlan = local, saveDays = local, saveSet = () => { S.set.at = Date.now(); local(); };
$('bk').onclick = async () => {
  const f = new File([JSON.stringify({ app: 'hifz-revision', saved: new Date().toISOString(), ...S })], `hifz-backup-${day()}.json`, { type: 'application/json' });
  try { if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) await navigator.share({ files: [f] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9e3); } note('Backup made on ' + new Date().toLocaleDateString('en-GB') + '. Keep the file somewhere safe.'); }
  catch (e) { if (e.name !== 'AbortError') note('The backup could not be made here.'); }
};
$('rs').onclick = () => $('rf').click();
$('rf').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const o = JSON.parse(await f.text()); if (o.app !== 'hifz-revision' || !o.set) throw 0;
    const num = v => Number.isFinite(+v) ? +v : 0, isDay = d => /^\d{4}-\d\d-\d\d$/.test(d);
    if (num(o.set.at) > S.set.at) S.set = { pace: Math.min(20, Math.max(1, num(o.set.pace) || 4)), reciter: o.set.reciter === 'maher' ? 'maher' : 'mishary', known: (o.set.known || []).map(num).filter(s => s >= 1 && s <= 114), at: num(o.set.at) };
    if (!S.set.known.length) S.set.known = KNOWN;
    for (const [k, v] of Object.entries(o.seg || {})) if (/^\d+-\d+$/.test(k) && isDay(v.d) && num(v.at) > (S.seg[k]?.at || 0)) S.seg[k] = { d: v.d, g: Math.min(3, Math.max(1, num(v.g))), acc: num(v.acc), n: num(v.n), at: num(v.at) };
    for (const [k, v] of Object.entries(o.miss || {})) if (/^\d+-\d+$/.test(k) && num(v.at) > (S.miss[k]?.at || 0)) S.miss[k] = { w: Object.fromEntries(Object.entries(v.w || {}).map(([i, n]) => [num(i), num(n)])), at: num(v.at) };
    for (const [d, v] of Object.entries(o.days || {})) if (isDay(d)) S.days[d] = Math.max(S.days[d] || 0, num(v));
    local(); build(); makePlan(true); draw(); note('Backup restored and combined with what was already here.');
  } catch { note('That file is not a Hifz revision backup.'); }
};
const installed = () => navigator.standalone || matchMedia('(display-mode:standalone)').matches;
function connect() {
  navigator.storage?.persist?.().catch(() => {});
  note(installed() ? 'Progress is saved on this device. Make a backup now and then.' : 'Progress is saved in this browser. Add the app to your Home Screen so it is not cleared: tap Share, then Add to Home Screen.');
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !R && view === 'today') location.reload(); }); // a new release has arrived
  navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
}

/* ---------- Pages ---------- */
let Q = [], segs = [], by = {}, view = '', cur = null;
const letters = t => t.replace(/[^\u0621-\u064a\u0671]/g, '').length, PAGE = 540;
function build() {
  segs = []; by = {};
  for (const r of Q) if (S.set.known.includes(r.s)) r.p.forEach((p, i) => {
    const id = r.s + '-' + p; let g = by[id];
    if (!g) segs.push(g = by[id] = { id, s: r.s, p, a: i + 1, b: i + 1, l: 0 });
    g.b = i + 1; g.l += letters(r.t[i]);
  });
  segs.forEach(g => g.w = Math.min(1.25, g.l / PAGE));
}
const sum = a => a.reduce((n, g) => n + g.w, 0), gr = g => S.seg[g.id]?.g || 0, last = g => S.seg[g.id]?.d || '';
const doneToday = g => last(g) === day();
const pages = n => { const r = n < 9.95 ? Math.round(n * 2) / 2 : Math.round(n); return (r < 1 ? 'half a page' : r + (r === 1 ? ' page' : ' pages')).replace('.5', '½'); };
const ayat = g => g.a === g.b ? 'Ayah ' + g.a : 'Ayahs ' + g.a + '–' + g.b;
function makePlan(force) {
  if (!force && S.plan?.day === day() && S.plan.ids.some(i => by[i])) { S.plan.ids = S.plan.ids.filter(i => by[i]); return; }
  // Weak pages come back the next day, fair ones after four days; everything else rotates, oldest first.
  const due = segs.filter(g => last(g) && !doneToday(g) && ((gr(g) === 1 && gap(last(g)) >= 1) || (gr(g) === 2 && gap(last(g)) >= 4)))
    .sort((a, b) => gr(a) - gr(b) || (last(a) < last(b) ? -1 : 1)), again = [];
  for (const g of due) if (sum(again) < Math.max(1, S.set.pace / 3)) again.push(g);
  const ids = segs.filter(doneToday).map(g => g.id); let n = sum(ids.map(i => by[i]));
  for (const g of segs.filter(g => !doneToday(g) && !again.includes(g)).sort((a, b) => last(a) < last(b) ? -1 : last(a) > last(b) ? 1 : 0)) { if (n >= S.set.pace - .5) break; ids.push(g.id); n += g.w; }
  S.plan = { day: day(), at: Date.now(), ids: again.map(g => g.id).concat(ids), again: again.map(g => g.id) }; savePlan();
}

/* ---------- Encouragement (meanings, with references) ---------- */
const WORDS = [
  ['Keep refreshing your Quran. The Prophet ﷺ swore by Allah that it slips away faster than camels from their ropes.', 'Meaning of Sahih al-Bukhari 5033'],
  ['The one who is skilled in the Quran is with the noble, righteous scribes. The one who finds it hard and keeps at it has two rewards.', 'Meaning of Sahih al-Bukhari 4937'],
  ['The deeds Allah loves most are the regular ones, even when they are few.', 'Meaning of Sahih al-Bukhari 6465'],
  ['The companion of the Quran will be told to recite and rise, with a place at the last ayah recited.', 'Meaning of Sunan Abi Dawud 1464'],
  ['Allah has made the Quran easy to remember. Is there anyone who will take it to heart?', 'Meaning of Surah Al-Qamar 54:17'],
  ['Recite of the Quran whatever is easy for you.', 'From the meaning of Surah Al-Muzzammil 73:20'],
];
function cheer(plan, left) {
  const ds = Object.keys(S.days).filter(d => S.days[d] > 0).sort(), l = ds.at(-1);
  if (!l) return 'You carried these surahs once. One page at a time, they will come back.';
  if (!left) return 'Today is complete, alhamdulillah. Try reciting one of these pages in your next prayer.';
  if (l === day()) return 'Good start. ' + left + (left === 1 ? ' portion' : ' portions') + ' to go, and any amount counts.';
  if (gap(l) > 3) return 'Welcome back. No catching up needed, just begin with the first page below.';
  const wk = Array.from({ length: 7 }, (_, i) => S.days[ago(i)] > 0).filter(Boolean).length;
  return wk > 1 ? 'You revised on ' + wk + ' of the last 7 days. Keep it steady.' : 'You came back, and that is how hifz is kept.';
}

/* ---------- Today ---------- */
const row = (g, x = '') => { const r = Q[g.s - 1], d = doneToday(g); return `<div class="li ${d ? 'done' : ''}"><div><h3>${esc(r.n)} <span class="ar" lang="ar">${r.ar}</span></h3><p class="s">Page ${g.p}. ${ayat(g)}. ${d ? 'Done: ' + G[gr(g)].toLowerCase() : x || (last(g) ? 'Last revised ' + said(last(g)) : 'Not yet revised here')}</p></div><a class="btn ${d ? '' : 'go'}" style="text-decoration:none" href="#p-${g.id}">${d ? 'Again' : 'Revise'}</a></div>`; };
function today() {
  const plan = S.plan.ids.map(i => by[i]).filter(Boolean), open = plan.filter(g => !doneToday(g));
  $('hl').textContent = open.length ? pages(sum(open)) + (plan.length > open.length ? ' left today' : ' for today') : 'Today is done';
  $('hl').textContent = $('hl').textContent.replace(/^h/, 'H'); $('hm').textContent = cheer(plan, open.length);
  const inP = new Set(open.map(g => g.id));
  $('map').innerHTML = segs.map(g => `<i class="g${gr(g)} ${inP.has(g.id) ? 'now' : ''}"></i>`).join('');
  $('map').setAttribute('aria-label', `Page map: ${[3, 2, 1, 0].map(k => segs.filter(g => gr(g) === k).length + ' ' + (G[k] || 'not yet revised').toLowerCase()).join(', ')}. Today's pages are outlined.`);
  $('week').innerHTML = Array.from({ length: 7 }, (_, i) => { const n = 6 - i, d = new Date(); d.setDate(d.getDate() - n); const v = S.days[ago(n)] || 0; return `<span><b class="${v ? 'y' : ''}" title="${v ? pages(v) : 'No revision'}">${v ? Math.max(1, Math.round(v)) : ''}</b>${d.toLocaleDateString('en-GB', { weekday: 'short' })}</span>`; }).join('');
  $('plan').innerHTML = open.concat(plan.filter(doneToday)).map(g => row(g, S.plan.again?.includes(g.id) ? 'Back again to strengthen it' : '')).join('');
  const w = WORDS[Math.floor(Date.parse(day()) / 864e5) % WORDS.length]; $('wq').textContent = w[0]; $('wr').textContent = w[1];
  $('pc').textContent = pages(S.set.pace) + '/day'; const T = sum(segs); $('pn').textContent = `You know about ${Math.round(T)} pages. At this pace you go through all of them every ${Math.ceil(T / S.set.pace)} days.`;
}
const pace = d => { S.set.pace = Math.min(20, Math.max(1, S.set.pace + d)); saveSet(); makePlan(true); today(); };
$('pm').onclick = () => pace(-1); $('pp').onclick = () => pace(1);
$('more').onclick = () => { const g = segs.filter(g => !S.plan.ids.includes(g.id)).sort((a, b) => last(a) < last(b) ? -1 : last(a) > last(b) ? 1 : 0)[0]; if (g) { S.plan.ids.push(g.id); S.plan.at = Date.now(); savePlan(); today(); } };

/* ---------- Surahs and slips ---------- */
function surahs() {
  const f = $('find').value.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, ''), op = new Set([...document.querySelectorAll('#sl details[open]')].map(d => d.dataset.s));
  const L = Q.filter(r => S.set.known.includes(r.s)); $('st').textContent = L.length + ' surahs, ' + Math.round(sum(segs)) + ' pages';
  $('sl').innerHTML = L.filter(r => !f || (r.n.toLowerCase().replace(/[^a-z]/g, '') + r.ar + r.s).includes(f)).map(r => {
    const gs = segs.filter(g => g.s === r.s), ds = gs.map(last).filter(Boolean).sort();
    return `<details data-s="${r.s}" ${op.has(String(r.s)) ? 'open' : ''}><summary><div><h3>${r.s}. ${esc(r.n)}</h3><p class="s">${gs.length === 1 ? '1 page' : gs.length + ' pages'}. ${ds.length ? 'Last revised ' + said(ds.at(-1)) : 'Not yet revised here'}</p></div><span class="ar" lang="ar">${r.ar}</span><div class="bar">${gs.map(g => `<i class="g${gr(g)}"></i>`).join('')}</div></summary><div class="pg">${gs.map(g => `<a class="g${gr(g)}" href="#p-${g.id}"><b>Page ${g.p}</b><br>${ayat(g)}<br>${G[gr(g)] || 'Not revised'}</a>`).join('')}</div></details>`; }).join('') || '<p class="s">No surah matches that.</p>';
  if (!$('pick').children.length) $('pick').innerHTML = Q.map(r => `<label><input type="checkbox" id="k${r.s}" value="${r.s}" ${S.set.known.includes(r.s) ? 'checked' : ''}>${r.s}. ${esc(r.n)}</label>`).join('');
}
$('find').oninput = surahs;
$('pick').onchange = e => { const s = +e.target.value, k = new Set(S.set.known); e.target.checked ? k.add(s) : k.delete(s); if (!k.size) { e.target.checked = true; return; } S.set.known = [...k].sort((a, b) => a - b); saveSet(); build(); makePlan(true); surahs(); };
function slips() {
  const L = Object.entries(S.miss).filter(([, v]) => v.w && Object.keys(v.w).length).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
  $('slips').innerHTML = L.map(([k, v]) => { const [s, a] = k.split('-').map(Number), r = Q[s - 1], ws = words(r.t[a - 1]), n = Math.max(...Object.values(v.w));
    return `<div class="li"><div style="grid-column:1/-1"><h3>${esc(r.n)}, ayah ${a}</h3><p class="s">${n > 1 ? 'Slipped ' + n + ' times' : 'Slipped once'}</p><p class="q" lang="ar" style="font-size:26px">${ws.map((w, i) => `<span class="word ${v.w[i] ? 'bad' : ''}">${w}</span>`).join(' ')}</p></div><div class="row"><button data-play="${s}:${a}">Listen</button><a class="btn" style="text-decoration:none" href="#p-${s}-${r.p[a - 1]}">Open page</a><button data-clear="${k}">I know it now</button></div></div>`; }).join('') || '<p>No slips recorded yet. Recite a page and any missed words will be gathered here.</p>';
}
$('slips').onclick = e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.clear) { S.miss[b.dataset.clear] = { w: {}, at: Date.now() }; saveS(b.dataset.clear.split('-')[0]); slips(); }
  else { const [s, a] = b.dataset.play.split(':').map(Number); const was = b.textContent; b.textContent = 'Loading'; play(s, a, a).then(() => b.textContent = was, x => b.textContent = x.message); } };

/* ---------- Reciter audio: one recording per ayah, from everyayah.com with a mirror behind it ---------- */
const HOST = {
  mishary: ['https://everyayah.com/data/Alafasy_64kbps/', 'https://huggingface.co/datasets/maqra-project/mishari-alafasy-64kbps/resolve/main/'],
  maher: ['https://everyayah.com/data/Maher_AlMuaiqly_64kbps/', 'https://huggingface.co/datasets/maqra-project/maher-al-muaiqly-64kbps/resolve/main/'],
};
const SIL = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let P = null, host = 0, slow = 0; const deck = [new Audio(), new Audio()]; let au = deck[0];
const pad = n => String(n).padStart(3, 0), other = () => deck[au === deck[0] ? 1 : 0];
// Ayah 0 stands for the basmala before a surah, which is the first ayah of Al-Fatiha.
function cue(el, p, i) { const k = [p.r, p.s, i, host].join(); if (el.k !== k) { el.k = k; el.crossOrigin = host ? 'anonymous' : null; el.src = HOST[p.r][host] + (i ? pad(p.s) + pad(i) : '001001') + '.mp3'; el.load(); } el.defaultPlaybackRate = el.playbackRate = +$('spd').value; }
const after = p => p.i ? p.i + 1 : p.a;
function sound(p) {
  const el = au; cue(el, p, p.i); clearTimeout(slow);
  if (!host) slow = setTimeout(() => { if (P === p && au === el && el.readyState < 2) mirror(p); }, 7000);
  return el.play().then(() => { clearTimeout(slow); if (P !== p) return; mark(p.i, p.s); if (after(p) <= p.b) cue(other(), p, after(p)); if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: Q[p.s - 1].n + (p.i ? ', ayah ' + p.i : ''), artist: p.r === 'maher' ? 'Maher Al-Muaiqly' : 'Mishary Rashid Alafasy' }); });
}
function mirror(p) { if (host) return fail(Error('The recitation did not load. Check your connection and try again.')); host = 1; sound(p).catch(() => {}); }
for (const el of deck) {
  el.preload = 'auto';
  el.onerror = () => { if (P && el === au && el.k) mirror(P); else if (el.k) el.k = ''; };
  el.onended = () => { const p = P; if (!p || el !== au || !el.k) return; const rep = view === 'page' ? +$('rep').value : 1;
    if (p.i && ++p.n < rep) { el.currentTime = 0; el.play().catch(() => {}); return; }
    p.n = 0; p.i = after(p); if (p.i > p.b) return stop(true); au = other(); sound(p).catch(e => { if (e.name === 'NotAllowedError') fail(Error('Your browser paused the recitation. Press Play to carry on.')); }); };
}
function play(s, a, b, bas) {
  stop(); $('play').textContent = 'Stop'; const p = P = { s, a, b, i: bas ? 0 : a, n: 0, r: S.set.reciter };
  const o = other(); if (!o.ok) { o.ok = 1; o.k = ''; o.src = SIL; o.play().catch(() => {}); } au.ok = 1; // one tap allows both players
  return sound(p).catch(e => { if (e.name === 'NotAllowedError') throw e; });
}
const fail = e => { stop(); $('as').textContent = e.message; };
function mark(i, s) { document.querySelectorAll('#txt .v').forEach(v => v.classList.toggle('on', v.dataset.a === s + ':' + i)); const v = document.querySelector('#txt .on'); if (v && view === 'page') { const r = v.getBoundingClientRect(); if (r.bottom > innerHeight - 170 || r.top < 0) v.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); } }
function stop(end) { P = null; clearTimeout(slow); deck.forEach(a => a.pause()); mark(-1); $('play').textContent = 'Play'; if (end && cur && view === 'page') $('as').textContent = 'Finished. Hide the text and try it yourself.'; }
$('play').onclick = () => { if (P) return stop(); $('as').textContent = 'Loading the recitation'; play(cur.s, cur.a, cur.b, cur.a === 1 && cur.s !== 1).then(() => $('as').textContent = '', fail); };
$('rec').onchange = e => { S.set.reciter = e.target.value; saveSet(); if (P) { stop(); $('play').click(); } };
$('spd').onchange = () => { deck.forEach(a => a.defaultPlaybackRate = a.playbackRate = +$('spd').value); };
$('hide').onclick = () => { const h = $('txt').classList.toggle('hid'); $('hide').textContent = h ? 'Show text' : 'Hide text'; };

/* ---------- Pages on screen ---------- */
// T holds the stretch being revised: one page to begin with, and each further page as the reciter carries on.
let T = [], mode = 'listen', marks = {}, wave = null, done = false, kept = null; // kept: a recitation stopped partway, ready to carry on
const NOTE = { listen: 'Listen and follow along, then hide the text and tap a covered ayah to check yourself.', recite: 'The text is covered and appears as you recite. Keep going at the end of the page and the next one follows by itself. The listener checks missing, extra and changed words. It does not judge tajweed or vowel marks, so keep a teacher for those.', person: 'Hand your screen to someone who can follow the Arabic. They tap any word you miss or change, then press Finish.' };
const name = g => Q[g.s - 1].n, link = (g, t, c = '') => `<a class="btn ${c}" style="text-decoration:none" href="#p-${g.id}">${t}</a>`;
function part(g, k) { // k: its place in T
  const r = Q[g.s - 1], w = [], at = [], begins = g.a === 1 && g.s !== 1 && g.s !== 9;
  for (let a = g.a; a <= g.b; a++) words(r.t[a - 1]).forEach((x, i) => { w.push(x); at.push([a, i]); });
  const lead = (k ? [] : SEEK).concat(begins || (!k && g.s !== 1) ? BASM : []); // may be said first, never required
  return { g, k, w, at, begins, lead, res: null, els: [] };
}
function show(p) { // put a page on screen
  if (p.els.length) return; const r = Q[p.g.s - 1], d = document.createElement('div'); d.className = 'pt'; let h = p.k ? `<p class="turn">${esc(r.n)}, page ${p.g.p}</p>` : '', i = 0;
  if (p.begins) h += `<div style="text-align:center">${Q[0].t[0]}</div>`;
  for (let a = p.g.a; a <= p.g.b; a++) { h += `<span class="v" data-a="${p.g.s}:${a}">`; for (; i < p.at.length && p.at[i][0] === a; i++) h += (p.at[i][1] ? ' ' : '') + `<span class="word" data-k="${p.k}" data-i="${i}">${p.w[i]}</span>`; h += ` <button class="n" data-n="${p.g.s}:${a}" aria-label="Play ayah ${a}">${a}</button></span> `; }
  d.innerHTML = h; $('txt').append(d); p.els = [...d.querySelectorAll('.word')];
}
const paint = (p, st, reach, hints) => p.els.forEach((e, i) => { const h = hints?.has(i); e.className = i <= reach && st[i] ? 'word show ' + (st[i] || '') + (h ? ' hint' : '') : h ? 'word show hint' : 'word'; });
function openPage(id) {
  const g = by[id]; if (!g) { location.hash = 'today'; return; } cur = g; const r = Q[g.s - 1], k = segs.indexOf(g), nx = segs[k + 1], pv = segs[k - 1];
  $('ph').textContent = r.n; $('pa').textContent = r.ar; $('pi').textContent = `Page ${g.p}. ${ayat(g)}. ` + (gr(g) ? G[gr(g)] + ', last revised ' + said(last(g)) : 'Not yet revised here');
  $('pnav').innerHTML = (pv ? link(pv, `Previous: ${esc(name(pv))} ${pv.p}`) : '') + (nx ? link(nx, `Next: ${esc(name(nx))} ${nx.p}`) : ''); $('rec').value = S.set.reciter; setMode(mode); scrollTo(0, 0);
}
function setMode(m) {
  if (R) endMic(true); stop(); mode = m; marks = {}; done = false; kept = null; document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
  for (const x of ['listen', 'recite', 'person']) $('d-' + x).hidden = x !== m;
  $('mn').hidden = false; $('mn').textContent = NOTE[m]; $('res').hidden = true; $('as').textContent = ''; $('txt').className = 'q' + (m === 'recite' ? ' hid' : m === 'person' ? ' tap' : ''); $('hide').textContent = 'Hide text';
  $('txt').innerHTML = ''; T = [part(cur, 0)]; show(T[0]); $('pnav').hidden = false;
  $('fs').textContent = 'No mistakes marked'; $('mic').textContent = 'Start reciting'; $('mic').disabled = false; $('hint').disabled = true; $('ms').textContent = ''; $('alt').hidden = true; $('fin').disabled = false;
}
$('modes').onclick = e => { const m = e.target.dataset.m; if (m) setMode(m); };
$('txt').onclick = e => {
  const n = e.target.closest('[data-n]'); if (n) { if (R) return; const [s, a] = n.dataset.n.split(':').map(Number); $('as').textContent = 'Loading the recitation'; play(s, a, a).then(() => $('as').textContent = '', fail); return; }
  if (mode === 'listen' && !done) { const v = e.target.closest('.v'); if (v && $('txt').classList.contains('hid')) v.querySelectorAll('.word').forEach(w => w.classList.toggle('show')); return; }
  const w = e.target.closest('.word'); if (!w || !$('txt').classList.contains('tap')) return; const i = +w.dataset.i, p = T[+w.dataset.k];
  if (mode === 'person' && !done) { marks[i] = !marks[i]; w.classList.toggle('bad', marks[i]); const k = Object.values(marks).filter(Boolean).length; $('fs').textContent = k ? k + (k === 1 ? ' mistake marked' : ' mistakes marked') : 'No mistakes marked'; }
  else if (done && p.res) { const d = p.res; if (!d.st[i]) { w.classList.add('show'); return; } d.hints?.delete(i); d.st[i] = /bad|miss/.test(d.st[i]) || w.classList.contains('hint') ? 'ok' : 'bad'; w.className = 'word show ' + d.st[i]; save(p); results(); }
};
$('fin').onclick = () => { T[0].res = { st: T[0].w.map((_, i) => marks[i] ? 'bad' : 'ok'), extra: [], person: 1 }; save(T[0]); results(true); $('fin').disabled = true; };
$('heard').onclick = () => { stop(); T[0].res = { st: T[0].w.map(() => 'ok'), extra: [], self: 1 }; save(T[0]); results(true); };

/* ---------- Result ---------- */
const SAY = { 3: ['MashaAllah, that page is strong.', 'It moves to the back of the rotation.'], 2: ['Good, it is nearly there.', 'Listen to the marked words once, then it returns in a few days.'], 1: ['This one needs you a little longer.', 'The effort carries its own reward. It comes back tomorrow.'] };
function save(p, set) { // grade one page and keep it
  const d = p.res, id = p.g.id, s = p.g.s; d.wrong = d.st.map((x, i) => /bad|miss/.test(x) || d.hints?.has(i) ? i : -1).filter(i => i >= 0); d.n = d.st.filter(Boolean).length;
  const acc = d.n ? 1 - d.wrong.length / d.n : 0; if (set) { d.own = 1; d.g = set; } else if (!d.own) d.g = d.self ? 2 : acc >= .98 ? 3 : acc >= .9 ? 2 : 1;
  d.full = (d.st.length - d.n) / d.st.length < .1;
  if (d.full) {
    const fresh = S.seg[id]?.d !== day(); S.seg[id] = { d: day(), g: d.g, acc: Math.round(acc * 100), n: (p.times ??= (S.seg[id]?.n || 0) + 1), at: Date.now() };
    if (fresh) { S.days[day()] = Math.round(((S.days[day()] || 0) + p.g.w) * 100) / 100; saveDays(); }
    if (!S.plan.ids.includes(id)) { S.plan.ids.push(id); savePlan(); }
  }
  if (!d.self) { // Words said correctly this time leave the slips list; new slips join it.
    p.base ??= Object.fromEntries(p.at.map(([a]) => [a, { ...(S.miss[s + '-' + a]?.w || {}) }]));
    const up = {}; p.at.forEach(([a, i], j) => { if (!d.st[j]) return; const b = up[a] ??= { ...p.base[a] }; if (d.wrong.includes(j)) b[i] = (p.base[a][i] || 0) + 1; else if (d.st[j] === 'ok') delete b[i]; });
    for (const a in up) if (Object.keys(up[a]).length || S.miss[s + '-' + a]) S.miss[s + '-' + a] = { w: up[a], at: Date.now() };
  }
  saveS(s);
}
const grades = p => `<div class="row" style="gap:6px">${[1, 2, 3].map(k => `<button data-g="${k}" data-k="${p.k}" aria-pressed="${k === p.res.g}" ${k === p.res.g ? 'class="go"' : ''}>${G[k]}</button>`).join('')}</div>`;
// Breaths and coughs can come back as nonsense, so only real Quran words are listed as extra.
let lex = null; const quranic = w => (lex ||= new Set(Q.flatMap(r => r.t.flatMap(t => words(t).map(plain))))).has(plain(w));
const tally = d => `${d.n - d.wrong.length} of ${d.n} words correct${d.wrong.length ? `, ${d.wrong.length} to fix` : ''}.`;
function results(first) {
  done = true; $('txt').classList.add('tap'); if (mode !== 'recite') $('txt').classList.remove('hid'); const P = T.filter(p => p.res);
  P.forEach(p => { if (p.res.full) p.els.forEach(e => e.classList.add('show')); }); // what you have not reached stays covered
  const z = P.at(-1), one = P.length === 1, d = z.res, full = P.filter(p => p.res.full), hints = P.some(p => p.res.hints?.size), extra = P.flatMap(p => p.res.extra).filter(quranic);
  const nx = S.plan.ids.map(i => by[i]).find(x => x && !doneToday(x)) || null;
  const head = one ? (d.full ? SAY[d.g][0] : `You have recited ${Math.round(100 * d.n / d.st.length)}% of this page`) : full.length > 1 && full.every(p => p.res.g === 3) ? 'MashaAllah, strong all the way through.' : 'MashaAllah, you carried straight on.';
  const body = one ? `<p>${d.self ? 'Marked as revised.' : tally(d)}${hints ? ' Hints count as words to fix.' : ''} ${d.full ? SAY[d.g][1] : 'The rest stays covered. Carry on when you are ready, and it counts once you reach the end.'}</p>` : `<p>${hints ? 'Hints count as words to fix. ' : ''}Weak pages come back tomorrow.</p>` + P.map(p => `<div class="li"><div><h3>${esc(name(p.g))}, page ${p.g.p}</h3><p class="s">${p.res.full ? tally(p.res) : `${Math.round(100 * p.res.n / p.res.st.length)}% so far. ${tally(p.res)}`}</p></div>${p.res.full ? grades(p) : ''}</div>`).join('');
  $('res').hidden = false; $('mn').hidden = true;
  $('res').innerHTML = `<h2>${head}</h2>${body}${extra.length ? `<p class="s" style="margin-top:6px">Extra words heard: <span class="ar" lang="ar" dir="rtl">${esc(extra.slice(0, 8).join(' '))}</span></p>` : ''}${d.self ? '' : `<p class="s" style="margin-top:6px">Tap any word to correct the marking${mode === 'recite' ? ' if the listener misheard you. Dotted words were unclear and are not counted' : ''}. Tap an ayah number to hear the reciter.</p>`}
  ${one && d.full ? `<div class="row" style="margin-top:12px"><span class="s">How did it feel?</span>${grades(z)}</div>` : ''}
  <div class="row" style="margin-top:12px">${kept ? '<button class="go" data-x="on">Carry on reciting</button>' : ''}<button data-x="again">${kept ? 'Start again' : 'Recite again'}</button>${wave ? '<button data-x="me">Hear my recitation</button>' : ''}${kept ? '' : nx && nx !== cur ? link(nx, `Next: ${esc(name(nx))}, page ${nx.p}`, 'go') : !nx ? '<a class="btn go" style="text-decoration:none" href="#today">Today is complete</a>' : ''}</div>`;
  $('mic').textContent = kept ? 'Carry on' : 'Recite again'; $('mic').disabled = false; if (first) $('res').scrollIntoView({ block: one ? 'center' : 'start' });
}
$('res').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.g) { save(T[+b.dataset.k], +b.dataset.g); results(); } else if (b.dataset.x === 'on') $('mic').onclick(); else if (b.dataset.x === 'again') { setMode(mode === 'listen' ? 'recite' : mode); scrollTo(0, 0); } else if (wave) { stop(); au.k = ''; au.src = wave; au.playbackRate = 1; au.play(); } };

/* ---------- Listening to the reader ---------- */
let L = null, R = null;
function listener() {
  if (L) return L; const w = new Worker('listener.js', { type: 'module' }); L = { w, ready: 0, cb: new Map(), id: 0 };
  w.onmessage = ({ data: m }) => {
    if (m.p != null && !L.ready) L.p = m.p; if (m.ready) L.ready = 1;
    if (m.fail) { const f = m.fail; L = null; w.terminate(); if (R) { endMic(true); } $('mic').disabled = false; noListener(f); return; }
    if (m.id != null) { L.cb.get(m.id)?.(m.text); L.cb.delete(m.id); } status();
  };
  w.onerror = e => { L = null; if (R) endMic(true); $('mic').disabled = false; noListener(e.message || 'no worker'); };
  return L;
}
// Backup when the on-device listener cannot run: the browser's own Arabic speech recognition.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
function noListener(why) {
  $('mic').textContent = 'Start reciting'; $('alt').hidden = !Speech;
  $('ms').textContent = 'The on-device listener could not start here (' + String(why).slice(0, 60) + '). ' + (Speech ? 'You can use your browser\'s listener instead. It is less exact, and sends the sound to Apple or Google to be recognised.' : 'Use To a person instead.');
}
$('alt').onclick = () => {
  if (R) return; setMode('recite'); $('alt').hidden = true; if (wave) { URL.revokeObjectURL(wave); wave = null; }
  const sp = new Speech(); sp.lang = 'ar-SA'; sp.continuous = true; sp.interimResults = true; let end;
  const r = R = { sp, base: [], full: [], off: 0, heard: [], on: 0, reach: -1, hints: new Set(), wait: 0, all: null, chain: new Promise(ok => end = ok) };
  sp.onresult = e => { r.full = r.base.concat([...e.results].map(x => x[0].transcript).join(' ').split(/\s+/).filter(Boolean)); r.heard = r.full.slice(r.off); if (R === r) live(r); };
  sp.onerror = e => { if (/not-allowed|service|language|audio-capture/.test(e.error) && R === r) { r.dead = 1; endMic(true); $('mic').textContent = 'Start reciting'; $('alt').hidden = false; $('ms').textContent = 'Your browser\'s listener is not available here (' + e.error + '). Use To a person instead.'; } };
  sp.onend = () => { if (r.stopping || R !== r) return end(); r.base = r.full; try { sp.start(); } catch { end(); } };
  sp.start(); $('mic').textContent = 'Stop and check'; $('mic').classList.add('rec'); $('hint').disabled = false; $('ms').textContent = 'Listening with your browser'; awake(r);
};
const status = () => { if (!R || !L) return; $('ms').textContent = (!L.ready ? (L.p < 1 ? `Getting the listener ready, ${Math.round((L.p || 0) * 100)}% (once per device). ` : 'Starting the listener. ') : '') + (R.on ? `${name(T[R.on].g)}, page ${T[R.on].g.p}. ` : '') + (R.stopping ? 'Checking the last words' : 'Listening. Keep reciting, and pause for breath as you like'); };
// Keep the screen on during a long recitation.
const awake = r => navigator.wakeLock?.request('screen').then(l => { if (R === r) r.lock = l; else l.release(); }).catch(() => {});
$('mic').onclick = async () => {
  if (R) return endMic(); const was = kept;
  if (was) { done = false; $('res').hidden = true; $('txt').classList.remove('tap'); T[was.on].res = null; } else setMode('recite'); $('mic').disabled = true; $('ms').textContent = 'Opening the microphone';
  const Ctx = window.AudioContext || window.webkitAudioContext; let ctx;
  try { ctx = new Ctx(); ctx.resume(); if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotAllowedError' };
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
    if (view !== 'page' || mode !== 'recite') { st.getTracks().forEach(t => t.stop()); ctx.close(); return; }
    const src = ctx.createMediaStreamSource(st), pr = ctx.createScriptProcessor(4096, 1, 1);
    R = { ctx, st, src, pr, all: [], buf: [], n: 0, peak: .02, quiet: 0, voice: 0, heard: [], on: 0, wait: 0, reach: -1, hints: new Set(), k: ctx.sampleRate / 16000, sec: 0, lap: 0, chain: Promise.resolve(), ...was }; kept = null; $('pnav').hidden = true;
    if (wave) { URL.revokeObjectURL(wave); wave = null; }
    pr.onaudioprocess = e => feed(e.inputBuffer.getChannelData(0)); src.connect(pr); pr.connect(ctx.destination); listener();
    $('mic').disabled = false; $('mic').textContent = 'Stop and check'; $('mic').classList.add('rec'); $('hint').disabled = false; status(); awake(R);
  } catch (e) { ctx?.close?.(); $('mic').disabled = false; if (was) results(); $('ms').textContent = e.name === 'NotFoundError' ? 'No microphone was found on this device.' : 'The microphone is blocked. Allow it for this site in your browser settings, then try again.'; }
};
function feed(x) {
  const r = R; if (!r || r.stopping) return; const m = Math.floor(x.length / r.k), y = new Float32Array(m); let e = 0;
  for (let i = 0; i < m; i++) { const a = Math.floor(i * r.k), b = Math.max(a + 1, Math.floor((i + 1) * r.k)); let s = 0; for (let j = a; j < b && j < x.length; j++) s += x[j]; y[i] = s / (b - a); e += y[i] * y[i]; }
  const rms = Math.sqrt(e / m); r.peak = Math.max(rms, r.peak * .995); $('lvl').firstChild.style.width = Math.min(100, rms * 600) + '%';
  r.buf.push(y); if ((r.sec += m / 16000) < 1800) r.all.push(Int16Array.from(y, v => Math.max(-1, Math.min(1, v)) * 32767)); r.n += m;
  const loud = rms > Math.max(.003, r.peak * .1), dt = m / 16000; if (loud) { r.quiet = 0; r.voice += dt; } else r.quiet += dt;
  const t = r.n / 16000; if (r.voice < .3) { if (t > 2) { r.buf = r.buf.slice(-3); r.n = r.buf.reduce((a, b) => a + b.length, 0); } return; }
  if (r.quiet >= .5 && t > 2.5) send(); else if (t >= 18) send(true);
}
function send(cut) {
  const r = R; if (!r.n || r.voice < .3) { r.buf = []; r.n = 0; return; }
  const a = new Float32Array(r.n); let k = 0; for (const b of r.buf) { a.set(b, k); k += b.length; }
  const over = r.lap; r.lap = cut ? 1 : 0; const tail = cut ? a.slice(-40000) : null; r.buf = tail ? [tail] : []; r.n = tail ? tail.length : 0; r.voice = tail ? 1 : 0; r.quiet = 0; r.wait++; status();
  const l = listener(), id = ++l.id, pr = new Promise(ok => l.cb.set(id, ok)); l.w.postMessage({ id, a }, [a.buffer]);
  r.chain = r.chain.then(() => pr).then(t => { r.wait--; const h = (t || '').split(' ').filter(Boolean); r.heard = over ? overlapMerge(r.heard, h) : r.heard.concat(h); if (R === r) { live(r); status(); } });
}
// Match everything heard since the current page began against that page and the one after it.
function follow(r, final) {
  for (;;) {
    const A = T[r.on], g = segs[segs.indexOf(A.g) + 1], N = T[r.on + 1] || (g ? (T[r.on + 1] = part(g, r.on + 1)) : null);
    const exp = A.lead.concat(A.w, N ? N.lead.concat(N.w) : []), o = A.lead.length, end = o + A.w.length, begin = end + (N ? N.lead.length : 0);
    const opt = exp.map((_, i) => i < o || (i >= end && i < begin)), c = track(exp, r.heard, opt, final, !r.on), over = c.solid.filter(i => i >= begin);
    const st = c.st.slice(o, end), reach = Math.min(c.reach - o, A.w.length - 1); if (reach >= A.w.length * .6 && N) show(N);
    const hints = (p, off) => new Set([...r.hints].filter(h => h[0] === p.k).map(h => h[1]));
    if (over.length < 3) { r.reach = reach; r.c = { st, extra: c.extra }; paint(A, st, reach, hints(A)); if (N && N.els.length) paint(N, c.st.slice(begin), c.reach - begin, hints(N)); r.past = Math.max(-1, c.reach - begin); return; }
    // Three clear words of the next page: this page is finished, carry straight on.
    A.res = { st, extra: c.extra, hints: hints(A) }; paint(A, st, A.w.length - 1, A.res.hints); save(A);
    const cut = Math.min(...Object.entries(c.at).filter(([i]) => +i >= end).map(x => x[1])); r.heard = r.heard.slice(cut); r.off += cut; r.on++; show(T[r.on]);
  }
}
function live(r) {
  follow(r); const A = T[r.on], w = A.els[r.reach + 1] || T[r.on + 1]?.els[r.past + 1], b = w?.getBoundingClientRect(); $('pnav').hidden = true;
  if (b && (b.bottom > innerHeight - 190 || b.top < 60)) scrollBy({ top: b.top - innerHeight * .35, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
$('hint').onclick = () => { const r = R; if (!r) return; const A = T[r.on], has = (k, i) => [...r.hints].some(h => h[0] === k && h[1] === i); let p = A, i = r.reach + 1; while (p && (i >= p.w.length || has(p.k, i))) if (i >= p.w.length) { p = T[p.k + 1]; i = 0; if (p) show(p); } else i++; if (p) { r.hints.add([p.k, i]); p.els[i].classList.add('show', 'hint'); } };
async function endMic(drop) {
  const r = R; if (!r || r.stopping) { if (drop) { R = null; } return; } r.lock?.release().catch(() => {}); if (r.sp) { r.stopping = 1; if (!r.dead) r.sp.stop(); setTimeout(() => r.sp.onend(), 3000); } else { if (!drop) send(); r.stopping = 1; r.st.getTracks().forEach(t => t.stop()); r.pr.disconnect(); r.src.disconnect(); r.ctx.close().catch(() => {}); } $('lvl').firstChild.style.width = 0; $('mic').classList.remove('rec'); $('hint').disabled = true;
  if (drop) { R = null; return; } $('mic').disabled = true; status(); await r.chain; if (R !== r) return;
  follow(r, true); R = null; $('ms').textContent = ''; const A = T[r.on];
  if (r.reach < 0 && !r.on) { $('mic').disabled = false; $('mic').textContent = 'Start reciting'; $('ms').textContent = r.heard.length ? 'That did not sound like this page. Check that you are on the right one, then try again.' : 'No recitation was heard. Move closer to the microphone and try again.'; return; }
  if (r.reach >= 0) { A.res = { st: r.c.st, extra: r.c.extra, hints: new Set([...r.hints].filter(h => h[0] === A.k && r.c.st[h[1]]).map(h => h[1])) }; save(A); }
  const z = T.filter(p => p.res).at(-1); T.slice(z.k + 1).forEach(p => p.els[0]?.closest('.pt').remove()); T.length = z.k + 1;
  $('pnav').hidden = T.length > 1; wave = r.all ? wav(r.all) : null;
  kept = r.all && z === A && (A.res.st.lastIndexOf('ok') < A.w.length - 1 && !A.res.st.at(-1)) ? { heard: r.heard, off: r.off, on: r.on, hints: r.hints, all: r.all, sec: r.sec } : null; results(true);
}
function wav(p, sr = 16000) { const n = p.reduce((a, b) => a + b.length, 0), h = new DataView(new ArrayBuffer(44)), t = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt())); t(0, 'RIFF'); h.setUint32(4, 36 + n * 2, true); t(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, sr, true); h.setUint32(28, sr * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); t(36, 'data'); h.setUint32(40, n * 2, true); return URL.createObjectURL(new Blob([h, ...p], { type: 'audio/wav' })); }

/* ---------- Views ---------- */
function draw() {
  const h = location.hash.slice(1), pg = /^p-(\d+-\d+)$/.exec(h), v = pg ? 'page' : ['surahs', 'slips'].includes(h) ? h : 'today';
  if (R) endMic(true); stop(); done = false; if (wave) { URL.revokeObjectURL(wave); wave = null; } view = v;
  for (const x of ['today', 'surahs', 'slips', 'page']) $('v-' + x).hidden = x !== v;
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (S.plan.day !== day()) makePlan();
  if (pg) openPage(pg[1]); else { ({ today, surahs, slips })[v](); scrollTo(0, 0); }
}
addEventListener('hashchange', draw);
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'today' && S.plan?.day !== day()) draw(); });
try { Q = await (await fetch('quran.json')).json(); build(); makePlan(); draw(); connect(); }
catch (e) { $('hl').textContent = 'The Quran text did not load'; $('hm').textContent = 'Check your connection and open the page again.'; }
