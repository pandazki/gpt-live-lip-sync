// Run with npm run character from the root of gpt-live-lip-sync.
import { mkdir, readFile, writeFile, stat, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { makeRig } from "./rig.mjs";
import {
  cells,
  rigId,
  tracePatch,
  validateRig,
} from "../../../../public/character.js";

const library = fileURLToPath(
  new URL("../../../../public/characters/", import.meta.url),
);
const side = 512;
const usage = `npm run character -- check <id>
npm run character -- add <id> <body.png> <mouths.png|patch-folder> <x> <y> <width> "<name>"
  [--profile thin|plush] [--head <pivotX> <pivotY> <depth> [--lock-y <shoulderY>]] [--parts <parts.json>]
Omit --head for a fixed portrait. Set --lock-y for a torso, or omit it for a floating mascot.`;

async function readPNG(path, kind) {
  const bytes = await readFile(path);
  if (
    bytes.length < 33 ||
    !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    throw Error(kind + ": expected PNG.");
  const w = bytes.readUInt32BE(16),
    h = bytes.readUInt32BE(20);
  if (kind === "body" && (w !== h || w < 1024 || w > 4096))
    throw Error("body: expected square PNG, 1024–4096 px.");
  if (kind === "mouths" && (w !== 1536 || h !== 1024))
    throw Error("mouths: expected 1536 × 1024, 3 columns × 2 rows.");
  if (
    !["body", "mouths"].includes(kind) &&
    (w !== h || ![512, 1024, 2048].includes(w))
  )
    throw Error(kind + ": expected a square patch, 512, 1024 or 2048 px.");
  return PNG.sync.read(bytes);
}

// Reduce isolated, high-resolution patches using alpha-weighted area averages.
// RGB from transparent pixels would otherwise leave dark rings around a light edge.
function pack(sheet, patch, i) {
  const factor = patch.width / side,
    src = patch.data,
    dst = sheet.data;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      let a = 0,
        r = 0,
        g = 0,
        b = 0;
      for (let u = 0; u < factor; u++)
        for (let v = 0; v < factor; v++) {
          const j = ((y * factor + v) * patch.width + x * factor + u) * 4;
          const alpha = src[j + 3];
          a += alpha;
          r += src[j] * alpha;
          g += src[j + 1] * alpha;
          b += src[j + 2] * alpha;
        }
      if (!a) continue;
      const k =
        ((y + Math.floor(i / 3) * side) * sheet.width + x + (i % 3) * side) * 4;
      dst[k] = Math.round(r / a);
      dst[k + 1] = Math.round(g / a);
      dst[k + 2] = Math.round(b / a);
      dst[k + 3] = Math.round(a / (factor * factor));
    }
}
async function atlas(path) {
  if (!(await stat(path)).isDirectory()) return readPNG(path, "mouths");
  const sheet = new PNG({ width: 1536, height: 1024, fill: true });
  for (const [i, name] of cells.entries())
    pack(sheet, await readPNG(join(path, name + ".png"), name), i);
  return sheet;
}
function check(body, sheet, rig) {
  validateRig(rig, body.width, body.height);
  const { x, y, width } = rig.mouth;
  let clear = 0;
  for (let i = 3; i < body.data.length; i += 4) if (body.data[i] < 8) clear++;
  if (clear < body.width * body.height * 0.01)
    throw Error("body: expected a transparent background.");
  for (const fraction of [-0.4, 0, 0.4]) {
    const offset =
      (Math.floor(y) * body.width + Math.floor(x + fraction * width)) * 4;
    if (body.data[offset + 3] < 160)
      throw Error(
        "body: the mouth anchor or its corners fall outside the face.",
      );
  }
  const stats = [];
  for (const [i, name] of cells.entries()) {
    const patch = new PNG({ width: side, height: side });
    PNG.bitblt(
      sheet,
      patch,
      (i % 3) * side,
      Math.floor(i / 3) * side,
      side,
      side,
      0,
      0,
    );
    const { left, right, high, low } = tracePatch(patch.data, side, name);
    stats.push(name + " " + (right - left + 1) + "×" + (low - high + 1));
  }
  console.log(
    rig.name +
      " · " +
      body.width +
      "×" +
      body.height +
      " · " +
      stats.join(", "),
  );
}

async function main(args) {
  if (args.length === 1 && ["-h", "--help"].includes(args[0]))
    return console.log(usage);
  const [command, id, bodyPath, atlasPath, x, y, width, name, ...options] =
    args;
  const adding = command === "add";
  if (adding ? args.length < 8 : command !== "check" || args.length !== 2)
    throw Error(usage);
  const dir = join(library, rigId(id));
  const rigFile = join(dir, "character.json");
  const rig = adding
    ? makeRig(name, x, y, width, options)
    : JSON.parse(await readFile(rigFile, "utf8"));
  const body = await readPNG(adding ? bodyPath : join(dir, "body.png"), "body");
  const sheet = await atlas(adding ? atlasPath : join(dir, "mouths.png"));
  check(body, sheet, rig);
  const mode = !rig.head
    ? "fixed"
    : rig.head.lockY == null
      ? "mascot"
      : "portrait";
  console.log(
    "Profile " +
      (rig.mouth.profile || "plush") +
      " · " +
      mode +
      (rig.head ? " · speech gestures + breathing" : ""),
  );
  for (const { id, driver, regions } of rig.parts ?? []) {
    console.log(id + " · " + driver + " · " + regions.length + " region(s)");
  }
  if (adding) {
    try {
      await mkdir(dir);
    } catch (e) {
      if (e.code === "EEXIST")
        throw Error(id + " already exists. Pick a new id.");
      throw e;
    }
    try {
      // Write only normalized image data and rig coordinates. Keep sources out of public/.
      await writeFile(join(dir, "body.png"), PNG.sync.write(body), {
        flag: "wx",
      });
      await writeFile(join(dir, "mouths.png"), PNG.sync.write(sheet), {
        flag: "wx",
      });
      await writeFile(rigFile, JSON.stringify(rig, null, 2) + "\n", {
        flag: "wx",
      });
    } catch (e) {
      await rm(dir, { force: true, recursive: true });
      throw e;
    }
  }
  console.log(
    "Preview after npm start → http://127.0.0.1:" +
      (process.env.PORT || 8890) +
      "/?character=" +
      id,
  );
}
main(process.argv.slice(2)).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
