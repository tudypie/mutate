// Everything that talks to the graphics card: shaders that compile in the background, and visuals that keep running.
import { VERT, SHOW, FINISH } from './blocks.js';
import { copy, shader, key, nodes, toRgb, needsMips } from './recipe.js';

const FIN = Object.keys(FINISH);

export class Gpu {
  constructor(canvas) {
    const gl = (this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }));
    if (!gl) throw new Error('This browser has no WebGL2.');
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    const float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    this.format = float ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA8, gl.UNSIGNED_BYTE];
    gl.bindVertexArray(gl.createVertexArray());
    this.vert = this.compile(gl.VERTEX_SHADER, VERT);
    this.shaders = new Map();
    this.show = this.link(SHOW);
    this.finishLink(this.show);
    if (this.show.error) throw new Error(this.show.error);
  }
  compile(type, code) { const s = this.gl.createShader(type); this.gl.shaderSource(s, code); this.gl.compileShader(s); return s; }
  link(code) {
    const gl = this.gl, p = gl.createProgram(), f = this.compile(gl.FRAGMENT_SHADER, code);
    gl.attachShader(p, this.vert); gl.attachShader(p, f); gl.linkProgram(p);
    return { p, f, at: {}, ready: false, users: 0, used: performance.now() };
  }
  finishLink(s) {
    const gl = this.gl;
    s.ready = true;
    if (!gl.getProgramParameter(s.p, gl.LINK_STATUS)) { s.error = gl.getShaderInfoLog(s.f) || gl.getProgramInfoLog(s.p) || 'link failed'; return; }
    for (let i = 0, n = gl.getProgramParameter(s.p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(s.p, i).name; s.at[name.replace('[0]', '')] = gl.getUniformLocation(s.p, name); }
  }
  /** Resolves once the shader is ready, without holding up the picture. */
  async shaderFor(r) {
    const k = key(r);
    let s = this.shaders.get(k);
    if (!s) { this.trim(); s = this.link(shader(r)); this.shaders.set(k, s); }
    s.used = performance.now();
    while (!s.ready) {
      if (!this.parallel || this.gl.getProgramParameter(s.p, this.parallel.COMPLETION_STATUS_KHR)) this.finishLink(s);
      else await new Promise((go) => setTimeout(go, 4));
    }
    if (s.error) console.error('shader', k, s.error);
    return s.error ? null : s;
  }
  trim() {
    if (this.shaders.size < 160) return;
    const old = [...this.shaders].filter(([, s]) => !s.users && s.ready).sort((a, b) => a[1].used - b[1].used).slice(0, 30);
    for (const [k, s] of old) { this.gl.deleteProgram(s.p); this.gl.deleteShader(s.f); this.shaders.delete(k); }
  }
  texture(w, h, [inner, type], mips) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, inner, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }
  free(x) { if (x) { this.gl.deleteTexture(x.t); this.gl.deleteFramebuffer(x.f); } }
  /** Reads pictures back without making the graphics card wait. */
  async read(...pictures) {
    const gl = this.gl, bufs = pictures.map((x) => { const b = gl.createBuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, x.f); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, x.w * x.h * 4, gl.STREAM_READ); gl.readPixels(0, 0, x.w, x.h, gl.RGBA, gl.UNSIGNED_BYTE, 0); return b; });
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    do await new Promise((go) => setTimeout(go, 4)); while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && !gl.isContextLost());
    gl.deleteSync(sync);
    return bufs.map((b, i) => { const d = new Uint8Array(pictures[i].w * pictures[i].h * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(b); return d; });
  }
  /** Lays a visual on the screen, or on `to`. rect: 0 to 1 from the lower left. */
  put(v, rect, { to = null, w, h, alpha = 1, round = 0, crop = [0, 0, 1, 1] } = {}) {
    const gl = this.gl, s = this.show;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.viewport(0, 0, w, h);
    gl.useProgram(s.p);
    gl.bindTexture(gl.TEXTURE_2D, v.now.t);
    gl.uniform1i(s.at.A, 0);
    gl.uniform4fv(s.at.rect, rect);
    gl.uniform4fv(s.at.crop, crop);
    gl.uniform2f(s.at.R, v.w, v.h);
    gl.uniform2f(s.at.px, rect[2] * w, rect[3] * h);
    gl.uniform1f(s.at.T, v.t % 1000);
    gl.uniform1f(s.at.alpha, alpha);
    gl.uniform1f(s.at.round, round);
    gl.uniform1f(s.at.gain, v.recipe.gain || 1);
    gl.uniform1fv(s.at.F, v.fin);
    gl.uniform3fv(s.at.C, v.ink);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
  }
}

