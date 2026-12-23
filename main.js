import { track, words, SEEK, BASM } from './tracker.js';
import { normalizeArabicForJudge as plain } from './asr-core.js';
import { locate, opening } from './finder.js';
import * as audio from './player.js';
const $ = i => document.getElementById(i), LSK = 'hifz-revision-v1';
const KNOWN = [2,3,12,14,17,18,19,20,23,25,30,31,32,36,39,44, ...Array.from({ length: 67 }, (_, i) => 48 + i)];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const day = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, 0) + '-' + String(d.getDate()).padStart(2, 0);
const ago = (n, d = new Date()) => day(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n));
const gap = d => Math.round((new Date(day() + 'T12:00') - new Date(d + 'T12:00')) / 864e5);
const said = d => { const g = gap(d); return g <= 0 ? 'today' : g === 1 ? 'yesterday' : g + ' days ago'; };
const G = ['', 'Weak', 'Fair', 'Strong'], some = (n, w = 'ayah') => n + ' ' + w + (n === 1 ? '' : 's');

/* ---------- Saved progress: on this device, with a backup file to move or keep it ---------- */
// S.ay[surah][ayah] = [day last revised, grade 1 to 3, time saved in seconds]; S.cnt[day] = ayahs revised that day.
let S = { set: { pace: 4, reciter: 'mishary', known: KNOWN, at: 0 }, ay: {}, cnt: {}, miss: {}, plan: null };
try { const o = JSON.parse(localStorage.getItem(LSK)); if (o && o.set) S = { ...S, ...o }; } catch {}
const note = t => { $('sv').textContent = t; };
const local = () => { try { localStorage.setItem(LSK, JSON.stringify(S)); } catch { note('This browser is not letting the app save. Private browsing can cause this.'); } };
const saveSet = () => { S.set.at = Date.now(); local(); };
const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d), num = v => Number.isFinite(+v) ? +v : 0, grade = g => Math.min(3, Math.max(1, num(g) || 2));
const put = (s, a, d, g, at) => { const o = S.ay[s] ??= {}; if (!o[a] || at >= o[a][2]) o[a] = [d, grade(g), at]; };
// Earlier versions kept whole pages; turn those into the ayahs on them.
function fromPages(o) {
  for (const [k, v] of Object.entries(o.seg || {})) { const [s, p] = k.split('-').map(Number), r = Q[s - 1]; if (r && v && isDay(v.d)) r.p.forEach((x, i) => { if (x === p) put(s, i + 1, v.d, v.g, Math.floor(num(v.at) / 1000)); }); }
  for (const [d, v] of Object.entries(o.days || {})) if (isDay(d) && num(v) > 0 && !S.cnt[d]) { let n = 0; for (const s in S.ay) for (const a in S.ay[s]) if (S.ay[s][a][0] === d) n++; S.cnt[d] = n || Math.max(1, Math.round(num(v) * 12)); }
}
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
    if (num(o.set.at) > S.set.at) S.set = { pace: Math.min(20, Math.max(1, num(o.set.pace) || 4)), reciter: o.set.reciter === 'maher' ? 'maher' : 'mishary', known: (o.set.known || []).map(num).filter(s => s >= 1 && s <= 114), at: num(o.set.at) };
    if (!S.set.known.length) S.set.known = KNOWN;
    for (const [s, x] of Object.entries(o.ay || {})) if (Q[s - 1]) for (const [a, v] of Object.entries(x)) if (Q[s - 1].t[a - 1] && Array.isArray(v) && isDay(v[0])) put(+s, +a, v[0], v[1], num(v[2]));
    for (const [d, v] of Object.entries(o.cnt || {})) if (isDay(d)) S.cnt[d] = Math.max(S.cnt[d] || 0, num(v)); fromPages(o);
    if (o.round && isDay(o.round.from) && num(o.round.n) >= (S.round?.n || 0) && (num(o.round.n) > (S.round?.n || 0) || o.round.from < S.round.from)) S.round = { from: o.round.from, n: Math.max(1, num(o.round.n)) };
    for (const [k, v] of Object.entries(o.miss || {})) if (/^\d+-\d+$/.test(k) && num(v.at) > (S.miss[k]?.at || 0)) S.miss[k] = { w: Object.fromEntries(Object.entries(v.w || {}).map(([i, n]) => [num(i), num(n)])), at: num(v.at) };
    local(); build(); makePlan(true); draw(true); note('Backup restored and combined with what was already here.');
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

/* ---------- Ayahs ---------- */
let Q = [], mine = [], cells = [], view = '', cur = null;
const letters = t => t.replace(/[^\u0621-\u064a\u0671]/g, '').length, PAGE = 540; // letters on a full page
const len = s => Q[s - 1].t.length, name = s => Q[s - 1].n, rec = (s, a) => S.ay[s]?.[a], last = (s, a) => rec(s, a)?.[0] || '', gr = (s, a) => rec(s, a)?.[1] || 0, now = (s, a) => last(s, a) === day();
const span = (a, b) => a === b ? 'Ayah ' + a : 'Ayahs ' + a + '–' + b, go = (s, a, b) => `#a-${s}-${a}-${b}`;
const pageEnd = (s, a) => { const p = Q[s - 1].p; let b = a; while (b < p.length && p[b] === p[a - 1]) b++; return b; };
function build() {
  mine = []; cells = []; const k = S.set.known.slice().sort((a, b) => a - b);
  for (const s of k) { const r = Q[s - 1]; let c = null; r.t.forEach((t, i) => { const x = { s, a: i + 1, w: letters(t) / PAGE }; mine.push(x); if (!c || c.p !== r.p[i]) cells.push(c = { s, p: r.p[i], l: [] }); c.l.push(x); }); }
}
const sum = l => l.reduce((n, x) => n + x.w, 0);
function runs(l) { // neighbouring ayahs, as ranges; a gap of one or two is read through for the flow
  const o = []; for (const x of l.slice().sort((p, q) => p.s - q.s || p.a - q.a)) { const z = o.at(-1); if (z && z.s === x.s && x.a - z.b <= 3) z.b = x.a; else o.push({ s: x.s, a: x.a, b: x.a }); } return o;
}
function makePlan(force) {
  if (!force && S.plan?.day === day() && S.plan.r?.length && S.plan.r.every(g => S.set.known.includes(g.s))) return;
  // Weak ayahs come back the next day, fair ones after four days; everything else rotates, oldest first.
  const age = x => last(x.s, x.a), due = mine.filter(x => { const d = age(x), g = gr(x.s, x.a); return d && d !== day() && ((g === 1 && gap(d) >= 1) || (g === 2 && gap(d) >= 4)); }).sort((x, y) => gr(x.s, x.a) - gr(y.s, y.a) || (age(x) < age(y) ? -1 : age(x) > age(y) ? 1 : 0));
  const again = []; let n = 0; for (const x of due) { if (n >= Math.max(.7, S.set.pace / 3)) break; again.push(x); n += x.w; }
  const set = new Set(again), fresh = mine.filter(x => now(x.s, x.a)); n = sum(fresh);
  for (const x of mine.filter(x => !now(x.s, x.a) && !set.has(x)).sort((x, y) => age(x) < age(y) ? -1 : age(x) > age(y) ? 1 : 0)) { if (n >= S.set.pace - .1) break; fresh.push(x); n += x.w; }
  S.plan = { day: day(), r: runs(again).map(g => ({ ...g, x: 1 })).concat(runs(fresh)) }; local();
}
const left = g => { let n = 0; for (let a = g.a; a <= g.b; a++) if (!now(g.s, a)) n++; return n; };
const firstLeft = g => { for (let a = g.a; a <= g.b; a++) if (!now(g.s, a)) return a; return g.a; };

