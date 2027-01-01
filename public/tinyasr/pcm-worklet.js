// AudioWorkletProcessor that downsamples native mic audio (44.1/48 kHz) to 16 kHz mono float32
// in 40 ms (640-sample) chunks for Telegram TinyASR, while computing smooth RMS voice energy.
class TinyAsrPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0;
    this.prevRaw = 0;
    this.prevFilt = 0;
    this.out = [];
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel || channel.length === 0) return true;

    const r = this.ratio;
    const n = channel.length;
    const filtered = new Float32Array(n);

    for (let j = 0; j < n; j += 1) {
      const a = j > 0 ? channel[j - 1] : this.prevRaw;
      const b = channel[j];
      const d = j + 1 < n ? channel[j + 1] : channel[j];
      filtered[j] = r >= 2 ? (a + b + d) / 3 : b;
    }

    let t = this.pos;
    while (t < n - 1) {
      const k = Math.floor(t);
      const frac = t - k;
      const left = k < 0 ? this.prevFilt : filtered[k];
      this.out.push(left + (filtered[k + 1] - left) * frac);
      t += r;
    }

    this.pos = t - n;
    this.prevRaw = channel[n - 1];
    this.prevFilt = filtered[n - 1];

    if (this.out.length >= 640) {
      const chunk = Float32Array.from(this.out);
      this.out = [];
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < chunk.length; i += 1) {
        const v = chunk[i];
        sumSq += v * v;
        const abs = v < 0 ? -v : v;
        if (abs > peak) peak = abs;
      }
      const rms = Math.sqrt(sumSq / chunk.length);
      this.port.postMessage({ pcm: chunk, rms, peak }, [chunk.buffer]);
    }

    return true;
  }
}

registerProcessor('tinyasr-pcm-processor', TinyAsrPcmProcessor);
