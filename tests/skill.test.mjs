import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { makeRig } from "../.agents/skills/make-lip-sync-character/scripts/rig.mjs";
import { validateRig } from "../public/character.js";
const source = (id) =>
  fileURLToPath(
    new URL("../public/characters/" + id + "/character.json", import.meta.url),
  );
const example = (id) => JSON.parse(readFileSync(source(id), "utf8"));
test("the skill can reproduce both shipped rigs", () => {
  const clay = makeRig("卷发女孩", "618", "605", "79", [
    "--profile",
    "thin",
    "--head",
    "618",
    "662",
    "218",
    "--lock-y",
    "812",
    "--parts",
    source("clay"),
  ]);
  const star = makeRig("毛绒星星", "628", "860", "204", [
    "--head",
    "628",
    "810",
    "234",
    "--parts",
    source("star"),
  ]);
  assert.deepEqual(validateRig(clay, 1254, 1254), example("clay"));
  assert.deepEqual(validateRig(star, 1254, 1254), example("star"));
});
test("positional imports remain mouth-only", () => {
  assert.deepEqual(makeRig("Mochi", "768", "1000", "246"), {
    name: "Mochi",
    mouth: { x: 768, y: 1000, width: 246 },
  });
});
test("misconfigured head controls fail before import", () => {
  for (const opts of [
    ["--head", "0", "0"],
    ["--head", "300", "400", "bad"],
    ["--lock-y", "812"],
    ["--head", "20", "240", "45", "--lock-y", "230"],
    ["--profile", "nope"],
    ["--profile", "thin", "--profile", "plush"],
    ["--sharp"],
  ]) {
    assert.throws(() =>
      validateRig(makeRig("Mochi", "768", "1000", "246", opts), 1536, 1536),
    );
  }
});
