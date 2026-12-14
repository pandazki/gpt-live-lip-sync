import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  offsetAt,
  partMesh,
  partSteps,
  PartMotion,
  validateParts,
} from "../public/parts.js";

const load = (id) =>
  JSON.parse(
    readFileSync(
      new URL(
        "../public/characters/" + id + "/character.json",
        import.meta.url,
      ),
    ),
  ).parts;
const clay = load("clay"),
  star = load("star");
const fake = {
  id: "ribbon",
  label: "丝带",
  driver: "manual",
  regions: [{ rect: [45, 55, 20, 10], feather: [10, 10], move: [2, 0] }],
};
test("parts accept new features and arbitrary counts without character switches", () => {
  const parts = Array.from({ length: 80 }, (_, i) => ({
    ...fake,
    id: "ribbon-" + i,
  }));
  validateParts(parts, 128, 128);
  const rig = new PartMotion(parts),
    mesh = partMesh(parts, 128, 128, 32);
  rig.set("ribbon-79", 0.5);
  assert.ok(mesh.update(rig.update(1 / 60, null, 0, 0)));
  assert.equal(mesh.data[(15 * 33 + 14) * 2], 1);
  assert.equal(mesh.update(rig.values), false);
  rig.set("ribbon-79", null);
  assert.ok(mesh.update(rig.update(1 / 60, null, 0, 0)));
  assert.ok(mesh.data.every((x) => x === 0));
  assert.throws(() => rig.set("ribbon-79", -1));
  assert.throws(() => rig.preview("missing"));
});
test("invalid ids, regions, transforms and swatches are rejected", () => {
  const invalid = (parts) =>
    assert.throws(() => validateParts(parts, 128, 128));
  for (const v of [
    null,
    {},
    [fake, fake],
    [{ ...fake, driver: "loudness" }],
    [{ ...fake, regions: [] }],
  ])
    invalid(v);
  for (const bad of [
    { rect: [1, 1, 45, 129] },
    { feather: [0, 3] },
    { slant: NaN },
    { pivot: [-1, 2] },
    { move: [0, Infinity] },
    { rotate: 55 },
    { scale: [1, 0] },
    { shape: "none" },
    { swatch: [1, 1, 30, 132] },
    { extra: 5 },
  ]) {
    invalid([{ ...fake, regions: [{ ...fake.regions[0], ...bad }] }]);
  }
});
test("pivots and neighboring features stay pinned at full deflection", () => {
  for (const r of [...clay[2].regions, ...star[2].regions]) {
    assert.ok(offsetAt(r, ...r.pivot).every((v) => v === 0));
  }
  assert.ok(offsetAt(clay[2].regions[0], 411, 698)[0] < -7);
  assert.ok(offsetAt(star[2].regions[0], 625, 34)[0] > 14);
  assert.ok(offsetAt(clay[2].regions[0], 464, 620).every((v) => v === 0));
  assert.ok(offsetAt(star[0].regions[0], 560, 514).every((v) => v === 0));
  assert.ok(offsetAt(clay[0].regions[0], 586, 505).every((v) => v === 0));
});
test("both rigs can share cues, including damped lag after a tilt", () => {
  const a = new PartMotion(clay),
    b = new PartMotion(star);
  const traces = [[], [], []];
  for (let i = 0; i < 240; i++) {
    const pose = {
      pitch: i > 50 && i < 80 ? 1 : 0,
      roll: i > 50 && i < 80 ? 0.4 : 0,
    };
    const first = a.update(1 / 60, pose, 0, 0);
    assert.deepEqual(first, b.update(1 / 60, pose, 0, 0));
    first.forEach((v, j) => traces[j].push(v));
  }
  const [blink, brow, swing] = traces;
  assert.ok(blink.filter((v) => v > 0.9).length >= 2);
  assert.ok(brow[75] > 0.5 && brow.at(-1) === 0);
  assert.ok(Math.min(...swing) < -0.6 && Math.max(...swing) > 0.4);
  assert.equal(swing.at(-1), 0);
});
test("one-shot previews return to exact rest with automatic motion off", () => {
  for (const fps of [24, 30, 60, 120]) {
    const rig = new PartMotion(clay);
    for (const { id } of clay) rig.enable(id, false);
    for (let i = 0; i < fps; i++) rig.update(1 / fps, { pitch: 1 }, 1, 0);
    for (const [j, { id }] of clay.entries()) {
      let peak = 0;
      rig.preview(id);
      for (let i = 0; i < fps * 2; i++) {
        const values = rig.update(1 / fps, { pitch: 1 }, 0.8, 0);
        peak = Math.max(peak, values[j]);
        assert.ok(values.every((v, k) => k === j || v === 0));
      }
      assert.ok(peak > 0.8);
      assert.ok(rig.values.every((v) => v === 0));
    }
  }
});
test("the bundled rigs never invert triangles at the extremes of combined motion", () => {
  const step = 1254 / partSteps,
    row = (partSteps + 1) * 2;
  for (const parts of [clay, star]) {
    const mesh = partMesh(parts, 1254, 1254, partSteps);
    const d = mesh.data;
    function area(i, j, u, v) {
      return (
        (step + d[j] - d[i]) * (step + d[v + 1] - d[u + 1]) -
        (d[j + 1] - d[i + 1]) * (d[v] - d[u])
      );
    }
    for (const blink of [0, 0.5, 1])
      for (const accent of [0, 1])
        for (const swing of [-1, 0, 1]) {
          mesh.update([blink, accent, swing]);
          let min = Infinity;
          for (let y = 0; y < partSteps; y++)
            for (let x = 0; x < partSteps; x++) {
              const k = y * row + 2 * x,
                a = k + 2,
                b = k + row,
                c = b + 2;
              min = Math.min(min, area(k, a, k, b), area(b, c, a, c));
            }
          assert.ok(min > 0.05 * step * step);
        }
  }
});
