import { HeadMotion } from "./head-motion.js";
// Streaming mono PCM, 24 kHz. All timestamps are seconds on the playback clock.
const RATE = 24000,
  HOP = 240,
  SIZE = 1024,
  STEP = HOP / RATE;
const cut = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => {
  x = cut(x);
  return x * x * (3 - 2 * x);
};
const restful = Object.freeze({
  open: 0,
  round: 0,
  wide: 0,
  level: 0,
  hiss: 0,
});
const hann = Float32Array.from(
  { length: SIZE },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (SIZE - 1)),
);
const twiddle = Float32Array.from({ length: SIZE }, (_, i) =>
  Math.sin((2 * Math.PI * i) / SIZE),
);
const order = Uint16Array.from({ length: SIZE }, (_, n) => {
  let r = 0;
  for (let j = 1; j < SIZE; j *= 2) {
    r = r * 2 + (n & 1);
    n >>= 1;
  }
  return r;
});

// An in-place radix-2 FFT with a fixed window, no library or learned weights.
function spectrum(wave, x, y) {
  for (let i = 0; i < SIZE; i++) {
    x[order[i]] = wave[i] * hann[i];
    y[i] = 0;
  }
  for (let h = 1; h < SIZE; h *= 2) {
    let stride = SIZE / (2 * h);
    for (let k = 0; k < h; k++) {
      const c = twiddle[k * stride + SIZE / 4],
        s = -twiddle[k * stride];
      for (let i = k; i < SIZE; i += 2 * h) {
        const j = i + h,
          p = x[j] * c - y[j] * s,
          q = x[j] * s + y[j] * c;
        x[j] = x[i] - p;
        y[j] = y[i] - q;
        x[i] += p;
        y[i] += q;
      }
    }
  }
}
class Meter {
  constructor() {
    this.x = new Float32Array(SIZE);
    this.y = new Float32Array(SIZE);
    this.wave = new Float32Array(SIZE);
    this.filled = SIZE - HOP;
    this.ref = -24;
    this.gate = false;
  }
  extract() {
    const { x, y, wave } = this;
    let rms = 0;
    for (let i = SIZE - HOP * 2; i < SIZE; i++) rms += wave[i] ** 2;
    const db = 10 * Math.log10(rms / (HOP * 2) + 1e-12);
    this.ref = Math.max(-36, this.ref - 0.036, Math.min(-10, db));
    const threshold = Math.max(-55, this.ref - 33);
    this.gate = db > threshold + (this.gate ? 0 : 4);
    if (!this.gate) return restful;
    spectrum(wave, x, y);
    // Independent low/formant/sibilant bands. These give expression cues,
    // not phonetic labels; pitch alone must not decide how wide to open.
    let low = 0,
      vowel = 0,
      front = 0,
      air = 0;
    for (let i = 4; i < 355; i++) {
      const hz = (i * RATE) / SIZE;
      const e = Math.sqrt(x[i] * x[i] + y[i] * y[i]);
      if (hz < 510) low += e;
      else if (hz < 1190) vowel += e;
      else if (hz < 3250) front += e;
      else air += e;
    }
    const sum = low + vowel + front + air + 1e-8;
    const hiss = ease((air / sum - 0.26) / 0.47);
    const level = ease((db - threshold) / (this.ref - threshold - 1));
    const resonant = ease((vowel / (vowel + low + 0.00001) - 0.22) / 0.54);
    const wide = ease((front / sum - 0.13) / 0.4);
    const round =
      ease(((low + 0.5 * vowel) / sum - 0.28) / 0.4) * (1 - 0.7 * resonant);
    const open =
      level *
      (1 - hiss * 0.84) *
      (0.34 + 0.54 * resonant + 0.17 * round + 0.1 * wide);
    return { open: cut(open), round, wide, level, hiss, db };
  }
}
export class VoiceTrack {
  constructor() {
    this.meter = new Meter();
    this.frames = [];
    this.origin = null;
    this.head = new HeadMotion();
    this.count = 0;
  }
  append(pcm, at, gain = 1) {
    if (this.origin === null) this.origin = at;
    const gap = Math.round((at - this.origin) * RATE) - this.count;
    if (gap > 0) this.consume(new Float32Array(gap), 1);
    this.consume(pcm, gain);
  }
  consume(data, gain) {
    const m = this.meter;
    for (let i = 0; i < data.length;) {
      const n = Math.min(SIZE - m.filled, data.length - i);
      for (let j = 0; j < n; j++) m.wave[m.filled++] = data[i++] * gain;
      this.count += n;
      if (m.filled === SIZE) {
        this.frames.push(m.extract());
        this.head.observe(this.frames);
        m.wave.copyWithin(0, HOP);
        m.filled = SIZE - HOP;
      }
    }
  }
  pose(at) {
    return this.head.pose(at - this.origin);
  }
  sample(at) {
    if (this.origin === null || at < this.origin - 0.065) return restful;
    // A symmetric filter uses the audio already queued at the speaker.
    // Fast closures and slower rounding keep tiny noisy sounds from flickering.
    const pos = (at - this.origin) / STEP + 0.8;
    let jaw = 0,
      jawSum = 0,
      tone = 0,
      wide = 0,
      round = 0,
      hiss = 0,
      level = 0;
    for (let i = Math.floor(pos) - 10; i <= Math.ceil(pos) + 10; i++) {
      const f = this.frames[i] || restful,
        delta = i - pos;
      const w = Math.exp((-0.5 * delta * delta) / 10.8);
      const color = Math.exp((-0.5 * delta * delta) / 22) * f.level;
      jaw += w * f.open;
      jawSum += w;
      level += w * f.level;
      round += color * f.round;
      wide += color * f.wide;
      hiss += color * f.hiss;
      tone += color;
    }
    level /= jawSum;
    if (level < 0.012 || tone < 1e-6) return restful;
    const gate = ease((level - 0.012) / 0.11);
    return {
      open: gate * cut((jaw / jawSum) * 1.13),
      level: gate * level,
      wide: wide / tone,
      round: round / tone,
      hiss: hiss / tone,
    };
  }
}