/** One running visual. */
export class Visual {
  constructor(gpu, recipe, prog, w, h) {
    Object.assign(this, { gpu, recipe, prog, t: 0, first: true });
    prog.users++;
    this.list = nodes(recipe).map((n) => n.b);
    this.at = this.list.map((b) => [...b.at]);
    this.mips = needsMips(recipe);
    this.fin = new Float32Array(FIN.map((id) => recipe.finish[id] || 0));
    this.ink = new Float32Array(recipe.ink.flatMap(toRgb));
    this.u = new Float32Array(80);
    this.c = new Float32Array(40);
    this.resize(w, h);
  }
  resize(w, h) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (this.w === w && this.h === h) return;
    const gl = this.gpu.gl, before = this.now, next = this.gpu.texture(w, h, this.gpu.format, this.mips);
    if (before) { // Trails go on where they were.
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, next.f);
      gl.blitFramebuffer(0, 0, before.w, before.h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      if (this.mips) { gl.bindTexture(gl.TEXTURE_2D, next.t); gl.generateMipmap(gl.TEXTURE_2D); }
    }
    this.gpu.free(before); this.gpu.free(this.back);
    this.now = next;
    this.back = this.gpu.texture(w, h, this.gpu.format, this.mips);
    this.w = w; this.h = h;
  }
  step(dt) {
    const gl = this.gpu.gl, s = this.prog, sp = this.recipe.speed;
    this.t += dt;
    s.used = performance.now();
    this.list.forEach((b, i) => {
      const at = this.at[i];
      at[0] += dt * b.pace * sp;
      for (let j = 0; j < 4; j++) { at[j + 1] += dt * b.rate[j] * sp; this.u[i * 4 + j] = b.sway[j] ? Math.min(1, Math.max(0, b.k[j] + b.sway[j] * Math.sin(at[j + 1]))) : b.k[j]; }
      this.c[i * 2] = at[0];
      this.c[i * 2 + 1] = b.seed;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.back.f);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(s.p);
    gl.bindTexture(gl.TEXTURE_2D, this.now.t);
    if (s.at.P) gl.uniform1i(s.at.P, 0);
    gl.uniform4f(s.at.rect, 0, 0, 1, 1);
    if (s.at.u) gl.uniform4fv(s.at.u, this.u);
    if (s.at.w) gl.uniform2fv(s.at.w, this.c);
    if (s.at.C) gl.uniform3fv(s.at.C, this.ink);
    if (s.at.K) gl.uniform1f(s.at.K, dt * 60);
    if (s.at.first) gl.uniform1f(s.at.first, this.first ? 1 : 0);
    gl.uniform2f(s.at.R, this.w, this.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    [this.now, this.back] = [this.back, this.now];
    if (this.mips) { gl.bindTexture(gl.TEXTURE_2D, this.now.t); gl.generateMipmap(gl.TEXTURE_2D); }
    this.first = false;
  }
  /** The recipe as it is at this very moment. */
  moment() { const r = copy(this.recipe); nodes(r).forEach((n, i) => (n.b.at = [...this.at[i]])); return r; }
  free() { if (this.gone) return; this.gone = true; this.prog.users--; this.gpu.free(this.now); this.gpu.free(this.back); }
}
