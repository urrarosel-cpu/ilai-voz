// Voz Sharvard dentro de la app (Piper + ONNX Runtime en el navegador).
// Lee cualquier texto sin internet, una vez descargados el modelo y sus archivos.
import { createPiperPhonemize } from './vendor/piper_phonemize.mjs';

const BASE = new URL('./', import.meta.url).href;
const MODEL = BASE + 'models/es_ES-sharvard-medium.onnx';
let cfg = null, session = null, preparing = null, failed = false;

export const isReady = () => !!session;
export const hasFailed = () => failed;

function loadScript(src) {
  return new Promise((res, rej) => {
    if (window.ort) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + src));
    document.head.appendChild(s);
  });
}

async function fetchWithProgress(url, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  const total = +(r.headers.get('Content-Length') || 0) || 63201294;
  if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const reader = r.body.getReader();
  const parts = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    onProgress && onProgress(Math.min(0.99, got / total));
  }
  const out = new Uint8Array(got); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// Descarga y prepara la voz. Se puede llamar varias veces.
export function prepare(onProgress) {
  if (session) return Promise.resolve();
  if (!preparing) {
    preparing = (async () => {
      await loadScript(BASE + 'vendor/ort.wasm.min.js');
      const ort = window.ort;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = BASE + 'vendor/';
      cfg = await (await fetch(MODEL + '.json')).json();
      const model = await fetchWithProgress(MODEL, onProgress);
      session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
      onProgress && onProgress(1);
    })().catch(e => { failed = true; preparing = null; throw e; });
  }
  return preparing;
}

function phonemize(text) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Tiempo agotado')), 20000);
    createPiperPhonemize({
      print: d => { clearTimeout(t); try { resolve(JSON.parse(d).phoneme_ids); } catch (e) { reject(e); } },
      printErr: m => console.warn('piper:', m),
      locateFile: u => u.endsWith('.wasm') ? BASE + 'vendor/piper_phonemize.wasm'
        : u.endsWith('.data') ? BASE + 'vendor/piper_phonemize.data' : u
    }).then(m => m.callMain(['-l', cfg.espeak.voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']))
      .catch(e => { clearTimeout(t); reject(e); });
  });
}

function chunks(text) {
  const s = text.trim().match(/[^.!?¡¿…\n]+[.!?…]*|[¡¿][^.!?…\n]*[.!?…]*/g) || [text];
  const out = []; let cur = '';
  for (const p of s) { if ((cur + ' ' + p).length > 300 && cur) { out.push(cur.trim()); cur = ''; } cur += ' ' + p; }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function toWav(pcm, rate) {
  const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([buf], { type: 'audio/wav' });
}

// Convierte texto en audio (Blob WAV) con la voz de mujer de Sharvard.
export async function synth(text) {
  await prepare();
  const ort = window.ort, inf = cfg.inference;
  const sid = cfg.speaker_id_map && 'F' in cfg.speaker_id_map ? cfg.speaker_id_map.F : 0;
  const parts = [];
  for (const c of chunks(text)) {
    const ids = await phonemize(c);
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)])),
      scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale, inf.length_scale * 1.05, inf.noise_w])),
      sid: new ort.Tensor('int64', BigInt64Array.from([BigInt(sid)]))
    };
    const { output } = await session.run(feeds);
    parts.push(output.data);
  }
  const pause = new Float32Array(Math.round(cfg.audio.sample_rate * 0.25));
  const all = new Float32Array(parts.reduce((n, p) => n + p.length + pause.length, 0));
  let o = 0; for (const p of parts) { all.set(p, o); o += p.length + pause.length; }
  return toWav(all, cfg.audio.sample_rate);
}
