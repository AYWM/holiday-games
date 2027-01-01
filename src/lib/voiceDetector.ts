export type VoiceLang = 'hi' | 'hi-Deva' | 'en';

export interface VoiceModelProgress {
  stage: 'initializing' | 'downloading' | 'loading' | 'ready' | 'fallback';
  percent: number;
  label: string;
}

export interface VoiceDetectorCallbacks {
  onVoiceActivity: (isSpeaking: boolean, level: number) => void;
  onTranscript: (fullText: string, latestChunk: string) => void;
  onEngineReady: (engine: 'tinyasr' | 'web-speech' | 'web-audio') => void;
  onModelProgress?: (progress: VoiceModelProgress) => void;
  onSpeechUnsupported?: () => void;
  onError: (message: string) => void;
}

interface TinyAsrWord {
  text: string;
  start?: number;
  end?: number;
  join?: boolean;
}

type TinyAsrEvent =
  | { type: 'commit'; words: TinyAsrWord[] }
  | { type: 'replace'; words: TinyAsrWord[] }
  | { type: 'partial'; open?: TinyAsrWord[]; tail?: TinyAsrWord[] }
  | { type: 'eou'; p: number };

interface TinyAsrModelSpec {
  file: string;
  url: string;
  label: string;
  sizeMb: number;
}

const HF_MODEL_BASE = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/';
const CACHE_NAME = 'chaloplay-tinyasr-v10';

const MODEL_PACKS: Record<string, TinyAsrModelSpec> = {
  'hi-mr-ur.tzf': {
    file: 'hi-mr-ur.tzf',
    url: `${HF_MODEL_BASE}hi-mr-ur.tzf.gz`,
    label: 'Hindi & Hinglish',
    sizeMb: 31.8,
  },
  'en-ru-uk.tzf': {
    file: 'en-ru-uk.tzf',
    url: `${HF_MODEL_BASE}en-ru-uk.tzf.gz`,
    label: 'English',
    sizeMb: 33.4,
  },
};

const LANG_TO_PACK: Record<VoiceLang, TinyAsrModelSpec> = {
  hi: MODEL_PACKS['hi-mr-ur.tzf'],
  'hi-Deva': MODEL_PACKS['hi-mr-ur.tzf'],
  en: MODEL_PACKS['en-ru-uk.tzf'],
};

const FALLBACK_SPEECH_LANG: Record<VoiceLang, string> = {
  hi: 'en-IN',
  'hi-Deva': 'hi-IN',
  en: 'en-US',
};

function joinWords(words: TinyAsrWord[]): string {
  let out = '';
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const t = w?.text || '';
    if (!t || t === '\n' || t === '\n\n') continue;
    if (out.length > 0 && !w.join) {
      out += ' ';
    }
    out += t;
  }
  return out.replace(/\s+/g, ' ').trim();
}

async function gunzipBuffer(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) {
    return buf;
  }
  if (typeof DecompressionStream !== 'function') {
    throw new Error('DecompressionStream is not supported on this browser.');
  }
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).arrayBuffer();
}

async function fetchBinary(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return await res.arrayBuffer();
}

async function pickTinyAsrWasm(): Promise<ArrayBuffer> {
  // Prefer Relaxed SIMD build where supported by the browser for fastest CPU inference.
  try {
    const relaxed = await fetchBinary('/tinyasr/tinyasr-relaxed.wasm');
    if (WebAssembly.validate(relaxed)) {
      return relaxed;
    }
  } catch {
    // Fall back to standard SIMD128 build
  }
  const standard = await fetchBinary('/tinyasr/tinyasr.wasm');
  if (!WebAssembly.validate(standard)) {
    throw new Error('WebAssembly SIMD is not supported on this browser.');
  }
  return standard;
}