/* ---------- How far along: all measured by length, so a long ayah counts for more than a short one ---------- */
// A round is one pass through everything he knows. It ends when every ayah has been revised since it began.
const pct = (n, of) => of <= 0 ? 0 : n >= of - 1e-6 ? 100 : n <= 0 ? 0 : Math.min(99, Math.max(1, Math.floor(100 * n / of)));
const inRound = (s, a) => last(s, a) >= S.round.from;
function rounds() {
  if (!S.round) { const d = mine.map(x => last(x.s, x.a)).filter(Boolean).sort()[0]; S.round = { from: d || day(), n: 1 }; }
  if (S.round.done && S.round.done < day()) S.round = { from: day(), n: S.round.n + 1 };
  if (mine.every(x => inRound(x.s, x.a))) S.round.done ||= day(); else delete S.round.done; local();
}
function progress() {
  rounds(); let all = 0, today = 0; Q.forEach(q => q.t.forEach((t, i) => { const w = letters(t) / PAGE; all += w; if (now(q.s, i + 1)) today += w; })); // anything revised counts towards the day, suggested or not
  const T = sum(mine), done = sum(mine.filter(x => inRound(x.s, x.a))), open = S.plan.r.some(left), met = !open || today >= S.set.pace - .1; let need = S.set.pace - .1 - today, n = 0;
  if (!met) for (const g of S.plan.r) for (let a = g.a; a <= g.b && need > 0; a++) if (!now(g.s, a)) { n++; need -= letters(Q[g.s - 1].t[a - 1]) / PAGE; }
  return { met, open, n, day: met ? 100 : pct(today, S.set.pace), round: pct(done, T), togo: Math.ceil((T - done) / S.set.pace), quran: pct(T, all) };
}
const meter = (id, v, t) => { $(id).style.width = v + '%'; $(id).parentElement.setAttribute('aria-valuenow', v); $(id + 't').textContent = v + '%'; $(id + 'n').textContent = t; };

/* ---------- Already revised: one tap, with an undo ---------- */
let undo = null, tt = 0;
function already(s, a, b, g) {
  const t = Math.floor(Date.now() / 1000); if (!g) undo = { s, a, b, was: Array.from({ length: b - a + 1 }, (_, i) => rec(s, a + i)), cnt: S.cnt[day()] || 0 };
  for (let x = a; x <= b; x++) { if (!now(s, x)) S.cnt[day()] = (S.cnt[day()] || 0) + 1; put(s, x, day(), g || Math.max(2, gr(s, x)), t); }
  local(); const all = a === 1 && b === len(s);
  $('tm').textContent = `${name(s)}${all ? '' : ', ' + span(a, b).toLowerCase()} marked as revised${g ? ': ' + G[g].toLowerCase() : ''}.`; $('tg').innerHTML = [1, 2, 3].map(k => `<button data-g="${k}" ${k === g ? 'class="go"' : ''}>${G[k]}</button>`).join('') + '<button data-u="1">Undo</button>';
  $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 12000); refresh();
}
const refresh = () => { if (view === 'today') today(); else if (view === 'surahs') { document.querySelectorAll('#sl .in').forEach(i => i.innerHTML = ''); surahs(); } else if (cur) head(cur.s, cur.a, cur.b); };
$('tg').onclick = e => { const b = e.target.closest('button'), u = undo; if (!b || !u) return; if (b.dataset.g) return already(u.s, u.a, u.b, +b.dataset.g);
  u.was.forEach((v, i) => { if (v) S.ay[u.s][u.a + i] = v; else delete S.ay[u.s][u.a + i]; }); S.cnt[day()] = u.cnt; if (!u.cnt) delete S.cnt[day()]; local(); undo = null; $('toast').hidden = true; refresh(); };

/* ---------- Encouragement (meanings, with references) ---------- */
const WORDS = [
  ['Keep refreshing your Quran. The Prophet ﷺ swore by Allah that it slips away faster than camels from their ropes.', 'Meaning of Sahih al-Bukhari 5033'],
  ['The one who is skilled in the Quran is with the noble, righteous scribes. The one who finds it hard and keeps at it has two rewards.', 'Meaning of Sahih al-Bukhari 4937'],
  ['The deeds Allah loves most are the regular ones, even when they are few.', 'Meaning of Sahih al-Bukhari 6465'],
  ['The companion of the Quran will be told to recite and rise, with a place at the last ayah recited.', 'Meaning of Sunan Abi Dawud 1464'],
  ['Allah has made the Quran easy to remember. Is there anyone who will take it to heart?', 'Meaning of Surah Al-Qamar 54:17'],
  ['Recite of the Quran whatever is easy for you.', 'From the meaning of Surah Al-Muzzammil 73:20'],
];
function cheer(n) {
  const ds = Object.keys(S.cnt).filter(d => S.cnt[d] > 0).sort(), l = ds.at(-1);
  if (!l) return 'You carried these surahs once. One ayah at a time, they will come back.';
  if (!n) return 'Today is complete, alhamdulillah. Try reciting some of these ayahs in your next prayer.';
  if (l === day()) return `${some(S.cnt[l])} revised today. Any amount counts.`;
  if (gap(l) > 3) return 'Welcome back. No catching up needed, just begin with one ayah.';
  const wk = Array.from({ length: 7 }, (_, i) => S.cnt[ago(i)] > 0).filter(Boolean).length;
  return wk > 1 ? 'You revised on ' + wk + ' of the last 7 days. Keep it steady.' : 'You came back, and that is how hifz is kept.';
}

