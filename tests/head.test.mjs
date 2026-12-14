import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { VoiceTrack } from "../public/wool-voice.js";
import { HeadPose } from "../public/head-motion.js";
import { headGrid } from "../public/head-stage.js";
import { validateRig } from "../public/character.js";

function clip() {
  const data = readFileSync(
    new URL("../public/audio/juni.wav", import.meta.url),
  );
  return Float32Array.from(
    new Int16Array(data.buffer, data.byteOffset + 44, (data.length - 44) / 2),
    (n) => n / 32768,
  );
}
test("quiet, steady tones and short transients do not cause gestures", () => {
  const t = new VoiceTrack();
  const signal = new Float32Array(24000 * 5);
  signal[3000] = 1;
  for (let i = 24000; i < 72000; i++)
    signal[i] = 0.25 * Math.sin((2 * Math.PI * 330 * i) / 24000);
  t.append(signal, 0);
  assert.deepEqual(t.head.events, []);
  assert.deepEqual(t.pose(4.9), { pitch: 0, roll: 0 });
});
test("the same cues occur on the same playback clock with live packets and complete files", () => {
  const pcm = clip(),
    file = new VoiceTrack(),
    stream = new VoiceTrack(),
    origin = 0.51;
  file.append(pcm, origin, 1.18);
  for (let i = 0; i < pcm.length; i += 480) {
    stream.append(pcm.subarray(i, i + 480), origin + i / 24000, 1.18);
    const now = origin + i / 24000 - 0.135;
    assert.deepEqual(stream.pose(now), file.pose(now));
  }
  assert.deepEqual(file.head.events, stream.head.events);
  assert.equal(file.head.events.length, 3);
  assert.ok(file.head.events[1].at - file.head.events[0].at > 5);
  assert.deepEqual(file.pose(origin + 21), { pitch: 0, roll: 0 });
});
test("small smooth excursions settle even when interrupted", () => {
  const track = new VoiceTrack(),
    state = new HeadPose();
  track.append(clip(), 0, 1.18);
  let prev = 0,
    max = 0;
  for (let i = 0; i < 1250; i++) {
    const target = track.pose(i / 60);
    assert.ok(
      target.pitch >= 0 &&
        target.pitch <= 2.13 &&
        Math.abs(target.roll) <= 1.19,
    );
    const { pitch } = state.update(target, 1 / 60);
    assert.ok(Math.abs(prev - pitch) < 0.15);
    max = Math.max(max, pitch);
    prev = pitch;
  }
  assert.ok(max > 1.95 && max <= 2.13);
  for (let i = 0; i < 60; i++) state.update({ pitch: 1, roll: 0.5 }, 1 / 60);
  assert.ok(state.update(null, 1 / 60).pitch > 0.8);
  for (let i = 0; i < 60; i++) state.update(null, 1 / 60);
  assert.equal(state.pitch, 0);
  assert.equal(state.roll, 0);
});
test("neck joint pins the shoulders and carries the mouth and eyes", () => {
  const rig = JSON.parse(
    readFileSync(
      new URL("../public/characters/clay/character.json", import.meta.url),
    ),
  );
  const { vertices } = headGrid(rig.head, 1254, 1254);
  for (let i = 0; i < vertices.length; i += 4) {
    const y = vertices[i + 1] * 1254,
      weight = vertices[i + 3];
    if (y > rig.head.lockY) assert.equal(weight, 0);
    if (y < rig.mouth.y + 35) assert.equal(weight, 1);
  }
  assert.throws(() =>
    validateRig({ ...rig, head: { ...rig.head, lockY: 240 } }, 1254, 1254),
  );
});

test("breathing leaves the face rigid, moves the shoulders and anchors the hem", () => {
  const rig = JSON.parse(
    readFileSync(
      new URL("../public/characters/clay/character.json", import.meta.url),
    ),
  );
  const { vertices, breathing } = headGrid(rig.head, 1254, 1254);
  let shoulder = 0;
  for (let i = 0; i < vertices.length; i += 4) {
    const v = vertices[i + 1],
      dx = breathing[i / 2],
      dy = breathing[i / 2 + 1];
    if (v <= 0.52) {
      assert.ok(Math.abs(dx) < 1e-8);
      assert.ok(Math.abs(dy + 0.0022) < 1e-7);
    }
    if (v === 1) assert.equal(Math.abs(dx) + Math.abs(dy), 0);
    if (v > 0.65) shoulder = Math.max(shoulder, -dy);
  }
  assert.ok(shoulder > 0.006 && shoulder < 0.009);
});
test("idle breathing is independent of speech timestamps and fades without restarting", () => {
  const pose = new HeadPose();
  for (let i = 0; i < 100; i++)
    assert.equal(pose.update(null, 1 / 60, false, false).breath, 0);
  let last = 0,
    idlePeak = 0,
    speechPeak = 0;
  for (let i = 0; i < 720; i++) {
    const active = i >= 102 && i < 400;
    const v = pose.update(null, 1 / 60, active && i % 12 !== 0, true).breath;
    assert.ok(Math.abs(v - last) < 0.025);
    if (i < 100) idlePeak = Math.max(idlePeak, v);
    if (i > 240 && i < 400) speechPeak = Math.max(speechPeak, v);
    assert.ok(v >= 0 && v <= 1);
    last = v;
  }
  assert.ok(idlePeak > 0.85 && speechPeak < 0.14);
  for (let i = 0; i < 270; i++) pose.update(null, 1 / 60, false, false);
  assert.equal(pose.breath, 0);
});
test("seeks, pauses and mid-word stops cannot snap the head", () => {
  for (const fps of [24, 30, 60, 120]) {
    const pose = new HeadPose();
    for (let i = 0; i < fps * 6; i++) {
      const t = i / fps;
      const aim =
        t < 1
          ? { pitch: 2.13, roll: 1.19 }
          : t < 1.42
            ? null
            : t < 2.5
              ? { pitch: 1.36, roll: -0.99 }
              : null;
      const { pitch, roll, breath } = pose;
      pose.update(aim, 1 / fps, !!aim, t < 2.75);
      assert.ok(Math.abs(pose.pitch - pitch) < 8.65 / fps);
      assert.ok(Math.abs(pose.roll - roll) < 4.25 / fps);
      assert.ok(Math.abs(pose.breath - breath) < 1.6 / fps);
    }
    assert.equal(pose.pitch, 0);
    assert.equal(pose.roll, 0);
  }
});
