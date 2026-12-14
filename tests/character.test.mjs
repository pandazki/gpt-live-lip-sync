import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { validateRig, rigId, tracePatch } from "../public/character.js";
for (const id of ["star", "clay"])
  test(`the ${id} character passes the import checks`, () => {
    const status = execFileSync(
      process.execPath,
      [
        ".agents/skills/make-lip-sync-character/scripts/character.mjs",
        "check",
        id,
      ],
      { encoding: "utf8" },
    );
    assert.match(status, /rest .*smile /);
  });
test("character names are safe single path segments", () => {
  assert.equal(rigId("cocoa-2"), "cocoa-2");
  for (const v of [
    undefined,
    null,
    "",
    "../star",
    "a/b",
    "%2e",
    "Star",
    "a".repeat(49),
  ])
    assert.throws(() => rigId(v));
});
test("out of bounds anchors and invalid widths are rejected", () => {
  for (const mouth of [
    { x: 0, y: 500, width: 160 },
    { x: 500, y: 500, width: NaN },
    { x: 500, y: 500, width: -3 },
  ]) {
    assert.throws(() => validateRig({ name: "Example", mouth }, 1024, 1024));
  }
});
test("wrong alpha, clipped edges, gaps and holes are caught", () => {
  const shape = new Uint8Array(64 * 64 * 4);
  function paint(x0, x1, y0, y1, alpha) {
    for (let x = x0; x < x1; x++)
      for (let y = y0; y < y1; y++) shape[(x + y * 64) * 4 + 3] = alpha;
  }
  const trace = () => tracePatch(shape, 64, "round");
  assert.throws(trace, /missing/);
  paint(0, 51, 10, 50, 255);
  assert.throws(trace, /margin/);
  paint(0, 10, 10, 50, 0);
  assert.equal(trace().left, 10);
  paint(21, 26, 21, 40, 0);
  assert.throws(trace, /hole/);
  paint(21, 26, 0, 64, 0);
  assert.throws(trace, /split/);
});
