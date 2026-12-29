// Gentle, warm acoustic Web Audio chimes with zero external audio files

let audioCtx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function setSoundMuted(value: boolean): void {
  muted = value;
}

export function isSoundMuted(): boolean {
  return muted;
}

function playTone(
  freq: number,
  duration: number,
  delay = 0,
  type: OscillatorType = 'sine',
  peak = 0.14,
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playCelebrateChime(): void {
  // Warm sunlit major ninth arpeggio (C5 - E5 - G5 - D6)
  playTone(523.25, 0.28, 0.0, 'triangle', 0.14);
  playTone(659.25, 0.28, 0.08, 'triangle', 0.14);
  playTone(783.99, 0.34, 0.16, 'triangle', 0.15);
  playTone(1046.5, 0.5, 0.25, 'sine', 0.13);
}

export function playSpinChime(): void {
  playTone(440, 0.12, 0.0, 'sine', 0.1);
  playTone(554.37, 0.14, 0.07, 'sine', 0.1);
  playTone(659.25, 0.22, 0.14, 'triangle', 0.12);
}

export function playTick(): void {
  playTone(880, 0.07, 0, 'sine', 0.08);
}

export function playTimeUpChime(): void {
  playTone(440, 0.22, 0, 'triangle', 0.13);
  playTone(349.23, 0.38, 0.18, 'triangle', 0.13);
}

export function playSoftPop(): void {
  playTone(620, 0.09, 0, 'sine', 0.08);
}