async function fetchCachedModelWithProgress(
  spec: TinyAsrModelSpec,
  onProgress?: (p: VoiceModelProgress) => void,
): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  try {
    if (typeof caches !== 'undefined') {
      cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(spec.url);
      if (hit && hit.ok) {
        onProgress?.({
          stage: 'loading',
          percent: 96,
          label: `Loading cached ${spec.label} pack...`,
        });
        const compressed = await hit.arrayBuffer();
        return await gunzipBuffer(compressed);
      }
    }
  } catch {
    cache = null;
  }

  onProgress?.({
    stage: 'downloading',
    percent: 2,
    label: `Downloading ${spec.label} voice pack (~${spec.sizeMb.toFixed(0)} MB, cached offline)...`,
  });

  const res = await fetch(spec.url);
  if (!res.ok) {
    throw new Error(`Could not download ${spec.label} pack (HTTP ${res.status})`);
  }

  const contentLength = Number(res.headers.get('content-length')) || Math.round(spec.sizeMb * 1e6);
  let compressedBuffer: ArrayBuffer;

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let received = 0;
    let lastEmit = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        parts.push(value);
        received += value.byteLength;
        const now = performance.now();
        if (now - lastEmit > 140 || received >= contentLength) {
          lastEmit = now;
          const pct = Math.max(2, Math.min(94, Math.round((received / contentLength) * 94)));
          const gotMb = (received / 1e6).toFixed(1);
          const totalMb = (contentLength / 1e6).toFixed(1);
          onProgress?.({
            stage: 'downloading',
            percent: pct,
            label: `Downloading ${spec.label} voice pack · ${gotMb} / ${totalMb} MB`,
          });
        }
      }
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (const part of parts) {
      merged.set(part, offset);
      offset += part.byteLength;
    }
    compressedBuffer = merged.buffer;
  } else {
    compressedBuffer = await res.arrayBuffer();
  }

  // Persist compressed pack in Cache API so future Antakshari rounds load immediately offline.
  if (cache) {
    try {
      await cache.put(
        spec.url,
        new Response(compressedBuffer.slice(0), {
          headers: { 'Content-Type': 'application/gzip' },
        }),
      );
    } catch {
      // Ignore quota errors (still works in memory for the current session)
    }
  }

  onProgress?.({
    stage: 'loading',
    percent: 97,
    label: `Preparing ${spec.label} voice engine...`,
  });

  return await gunzipBuffer(compressedBuffer);
}

/**
 * Shared singleton managing the TinyASR WebAssembly worker and loaded language models
 * so reopening "Sing & Show Live Lyrics" across Antakshari rounds is instantaneous.
 */
class TinyAsrRuntime {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private loadedFiles = new Set<string>();
  private loadingFiles = new Map<string, Promise<void>>();
  private loadResolvers = new Map<string, { resolve: () => void; reject: (err: Error) => void }>();
  private eventListener: ((ev: TinyAsrEvent[], reset?: boolean) => void) | null = null;
  private errorListener: ((msg: string) => void) | null = null;

  public setListeners(
    onEvents: ((ev: TinyAsrEvent[], reset?: boolean) => void) | null,
    onError: ((msg: string) => void) | null,
  ): void {
    this.eventListener = onEvents;
    this.errorListener = onError;
  }

  public isModelLoaded(file: string): boolean {
    return this.loadedFiles.has(file);
  }

  public async ensureInitialized(onProgress?: (p: VoiceModelProgress) => void): Promise<void> {
    if (this.worker && this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      onProgress?.({
        stage: 'initializing',
        percent: 8,
        label: 'Starting on-device voice engine...',
      });

      const [wasm, vadCompressed] = await Promise.all([
        pickTinyAsrWasm(),
        fetchBinary('/tinyasr/silero_vad.onnx.gz'),
      ]);
      const vad = await gunzipBuffer(vadCompressed);

      const worker = new Worker('/tinyasr/worker.js');
      this.worker = worker;

      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          reject(new Error('Voice engine startup timed out.'));
        }, 15000);

