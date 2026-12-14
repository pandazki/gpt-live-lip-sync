import { validateParts } from "./parts.js";
// Coordinates are measured in the original artwork, not in CSS pixels.
export function validateRig(rig, width, height) {
  if (
    !rig ||
    typeof rig.name !== "string" ||
    !rig.name.trim() ||
    rig.name.length > 60
  )
    throw Error("Provide a name (1 to 60 characters).");
  const { x, y, width: size } = rig.mouth || {};
  if (![x, y, size].every(Number.isFinite) || size <= 0)
    throw Error("Use numeric mouth.x, mouth.y and a positive mouth.width.");
  if (
    x < 0.6 * size ||
    x > width - 0.6 * size ||
    y < 0.43 * size ||
    y > height - 0.43 * size
  )
    throw Error("The mouth needs more room around the anchor.");
  if (
    rig.mouth.profile !== undefined &&
    !["thin", "plush"].includes(rig.mouth.profile)
  )
    throw Error("Unknown mouth profile. Choose thin or plush.");
  if (rig.head != null) {
    const { pivotX, pivotY, depth, lockY } = rig.head;
    if (
      ![pivotX, pivotY, depth].every(Number.isFinite) ||
      pivotX < 0 ||
      pivotX > width ||
      pivotY < 0 ||
      pivotY > height ||
      depth <= 0 ||
      depth > width ||
      (lockY != null &&
        (!Number.isFinite(lockY) || lockY <= pivotY || lockY > height))
    )
      throw Error("Check the head pivot, depth and shoulder line.");
  }
  if (rig.parts !== undefined) validateParts(rig.parts, width, height);
  return rig;
}
export function rigId(text) {
  if (typeof text !== "string" || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(text))
    throw Error("Use a short lowercase slug with digits and hyphens.");
  return text;
}
export const cells = ["rest", "pressed", "mid", "open", "round", "smile"];
export function tracePatch(pixels, size, name) {
  const spans = [];
  let left = size,
    right = 0,
    low = 0,
    high = size;
  for (let x = 0; x < size; x++) {
    let a = size,
      b = 0;
    for (let y = 0; y < size; y++) {
      if (pixels[(x + y * size) * 4 + 3] < 148) continue;
      a = Math.min(y, a);
      b = Math.max(b, y);
    }
    if (b - a < 6) continue;
    left = Math.min(x, left);
    right = Math.max(x, right);
    low = Math.max(b, low);
    high = Math.min(a, high);
    spans[x] = [a, b];
  }
  if (right - left < size * 0.08 || low - high < size * 0.04)
    throw Error(name + ": missing or very small patch.");
  if (Math.min(left, high, size - 1 - right, size - 1 - low) < 7)
    throw Error(name + ": leave a transparent margin.");
  for (let x = left; x <= right; x++) {
    if (!spans[x])
      throw Error(name + ": the silhouette is split at column " + x + ".");
    const [a, b] = spans[x];
    let gap = 0;
    for (let y = a; y <= b; y++) {
      gap = pixels[(x + y * size) * 4 + 3] < 90 ? gap + 1 : 0;
      if (gap > 5) throw Error(name + ": use a solid, hole-free shape.");
    }
  }
  return { left, right, high, low, spans };
}
