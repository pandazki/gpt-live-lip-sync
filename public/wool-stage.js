import { PartMotion } from "./parts.js";
import { makeHead, compileProgram } from "./head-stage.js";
import { validateRig, rigId, tracePatch, cells } from "./character.js";
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
const count = 6,
  cols = 72,
  rows = 14;
const width = 320,
  height = 220;
const image = async (src) => {
  let im = new Image();
  im.src = src;
  await im.decode();
  return im;
};
const canvas = (w, h) =>
  Object.assign(document.createElement("canvas"), { width: w, height: h });
const plushSizes = [
  [204, 83],
  [206, 59],
  [176, 87],
  [197, 111],
  [106, 112],
  [195, 77],
];
// The closed mouth sets the reference width for both profiles.
const thinSizes = [
  [204, 41],
  [183, 21],
  [178, 66],
  [198, 101],
  [100, 91],
  [211, 55],
];
// Trace the outer nap of each patch. Six measured profiles share the
// same vertex topology, so each cushion can bend without double edges.
function buildPatches(atlas, dimensions) {
  const g = canvas(atlas.width, atlas.height).getContext("2d", {
    willReadFrequently: true,
  });
  g.drawImage(atlas, 0, 0);
  const profiles = [];
  for (let n = 0; n < count; n++) {
    const ox = (n % 3) * 512,
      oy = Math.floor(n / 3) * 512;
    const pixels = g.getImageData(ox, oy, 512, 512).data;
    const { spans, left, right, high, low } = tracePatch(pixels, 512, cells[n]);
    const point = (u, v) => {
      const x = left + (right - left) * u;
      let a = 0,
        b = 0,
        d = 0;
      for (let i = -3; i <= 3; i++) {
        const k = Math.round(x) + i,
          span = spans[k];
        if (!span) continue;
        const power = Math.exp(-0.22 * (x - k) ** 2);
        a += span[0] * power;
        b += span[1] * power;
        d += power;
      }
      a /= d;
      b /= d;
      const y = a + v * (b - a);
      const [w, h] = dimensions[n];
      const dx = u < 0 ? -5 : u > 1 ? 5 : 0;
      const dy = v < 0 ? -6 : v > 1 ? 6 : 0;
      const sx = (u < 0 ? left : u > 1 ? right : x) + dx;
      const sy = (v < 0 ? a : v > 1 ? b : y) + dy;
      return [
        (sx + ox + 0.5) / atlas.width,
        (sy + oy + 0.5) / atlas.height,
        ((sx - (left + right) / 2) * w) / (right - left),
        ((sy - (low + high) / 2) * h) / (low - high),
      ];
    };
    profiles.push({
      point,
      rect: [ox + left - 6, oy + high - 6, right - left + 13, low - high + 13],
    });
  }
  return profiles;
}
function makeMesh(atlas, patches, stage) {
  const surface = stage?.target ?? canvas(width, height);
  const gl = surface.getContext("webgl2", {
    antialias: !stage,
    depth: false,
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
  if (!gl) throw Error("WebGL2 unavailable");
  const vertices = [],
    triangles = [];
  for (let j = -1; j <= rows + 1; j++)
    for (let i = -1; i <= cols + 1; i++) {
      const u =
        i < 0
          ? -0.001
          : i > cols
            ? 1.001
            : (1 - Math.cos((Math.PI * i) / cols)) * 0.5;
      const v =
        j < 0
          ? -0.001
          : j > rows
            ? 1.001
            : (1 - Math.cos((Math.PI * j) / rows)) * 0.5;
      vertices.push(u, v);
      for (const patch of patches) vertices.push(...patch.point(u, v));
      if (i < cols + 1 && j < rows + 1) {
        let a = (j + 1) * (cols + 3) + (i + 1),
          b = a + cols + 3;
        triangles.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  const mesh = Float32Array.from(vertices);
  if (!mesh.every(Number.isFinite)) throw Error("Patch geometry is incomplete");
  const vert = `#version 300 es
 precision highp float;
 layout(location=0) in vec2 st;
 layout(location=1) in vec4 patch0;
 layout(location=2) in vec4 patch1;
 layout(location=3) in vec4 patch2;
 layout(location=4) in vec4 patch3;
 layout(location=5) in vec4 patch4;
 layout(location=6) in vec4 patch5;
 uniform float weights[6];
 uniform float pressure;
 uniform float lift;
 out vec2 uv[6];
 out vec3 surface;
 void main(){
  vec4 target[6]=vec4[6](patch0,patch1,patch2,patch3,patch4,patch5);
  vec2 xy=vec2(0.);
  for(int i=0;i<6;i++){
   uv[i]=target[i].xy;
   xy+=weights[i]*target[i].zw;
  }
  vec2 pos=clamp(st,0.,1.)*2.-1.;
  float thickness=(19.+12.*pressure)*sqrt(max(0.,(1.-pos.x*pos.x)*(1.-pos.y*pos.y)));
  float z=thickness-xy.x*xy.x*.00062;
  surface=vec3(xy,z);
  vec2 projected=xy*(1.+z*.00066)+vec2(0.,lift-.047*z);
  gl_Position=vec4(projected.x/160.,-projected.y/110.,-z*.002,1.);
 }`;
  const frag = `#version 300 es
 precision highp float;
 in vec2 uv[6];
 in vec3 surface;
 uniform sampler2D atlas;
 uniform float weights[6];
 out vec4 color;
 void main(){
  vec4 fabric=vec4(0.);
  for(int i=0;i<6;i++){
   if(weights[i]>.0001)fabric+=weights[i]*texture(atlas,uv[i]);
  }
  vec3 normal=normalize(cross(dFdy(surface),dFdx(surface)));
  float light=.905+.155*max(0.,dot(normal,normalize(vec3(-.36,-.58,.85))));
  color=vec4(fabric.rgb*light,fabric.a);
 }`;
  const program = compileProgram(gl, vert, frag);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  for (let i = 0; i < 7; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(
      i,
      i ? 4 : 2,
      gl.FLOAT,
      false,
      104,
      i ? (i * 4 - 2) * 4 : 0,
    );
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ELEMENT_ARRAY_BUFFER,
    new Uint16Array(triangles),
    gl.STATIC_DRAW,
  );
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.generateMipmap(gl.TEXTURE_2D);
  const at = (k) => gl.getUniformLocation(program, k),
    weights = at("weights[0]"),
    pressure = at("pressure"),
    lift = at("lift");
  const head = stage
    ? makeHead(
        gl,
        stage.star,
        stage.head,
        stage.rect,
        width,
        height,
        stage.parts,
      )
    : null;
  return {
    name: "mesh",
    present: head?.present,
    draw(f) {
      if (head) {
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.bindFramebuffer(gl.FRAMEBUFFER, head.framebuffer);
        gl.viewport(0, 0, width, height);
      }
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1fv(weights, f.weights);
      gl.uniform1f(pressure, f.open);
      gl.uniform1f(lift, f.lift);
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
      return surface;
    },
  };
}
function makeSprite(atlas, patches, dimensions) {
  const s = canvas(width, height),
    ctx = s.getContext("2d");
  let chosen = 0;
  return {
    name: "sprite",
    draw(f) {
      const w = f.weights,
        k = w.indexOf(Math.max(...w));
      if (w[k] > w[chosen] + 0.12) chosen = k;
      let [x, y] = dimensions[chosen];
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(
        atlas,
        ...patches[chosen].rect,
        (width - x) / 2,
        (height - y) / 2 + f.lift,
        x,
        y,
      );
      return s;
    },
  };
}
// The same measured speech can be retargeted to another character here.
export function articulate(s, amount = 1, cheer = 0) {
  const open = clamp(s.open * amount);
  const voice = ease(s.level * amount * 1.22);
  const o =
    voice *
    ease((s.round - 0.23) / 0.73) *
    (0.25 + 0.75 * open) *
    (1 - 0.55 * s.hiss);
  const wide = clamp(s.wide * 1.4 + 0.82 * s.hiss);
  const aa = ease((open - 0.47) / 0.56) * (1 - wide * 0.81);
  const small = ease((open - 0.12) / 0.49);
  const pressed = ease((voice + 0.18 * wide) * 1.2) * (0.45 + 0.55 * wide);
  const w = new Array(6);
  let rem = 1;
  w[4] = rem * o;
  rem -= w[4];
  w[3] = rem * aa;
  rem -= w[3];
  w[2] = rem * small;
  rem -= w[2];
  w[1] = rem * pressed;
  rem -= w[1];
  w[5] = rem * cheer;
  w[0] = rem - w[5];
  return { open, weights: Float32Array.from(w), lift: open * 11 + o * 3 };
}
export class Plush {
  static async create(
    target,
    character = new URLSearchParams(location.search).get("character") || "star",
  ) {
    const id = rigId(character);
    const path = "./characters/" + id + "/";
    const [star, sheet, rig] = await Promise.all([
      image(path + "body.png"),
      image(path + "mouths.png"),
      fetch(path + "character.json").then((r) => {
        if (!r.ok) throw Error("Missing character: " + id);
        return r.json();
      }),
    ]);
    validateRig(rig, star.width, star.height);
    if (sheet.width !== 1536 || sheet.height !== 1024)
      throw Error("The mouth atlas must be 1536 × 1024.");

    const sizes = rig.mouth.profile === "thin" ? thinSizes : plushSizes;
    const patches = buildPatches(sheet, sizes);
    target.width = star.width;
    target.height = star.height;
    const { x: cx, y: cy, width: restWidth } = rig.mouth;
    const scale = restWidth / sizes[0][0];
    const w = Math.round(width * scale),
      h = Math.round(height * scale);
    const rect = {
      x: Math.round(cx - w / 2),
      y: Math.round(cy - h / 2),
      w,
      h,
      scale,
    };
    let artist;
    const stage =
      rig.head || rig.parts?.length
        ? {
            target,
            star,
            head: rig.head ?? { pivotX: 0, pivotY: 0, depth: 0 },
            rect,
            parts: rig.parts,
          }
        : null;
    try {
      artist = makeMesh(sheet, patches, stage);
    } catch (e) {
      console.warn(e);
      if (stage && !target.getContext("2d")) {
        const replacement = target.cloneNode(false);
        target.replaceWith(replacement);
        target = replacement;
      }
      artist = makeSprite(sheet, patches, sizes);
    }
    return new Plush(target, star, artist, rig, rect);
  }
  constructor(target, star, artist, rig, rect) {
    this.rig = rig;
    this.artist = artist;
    this.star = star;
    this.target = target;
    this.rect = rect;
    this.present = artist.present;
    if (this.present && rig.parts?.length)
      this.parts = new PartMotion(rig.parts);
    if (!this.present) {
      this.ctx = target.getContext("2d");
      this.poses = new Map();
      this.ctx.drawImage(star, 0, 0);
    }
    this.paint({ open: 0, round: 0, wide: 0, level: 0, hiss: 0 });
  }
  paint(
    s,
    amount = 1,
    cheer = 0,
    pose = null,
    dt = 1 / 60,
    accent = pose?.pitch,
  ) {
    const f = articulate(s, amount, cheer);
    const rest = f.weights[0] > 0.99999 ? 0 : f.weights[5] > 0.99999 ? 5 : null;
    const changed = rest === null || rest !== this.idle;
    this.idle = rest;
    if (this.present) {
      if (changed) this.artist.draw(f);
      this.present(
        pose,
        changed,
        this.parts?.update(dt, pose, s.level, cheer, accent),
      );
      return;
    }
    if (!changed) return;
    const g = this.ctx;
    const { x, y, w, h, scale } = this.rect;
    if (this.poses.has(rest)) {
      g.putImageData(this.poses.get(rest), x, y);
      return;
    }
    const layer = this.artist.draw(f);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.clearRect(x, y, w, h);
    g.drawImage(this.star, 0, 0);
    g.shadowBlur = 10 * scale;
    g.shadowOffsetY = 7 * scale;
    g.shadowOffsetX = -2 * scale;
    g.shadowColor = "rgba(105,48,10,.55)";
    g.drawImage(layer, x, y, w, h);
    g.restore();
    if (rest !== null) this.poses.set(rest, g.getImageData(x, y, w, h));
  }
}
