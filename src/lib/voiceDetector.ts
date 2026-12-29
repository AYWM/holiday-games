import { MicVAD } from '@ricky0123/vad-web';

export type VoiceLang = 'en-IN' | 'hi-IN' | 'en-US';

export interface VoiceDetectorCallbacks {
  onVoiceActivity: (isSpeaking: boolean, level: number) => void;
  onTranscript: (fullText: string, latestChunk: string) => void;
  onEngineReady: (engine: 'silero-vad' | 'web-audio') => void;
  onSpeechUnsupported?: () => void;
  onError: (message: string) => void;
}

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
 * Combines the open-source Silero VAD neural model (@ricky0123/vad-web via ONNX Runtime Web)
 * with continuous Web Speech recognition and a zero-dependency Web Audio RMS fallback
 * so car/background noise is filtered out and sung words stream smoothly.
 */
export class SingingVoiceDetector {
  private vad: MicVAD | null = null;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelTimer: number | null = null;
  private recognition: SpeechRecognitionLike | null = null;
  private running = false;
  private vadSpeaking = false;
  private finalizedText = '';
  private lang: VoiceLang = 'en-IN';
  private callbacks: VoiceDetectorCallbacks;

  constructor(callbacks: VoiceDetectorCallbacks) {
    this.callbacks = callbacks;
  }

  public async start(lang: VoiceLang): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.lang = lang;
    this.finalizedText = '';
    this.vadSpeaking = false;

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      this.running = false;
      this.callbacks.onError(
        'Microphone permission was denied. Allow mic access or type a song line below.',
      );
      return;
    }

    // Start lightweight Web Audio level meter for smooth real-time visual bars
    this.startLevelMeter(this.stream);

    // Start Silero VAD (open-source neural voice activity detector) with automatic Web Audio fallback
    let sileroLoaded = false;
    try {
      const sharedStream = this.stream;
      this.vad = await MicVAD.new({
        model: 'v5',
        baseAssetPath: '/vad/',
        onnxWASMBasePath: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/',
        positiveSpeechThreshold: 0.45,
        negativeSpeechThreshold: 0.3,
        minSpeechMs: 180,
        redemptionMs: 550,
        getStream: async () => sharedStream,
        pauseStream: async () => {},
        resumeStream: async () => sharedStream,
        onSpeechStart: () => {
          this.vadSpeaking = true;
        },
        onSpeechEnd: () => {
          this.vadSpeaking = false;
        },
        onVADMisfire: () => {
          this.vadSpeaking = false;
        },
      });

      if (!this.running) {
        await this.vad.destroy();
        this.vad = null;
        return;
      }

      await this.vad.start();
      sileroLoaded = true;
      this.callbacks.onEngineReady('silero-vad');
    } catch {
      // Graceful fallback to Web Audio voice-band RMS detection
      if (this.running) {
        this.callbacks.onEngineReady('web-audio');
      }
    }

    // If Silero didn't initialize, mark flag so level meter drives voice state
    if (!sileroLoaded) {
      this.vad = null;
    }

    // Start continuous speech-to-text recognition for sung words
    this.startSpeechRecognition();
  }

  public setLanguage(lang: VoiceLang): void {
    if (this.lang === lang) return;
    this.lang = lang;
    if (this.running && this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore restart race
      }
    }
  }

  public resetTranscript(): void {
    this.finalizedText = '';
  }

  public async stop(): Promise<void> {
    this.running = false;
    this.vadSpeaking = false;

    if (this.levelTimer !== null) {
      window.clearInterval(this.levelTimer);
      this.levelTimer = null;
    }

    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      rec.onend = null;
      rec.onresult = null;
      rec.onerror = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
    }

    if (this.vad) {
      const v = this.vad;
      this.vad = null;
      try {
        await v.destroy();
      } catch {
        // ignore
      }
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

    this.callbacks.onVoiceActivity(false, 0);
  }

  private startLevelMeter(stream: MediaStream): void {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.audioCtx = new Ctx();
      const source = this.audioCtx.createMediaStreamSource(stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      source.connect(this.analyser);

      const data = new Uint8Array(this.analyser.frequencyBinCount);
      this.levelTimer = window.setInterval(() => {
        if (!this.running || !this.analyser) return;
        this.analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i += 1) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const level = Math.min(1, rms * 4.5);
        const isActive = this.vad ? this.vadSpeaking || level > 0.22 : level > 0.14;
        this.callbacks.onVoiceActivity(isActive, level);
      }, 95);
    } catch {
      // Non-fatal: continue without level meter
    }
  }

  private startSpeechRecognition(): void {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      this.callbacks.onSpeechUnsupported?.();
      return;
    }

    const launch = () => {
      if (!this.running) return;
      const rec = new Ctor();
      rec.lang = this.lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (ev) => {
        if (!this.running) return;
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
          // Keep rolling window of most recent ~28 words so detection stays sharp
          const combined = `${this.finalizedText} ${latestFinal}`.trim();
          const words = combined.split(/\s+/);
          this.finalizedText = words.slice(-28).join(' ');
        }
        const full = `${this.finalizedText} ${interim}`.trim();
        const chunk = (interim || latestFinal).trim();
        if (full) {
          this.callbacks.onTranscript(full, chunk || full);
        }
      };

      rec.onerror = (ev) => {
        if (!this.running) return;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          this.callbacks.onError(
            'Voice recognition is blocked on this browser. You can still type a song or lyric below.',
          );
        }
      };

      rec.onend = () => {
        if (!this.running) return;
        window.setTimeout(() => {
          if (this.running) launch();
        }, 250);
      };

      this.recognition = rec;
      try {
        rec.start();
      } catch {
        // Retry slightly later if mic handoff is settling
        window.setTimeout(() => {
          if (this.running) launch();
        }, 600);
      }
    };

    launch();
  }
}
