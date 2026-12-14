// Analysis frames are 10 ms long. Treat a pause as permission to look
// for one accent. Loudness alone never sets the pose.
const QUIET = 38,
  WINDOW = 98,
  COOLDOWN = 525;
const voiced = (f) => f && f.level > 0.3 && f.hiss < 0.55 && f.db > -41;
const ease = (t) =>
  t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 + t * (-15 + 6 * t));
const neutral = Object.freeze({ pitch: 0, roll: 0 });
const pulse = (t, rise, fall) =>
  t < rise ? ease(t / rise) : 1 - ease((t - rise) / fall);

export class HeadMotion {
  constructor() {
    this.lastVoice = -Infinity;
    this.start = -Infinity;
    this.events = [];
    this.lastAccent = -Infinity;
  }
  observe(frames) {
    const i = frames.length - 1,
      f = frames[i];
    if (!voiced(f)) return;
    const gap = i - this.lastVoice;
    this.lastVoice = i;
    if (gap >= QUIET) {
      this.start = i;
      this.turn = gap >= 95;
    }
    const age = i - this.start;
    if (age < 18 || age > WINDOW || i - this.lastAccent < COOLDOWN) return;
    // A sustained, rising vowel after a softer voiced stretch. Requiring
    // voiced samples on both sides rejects isolated clicks and noise bursts.
    let early = 0,
      late = 0,
      n = 0;
    for (let k = i - 18; k <= i - 8; k++) {
      if (voiced(frames[k])) {
        early += frames[k].db;
        n++;
      }
    }
    if (n < 4) return;
    for (let k = i - 5; k <= i; k++) {
      if (!voiced(frames[k])) return;
      late += frames[k].db;
    }
    const change = late / 6 - early / n;
    if (change < 4.2 || late / 6 < -29) return;
    this.events.push({
      at: i * 0.01 - 0.09,
      turn: this.turn,
      strength: 0.77 + 0.23 * ease((change - 4.2) / 7),
    });
    this.lastAccent = i;
    this.start = -Infinity;
  }
  pose(seconds) {
    const event = this.events.findLast((e) => e.at <= seconds);
    if (!event) return neutral;
    const t = seconds - event.at;
    if (t >= 1.48) return neutral;
    // A short dip and slower recovery. The small neck tilt settles last.
    const { turn, strength: k } = event;
    return {
      pitch: k * (turn ? 1.18 : 0.75) * pulse(t, 0.32, 0.78),
      roll: k * (turn ? 0.66 : -0.55) * pulse(t - 0.045, 0.48, 0.95),
    };
  }
}

// Smooth a stop, a playback change or a user toggle without driving the
// head from the frame rate. Angles are expressed in degrees.
export class HeadPose {
  pitch = 0;
  roll = 0;
  update(target, dt) {
    const { pitch, roll } = target || neutral;
    const k = 1 - Math.exp(-Math.max(0, dt) / (target ? 0.046 : 0.115));
    this.pitch += k * (pitch - this.pitch);
    this.roll += k * (roll - this.roll);
    if (Math.abs(this.pitch) < 0.0005 && !pitch) this.pitch = 0;
    if (Math.abs(this.roll) < 0.0005 && !roll) this.roll = 0;
    return this;
  }
}