/* ---------- Today ---------- */
function today() {
  const plan = S.plan.r, open = plan.filter(left), z = progress(), n = z.n;
  $('hl').textContent = n ? some(n) + (z.day ? ' left today' : ' for today') : "Today's target is done"; $('hm').textContent = z.met && z.open ? 'Alhamdulillah, that is a full day. Anything more below is extra.' : cheer(n);
  meter('m1', z.day, z.met ? 'Complete' : z.day ? 'Every ayah you revise counts' : 'Ready when you are');
  meter('m2', z.round, S.round.done ? `Round ${S.round.n} complete, MashaAllah. A new one begins tomorrow.` : `Round ${S.round.n}. About ${some(z.togo, 'day')} to go at your pace`);
  meter('m3', z.quran, z.quran === 100 ? 'All 114 surahs, MashaAllah' : `${S.set.known.length} of 114 surahs. Add new ones under Surahs`);
  const inP = new Set(open.flatMap(g => Array.from({ length: g.b - g.a + 1 }, (_, i) => g.s + ':' + (g.a + i)))), tot = [0, 0, 0, 0]; mine.forEach(x => tot[gr(x.s, x.a)]++);
  $('map').innerHTML = cells.map(c => { const d = c.l.filter(x => gr(x.s, x.a)), g = d.length ? Math.round(d.reduce((t, x) => t + gr(x.s, x.a), 0) / d.length) : 0; return `<i class="${c.l.some(x => inP.has(x.s + ':' + x.a) && !now(x.s, x.a)) ? 'now' : ''}">${g ? `<u class="g${g}" style="height:${Math.max(15, Math.round(100 * d.length / c.l.length))}%"></u>` : ''}</i>`; }).join('');
  $('map').setAttribute('aria-label', `Map of your surahs, one box to a page: ${tot[3]} ayahs strong, ${tot[2]} fair, ${tot[1]} weak, ${tot[0]} not yet revised. Today's suggestions are outlined.`);
  $('week').innerHTML = Array.from({ length: 7 }, (_, i) => { const n = 6 - i, d = new Date(); d.setDate(d.getDate() - n); const v = S.cnt[ago(n)] || 0; return `<span><b class="${v ? 'y' : ''}" title="${v ? some(v) : 'No revision'}">${v || ''}</b>${d.toLocaleDateString('en-GB', { weekday: 'short' })}</span>`; }).join('');
  $('plan').innerHTML = open.concat(plan.filter(g => !left(g))).map(g => { const l = left(g), t = g.b - g.a + 1, d = [...Array(t)].map((_, i) => last(g.s, g.a + i)).filter(Boolean).sort()[0]; return `<div class="li ${l ? '' : 'done'}"><div><h3>${esc(name(g.s))} <span class="ar" lang="ar">${Q[g.s - 1].ar}</span></h3><p class="s">${span(g.a, g.b)}. ${!l ? 'Done today' : l < t ? `${t - l} of ${t} done` : g.x ? 'Back again to strengthen it' : d ? 'Last revised ' + said(d) : 'Not yet revised here'}</p></div><div class="row" style="gap:8px">${l ? `<button data-done="${g.s}-${firstLeft(g)}-${g.b}" aria-label="${esc(name(g.s))}, already revised">Already done</button>` : ''}<a class="btn ${l ? 'go' : ''}" href="${go(g.s, l ? firstLeft(g) : g.a, g.b)}">${l ? 'Revise' : 'Again'}</a></div></div>`; }).join('');
  const w = WORDS[Math.floor(Date.parse(day()) / 864e5) % WORDS.length]; $('wq').textContent = w[0]; $('wr').textContent = w[1];
  $('pc').textContent = some(S.set.pace, 'page') + "' worth"; if (S.set.pace === 1) $('pc').textContent = "1 page's worth"; const T = sum(mine); $('pn').textContent = `Each day's ayahs add up to about this much. You know ${mine.length.toLocaleString('en-GB')} ayahs, and at this pace you go through them all every ${Math.ceil(T / S.set.pace)} days.`;
  chooser();
}
$('plan').onclick = e => { const b = e.target.closest('[data-done]'); if (b) already(...b.dataset.done.split('-').map(Number)); };
const pace = d => { S.set.pace = Math.min(20, Math.max(1, S.set.pace + d)); saveSet(); makePlan(true); today(); };
$('pm').onclick = () => pace(-1); $('pp').onclick = () => pace(1);
$('more').onclick = () => { // about half a page more, oldest first
  const inP = (s, a) => S.plan.r.some(g => g.s === s && a >= g.a && a <= g.b), l = []; let n = 0;
  for (const x of mine.filter(x => !inP(x.s, x.a)).sort((x, y) => last(x.s, x.a) < last(y.s, y.a) ? -1 : last(x.s, x.a) > last(y.s, y.a) ? 1 : 0)) { if (n >= .5) break; l.push(x); n += x.w; }
  S.plan.r.push(...runs(l)); local(); today();
};
const opts = (from, to, v) => Array.from({ length: to - from + 1 }, (_, i) => `<option ${from + i === v ? 'selected' : ''}>${from + i}</option>`).join('');
function chooser() { // any surah, any ayahs
  const p = S.set.last || { s: S.set.known[0], a: 1 }, s = Q[p.s - 1] ? p.s : 1, o = l => l.map(r => `<option value="${r.s}" ${r.s === s ? 'selected' : ''}>${r.s}. ${esc(r.n)}</option>`).join(''), k = r => S.set.known.includes(r.s);
  $('cs').innerHTML = `<optgroup label="My surahs">${o(Q.filter(k))}</optgroup>` + (Q.every(k) ? '' : `<optgroup label="Other surahs">${o(Q.filter(r => !k(r)))}</optgroup>`);
  $('ca').innerHTML = opts(1, len(s), Math.min(p.a || 1, len(s))); $('cb').innerHTML = opts(1, len(s), Math.min(p.b || len(s), len(s)));
}
const chosen = () => { const s = +$('cs').value, a = +$('ca').value, b = Math.max(a, +$('cb').value); return { s, a, b }; };
$('cs').onchange = () => { S.set.last = { s: +$('cs').value, a: 1 }; local(); chooser(); };
$('ca').onchange = $('cb').onchange = e => { const c = chosen(); if (e.target.id === 'cb' && +$('cb').value < +$('ca').value) c.a = c.b = +$('cb').value; S.set.last = c; local(); chooser(); };
const begin = m => { const c = chosen(); S.set.last = c; local(); mode = m; location.hash = go(c.s, c.a, c.b); };
$('cr').onclick = () => begin('recite'); $('cl').onclick = () => begin('listen');
$('cd').onclick = () => { const c = chosen(); S.set.last = c; already(c.s, c.a, c.b); };
$('jr').onclick = () => { location.hash = '#free'; draw(); $('mic').onclick(); };

/* ---------- Surahs and slips ---------- */
function surahs() {
  rounds();
  const f = $('find').value.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, ''), op = new Set([...document.querySelectorAll('#sl details[open]')].map(d => d.dataset.s));
  const K = Q.filter(r => S.set.known.includes(r.s)); $('st').textContent = some(K.length, 'surah') + ', ' + pct(sum(mine.filter(x => inRound(x.s, x.a))), sum(mine)) + '% revised this round';
  $('sl').innerHTML = K.filter(r => !f || (r.n.toLowerCase().replace(/[^a-z]/g, '') + r.ar + r.s).includes(f)).map(r => {
    const d = r.t.map((_, i) => last(r.s, i + 1)).filter(Boolean).sort(), l = mine.filter(x => x.s === r.s), v = l.filter(x => inRound(x.s, x.a)), k = pct(sum(v), sum(l));
    return `<details data-s="${r.s}" ${op.has(String(r.s)) ? 'open' : ''}><summary><div><h3>${r.s}. ${esc(r.n)}</h3><p class="s">${d.length ? `${v.length} of ${r.t.length} ayahs this round, last ${said(d.at(-1))}` : some(r.t.length) + ', not yet revised here'}</p></div><div class="row" style="gap:12px;flex-wrap:nowrap"><span class="ar" lang="ar">${r.ar}</span><b class="pc">${k}%</b></div><div class="bar">${cells.filter(c => c.s === r.s).map(c => { const l = c.l.filter(x => gr(x.s, x.a)); return `<i><u class="g${l.length ? Math.round(l.reduce((t, x) => t + gr(x.s, x.a), 0) / l.length) : 0}" style="width:${100 * l.length / c.l.length}%"></u></i>`; }).join('')}</div></summary><div class="in"></div></details>`; }).join('') || '<p class="s">No surah matches that.</p>';
  document.querySelectorAll('#sl details[open]').forEach(fill);
  if (!$('pick').children.length) $('pick').innerHTML = Q.map(r => `<label><input type="checkbox" id="k${r.s}" value="${r.s}" ${S.set.known.includes(r.s) ? 'checked' : ''}>${r.s}. ${esc(r.n)}</label>`).join('');
}
const fill = d => { const s = +d.dataset.s, n = len(s), i = d.querySelector('.in'); if (!i.children.length) i.innerHTML = `<div class="row sp"><p class="s">Tap the ayah you want to start from.</p><button data-whole="${s}">Mark whole surah revised</button></div><div class="ay">${Array.from({ length: n }, (_, k) => `<a class="g${gr(s, k + 1)}" href="${go(s, k + 1, n)}" aria-label="Ayah ${k + 1}${gr(s, k + 1) ? ', ' + G[gr(s, k + 1)].toLowerCase() : ''}">${k + 1}</a>`).join('')}</div>`; };
$('sl').addEventListener('toggle', e => { if (e.target.open) fill(e.target); }, true);
$('sl').onclick = e => { const b = e.target.closest('[data-whole]'); if (b) already(+b.dataset.whole, 1, len(+b.dataset.whole)); };
$('find').oninput = surahs;
$('pick').onchange = e => { const s = +e.target.value, k = new Set(S.set.known); e.target.checked ? k.add(s) : k.delete(s); if (!k.size) { e.target.checked = true; return; } S.set.known = [...k].sort((a, b) => a - b); saveSet(); build(); makePlan(true); surahs(); };
function slips() {
  const X = Object.entries(S.miss).filter(([, v]) => v.w && Object.keys(v.w).length).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
  $('slips').innerHTML = X.map(([k, v]) => { const [s, a] = k.split('-').map(Number), ws = words(Q[s - 1].t[a - 1]), n = Math.max(...Object.values(v.w));
    return `<div class="li"><div style="grid-column:1/-1"><h3>${esc(name(s))}, ayah ${a}</h3><p class="s">${n > 1 ? 'Slipped ' + n + ' times' : 'Slipped once'}</p><p class="q" lang="ar" style="font-size:26px">${ws.map((w, i) => `<span class="word ${v.w[i] ? 'bad' : ''}">${w}</span>`).join(' ')}</p></div><div class="row"><button data-play="${s}:${a}">Listen</button><a class="btn" href="${go(s, a, a)}">Practise</a><button data-clear="${k}">I know it now</button></div></div>`; }).join('') || '<p>No slips recorded yet. Recite some ayahs and any missed words will be gathered here.</p>';
}
$('slips').onclick = e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.clear) { S.miss[b.dataset.clear] = { w: {}, at: Date.now() }; local(); slips(); } else { const [s, a] = b.dataset.play.split(':').map(Number); audio.play(S.set.reciter, [{ s, a }]); } };

