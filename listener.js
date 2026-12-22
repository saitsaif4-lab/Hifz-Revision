// Runs the recitation listener on this device. Audio never leaves it.
import * as ort from './ort.js';
import { TextCTCDecoder } from './asr-core.js';
// The model comes from its publisher on Hugging Face: one fixed version, checked against its fingerprint.
const MODEL = 'https://huggingface.co/muhdur/tilawi-fastconformer-quran/resolve/e9448a0e84f3adb64c28b7a8db501dd8e0e59a84/fastconformer_full_mixed.onnx';
const SHA = '4767182cd92975869f81a7e32700b14ca2b04e8dc97a15ff220a8697f4639488', SIZE = 88307366, WASM = 14848852, TOTAL = SIZE + WASM;
let ses, dec, got = 0;
async function grab(url, into, at) {
  const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status);
  const rd = r.body.getReader(); let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; into.set(value, at + n); n += value.length; got += value.length; postMessage({ p: Math.min(1, got / TOTAL) }); }
  return n;
}
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('hifz-listener', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const io = async (mode, f) => { const d = await idb(); return new Promise((ok, no) => { const r = f(d.transaction('f', mode).objectStore('f')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
async function load() {
  let m = await io('readonly', s => s.get('m1')).catch(() => null);
  if (m) got = SIZE;
  else {
    m = new Uint8Array(SIZE); await grab(MODEL, m, 0);
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', m))].map(b => b.toString(16).padStart(2, 0)).join('');
    if (h !== SHA) throw Error('the download was incomplete, try again');
    io('readwrite', s => s.put(m, 'm1')).catch(() => {});
  }
  const w = new Uint8Array(WASM); await grab('ort.wasm', w, 0);
  ort.env.wasm.wasmBinary = w; ort.env.wasm.numThreads = 1;
  dec = new TextCTCDecoder(await (await fetch('vocab.json')).json(), 1024);
  ses = await ort.InferenceSession.create(m, { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' });
  postMessage({ ready: 1 });
}
let q = load().catch(e => { postMessage({ fail: String(e && e.message || e) }); throw e; });
onmessage = ({ data }) => {
  q = q.then(async () => {
    const a = data.a, r = await ses.run({ audio_signal: new ort.Tensor('float32', a, [1, a.length]), length: new ort.Tensor('int64', BigInt64Array.from([BigInt(a.length)]), [1]) });
    const o = r[ses.outputNames[0]];
    postMessage({ id: data.id, text: dec.decode(o.data, o.dims[1], o.dims[2]).text });
  }).catch(e => { postMessage({ id: data.id, text: '', err: String(e && e.message || e) }); if (!ses) throw e; });
};
