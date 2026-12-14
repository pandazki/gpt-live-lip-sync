import { test } from "node:test";
import assert from "node:assert/strict";
import { VoiceTrack } from "../public/wool-voice.js";
import { articulate } from "../public/wool-stage.js";
const tone = Float32Array.from(
  { length: 12000 },
  (_, i) => 0.25 * Math.sin((i * 2 * Math.PI * 730) / 24000),
);
test("packet boundaries do not change the envelopes", () => {
  const whole = new VoiceTrack(),
    chunks = new VoiceTrack();
  whole.append(tone, 1.5);
  for (let i = 0; i < tone.length; i += 353)
    chunks.append(tone.subarray(i, i + 353), 1.5 + i / 24000);
  for (let i = 0; i <= 60; i++)
    assert.deepEqual(
      whole.sample(1.45 + i / 100),
      chunks.sample(1.45 + i / 100),
    );
});
test("silent gaps, pre-roll and tail have no jaw motion", () => {
  const t = new VoiceTrack();
  t.append(tone, 0.3);
  t.append(tone, 1.3);
  for (const at of [0.1, 1.04, 1.95]) assert.equal(t.sample(at).open, 0);
  for (const at of [0.55, 1.55]) assert.ok(t.sample(at).open > 0.6);
});
test("mouth weights form a convex blend across rapid transitions", () => {
  const t = new VoiceTrack();
  t.append(tone, 0);
  for (let i = 0; i < 140; i++) {
    const f = articulate(t.sample(i / 240), 1.25, i / 140);
    assert.equal(f.weights.length, 6);
    assert.ok(f.weights.every((x) => x >= 0 && x <= 1));
    assert.ok(Math.abs(f.weights.reduce((a, b) => a + b) - 1) < 1e-6);
  }
  assert.equal(articulate(t.sample(1), 1, 1).weights[5], 1);
});