/* ---------- Ayahs on screen ---------- */
// T holds the stretches on screen, at most a mushaf page each; more are added as the listening or reciting carries on.
let T = [], mode = 'listen', marks = {}, wave = null, done = false, kept = null, free = false; // kept: a recitation stopped partway, ready to carry on
const NOTE = { listen: 'Follow along, or hide the text and tap a covered ayah to check yourself. Tap an ayah number to play from there.', recite: 'The text is covered and appears as you recite. Stop at any ayah, or keep going and the next ones follow. The listener checks missing, extra and changed words. It does not judge tajweed or vowel marks, so keep a teacher for those.', person: 'Hand your screen to someone who can follow the Arabic. They tap any word you miss or change, then press Finish.', free: 'Start reciting from anywhere in the Quran. After a few words the app finds your place and follows you. Move to another surah and it follows you there too.' };
function part(s, a, b, k, any) { // k: its place in T; any: the reciter may begin partway through
  const w = [], at = [], begins = a === 1 && s !== 1 && s !== 9;
  for (let x = a; x <= b; x++) words(Q[s - 1].t[x - 1]).forEach((y, i) => { w.push(y); at.push([x, i]); });
  return { s, a, b, k, any, w, at, begins, lead: (k ? [] : SEEK).concat(begins || (!k && s !== 1) ? BASM : []), res: null, els: [] };
}
function after(p, k) { // the ayahs that follow: the rest of the choice, then the page, then the next surah
  if (p.b < len(p.s)) { const e = pageEnd(p.s, p.b + 1); return part(p.s, p.b + 1, cur && cur.s === p.s && p.b < cur.b ? Math.min(e, cur.b) : e, k); }
  const s = S.set.known.includes(p.s) ? S.set.known.find(x => x > p.s) : p.s + 1; return s && s <= 114 ? part(s, 1, pageEnd(s, 1), k) : null;
}
function show(p) {
  if (p.els.length) return; const d = document.createElement('div'); d.className = 'pt'; let h = p.k ? `<p class="turn">${esc(name(p.s))}, ${span(p.a, p.b).toLowerCase()}</p>` : '', i = 0;
  if (p.begins) h += `<div class="bas">${Q[0].t[0]}</div>`;
  for (let a = p.a; a <= p.b; a++) { h += `<span class="v" data-a="${p.s}:${a}">`; for (; i < p.at.length && p.at[i][0] === a; i++) h += (p.at[i][1] ? ' ' : '') + `<span class="word" data-k="${p.k}" data-i="${i}">${p.w[i]}</span>`; h += ` <button class="n" data-n="${p.s}:${a}" aria-label="Play from ayah ${a}">${a}</button></span> `; }
  d.innerHTML = h; $('txt').append(d); p.els = [...d.querySelectorAll('.word')]; p.el = d; more();
}
const more = () => { const z = T.filter(p => p.els.length).at(-1), n = z && z.b < len(z.s); $('mo').hidden = !!R || !z || (mode === 'recite' && !done) || !!kept; if (z) $('mo').textContent = n ? 'Show more ayahs' : 'Show the next surah'; };
$('mo').onclick = () => { const z = T.at(-1), n = after(z, T.length); if (n) { T.push(n); show(n); } else $('mo').hidden = true; };
const paint = (p, st, reach, hints) => p.els.forEach((e, i) => { const h = hints?.has(i); e.className = i <= reach && st[i] ? 'word show ' + (st[i] || '') + (h ? ' hint' : '') : h ? 'word show hint' : 'word'; });
function head(s, a, b) {
  $('ph').textContent = name(s); $('pa').textContent = Q[s - 1].ar; $('fa').innerHTML = opts(1, len(s), a); $('fb').innerHTML = opts(1, len(s), b); $('rg').hidden = free; $('dn').textContent = a === b ? `Mark ayah ${a} revised` : `Mark ${a}–${b} revised`;
  const d = Array.from({ length: b - a + 1 }, (_, i) => last(s, a + i)).filter(Boolean).sort(), p = Q[s - 1].p; $('pi').textContent = (p[a - 1] === p[b - 1] ? 'Page ' + p[a - 1] : `Pages ${p[a - 1]}–${p[b - 1]}`) + '. ' + (d.length ? `${d.length === b - a + 1 ? 'Last revised ' : d.length + ' of ' + (b - a + 1) + ' ayahs revised, last '}${said(d.at(-1))}` : 'Not yet revised here');
}
function openAyahs(s, a, b) { free = false; cur = { s, a, b }; $('modes').hidden = false; head(s, a, b); setMode(mode); scrollTo(0, 0); }
function openFree() { free = true; cur = null; $('modes').hidden = true; $('ph').textContent = 'Just recite'; $('pa').textContent = ''; $('pi').textContent = 'From anywhere in the Quran'; $('rg').hidden = true; setMode('recite'); scrollTo(0, 0); }
$('fa').onchange = $('fb').onchange = e => { let a = +$('fa').value, b = +$('fb').value; if (a > b) e.target.id === 'fa' ? b = a : a = b; history.replaceState(null, '', go(cur.s, a, b)); draw(); };
function setMode(m) {
  if (R) endMic(true); audio.stop(); mode = m; marks = {}; done = false; kept = null; document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
  for (const x of ['listen', 'recite', 'person']) $('d-' + x).hidden = x !== m;
  $('mn').hidden = false; $('mn').textContent = NOTE[free ? 'free' : m]; $('res').hidden = true; $('as').textContent = ''; $('txt').className = 'q' + (m === 'recite' ? ' hid' : m === 'person' ? ' tap' : ''); $('hide').textContent = 'Hide text';
  $('txt').innerHTML = ''; T = []; if (cur) { T = [part(cur.s, cur.a, Math.min(cur.b, pageEnd(cur.s, cur.a)), 0, true)]; show(T[0]); } more();
  $('rec').value = S.set.reciter; $('fs').textContent = 'No mistakes marked'; $('mic').textContent = 'Start reciting'; $('mic').disabled = false; $('hint').disabled = true; $('ms').textContent = ''; $('alt').hidden = true; $('fin').disabled = false;
}
$('modes').onclick = e => { const m = e.target.dataset.m; if (m) setMode(m); };
$('txt').onclick = e => {
  const n = e.target.closest('[data-n]'); if (n) { if (R) return; const [s, a] = n.dataset.n.split(':').map(Number); if (mode === 'listen' && !done) listen(s, a); else audio.play(S.set.reciter, [{ s, a }]); return; }
  if (mode === 'listen' && !done) { const v = e.target.closest('.v'); if (v && $('txt').classList.contains('hid')) v.querySelectorAll('.word').forEach(w => w.classList.toggle('show')); return; }
  const w = e.target.closest('.word'); if (!w || !$('txt').classList.contains('tap')) return; const i = +w.dataset.i, p = T[+w.dataset.k];
  if (mode === 'person' && !done) { const k = p.k + ':' + i; marks[k] = !marks[k]; w.classList.toggle('bad', marks[k]); const n = Object.values(marks).filter(Boolean).length; $('fs').textContent = n ? some(n, 'mistake') + ' marked' : 'No mistakes marked'; }
  else if (done && p.res) { const d = p.res; if (!d.st[i]) { w.classList.add('show'); return; } d.hints?.delete(i); d.st[i] = /bad|miss/.test(d.st[i]) || w.classList.contains('hint') ? 'ok' : 'bad'; w.className = 'word show ' + d.st[i]; save(p); results(); }
};

