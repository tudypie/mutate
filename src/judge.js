// Draws a new visual very small and unseen, and looks whether it is worth showing.
import { Visual } from './gpu.js';

const N = 64, G = 16, SHOTS = 30, WARM = 15;
const lum = (d, i) => (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;

export class Judge {
  constructor(gpu) {
    this.gpu = gpu;
    const plain = [gpu.gl.RGBA8, gpu.gl.UNSIGNED_BYTE];
    // Four desks, so four visuals can be judged side by side.
    this.desks = Array.from({ length: 4 }, () => ({ film: gpu.texture(G * SHOTS, G, plain), still: gpu.texture(N, N, plain) }));
    this.queue = [];
  }
  /** What a recipe looks like, in numbers. Null if its shader does not work. */
  async look(recipe) {
    const prog = await this.gpu.shaderFor(recipe);
    if (!prog) return null;
    prog.users++;
    const desk = this.desks.pop() || (await new Promise((go) => this.queue.push(go)));
    let m;
    try { m = await this.measure(recipe, prog, desk); }
    finally { prog.users--; const next = this.queue.shift(); if (next) next(desk); else this.desks.push(desk); }
    // Too dark is no reason to throw it away: turn the light up once and look again.
    if (m && !recipe.gain && m.traits.light > 0.008 && m.traits.light < 0.13) { recipe.gain = Math.min(3.5, 0.17 / m.traits.light); return this.look(recipe); }
    return m;
  }
  async measure(recipe, prog, desk) {
    const { gpu } = this;
    const v = new Visual(gpu, recipe, prog, N, N);
    for (let i = 0; i < WARM + SHOTS; i++) {
      v.step(1 / 30);
      if (i >= WARM) gpu.put(v, [(i - WARM) / SHOTS, 0, 1 / SHOTS, 1], { to: desk.film.f, w: G * SHOTS, h: G });
    }
    gpu.put(v, [0, 0, 1, 1], { to: desk.still.f, w: N, h: N });
    v.free();
    return count(...(await gpu.read(desk.film, desk.still)));
  }
}

function count(film, still) {
  // The picture: light, contrast, detail, colours, symmetry
  let sum = 0, sq = 0, fine = 0, mirror = 0, sat = 0, warm = 0;
  const hue = [0, 0, 0, 0, 0, 0], L = new Float32Array(N * N), small = new Float32Array(8 * 8 * 3);
  for (let i = 0; i < N * N; i++) {
    const x = i % N, y = (i / N) | 0, r = still[i * 4] / 255, g = still[i * 4 + 1] / 255, b = still[i * 4 + 2] / 255;
    L[i] = lum(still, i * 4); sum += L[i]; sq += L[i] * L[i];
    const hi = Math.max(r, g, b), c = hi - Math.min(r, g, b);
    sat += c; warm += r - b;
    if (c > 0.03) { const h = hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4; hue[Math.round(h) % 6] += c; }
    const s = (((y / 8) | 0) * 8 + ((x / 8) | 0)) * 3;
    small[s] += r / 64; small[s + 1] += g / 64; small[s + 2] += b / 64;
  }
  const n = N * N, light = sum / n, contrast = Math.sqrt(Math.max(0, sq / n - light * light));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (x) fine += Math.abs(L[y * N + x] - L[y * N + x - 1]); mirror += Math.abs(L[y * N + x] - L[y * N + N - 1 - x]); }
  // The film: movement, and light that jumps up and down
  let move = 0, flashing = 0;
  for (let c = 0; c < G * G; c++) {
    const cx = c % G, cy = (c / G) | 0;
    let before = -1, turnAt = 0, dir = 0, flips = 0;
    for (let s = 0; s < SHOTS; s++) {
      const v = lum(film, (cy * G * SHOTS + s * G + cx) * 4);
      if (before >= 0) {
        move += Math.abs(v - before);
        // A flash is a change of a tenth or more, back and forth.
        if (Math.abs(v - turnAt) > 0.1) { const now = Math.sign(v - turnAt); if (now !== dir) { flips++; dir = now; } turnAt = v; }
      } else turnAt = v;
      before = v;
    }
    if (flips > 6) flashing++;
  }
  return {
    small,
    traits: { light, contrast, edges: fine / n, detail: fine / n / Math.max(contrast, 0.02), mirror: 1 - Math.min(1, mirror / n / Math.max(contrast, 0.02)), move: move / (G * G * (SHOTS - 1)), sat: sat / n, warm: warm / n, ...Object.fromEntries(hue.map((h, i) => [`hue${i}`, h / n])) },
    flashing: flashing / (G * G),
  };
}
/** Why a visual should not be shown, or nothing. */
export function wrong(m) {
  if (!m) return 'broken';
  const t = m.traits;
  if (m.flashing > 0.12) return 'flashing';
  if (t.light < 0.035) return 'black';
  if (t.light > 0.9) return 'white';
  if (t.contrast < 0.06 || t.edges < 0.009) return 'flat';
  if (t.detail > 1) return 'noise';
  return '';
}
/** How different two visuals look, from 0. */
export function apart(a, b) {
  let s = 0;
  for (let i = 0; i < a.small.length; i++) s += Math.abs(a.small[i] - b.small[i]);
  return s / a.small.length;
}