        worker.onmessage = (ev: MessageEvent) => {
          const msg = ev.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'ready') {
            window.clearTimeout(timeout);
            resolve();
          } else if (msg.type === 'loaded') {
            this.loadedFiles.add(msg.file);
            const resolver = this.loadResolvers.get(msg.file);
            if (resolver) {
              this.loadResolvers.delete(msg.file);
              resolver.resolve();
            }
          } else if (msg.type === 'events') {
            if (Array.isArray(msg.ev)) {
              this.eventListener?.(msg.ev as TinyAsrEvent[], Boolean(msg.reset));
            }
          } else if (msg.type === 'error') {
            const errText = String(msg.text || 'TinyASR worker error');
            // Reject any pending model loads
            for (const [file, res] of this.loadResolvers.entries()) {
              res.reject(new Error(errText));
              this.loadResolvers.delete(file);
            }
            this.errorListener?.(errText);
          }
        };

        worker.onerror = (err) => {
          window.clearTimeout(timeout);
          const e = new Error(err.message || 'Voice engine worker failed.');
          reject(e);
          this.errorListener?.(e.message);
        };

        worker.postMessage({ type: 'init', wasm, vad }, [wasm, vad]);
      });
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.resetWorker();
      throw err;
    }
  }

  public async ensureModelLoaded(
    spec: TinyAsrModelSpec,
    onProgress?: (p: VoiceModelProgress) => void,
  ): Promise<void> {
    await this.ensureInitialized(onProgress);
    if (this.loadedFiles.has(spec.file)) {
      onProgress?.({ stage: 'ready', percent: 100, label: 'Ready' });
      return;
    }

    const existing = this.loadingFiles.get(spec.file);
    if (existing) return existing;

    const loadPromise = (async () => {
      const modelBuf = await fetchCachedModelWithProgress(spec, onProgress);
      if (!this.worker) throw new Error('Voice worker is not available.');

      await new Promise<void>((resolve, reject) => {
        this.loadResolvers.set(spec.file, { resolve, reject });
        this.worker!.postMessage({ type: 'model', file: spec.file, buf: modelBuf }, [modelBuf]);
      });

      onProgress?.({ stage: 'ready', percent: 100, label: 'Ready' });
    })();

    this.loadingFiles.set(spec.file, loadPromise);
    try {
      await loadPromise;
    } finally {
      this.loadingFiles.delete(spec.file);
    }
  }

  public startSession(file: string, lang: VoiceLang): void {
    this.worker?.postMessage({ type: 'start', file, lang });
  }

  public replaySession(file: string, lang: VoiceLang, chunks: Float32Array[]): void {
    const copies = chunks.map((c) => c.slice());
    this.worker?.postMessage(
      { type: 'replay', file, lang, chunks: copies },
      copies.map((c) => c.buffer),
    );
  }

  public pushAudio(chunk: Float32Array): void {
    this.worker?.postMessage({ type: 'audio', x: chunk }, [chunk.buffer]);
  }

  public stopSession(): void {
    this.worker?.postMessage({ type: 'stop' });
  }

  private resetWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.initPromise = null;
    this.loadedFiles.clear();
    this.loadingFiles.clear();
    this.loadResolvers.clear();
  }
}

const sharedRuntime = new TinyAsrRuntime();