/* ---------- Reciter ---------- */
function listen(s, a) { // straight through to the end of the choice, or of the surah when starting beyond it
  const b = cur.s === s && a <= cur.b ? cur.b : len(s), n = +$('rep').value, l = []; if (a === 1 && s !== 1 && s !== 9) l.push({ s, a: 0 });
  for (let x = a; x <= b; x++) for (let i = 0; i < n; i++) l.push({ s, a: x, n: i }); $('as').textContent = 'Loading the recitation'; audio.speed(+$('spd').value); audio.play(S.set.reciter, l);
}
function mark(s, a) {
  let v = null; document.querySelectorAll('#txt .on').forEach(x => x.classList.remove('on')); if (!s) return;
  while (!(v = document.querySelector(`#txt [data-a="${s}:${a}"]`)) && a && T.length && T.at(-1).s === s && T.at(-1).b < a) { const n = after(T.at(-1), T.length); if (!n) break; T.push(n); show(n); }
  if (!v || view !== 'page') return; v.classList.add('on'); const r = v.getBoundingClientRect(); if (r.bottom > innerHeight - 190 || r.top < 60) scrollBy({ top: r.top - innerHeight * .3, behavior: calm() });
}
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth';
audio.player.onayah = (s, a) => { if (a) mark(s, a); if ('mediaSession' in navigator) { navigator.mediaSession.metadata = new MediaMetadata({ title: name(s) + (a ? ', ayah ' + a : ''), artist: S.set.reciter === 'maher' ? 'Maher Al-Muaiqly' : 'Mishary Rashid Alafasy' }); } };
audio.player.onend = () => { if (view === 'page' && mode === 'listen' && !done) $('as').textContent = 'Finished. Hide the text and try it yourself.'; };
audio.player.onfail = e => { (view === 'page' ? mode === 'listen' ? $('as') : $('ms') : $('sm')).textContent = e.message; };
audio.player.onstate = x => { $('play').textContent = x === 'playing' ? 'Pause' : x === 'loading' ? 'Stop' : 'Play'; if (x === 'playing') { $('as').textContent = ''; $('sm').textContent = ''; } if (x === 'stopped') mark(); };
if ('mediaSession' in navigator) for (const [k, f] of [['play', audio.resume], ['pause', audio.pause]]) try { navigator.mediaSession.setActionHandler(k, f); } catch {}
$('play').onclick = () => { const t = $('play').textContent; if (t === 'Pause') audio.pause(); else if (t === 'Stop') { audio.stop(); $('as').textContent = ''; } else if (audio.held()) audio.resume(); else listen(cur.s, cur.a); };
const replay = () => { const x = audio.where(), on = audio.player.on; if (on && x && x.a) listen(x.s, x.a); else if (on) listen(cur.s, cur.a); };
$('rec').onchange = e => { S.set.reciter = e.target.value; saveSet(); replay(); }; $('rep').onchange = replay;
$('spd').onchange = () => audio.speed(+$('spd').value);
$('hide').onclick = () => { const h = $('txt').classList.toggle('hid'); $('hide').textContent = h ? 'Show text' : 'Hide text'; };
$('dn').onclick = () => { if (cur) already(cur.s, cur.a, cur.b); };
$('fin').onclick = () => { T.forEach(p => { p.res = { st: p.w.map((_, i) => marks[p.k + ':' + i] ? 'bad' : 'ok'), extra: [] }; save(p); }); results(true); $('fin').disabled = true; };

