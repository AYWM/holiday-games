// Dedicated Web Worker running Telegram TinyASR (WebAssembly + built-in Silero VAD).
// Single-threaded SIMD128 / Relaxed SIMD mode — runs at ~65x real time with zero COEP/SharedArrayBuffer requirement.

let MEM = null;
let x = null;
let vadBytes = null;
const models = Object.create(null); // file -> tinyasr_models pointer
const BEAM = 1; // fast greedy full-context pass ideal for real-time singing
let S = 0; // active tinyasr_session pointer
let M = 0; // active tinyasr_models pointer

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function mem() {
  return new Uint8Array(MEM.buffer);
}

function readCString(ptr) {
  if (!ptr) return null;
  const m = mem();
  let end = ptr;
  while (m[end]) end += 1;
  return textDecoder.decode(m.slice(ptr, end));
}

function putBytes(bytes) {
  const ptr = x.tinyasr_alloc(bytes.length);
  mem().set(bytes, ptr);
  return [ptr, bytes.length];
}

function putCString(str) {
  return putBytes(textEncoder.encode(str + '\0'));
}

function freeBuf([ptr, len]) {
  x.tinyasr_dealloc(ptr, len);
}

function withPcm(samples, fn) {
  const byteLen = samples.length * 4;
  const ptr = x.tinyasr_alloc(byteLen);
  new Float32Array(MEM.buffer, ptr, samples.length).set(samples);
  try {
    return fn(ptr);
  } finally {
    x.tinyasr_dealloc(ptr, byteLen);
  }
}

function loadModel(file, buf) {
  if (models[file]) return;
  const modelBuf = putBytes(new Uint8Array(buf));
  const vadBuf = putBytes(vadBytes);
  const errPtr = x.tinyasr_alloc(256);
  mem()[errPtr] = 0;
  const modelPtr = x.tinyasr_load(modelBuf[0], modelBuf[1], vadBuf[0], vadBuf[1], errPtr, 256);
  freeBuf(modelBuf);
  freeBuf(vadBuf);
  const errText = readCString(errPtr);
  x.tinyasr_dealloc(errPtr, 256);
  if (!modelPtr) {
    throw new Error(errText || `Could not load TinyASR model: ${file}`);
  }
  models[file] = modelPtr;
}

function createSession(modelPtr, lang) {
  const langBuf = putCString(lang || 'hi');
  const errPtr = x.tinyasr_alloc(512);
  mem()[errPtr] = 0;
  const sessionPtr = x.tinyasr_session_new(
    modelPtr,
    langBuf[0],
    x.tinyasr_clock(),
    BEAM,
    0,
    errPtr,
    512,
  );
  const errText = readCString(errPtr);
  freeBuf(langBuf);
  x.tinyasr_dealloc(errPtr, 512);
  if (!sessionPtr) {
    throw new Error(errText || 'Could not start TinyASR session');
  }
  return sessionPtr;
}

function finishSession(emitEvents) {
  if (!S) return;
  try {
    const raw = readCString(x.tinyasr_session_finish(S));
    if (emitEvents && raw) {
      const ev = JSON.parse(raw);
      if (Array.isArray(ev) && ev.length > 0) {
        postMessage({ type: 'events', ev });
      }
    }
  } finally {
    x.tinyasr_session_free(S);
    S = 0;
  }
}

onmessage = (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      vadBytes = new Uint8Array(msg.vad);
      const now = () => performance.now() / 1000;
      const mod = new WebAssembly.Module(msg.wasm);
      const inst = new WebAssembly.Instance(mod, { env: { now } });
      x = inst.exports;
      MEM = x.memory;
      postMessage({ type: 'ready' });
    } else if (msg.type === 'model') {
      const t0 = performance.now();
      loadModel(msg.file, msg.buf);
      postMessage({ type: 'loaded', file: msg.file, ms: Math.round(performance.now() - t0) });
    } else if (msg.type === 'start') {
      finishSession(false);
      M = models[msg.file];
      if (!M) throw new Error(`Model not loaded: ${msg.file}`);
      S = createSession(M, msg.lang);
      postMessage({ type: 'started', file: msg.file, lang: msg.lang });
    } else if (msg.type === 'replay') {
      if (S) {
        x.tinyasr_session_free(S);
        S = 0;
      }
      M = models[msg.file];
      if (!M) throw new Error(`Model not loaded: ${msg.file}`);
      S = createSession(M, msg.lang);
      const collected = [];
      for (const chunk of msg.chunks || []) {
        const raw = readCString(withPcm(chunk, (p) => x.tinyasr_session_push(S, p, chunk.length)));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) collected.push(...parsed);
        }
      }
      postMessage({ type: 'events', reset: true, ev: collected });
    } else if (msg.type === 'audio') {
      if (!S) return;
      const raw = readCString(withPcm(msg.x, (p) => x.tinyasr_session_push(S, p, msg.x.length)));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          postMessage({ type: 'events', ev: parsed });
        }
      }
    } else if (msg.type === 'stop') {
      finishSession(true);
      postMessage({ type: 'stopped' });
    }
  } catch (err) {
    postMessage({
      type: 'error',
      text: err instanceof Error ? err.message : String(err),
    });
  }
};
