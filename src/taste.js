// Your taste: one number for every trait a visual can have. Each choice moves them a little.
// It learns the way a chess rating does: a surprising choice teaches more than one it saw coming.

const SCALE = { light: 4, contrast: 6, edges: 10, detail: 2, mirror: 1.5, move: 25, sat: 4, warm: 4, hue0: 7, hue1: 7, hue2: 7, hue3: 7, hue4: 7, hue5: 7, pace: 1.2, busy: 1.2, ink0: 3, ink1: 3, ink2: 3, ink3: 3, ink4: 3, ink5: 3, inklight: 3 };
const LEARN = 0.22, FORGET = 0.992;

export class Taste {
  constructor(saved) { this.w = saved?.w || {}; this.n = saved?.n || 0; }
  /** How much you would like it. Traits it can't know yet are left out. */
  score(traits) { let s = 0; for (const t in traits) if (this.w[t]) s += this.w[t] * traits[t] * (SCALE[t] || 1); return s; }
  /** You took one and left the others. weight: how sure that says something. */
  choose(taken, left, weight = 1) {
    const all = [taken, ...left], e = all.map((t) => this.score(t)), top = Math.max(...e), p = e.map((x) => Math.exp(x - top)), sum = p.reduce((a, b) => a + b, 0);
    const names = new Set(all.flatMap(Object.keys));
    for (const t of names) {
      const usual = all.reduce((s, x, i) => s + (x[t] || 0) * p[i] / sum, 0);
      this.w[t] = (this.w[t] || 0) * FORGET + LEARN * weight * ((taken[t] || 0) - usual) * (SCALE[t] || 1);
      if (Math.abs(this.w[t]) < 1e-3) delete this.w[t];
    }
    this.n++;
  }
}