/* ---------- Result ---------- */
const SAY = { 3: ['MashaAllah, that was strong.', 'These go to the back of the rotation.'], 2: ['Good, it is nearly there.', 'Listen to the marked words once. Those ayahs return in a few days.'], 1: ['This part needs you a little longer.', 'The effort carries its own reward. The weak ayahs come back tomorrow.'] };
function save(p) { // grade each ayah that was recited to its end, and keep it
  const d = p.res, t = Math.floor(Date.now() / 1000), by = new Map();
  p.at.forEach(([a], i) => { const x = by.get(a) || by.set(a, { n: 0, said: 0, bad: 0 }).get(a); x.n++; if (d.st[i]) x.said++; if (/bad|miss/.test(d.st[i]) || d.hints?.has(i)) x.bad++; });
  d.ay = []; d.out = []; for (const [a, x] of by) { if (x.said / x.n < .9) continue; if (x.bad / x.n > .6) { d.out.push(a); if (p.old?.has(a)) { const o = p.old.get(a); if (o.v) S.ay[p.s][a] = o.v; else delete S.ay[p.s][a]; if (o.first) S.cnt[day()]--; p.old.delete(a); } continue; } const q = !x.bad ? 3 : (x.bad === 1 && x.n > 3) || x.bad / x.n <= .1 ? 2 : 1; const first = !now(p.s, a); p.old ??= new Map(); if (!p.old.has(a)) p.old.set(a, { v: rec(p.s, a), first }); if (first) S.cnt[day()] = (S.cnt[day()] || 0) + 1; put(p.s, a, day(), q, t); d.ay.push({ a, q, bad: x.bad }); }
  d.fix = d.st.filter((x, i) => /bad|miss/.test(x) || d.hints?.has(i)).length; d.n = d.st.filter(Boolean).length;
  { // Words said correctly this time leave the slips list; new slips join it.
    p.base ??= Object.fromEntries(p.at.map(([a]) => [a, { ...(S.miss[p.s + '-' + a]?.w || {}) }]));
    const up = {}; p.at.forEach(([a, i], j) => { if (!d.st[j]) return; const b = up[a] ??= { ...p.base[a] }; if (/bad|miss/.test(d.st[j]) || d.hints?.has(j)) b[i] = (p.base[a][i] || 0) + 1; else if (d.st[j] === 'ok') delete b[i]; });
    for (const a in up) if (Object.keys(up[a]).length || S.miss[p.s + '-' + a]) S.miss[p.s + '-' + a] = { w: up[a], at: Date.now() };
  }
  local();
}
// Breaths and coughs can come back as nonsense, so only real Quran words are listed as extra.
let lex = null; const quranic = w => (lex ||= new Set(Q.flatMap(r => r.t.flatMap(t => words(t).map(plain))))).has(plain(w));
function results(first) {
  done = true; $('txt').classList.add('tap'); if (mode !== 'recite') $('txt').classList.remove('hid'); const P = T.filter(p => p.res), extra = P.flatMap(p => p.res.extra).filter(quranic), hints = P.some(p => p.res.hints?.size);
  const groups = []; for (const p of P) { let g = groups.at(-1); if (!g || g.s !== p.s || (p.any && p.k)) groups.push(g = { s: p.s, ay: [], out: [], fix: 0, n: 0 }); g.ay.push(...p.res.ay); g.out.push(...p.res.out); g.fix += p.res.fix; g.n += p.res.n; }
  const all = groups.flatMap(g => g.ay), strong = all.filter(x => x.q === 3).length, fix = P.reduce((n, p) => n + p.res.fix, 0), n = P.reduce((t, p) => t + p.res.n, 0), share = n ? fix / n : 0, g = share <= .02 ? 3 : share <= .1 ? 2 : 1;
  const list = l => { const o = []; for (const a of l) { const z = o.at(-1); if (z && z[1] === a - 1) z[1] = a; else o.push([a, a]); } return (l.length > 1 ? 'ayahs ' : 'ayah ') + o.map(([a, b]) => a === b ? a : a + '–' + b).join(', '); }, cap = t => groups.length > 1 || free ? t : t[0].toUpperCase() + t.slice(1);
  const line = x => { const bad = x.ay.filter(y => y.bad).concat(x.out.map(a => ({ a }))).sort((p, q) => p.a - q.a); return `<p>${groups.length > 1 || free ? `<b>${esc(name(x.s))}:</b> ` : ''}${cap(x.ay.length ? `${list(x.ay.map(y => y.a))} revised` : 'not a whole ayah yet')}${x.out.length ? `, ${list(x.out)} left out` : ''}${x.fix ? `, ${some(x.fix, 'word')} to fix` : ', every word correct'}.</p>${bad.length ? `<div class="row" style="margin:6px 0 10px"><span class="s">Go back to ayah</span>${bad.slice(0, 12).map(y => `<button class="to" data-to="${x.s}:${y.a}">${y.a}</button>`).join('')}</div>` : ''}`; };
  const nx = S.plan.r.find(left);
  if (free) { $('ph').textContent = 'Just recite'; $('pa').textContent = ''; $('pi').textContent = some(all.length) + ' recited'; }
  $('res').hidden = false; $('mn').hidden = true;
  $('res').innerHTML = `<h2>${all.length ? SAY[g][0] : 'A good start.'}</h2>${groups.map(line).join('')}<p>${hints ? 'Hints count as words to fix. ' : ''}${all.length ? SAY[g][1] : 'Finish the ayah and it counts as revised.'}</p>
  ${extra.length ? `<p class="s" style="margin-top:6px">Extra words heard: <span class="ar" lang="ar" dir="rtl">${esc(extra.slice(0, 8).join(' '))}</span></p>` : ''}${`<p class="s" style="margin-top:6px">Tap any word to correct the marking${mode === 'recite' ? ' if the listener misheard you. Dotted words were unclear and are not counted' : ''}. Tap an ayah number to hear the reciter.</p>`}
  <div class="row" style="margin-top:12px">${kept ? '<button class="go" data-x="on">Carry on reciting</button>' : ''}<button data-x="again">${kept ? 'Start again' : 'Recite again'}</button>${wave ? '<button data-x="me">Hear my recitation</button>' : ''}${nx ? `<a class="btn ${kept ? '' : 'go'}" href="${go(nx.s, firstLeft(nx), nx.b)}">Next: ${esc(name(nx.s))} ${firstLeft(nx)}</a>` : '<a class="btn" href="#today">Back to today</a>'}</div>`;
  $('mic').textContent = kept ? 'Carry on' : 'Recite again'; $('mic').disabled = false; more(); if (first) $('res').scrollIntoView({ block: 'center' });
}
$('res').onclick = e => { const b = e.target.closest('button'); if (!b) return; const x = b.dataset.x;
  if (b.dataset.to) { const [s, a] = b.dataset.to.split(':').map(Number); document.querySelector(`#txt [data-a="${s}:${a}"]`)?.scrollIntoView({ block: 'center', behavior: calm() }); audio.play(S.set.reciter, [{ s, a }]); }
  else if (x === 'on') $('mic').onclick(); else if (x === 'again') { setMode('recite'); scrollTo(0, 0); } else if (x === 'me' && wave) audio.own(wave); };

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
  const r = R = { sp, base: [], full: [], off: 0, heard: [], on: free ? -1 : 0, reach: -1, hints: new Set(), wait: 0, all: null, hs: [], ch: [], fixed: new Map(), look: new Map(), chain: new Promise(ok => end = ok) };
  sp.onresult = e => { r.full = r.base.concat([...e.results].map(x => x[0].transcript).join(' ').split(/\s+/).filter(Boolean)); r.heard = r.full.slice(r.off); if (R === r) live(r); };
  sp.onerror = e => { if (/not-allowed|service|language|audio-capture/.test(e.error) && R === r) { r.dead = 1; endMic(true); $('mic').textContent = 'Start reciting'; $('alt').hidden = false; $('ms').textContent = 'Your browser\'s listener is not available here (' + e.error + '). Use To a person instead.'; } };
  sp.onend = () => { if (r.stopping || R !== r) return end(); r.base = r.full; try { sp.start(); } catch { end(); } };
  sp.start(); $('mic').textContent = 'Stop and check'; $('mic').classList.add('rec'); $('hint').disabled = false; $('ms').textContent = 'Listening with your browser'; awake(r);
};
const status = () => { if (!R || !L) return; const p = T[R.on]; $('ms').textContent = (!L.ready ? (L.p < 1 ? `Getting the listener ready, ${Math.round((L.p || 0) * 100)}% (once per device). ` : 'Starting the listener. ') : '') + (p && (R.on || free) ? `${name(p.s)}, ayah ${p.at[Math.min(Math.max(R.reach, 0), p.at.length - 1)][0]}. ` : '') + (R.stopping ? 'Checking the last words' : !p ? 'Listening for your place. Keep reciting' : 'Listening. Keep reciting, and pause for breath as you like'); };
// Keep the screen on during a long recitation.
const awake = r => navigator.wakeLock?.request('screen').then(l => { if (R === r) r.lock = l; else l.release(); }).catch(() => {});
$('mic').onclick = async () => {
  if (R) return endMic(); const was = kept;
  if (was) { audio.stop(); done = false; $('res').hidden = true; $('txt').classList.remove('tap'); T[was.on].res = null; } else setMode('recite'); $('mic').disabled = true; $('ms').textContent = 'Opening the microphone'; const here = location.hash;
  const Ctx = window.AudioContext || window.webkitAudioContext; let ctx;
  try { ctx = new Ctx(); ctx.resume(); if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotAllowedError' };
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
    if (view !== 'page' || mode !== 'recite' || location.hash !== here) { st.getTracks().forEach(t => t.stop()); ctx.close(); return; }
    const src = ctx.createMediaStreamSource(st), pr = ctx.createScriptProcessor(4096, 1, 1);
    R = { ctx, st, src, pr, all: [], buf: [], n: 0, peak: .02, quiet: 0, voice: 0, heard: [], off: 0, on: free ? -1 : 0, wait: 0, reach: -1, hints: new Set(), k: ctx.sampleRate / 16000, sec: 0, tot: 0, es: [], hs: [], ch: [], fixed: new Map(), look: new Map(), chain: Promise.resolve(), ...was }; kept = null; more();
    if (wave) { URL.revokeObjectURL(wave); wave = null; }
    pr.onaudioprocess = e => feed(e.inputBuffer.getChannelData(0)); src.connect(pr); pr.connect(ctx.destination); listener();
    $('mic').disabled = false; $('mic').textContent = 'Stop and check'; $('mic').classList.add('rec'); $('hint').disabled = R.on < 0; status(); awake(R);
  } catch (e) { ctx?.close?.(); $('mic').disabled = false; if (was) results(); $('ms').textContent = e.name === 'NotFoundError' ? 'No microphone was found on this device.' : 'The microphone is blocked. Allow it for this site in your browser settings, then try again.'; }
};
function feed(x) {
  const r = R; if (!r || r.stopping) return; const m = Math.floor(x.length / r.k), y = new Float32Array(m); let e = 0;
  for (let i = 0; i < m; i++) { const a = Math.floor(i * r.k), b = Math.max(a + 1, Math.floor((i + 1) * r.k)); let s = 0; for (let j = a; j < b && j < x.length; j++) s += x[j]; y[i] = s / (b - a); e += y[i] * y[i]; }
  const rms = Math.sqrt(e / m); r.peak = Math.max(rms, r.peak * .995); $('lvl').firstChild.style.width = Math.min(100, rms * 600) + '%';
  r.buf.push(y); r.es.push(rms); if ((r.sec += m / 16000) < 1800) r.all.push(Int16Array.from(y, v => Math.max(-1, Math.min(1, v)) * 32767)); r.n += m; r.tot += m;
  const loud = rms > Math.max(.003, r.peak * .1), dt = m / 16000; if (loud) { r.quiet = 0; r.voice += dt; } else r.quiet += dt;
  const t = r.n / 16000; if (r.voice < .3) { if (t > 2) { r.buf = r.buf.slice(-3); r.es = r.es.slice(-3); r.n = r.buf.reduce((a, b) => a + b.length, 0); } return; }
  // Check at each pause. Without one, cut at the quietest moment of the last three seconds, so words stay whole. A slow device gets longer stretches.
  if (r.quiet >= .4 && t > 2.2) send(); else if (t >= (r.wait > 1 ? 18 : 12)) send(true);
}
function send(cut) {
  const r = R; if (!r.n || r.voice < .3) { r.buf = []; r.es = []; r.n = 0; return; }
  let head = r.buf, rest = [], es = [];
  if (cut) { const e = r.es, n = e.length; let c = n - 2, low = 9; for (let i = Math.max(1, n - Math.ceil(48000 / r.buf[0].length)); i < n - 1; i++) { const v = e[i - 1] + 2 * e[i] + e[i + 1]; if (v < low) { low = v; c = i; } } const h = r.buf[c].length >> 1; head = r.buf.slice(0, c).concat(r.buf[c].subarray(0, h)); rest = [r.buf[c].subarray(h), ...r.buf.slice(c + 1)]; es = e.slice(c); }
  const len = l => l.reduce((n, b) => n + b.length, 0), a = new Float32Array(len(head)); let k = 0; for (const b of head) { a.set(b, k); k += b.length; }
  const c = r.ch.push({ a: r.tot - r.n, b: r.tot - r.n + a.length }) - 1;
  r.buf = rest; r.es = es; r.n = len(rest); r.voice = cut ? 1 : 0; r.quiet = 0; r.wait++; status();
  const l = listener(), id = ++l.id, pr = new Promise(ok => l.cb.set(id, ok)); l.w.postMessage({ id, a }, [a.buffer]);
  r.chain = r.chain.then(() => pr).then(t => { r.wait--; const h = (t || '').split(' ').filter(Boolean); r.heard = r.heard.concat(h); r.hs = r.hs.concat(h.map(() => c)); if (R === r) { live(r); status(); if (!r.wait && !r.stopping) again(r, 1); } });
}
const drop = (r, n) => { r.heard = r.heard.slice(n); r.hs = r.hs.slice(n); r.off += n; };
// A second hearing: a word is only marked wrong after the sound around it has been listened to again, cut in a different place.
function doubt(r, p, st, at, o) { // at: heard position of each expected word; o: where this stretch starts among them
  st.forEach((x, j) => {
    const k = p.k + ':' + j, f = r.fixed.get(k); if (!/bad|miss/.test(x)) { r.look.delete(k); return; } if (f) { if (f !== 'bad') st[j] = f; return; } if (!r.all) return;
    let i = o + j, m = o + j + 1; while (i >= 0 && at[i] === undefined) i--; while (m < o + st.length + 40 && at[m] === undefined) m++;
    const last = r.ch.length - 1, u = r.ch[at[i] === undefined ? Math.max(0, (r.hs[at[m]] ?? 0) - 1) : r.hs[at[i]]], v = r.ch[at[m] === undefined ? last : r.hs[at[m]]]; if (!u || !v) return;
    r.look.set(k, u === v ? { p, j, a: Math.max(0, u.a - 24000), b: u.b + 24000 } : { p, j, a: Math.max(u.a, u.b - 112000), b: Math.min(v.b, v.a + 112000) });
  });
  return st;
}
const seen = (r, p, st) => st.map((x, j) => /bad|miss/.test(x) && r.look.has(p.k + ':' + j) ? 'maybe' : x); // not red until it is sure
function clip(r, a, b) { const F = r.all[0]?.length; if (!F || b > r.all.length * F) b = Math.min(b, r.all.length * (F || 0)); if (b - a < 8000) return null; const o = new Float32Array(Math.min(b - a, 320000)); for (let i = 0; i < o.length; i++) { const g = a + i; o[i] = r.all[(g / F) | 0][g % F] / 32767; } return o; }
async function again(r, most) {
  if (r.busy || !L) return; r.busy = 1;
  for (let n = 0; n < most && r.look.size && L; n++) {
    const x = r.look.values().next().value, a = clip(r, x.a, x.b), same = [...r.look].filter(([, y]) => y.p === x.p && y.a === x.a && y.b === x.b); if (!r.stopping && x.b > r.tot) break;
    const id = ++L.id, t = a ? await new Promise(ok => { L.cb.set(id, ok); L.w.postMessage({ id, a }, [a.buffer]); }) : ''; if (R !== r) return; const h = (t || '').split(' ').filter(Boolean);
    for (const [k, y] of same) { const from = Math.max(0, y.j - 12), c = track(y.p.w.slice(from, y.j + 13), h, [], true, true).st[y.j - from], v = c === 'ok' || c === 'maybe' ? c : 'bad'; r.fixed.set(k, v); r.look.delete(k); if (y.p.res && v !== 'bad') { y.p.res.st[y.j] = v; } }
    const p = x.p; if (p.res) { save(p); paint(p, seen(r, p, p.res.st), p.w.length - 1, p.res.hints); }
  }
  r.busy = 0; if (!r.stopping && R === r) live(r);
}
const hintsOf = (r, p) => new Set([...r.hints].filter(h => h[0] === p.k).map(h => h[1]));
// "Just recite": work out where the reciter is and open it there.
function find(r) {
  const x = locate(Q, r.heard, new Set(S.set.known)); if (!x) { if (r.heard.length > 60) drop(r, r.heard.length - 40); return false; }
  T.slice(r.on + 1).forEach(p => p.el?.remove()); T.length = r.on + 1; const lead = opening(r.heard); if (x.a > 1 || x.i > 0) drop(r, Math.min(lead, x.skip));
  const p = part(x.s, x.a, pageEnd(x.s, x.a), T.length, true); T.push(p); r.on = p.k; r.reach = -1; head(x.s, x.a, p.b); show(p); $('mn').hidden = true; $('hint').disabled = false; return true;
}
// Match everything heard since the current stretch began against it and the one after.
function follow(r, final) {
  if (r.on < 0 && !find(r)) return;
  for (;;) {
    const A = T[r.on]; let N = T[r.on + 1]; if (!N) { N = after(A, r.on + 1); if (N) T.push(N); }
    const exp = A.lead.concat(A.w, N ? N.lead.concat(N.w) : []), o = A.lead.length, end = o + A.w.length, begin = end + (N ? N.lead.length : 0);
    const opt = exp.map((_, i) => i < o || (i >= end && i < begin)), c = track(exp, r.heard, opt, final, A.any), over = c.solid.filter(i => i >= begin);
    const st = doubt(r, A, c.st.slice(o, end), c.at, o), reach = Math.min(c.reach - o, A.w.length - 1); if (reach >= A.w.length * .5 && N) show(N);
    if (over.length < 3) {
      r.reach = reach; r.c = { st, extra: c.extra }; paint(A, seen(r, A, st), reach, hintsOf(r, A)); if (N && N.els.length) paint(N, c.st.slice(begin).map(x => /bad|miss/.test(x) ? 'maybe' : x), c.reach - begin, hintsOf(r, N)); r.past = Math.max(-1, c.reach - begin);
      if (!free) return; // moved elsewhere? Only when what was just said does not belong here.
      const used = Math.max(-1, ...Object.values(c.at)), tail = r.heard.slice(used + 1); if (tail.length < 6) return;
      const x = locate(Q, tail, new Set(S.set.known)); if (!x || (x.s === A.s && x.a >= A.a && x.a <= A.at[Math.max(reach, 0)][0])) return;
      if (reach >= 0) { A.res = { st, extra: [], hints: hintsOf(r, A) }; save(A); } else { A.el?.remove(); r.on--; T.length = r.on + 1; }
      drop(r, used + 1); if (!find(r)) return; continue;
    }
    // Three clear words of what follows: this stretch is finished, carry straight on.
    A.res = { st, extra: c.extra, hints: hintsOf(r, A) }; paint(A, seen(r, A, st), A.w.length - 1, A.res.hints); save(A);
    drop(r, Math.min(...Object.entries(c.at).filter(([i]) => +i >= end).map(x => x[1]))); r.on++; show(T[r.on]);
  }
}
function live(r) {
  follow(r); const A = T[r.on]; if (!A) return; const b = (A.els[r.reach + 1] || T[r.on + 1]?.els[r.past + 1])?.getBoundingClientRect();
  if (b && (b.bottom > innerHeight - 190 || b.top < 60)) scrollBy({ top: b.top - innerHeight * .35, behavior: calm() });
}
$('hint').onclick = () => { const r = R; if (!r || r.on < 0) return; const has = (k, i) => [...r.hints].some(h => h[0] === k && h[1] === i); let p = T[r.on], i = r.reach + 1; while (p && (i >= p.w.length || has(p.k, i))) if (i >= p.w.length) { p = T[p.k + 1]; i = 0; if (p) show(p); } else i++; if (p) { r.hints.add([p.k, i]); p.els[i].classList.add('show', 'hint'); } };
async function endMic(quit) {
  const r = R; if (!r || r.stopping) { if (quit) R = null; return; } r.lock?.release().catch(() => {}); if (r.sp) { r.stopping = 1; if (!r.dead) r.sp.stop(); setTimeout(() => r.sp.onend(), 3000); } else { if (!quit) send(); r.stopping = 1; r.st.getTracks().forEach(t => t.stop()); r.pr.disconnect(); r.src.disconnect(); r.ctx.close().catch(() => {}); } $('lvl').firstChild.style.width = 0; $('mic').classList.remove('rec'); $('hint').disabled = true;
  if (quit) { R = null; return; } $('mic').disabled = true; status(); await r.chain; if (R !== r) return;
  follow(r, true); if (r.look.size && r.all) { $('ms').textContent = 'Listening again to ' + some(Math.min(r.look.size, 40), 'word') + ' to be sure'; while (r.busy) await new Promise(ok => setTimeout(ok, 100)); await again(r, 14); if (R !== r) return; r.look.clear(); follow(r, true); r.look.clear(); }
  R = null; $('ms').textContent = ''; const A = T[r.on]; if (A) T.forEach(p => { if (p.res) paint(p, p.res.st, p.w.length - 1, p.res.hints); }); if (A && r.c && !A.res) paint(A, r.c.st, r.reach, hintsOf(r, A));
  if (!A || (r.reach < 0 && !T.some(p => p.res))) {
    $('mic').disabled = false; $('mic').textContent = 'Start reciting'; more(); const x = !free && locate(Q, r.heard, new Set(S.set.known));
    $('ms').textContent = !r.heard.length ? 'No recitation was heard. Move closer to the microphone and try again.' : free ? 'I could not find that place. Recite a little more, about one full line.' : x ? `That sounded like ${name(x.s)}, ayah ${x.a}. Use Just recite on the Today screen to begin anywhere.` : 'That did not sound like these ayahs. Check that you are in the right place, then try again.'; return;
  }
  if (r.reach >= 0) { const h = hintsOf(r, A); A.res = { st: r.c.st, extra: r.c.extra, hints: new Set([...h].filter(i => r.c.st[i])) }; save(A); }
  const z = T.filter(p => p.res).at(-1); T.slice(z.k + 1).forEach(p => p.el?.remove()); T.length = z.k + 1; wave = r.all ? wav(r.all) : null;
  kept = r.all && z === A && !A.res.st.at(-1) ? { heard: r.heard, hs: r.hs, ch: r.ch, tot: r.tot, fixed: r.fixed, off: r.off, on: r.on, hints: r.hints, all: r.all, sec: r.sec } : null; results(true);
}
function wav(p, sr = 16000) { const n = p.reduce((a, b) => a + b.length, 0), h = new DataView(new ArrayBuffer(44)), t = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt())); t(0, 'RIFF'); h.setUint32(4, 36 + n * 2, true); t(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, sr, true); h.setUint32(28, sr * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); t(36, 'data'); h.setUint32(40, n * 2, true); return URL.createObjectURL(new Blob([h, ...p], { type: 'audio/wav' })); }

