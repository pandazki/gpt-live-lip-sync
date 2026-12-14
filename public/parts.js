// A part maps a named input to one or more soft-edged regions in body pixels.
// The renderer never needs to know which character or feature this is.
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (x) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const drivers = ["blink", "accent", "swing", "breath", "smile", "manual"];
const vector = (v, length = 2) =>
  Array.isArray(v) && v.length === length && v.every(Number.isFinite);

const checkKeys = (obj, keys) => {
  for (const key of Object.keys(obj))
    if (!keys.includes(key)) throw Error("Unknown part option: " + key);
};
export const partSteps = 192;

export function validateParts(parts, width, height) {
  if (!Array.isArray(parts)) throw Error("Expected a parts array.");
  const seen = new Set();
  for (const part of parts) {
    const { id, label, driver, regions } = part || {};
    if (
      typeof id !== "string" ||
      !/^[a-z][a-z0-9-]{0,47}$/.test(id) ||
      seen.has(id)
    )
      throw Error("Each part needs a unique lowercase id.");
    checkKeys(part, ["id", "label", "driver", "regions"]);
    seen.add(id);
    if (typeof label !== "string" || !label.trim() || label.length > 32)
      throw Error(id + ": check the part label.");
    if (!drivers.includes(driver)) throw Error(id + ": unknown motion driver.");
    if (!Array.isArray(regions) || !regions.length)
      throw Error(id + ": missing regions.");
    for (const region of regions) {
      const {
        rect,
        feather,
        pivot,
        move = [0, 0],
        rotate = 0,
        scale = [1, 1],
        bend = 0,
      } = region || {};
      if (
        region?.shape !== undefined &&
        !["box", "ellipse"].includes(region.shape)
      )
        throw Error(id + ": unknown region shape.");
      if (!vector(rect, 4) || !vector(feather) || feather.some((n) => n <= 0))
        throw Error(id + ": use rect [x,y,w,h] and positive feather [x,y].");
      checkKeys(region, [
        "rect",
        "shape",
        "feather",
        "slant",
        "swatch",
        "pivot",
        "move",
        "scale",
        "rotate",
        "bend",
      ]);
      const [x, y, w, h] = rect;
      if (
        !Number.isFinite(region.slant ?? 0) ||
        Math.abs(region.slant ?? 0) > 1
      )
        throw Error(id + ": check slant.");
      if (region.swatch !== undefined) {
        const a = region.swatch;
        if (
          !vector(a, 4) ||
          a[0] < 0 ||
          a[1] < 0 ||
          a[2] <= 0 ||
          a[3] <= 0 ||
          a[0] + a[2] > width ||
          a[1] + a[3] > height
        )
          throw Error(id + ": invalid swatch.");
      }
      if (
        x < 0 ||
        y < 0 ||
        w <= 0 ||
        h <= 0 ||
        x + w > width ||
        y + h > height ||
        (pivot !== undefined &&
          (!vector(pivot) ||
            pivot[0] < 0 ||
            pivot[1] < 0 ||
            pivot[0] > width ||
            pivot[1] > height))
      )
        throw Error(id + ": region or pivot outside the artwork.");
      if (
        !vector(move) ||
        !vector(scale) ||
        ![rotate, bend].every(Number.isFinite) ||
        Math.abs(rotate) > 30 ||
        scale.some((n) => n < 0.05 || n > 1.95) ||
        Math.abs(move[0]) > w ||
        Math.abs(move[1]) > h ||
        Math.abs(bend) > h
      )
        throw Error(id + ": check move, scale, rotate and bend.");
    }
  }
}