// Optional Web Speech fallback types (only used if a browser lacks WASM SIMD or network fails)
interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionErrorEventLike {
  error: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/**
 * Powered by Telegram's open-source TinyASR (WebAssembly SIMD + built-in Silero VAD),
 * running 100% on-device in a Web Worker with persistent browser Cache API model storage
 * and a graceful fallback if a device lacks WebAssembly SIMD.
 */
export class SingingVoiceDetector {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private analyser: AnalyserNode | null = null;
  private fallbackLevelTimer: number | null = null;
  private fallbackRecognition: SpeechRecognitionLike | null = null;

  private running = false;
  private usingFallback = false;
  private epoch = 0;
  private lang: VoiceLang = 'hi';
  private callbacks: VoiceDetectorCallbacks;

  private committedWords: TinyAsrWord[] = [];
  private openWords: TinyAsrWord[] = [];
  private tailWords: TinyAsrWord[] = [];
  private recentAudioChunks: Float32Array[] = [];
  private lastSpeechEventMs = 0;
  private lastLevelEmitMs = 0;
  private rawMicMode = true;
  private samplesHeard = 0;
  private maxPeakHeard = 0;
  private finalizedFallbackText = '';

  constructor(callbacks: VoiceDetectorCallbacks) {
    this.callbacks = callbacks;
  }

  public async start(lang: VoiceLang): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.epoch += 1;
    const myEpoch = this.epoch;
    this.lang = lang;
    this.usingFallback = false;
    this.resetInternalTranscript();
    this.recentAudioChunks = [];
    this.samplesHeard = 0;
    this.maxPeakHeard = 0;
    this.rawMicMode = true;

    const spec = LANG_TO_PACK[lang];

    // Kick off TinyASR WASM + model loading immediately while requesting mic access
    const modelReadyPromise = sharedRuntime.ensureModelLoaded(spec, (p) => {
      if (this.running && this.epoch === myEpoch) {
        this.callbacks.onModelProgress?.(p);
      }
    });

    // Request microphone permission first so user gesture stays intact
    try {
      await this.openMicrophone(true, myEpoch);
    } catch {
      this.running = false;
      this.callbacks.onError(
        'Microphone permission was denied. Allow mic access or type a song line below.',
      );
      return;
    }

    if (!this.running || this.epoch !== myEpoch) {
      await this.closeMicrophone();
      return;
    }

    try {
      await modelReadyPromise;
      if (!this.running || this.epoch !== myEpoch) return;

      sharedRuntime.setListeners(
        (events, reset) => {
          if (!this.running || this.epoch !== myEpoch) return;
          this.handleTinyAsrEvents(events, reset);
        },
        (errMsg) => {
          if (!this.running || this.epoch !== myEpoch) return;
          this.callbacks.onError(errMsg);
        },
      );

      sharedRuntime.startSession(spec.file, this.lang);

      // Replay any audio already sung while the pack finished loading
      if (this.recentAudioChunks.length > 0) {
        sharedRuntime.replaySession(spec.file, this.lang, this.recentAudioChunks);
      }

      this.callbacks.onEngineReady('tinyasr');
    } catch {
      if (!this.running || this.epoch !== myEpoch) return;
      // Graceful fallback so players on unsupported browsers or offline tunnels can still play
      this.activateFallback(myEpoch);
    }
  }

  public async setLanguage(nextLang: VoiceLang): Promise<void> {
    if (this.lang === nextLang) return;
    this.lang = nextLang;

    if (!this.running) return;
    const myEpoch = this.epoch;

    if (this.usingFallback) {
      if (this.fallbackRecognition) {
        try {
          this.fallbackRecognition.stop();
        } catch {
          // ignore
        }
      }
      return;
    }

    const spec = LANG_TO_PACK[nextLang];
    try {
      await sharedRuntime.ensureModelLoaded(spec, (p) => {
        if (this.running && this.epoch === myEpoch) {
          this.callbacks.onModelProgress?.(p);
        }
      });
      if (!this.running || this.epoch !== myEpoch) return;

      this.resetInternalTranscript();
      if (this.recentAudioChunks.length > 0) {
        sharedRuntime.replaySession(spec.file, nextLang, this.recentAudioChunks);
      } else {
        sharedRuntime.startSession(spec.file, nextLang);
      }
    } catch {
      if (!this.running || this.epoch !== myEpoch) return;
      this.callbacks.onError('Could not load that voice pack right now. Try again or type the song below.');
    }
  }

  public resetTranscript(): void {
    this.resetInternalTranscript();
    this.recentAudioChunks = [];
    if (this.running && !this.usingFallback) {
      const spec = LANG_TO_PACK[this.lang];
      if (sharedRuntime.isModelLoaded(spec.file)) {
        sharedRuntime.startSession(spec.file, this.lang);
      }
    }
  }

  public async stop(): Promise<void> {
    this.running = false;
    this.epoch += 1;
    this.recentAudioChunks = [];

    if (!this.usingFallback) {
      sharedRuntime.setListeners(null, null);
      sharedRuntime.stopSession();
    }

    if (this.fallbackLevelTimer !== null) {
      window.clearInterval(this.fallbackLevelTimer);
      this.fallbackLevelTimer = null;
    }

    if (this.fallbackRecognition) {
      const rec = this.fallbackRecognition;
      this.fallbackRecognition = null;
      rec.onend = null;
      rec.onresult = null;
      rec.onerror = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
    }

    await this.closeMicrophone();
    this.callbacks.onVoiceActivity(false, 0);
  }

  private resetInternalTranscript(): void {
    this.committedWords = [];
    this.openWords = [];
    this.tailWords = [];
    this.finalizedFallbackText = '';
    this.lastSpeechEventMs = 0;
  }

  private async openMicrophone(raw: boolean, myEpoch: number): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: raw
        ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        : { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });

    if (!this.running || this.epoch !== myEpoch) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Web Audio API is unavailable.');
    }

    const ctx = new Ctx();
    this.stream = stream;
    this.audioCtx = ctx;

    try {
      await ctx.audioWorklet.addModule('/tinyasr/pcm-worklet.js');
      if (!this.running || this.epoch !== myEpoch) return;

      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'tinyasr-pcm-processor');
      this.workletNode = node;

      node.port.onmessage = (ev: MessageEvent) => {
        if (!this.running || this.epoch !== myEpoch) return;
        const { pcm, rms, peak } = ev.data as { pcm: Float32Array; rms: number; peak: number };
        this.onPcmChunk(pcm, rms, peak, myEpoch);
      };

      src.connect(node);
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      // AudioWorklet unavailable on this browser — keep stream for fallback level meter
      this.workletNode = null;
    }
  }

  private async closeMicrophone(): Promise<void> {
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode = null;
    }

    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      this.analyser = null;
      try {
        await ctx.close();
      } catch {
        // ignore
      }
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  private onPcmChunk(pcm: Float32Array, rms: number, peak: number, myEpoch: number): void {
    this.samplesHeard += pcm.length;
    if (peak > this.maxPeakHeard) this.maxPeakHeard = peak;

    // Official TinyASR safeguard: if 2 seconds of raw mic audio yields silence on a device,
    // automatically reopen with browser audio processing enabled.
    if (this.samplesHeard >= 32000 && this.maxPeakHeard < 0.001 && this.rawMicMode) {
      this.rawMicMode = false;
      this.samplesHeard = 0;
      this.maxPeakHeard = 0;
      void (async () => {
        await this.closeMicrophone();
        if (!this.running || this.epoch !== myEpoch) return;
        try {
          await this.openMicrophone(false, myEpoch);
        } catch {
          // ignore
        }
      })();
      return;
    }

    // Emit smooth real-time voice level (~11 Hz) for equalizer bars
    const now = performance.now();
    if (now - this.lastLevelEmitMs >= 85) {
      this.lastLevelEmitMs = now;
      const level = Math.min(1, rms * 5.2);
      const recentVadSpeech = now - this.lastSpeechEventMs < 900;
      const isSpeaking = recentVadSpeech || level > 0.16;
      this.callbacks.onVoiceActivity(isSpeaking, level);
    }

    if (this.usingFallback) return;

    // Keep rolling ~12 seconds of PCM chunks (300 x 40ms) for seamless language switches / replay
    this.recentAudioChunks.push(pcm.slice());
    if (this.recentAudioChunks.length > 300) {
      this.recentAudioChunks.shift();
    }

    const spec = LANG_TO_PACK[this.lang];
    if (sharedRuntime.isModelLoaded(spec.file)) {
      sharedRuntime.pushAudio(pcm);
    }
  }

  private handleTinyAsrEvents(events: TinyAsrEvent[], reset?: boolean): void {
    if (reset) {
      this.committedWords = [];
      this.openWords = [];
      this.tailWords = [];
    }

    let gotTextUpdate = false;

    for (const ev of events) {
      if (ev.type === 'commit') {
        if (ev.words?.length) {
          this.committedWords.push(...ev.words);
          // Keep rolling window of ~32 recent committed words so song matching stays razor sharp
          if (this.committedWords.length > 32) {
            this.committedWords = this.committedWords.slice(-32);
          }
          this.openWords = [];
          this.tailWords = [];
          this.lastSpeechEventMs = performance.now();
          gotTextUpdate = true;
        }
      } else if (ev.type === 'replace') {
        if (ev.words?.length) {
          this.committedWords = ev.words.slice(-32);
          this.openWords = [];
          this.tailWords = [];
          this.lastSpeechEventMs = performance.now();
          gotTextUpdate = true;
        }
      } else if (ev.type === 'partial') {
        this.openWords = ev.open || [];
        this.tailWords = ev.tail || [];
        if (this.openWords.length > 0 || this.tailWords.length > 0) {
          this.lastSpeechEventMs = performance.now();
          gotTextUpdate = true;
        }
      } else if (ev.type === 'eou') {
        if (ev.p > 0.65) {
          this.lastSpeechEventMs = 0;
        }
      }
    }

    if (!gotTextUpdate) return;

    const allWords = [...this.committedWords, ...this.openWords, ...this.tailWords];
    const fullText = joinWords(allWords);
    const partialChunk = joinWords([...this.openWords, ...this.tailWords]);
    const latestCommitTail = joinWords(this.committedWords.slice(-8));
    const latestChunk = partialChunk || latestCommitTail || fullText;

    if (fullText) {
      this.callbacks.onTranscript(fullText, latestChunk);
    }
  }

  private activateFallback(myEpoch: number): void {
    this.usingFallback = true;
    this.callbacks.onModelProgress?.({
      stage: 'fallback',
      percent: 100,
      label: 'Using browser voice recognition',
    });

    // If AudioWorklet didn't load, drive equalizer bars from an AnalyserNode
    if (!this.workletNode && this.stream && this.audioCtx) {
      try {
        const src = this.audioCtx.createMediaStreamSource(this.stream);
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.72;
        src.connect(this.analyser);
        const data = new Uint8Array(this.analyser.frequencyBinCount);
        this.fallbackLevelTimer = window.setInterval(() => {
          if (!this.running || this.epoch !== myEpoch || !this.analyser) return;
          this.analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i += 1) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const level = Math.min(1, Math.sqrt(sumSq / data.length) * 4.5);
          this.callbacks.onVoiceActivity(level > 0.14, level);
        }, 95);
      } catch {
        // non-fatal
      }
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      this.callbacks.onEngineReady('web-audio');
      this.callbacks.onSpeechUnsupported?.();
      return;
    }

    this.callbacks.onEngineReady('web-speech');

    const launch = () => {
      if (!this.running || this.epoch !== myEpoch) return;
      const rec = new Ctor();
      rec.lang = FALLBACK_SPEECH_LANG[this.lang];
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (ev) => {
        if (!this.running || this.epoch !== myEpoch) return;
        let interim = '';
        let latestFinal = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const res = ev.results[i];
          const text = res[0]?.transcript?.trim() || '';
          if (!text) continue;
          if (res.isFinal) {
            latestFinal = `${latestFinal} ${text}`.trim();
          } else {
            interim = `${interim} ${text}`.trim();
          }
        }
        if (latestFinal) {
          const combined = `${this.finalizedFallbackText} ${latestFinal}`.trim();
          this.finalizedFallbackText = combined.split(/\s+/).slice(-28).join(' ');
        }
        const full = `${this.finalizedFallbackText} ${interim}`.trim();
        const chunk = (interim || latestFinal).trim();
        if (full) {
          this.callbacks.onTranscript(full, chunk || full);
        }
      };

      rec.onerror = (ev) => {
        if (!this.running || this.epoch !== myEpoch) return;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          this.callbacks.onError(
            'Voice recognition is blocked on this browser. You can still type a song or lyric below.',
          );
        }
      };

      rec.onend = () => {
        if (!this.running || this.epoch !== myEpoch) return;
        window.setTimeout(() => {
          if (this.running && this.epoch === myEpoch) launch();
        }, 250);
      };

      this.fallbackRecognition = rec;
      try {
        rec.start();
      } catch {
        window.setTimeout(() => {
          if (this.running && this.epoch === myEpoch) launch();
        }, 600);
      }
    };

    launch();
  }
}
