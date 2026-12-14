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
    const { pitch, roll } = track.pose(i / 60);
    assert.ok(pitch >= 0 && pitch <= 1.18 && Math.abs(roll) <= 0.66);
    assert.ok(Math.abs(prev - pitch) < 0.12);
    max = Math.max(max, pitch);
    prev = pitch;
  }
  assert.ok(max > 0);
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