// A local pose is a displacement from the original surface. Precompute it
// once. Pin the outside edge and blend adjacent regions before projection.
export function offsetAt(region, x, y) {
  const {
    rect: [left, top, w, h],
    feather: [fx, fy],
    move = [0, 0],
    scale = [1, 1],
    rotate = 0,
    bend = 0,
  } = region;
  const cx = left + w / 2,
    cy = top + h / 2;
  const dx = Math.abs(x - cx - (region.slant ?? 0) * (y - top)),
    dy = Math.abs(y - cy);
  let mask;
  if (region.shape === "ellipse") {
    const inner = Math.hypot(dx / (w / 2), dy / (h / 2));
    const outer = Math.hypot(dx / (w / 2 + fx), dy / (h / 2 + fy));
    mask = inner <= 1 ? 1 : smooth((1 - outer) / (inner - outer));
  } else {
    mask = smooth(1 - (dx - w / 2) / fx) * smooth(1 - (dy - h / 2) / fy);
  }
  if (!mask) return [0, 0];
  const [px, py] = region.pivot || [cx, cy];
  const angle = (rotate * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const u = (x - px) * scale[0],
    v = (y - py) * scale[1];
  const arc = bend * (1 - clamp((((x - cx) * 2) / w) ** 2));
  return [
    mask * (c * u - s * v + move[0] - (x - px)),
    mask * (s * u + c * v + move[1] + arc - (y - py)),
  ];
}

// Sparse vertex lists avoid a shader uniform or a texture per part.
// Only upload the affected band when an input actually changes.
export function partMesh(parts, w, h, steps) {
  const stride = steps + 1;
  let swatches;
  let first = stride * stride,
    last = -1;
  const fields = parts.map(({ regions }) => {
    const coord = [],
      delta = [];
    for (const region of regions) {
      const {
        rect: [x, y, rw, rh],
        feather: [fx, fy],
      } = region;
      const pad = Math.abs(region.slant ?? 0) * (rh + fy);
      const col = Math.max(0, Math.ceil(((x - fx - pad) * steps) / w)),
        row = Math.max(0, Math.ceil(((y - fy) * steps) / h));
      for (let j = row; j <= Math.min(steps, ((y + rh + fy) * steps) / h); j++)
        for (
          let i = col;
          i <= Math.min(steps, ((x + rw + fx + pad) * steps) / w);
          i++
        ) {
          const [dx, dy] = offsetAt(region, (i * w) / steps, (j * h) / steps);
          if (dx === 0 && dy === 0) continue;
          const k = j * stride + i;
          if (region.swatch) {
            swatches ??= new Float32Array(stride * stride * 4);
            // Include the outside vertices of triangles touching this region.
            for (let a = Math.max(0, j - 1); a <= Math.min(steps, j + 1); a++)
              for (let b = Math.max(0, i - 1); b <= Math.min(steps, i + 1); b++)
                swatches.set(region.swatch, (a * stride + b) * 4);
          }
          first = Math.min(first, k);
          last = Math.max(last, k);
          coord.push(k * 2);
          delta.push(dx, dy);
        }
    }
    return {
      coord: new Uint32Array(coord),
      delta: new Float32Array(delta),
      value: 0,
    };
  });
  const data = new Float32Array(stride * stride * 2);
  const band = data.subarray(first * 2, (last + 1) * 2);
  return {
    data,
    band,
    swatches,
    update(values) {
      if (
        !band.length ||
        fields.every((f, i) => f.value === (values?.[i] ?? 0))
      )
        return false;
      band.fill(0);
      fields.forEach((f, i) => {
        const v = (f.value = values?.[i] ?? 0);
        if (!v) return;
        for (let j = 0; j < f.coord.length; j++) {
          const k = f.coord[j];
          data[k] += v * f.delta[2 * j];
          data[k + 1] += v * f.delta[2 * j + 1];
        }
      });
      return true;
    },
  };
}

// Fast close, short contact, slower release. The preview holds a little longer.
function blink(t, hold = 0.035) {
  return smooth(t / 0.085) * (1 - smooth((t - 0.085 - hold) / 0.145));
}
function preview(driver, t) {
  if (driver === "blink") return blink(t, 0.115);
  if (driver === "swing") return Math.sin(t * 12) * Math.exp(-2.9 * t) * 1.37;
  return smooth(t / 0.24) * (1 - smooth((t - 0.46) / 0.42));
}
const intervals = [4.7, 3.65, 5.6, 4.15];
export class PartMotion {
  constructor(parts) {
    this.channels = parts.map(({ id, driver }) => ({
      id,
      driver,
      enabled: true,
      weight: 1,
      time: Infinity,
      override: null,
    }));
    this.values = new Float32Array(parts.length);
  }
  age = 0;
  quiet = 0;
  nextBlink = 2.65;
  blinkAt = -Infinity;
  sequence = 0;
  position = 0;
  velocity = 0;
  emphasis = 0;
  part(id) {
    const p = this.channels.find((p) => p.id === id);
    if (!p) throw Error("Unknown part: " + id);
    return p;
  }
  enable(id, on) {
    const p = this.part(id);
    p.enabled = !!on;
  }
  preview(id) {
    this.part(id).time = 0;
  }
  // A timeline or external controller can supply a weight. Null restores automation.
  set(id, value) {
    const p = this.part(id);
    if (
      value !== null &&
      (!Number.isFinite(value) ||
        value > 1 ||
        value < (p.driver === "swing" ? -1 : 0))
    )
      throw Error(id + ": invalid part weight.");
    p.override = value;
  }
  update(dt, pose, level = 0, smile = 0, accent = pose?.pitch ?? 0) {
    const step = clamp(dt, 0, 0.08);
    this.age += step;
    this.quiet = level > 0.08 ? 0 : this.quiet + step;
    // Favor phrase boundaries. The deadline also covers continuous speech.
    if (
      this.age >= this.nextBlink &&
      (this.quiet > 0.12 || this.age - this.nextBlink > 0.95)
    ) {
      this.blinkAt = this.age;
      this.nextBlink = this.age + intervals[this.sequence++ % intervals.length];
    }
    const tilt = (pose?.roll ?? 0) + 0.18 * (pose?.pitch ?? 0);
    // Damped follower in world space. Substeps keep the lag stable at low fps.
    const n = Math.ceil(step * 180);
    for (let i = 0; i < n; i++) {
      const h = step / n;
      this.velocity += ((tilt - this.position) * 144 - 7.8 * this.velocity) * h;
      this.position += this.velocity * h;
    }
    this.emphasis +=
      (clamp(accent / 1.7) - this.emphasis) * (1 - Math.exp(-step / 0.065));
    const inputs = {
      blink: blink(this.age - this.blinkAt),
      accent: this.emphasis,
      swing: clamp((this.position - tilt) * 1.8 - 0.24 * tilt, -1),
      breath: pose?.breath ?? 0,
      smile,
      manual: 0,
    };
    this.channels.forEach((p, i) => {
      p.weight += clamp(Number(p.enabled) - p.weight, -step * 6, step * 6);
      p.time += step;
      const v = (p.override ?? inputs[p.driver]) * smooth(p.weight);
      const time = p.time;
      const mix = smooth(time / 0.07) * smooth((1.5 - time) / 0.3);
      const result = mix ? v + (preview(p.driver, time) - v) * mix : v;
      this.values[i] = Math.abs(result) < 0.0005 ? 0 : clamp(result, -1);
    });
    return this.values;
  }
}
