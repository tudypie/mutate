// The smallest ISF host that is still strict: old GLSL (ES 1.00), so what runs here runs in most places.
export class IsfPlayer {
  constructor(code, w, h) {
    const about = (this.about = JSON.parse(code.match(/^\/\*(\{[\s\S]*?\})\*\//)[1]));
    const gl = (this.gl = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('webgl2', { alpha: false, antialias: false }));
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear');
    Object.assign(this, { w, h, time: 0, frame: 0, values: Object.fromEntries(about.INPUTS.map((i) => [i.NAME, i.DEFAULT])) });
    const targets = about.PASSES.filter((p) => p.TARGET);
    const head = `precision highp float; precision highp int;\nuniform int PASSINDEX,FRAMEINDEX; uniform vec2 RENDERSIZE; uniform float TIME,TIMEDELTA;\n#define IMG_NORM_PIXEL(a,b) texture2D(a,b)\n${about.INPUTS.map((i) => `uniform ${i.TYPE === 'color' ? 'vec4' : 'float'} ${i.NAME};`).join('\n')}\n${targets.map((t) => `uniform sampler2D ${t.TARGET};`).join('\n')}\n`;
    const p = (this.p = gl.createProgram());
    for (const [kind, source] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }'], [gl.FRAGMENT_SHADER, head + code]]) {
      const s = gl.createShader(kind); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p); gl.useProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
    const size = (text, all) => Math.max(1, Math.floor(text ? new Function(`return ${text.replaceAll('$WIDTH', w).replaceAll('$HEIGHT', h)}`)() : all));
    this.targets = Object.fromEntries(targets.map((t) => { const a = size(t.WIDTH, w), b = size(t.HEIGHT, h); return [t.TARGET, { keep: t.PERSISTENT, now: this.picture(a, b, t.FLOAT), back: this.picture(a, b, t.FLOAT) }]; }));
  }
  picture(w, h, float) {
    const gl = this.gl, t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, float ? gl.RGBA32F : gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }
  step(dt) {
    const gl = this.gl, at = (n) => gl.getUniformLocation(this.p, n);
    this.time += dt;
    gl.uniform1i(at('FRAMEINDEX'), this.frame); gl.uniform1f(at('TIME'), this.time); gl.uniform1f(at('TIMEDELTA'), dt);
    for (const [n, v] of Object.entries(this.values)) Array.isArray(v) ? gl.uniform4fv(at(n), v) : gl.uniform1f(at(n), v);
    // What a host doesn't promise to keep is gone
    for (const t of Object.values(this.targets)) if (!t.keep) for (const x of [t.now, t.back]) { gl.bindFramebuffer(gl.FRAMEBUFFER, x.f); gl.clearColor(1, 0, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    this.about.PASSES.forEach((pass, i) => {
      const to = pass.TARGET && this.targets[pass.TARGET], { w, h } = to ? to.back : this;
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.back.f : null);
      Object.entries(this.targets).forEach(([n, t], unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.now.t); gl.uniform1i(at(n), unit); });
      gl.viewport(0, 0, w, h); gl.uniform2f(at('RENDERSIZE'), w, h); gl.uniform1i(at('PASSINDEX'), i);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (to) [to.now, to.back] = [to.back, to.now];
    });
    this.frame++;
  }
}
