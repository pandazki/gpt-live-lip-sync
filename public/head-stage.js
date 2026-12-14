// A shallow head volume is attached to a fixed torso. The coordinates are
// in the same space as the artwork and the mouth, so the mouth cannot slide.
export function headGrid(head, w, h, steps = 48) {
  const { pivotX, pivotY, depth, lockY } = head;
  const vertices = [],
    indices = [];
  for (let j = 0; j <= steps; j++)
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        v = j / steps;
      const x = u * w - pivotX,
        y = v * h - pivotY;
      // Broad convex volume in front of the ears. Hair toward the sides and
      // back has less depth. Blend the head bone into the neck above the collar.
      const z =
        depth *
        Math.max(
          0,
          1 - (x / (0.38 * w)) ** 2 - ((y + 0.12 * h) / (0.39 * h)) ** 2,
        );
      const a =
        lockY == null
          ? 1
          : Math.min(1, Math.max(0, (lockY - v * h) / (lockY - pivotY)));
      vertices.push(u, v, z, a * a * (3 - 2 * a));
      if (i < steps && j < steps) {
        const k = j * (steps + 1) + i,
          l = k + steps + 1;
        indices.push(k, l, k + 1, k + 1, l, l + 1);
      }
    }
  return {
    vertices: new Float32Array(vertices),
    indices: new Uint16Array(indices),
  };
}

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 point;
uniform vec2 size, pivot, angle;
out vec2 uv;
void main() {
  uv=point.xy;
  vec3 p=vec3(uv*size-pivot,point.z);
  vec2 c=cos(angle),s=sin(angle);
  float y=c.x*p.y+s.x*p.z;
  vec2 rotated=vec2(c.y*p.x-s.y*y,s.y*p.x+c.y*y);
  vec2 pos=uv+(rotated-p.xy)*point.w/size;
  gl_Position=vec4(pos.x*2.-1.,1.-pos.y*2.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D art, lips;
uniform vec4 rect;
in vec2 uv;
out vec4 color;
void main(){
  color=texture(art,uv);
  vec2 p=(uv-rect.xy)/rect.zw;
  if(any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.))))return;
  p.y=1.-p.y;
  vec4 mouth=texture(lips,p);
  vec2 px=vec2(1./320.,1./220.);
  vec2 center=p+vec2(2.,7.)*px;
  float shadow=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    float weight=(i==0?2.:1.)*(j==0?2.:1.);
    shadow+=weight*texture(lips,center+vec2(i,j)*px*5.).a;
  }
  color.rgb=mix(color.rgb,vec3(.412,.188,.039)*color.a,shadow*(.55/16.));
  color=mouth+(1.-mouth.a)*color;
}`;

export function compileProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  return program;
}

// Body and mouth are drawn on the same GPU. The mouth lives in a small
// framebuffer. Neither its pixels nor the body need to be read back by JS.
export function makeHead(gl, image, head, rect, lipWidth, lipHeight) {
  const program = compileProgram(gl, vertex, fragment);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const w = image.width,
    h = image.height;
  gl.activeTexture(gl.TEXTURE1);
  const { vertices, indices } = headGrid(head, w, h);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // Upload the static artwork just once.
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.uniform2f(gl.getUniformLocation(program, "size"), w, h);
  gl.uniform2f(
    gl.getUniformLocation(program, "pivot"),
    head.pivotX,
    head.pivotY,
  );
  const angle = gl.getUniformLocation(program, "angle");
  const rad = (Math.PI / 180) * (head.lockY == null ? 0.62 : 1);
  gl.uniform1i(gl.getUniformLocation(program, "art"), 1);
  gl.uniform1i(gl.getUniformLocation(program, "lips"), 2);
  gl.uniform4f(
    gl.getUniformLocation(program, "rect"),
    rect.x / w,
    rect.y / h,
    rect.w / w,
    rect.h / h,
  );
  gl.activeTexture(gl.TEXTURE2);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    lipWidth,
    lipHeight,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  );
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    texture,
    0,
  );
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw Error("Mouth framebuffer unavailable");
  gl.activeTexture(gl.TEXTURE0);
  let lastPitch = NaN,
    lastRoll = NaN;
  return {
    framebuffer,
    present(pose, changed) {
      const { pitch = 0, roll = 0 } = pose || {};
      if (!changed && pitch === lastPitch && roll === lastRoll) return;
      lastPitch = pitch;
      lastRoll = roll;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.bindVertexArray(vao);
      gl.useProgram(program);
      gl.uniform2f(angle, pitch * rad, roll * rad);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    },
  };
}