/* ---------- Views ---------- */
let drawn = null;
function draw(force) {
  if (!force && location.hash === drawn) return; drawn = location.hash; const h = drawn.slice(1), m = /^a-(\d+)-(\d+)-(\d+)$/.exec(h), old = /^p-(\d+)-(\d+)$/.exec(h);
  if (old) { const i = Q[old[1] - 1]?.p.indexOf(+old[2]); if (i >= 0) { location.replace(go(+old[1], i + 1, pageEnd(+old[1], i + 1))); return; } }
  const s = m && +m[1], ok = m && Q[s - 1] && +m[2] >= 1 && +m[2] <= +m[3] && +m[3] <= len(s), v = ok || h === 'free' ? 'page' : ['surahs', 'slips'].includes(h) ? h : 'today';
  if (R) endMic(true); audio.stop(); done = false; kept = null; $('toast').hidden = true; if (wave) { URL.revokeObjectURL(wave); wave = null; } view = v;
  for (const x of ['today', 'surahs', 'slips', 'page']) $('v-' + x).hidden = x !== v;
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (S.plan?.day !== day()) makePlan();
  if (ok) openAyahs(s, +m[2], +m[3]); else if (h === 'free') openFree(); else { ({ today, surahs, slips })[v](); scrollTo(0, 0); }
}
addEventListener('hashchange', () => draw());
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'today' && S.plan?.day !== day()) draw(true); });
try { Q = await (await fetch('quran.json')).json(); if (S.seg) { fromPages(S); delete S.seg; delete S.days; S.plan = null; local(); } build(); makePlan(); draw(true); connect(); }
catch (e) { console.error(e); $('hl').textContent = 'The Quran text did not load'; $('hm').textContent = 'Check your connection and open the page again.'; }
