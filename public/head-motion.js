// Analysis frames are 10 ms long. Treat a pause as permission to look
// for one accent. Loudness alone never sets the pose.
const QUIET = 38,
  WINDOW = 98,
  COOLDOWN = 525;
// Scale the gesture, keeping cue detection, timing and speed limits independent.
const SPEECH_ANGLE_GAIN = 1.12;
const voiced = (f) => f && f.level > 0.3 && f.hiss < 0.55 && f.db > -41;
const ease = (t) =>
  t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 + t * (-15 + 6 * t));
const neutral = Object.freeze({ pitch: 0, roll: 0 });
const pulse = (t, rise, fall) =>
  t < rise ? ease(t / rise) : ease((rise + fall - t) / fall);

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
    if (t >= 1.65) return neutral;
    // A short dip and slower recovery. The small neck tilt settles last.
    const { turn, strength } = event;
    const k = strength * SPEECH_ANGLE_GAIN;
    return {
      pitch: k * (turn ? 1.9 : 1.21) * pulse(t, 0.4, 0.86),
      roll: k * (turn ? 1.06 : -0.88) * pulse(t - 0.045, 0.55, 1.04),
    };
  }
}

// One continuous respiratory cycle across idle, listening and speaking.
// Speech changes only the depth of the breath. Keep its phase independent
// of the audio clock, including across a new clip or a disconnected call.
export class Breath {
  phase = 0;
  hold = 0;
  drive = 0;
  depth = 0;
  advance(dt, speaking, enabled) {
    const step = Math.min(0.08, Math.max(0, dt));
    if (!enabled && this.depth === 0) return 0;
    this.phase = (this.phase + step) % 4.65;
    this.hold = speaking ? 0.62 : Math.max(0, this.hold - step);
    const target = !enabled ? 0 : this.hold > 0 ? 0.12 : 1;
    // Two stages keep the position and velocity continuous when the
    // speaker changes. Don't inhale between adjacent syllables.
    const response = 1 - Math.exp(-step / (target === 1 ? 0.42 : 0.33));
    this.drive += response * (target - this.drive);
    this.depth += response * (this.drive - this.depth);
    if (!enabled && this.depth < 0.0004) this.depth = this.drive = 0;
    return this.depth * pulse(this.phase, 1.73, 2.72);
  }
}

// Smooth a stop, a playback change or a user toggle without driving the
// head from the frame rate. Angles are expressed in degrees.
export class HeadPose {
  pitch = 0;
  roll = 0;
  breath = 0;
  breathing = new Breath();
  pitchGoal = 0;
  rollGoal = 0;
  update(target, dt, speaking = false, breathe = false) {
    this.breath = this.breathing.advance(dt, speaking, breathe);
    const { pitch, roll } = target || neutral;
    // Limit rotation speed even if a playback seek or an interrupted
    // syllable changes the target pose instantly.
    const step = Math.min(0.08, Math.max(0, dt));
    const k = 1 - Math.exp(-step / 0.052);
    const limit = (delta, rate) =>
      Math.max(-rate * step, Math.min(rate * step, delta));
    this.pitchGoal += limit(k * (pitch - this.pitchGoal), 8.6);
    this.rollGoal += limit(k * (roll - this.rollGoal), 4.2);
    this.pitch += k * (this.pitchGoal - this.pitch);
    this.roll += k * (this.rollGoal - this.roll);
    if (Math.abs(this.pitch) < 0.0005 && !pitch) this.pitch = 0;
    if (Math.abs(this.roll) < 0.0005 && !roll) this.roll = 0;
    return this;
  }
}
