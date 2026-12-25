// Runs an exported visual. This file is copied into every web page that Mutate exports, so it can't import anything.
const $ = (id) => document.getElementById(id), text = (id) => $(id).textContent.trim();
const params = JSON.parse(text('params')), start = params.map((p) => p.value), canvas = document.querySelector('canvas');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
if (!gl) { document.body.textContent = 'This browser has no WebGL2.'; throw new Error('no WebGL2'); }
const [inner, type] = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float') ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA8, gl.UNSIGNED_BYTE];
gl.bindVertexArray(gl.createVertexArray());

function program(code) {
  const p = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.,0.,1.); }'], [gl.FRAGMENT_SHADER, code]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
  }
  gl.linkProgram(p);
  const at = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
  return { p, at };
}
function picture(w, h) {
  const t = gl.createTexture(), f = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, MIPS ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, inner, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, MIPS ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return { t, f, w, h };
}
const mips = (x) => { if (MIPS) { gl.bindTexture(gl.TEXTURE_2D, x.t); gl.generateMipmap(gl.TEXTURE_2D); } };
const free = (x) => { if (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } };

const visual = program(text('visual')), finish = program(text('finish'));
// Soft copies are only made for a shader that looks at them.
const MIPS = /\b(was|soft)\(/.test(text('visual').split('void main()')[0].replace(/vec3 was\(.*/, '') + text('finish').split('void main()')[1]);
let now, back, phase = 0, seconds = 0, first = 1, sharp = 1;

function size(w, h) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (now?.w === w && now.h === h) return;
  const before = now;
  canvas.width = w; canvas.height = h;
  now = picture(w, h);
  if (before) { // Trails go on where they were
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, now.f);
    gl.blitFramebuffer(0, 0, before.w, before.h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    mips(now); free(before); free(back);
  }
  back = picture(w, h);
}
function pass({ p, at }, from, to, own) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, to);
  gl.viewport(0, 0, now.w, now.h);
  gl.useProgram(p);
  gl.bindTexture(gl.TEXTURE_2D, from.t);
  for (const x of params) if (at[x.name]) x.type === 'color' ? gl.uniform3fv(at[x.name], x.value) : gl.uniform1f(at[x.name], x.value);
  for (const name in own) if (at[name]) gl.uniform1f(at[name], own[name]);
  gl.uniform2f(at.R, now.w, now.h);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
/** One picture further, dt in seconds. */
function step(dt) {
  phase += dt * params.find((p) => p.name === 'speed').value; seconds += dt;
  pass(visual, now, back.f, { phase, K: dt * 60, first });
  [now, back] = [back, now];
  mips(now);
  pass(finish, now, null, { T: seconds % 1000 });
  first = 0;
}

// ---------- playing ----------
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.5 : 1;
const fit = () => { const s = Math.min(devicePixelRatio || 1, 2) * sharp; size(innerWidth * s, innerHeight * s); };
let last = 0, times = [];
function draw(ms) {
  requestAnimationFrame(draw);
  const dt = (ms - last) / 1000;
  last = ms;
  if (!mutate.playing) return;
  // Too slow for this device? Then a little less sharp.
  if (dt < 0.5 && times.push(dt) === 40) { if (times.sort((a, b) => a - b)[20] > 0.024 && sharp > 0.35) { sharp *= 0.8; fit(); } times = []; }
  step(Math.min(Math.max(dt, 0.001), 0.05) * calm);
}
addEventListener('resize', () => mutate.playing && fit());
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => location.reload());

// ---------- the sliders ----------
const hex = (c) => '#' + c.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('');
const inputs = {};
function set(name, value) {
  const p = params.find((x) => x.name === name);
  if (!p) throw new Error(`There is no param "${name}".`);
  p.value = value;
  inputs[name].value = p.type === 'color' ? hex(value) : value;
}
for (const group of new Set(params.map((p) => p.group))) {
  const box = document.createElement('details');
  box.open = group === params[0].group;
  box.append(Object.assign(document.createElement('summary'), { textContent: group }));
  for (const p of params.filter((x) => x.group === group)) {
    const label = document.createElement('label'), input = (inputs[p.name] = document.createElement('input'));
    if (p.type === 'color') input.type = 'color';
    else Object.assign(input, { type: 'range', min: p.min, max: p.max, step: 0.001 });
    input.value = p.type === 'color' ? hex(p.value) : p.value;
    input.oninput = () => { p.value = p.type === 'color' ? [1, 3, 5].map((i) => parseInt(input.value.slice(i, i + 2), 16) / 255) : Number(input.value); };
    label.append(p.label, input);
    box.append(label);
  }
  $('panel').append(box);
}
$('panel').append(Object.assign(document.createElement('button'), { textContent: 'Back to how it was', onclick: () => params.forEach((p, i) => set(p.name, start[i])) }));
$('sliders').onclick = () => { const open = $('panel').hidden; $('panel').hidden = !open; $('sliders').setAttribute('aria-expanded', open); };
if (new URLSearchParams(location.search).has('bare')) $('sliders').hidden = true;

window.mutate = { params, set, step, size, playing: true };
fit();
requestAnimationFrame(draw);
