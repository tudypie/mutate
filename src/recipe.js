// A visual is a recipe: which blocks, in which order, with which knobs. This file makes, changes and mixes them.
//
// recipe = {
//   all:   [space…]                    folds the whole picture
//   parts: [{ space: [space…], form }]  one or two forms, each with its own folds
//   meet:  block or null               how the two forms come together
//   color, tint: [], echo: []          colours, and what stays of the last picture
//   finish: { glow: 0.4, … }
//   ink:   [[light, strength, hue] × 5]
//   speed
//   gain                               set by the judge: brings a dark one up to what you can see
// }
// block = { id, k: [4 knobs], sway: [4], rate: [4], pace, seed, at: [5] }   at: where its clocks are now, so a child goes on from the same moment

import { KINDS, FINISH, COST, HEAD, fnOf } from './blocks.js';

export const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
const chance = (p) => Math.random() < p;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const copy = (x) => JSON.parse(JSON.stringify(x));

function pickBlock(kind, not = []) {
  const ids = Object.keys(KINDS[kind]).filter((id) => !not.includes(id));
  let at = rnd(ids.reduce((s, id) => s + KINDS[kind][id].w, 0));
  for (const id of ids) if ((at -= KINDS[kind][id].w) <= 0) return id;
  return ids[0];
}
export function block(kind, id = pickBlock(kind), k) {
  const whole = KINDS[kind][id].whole;
  return {
    id,
    k: k || [rnd(), rnd(), rnd(), rnd()],
    sway: [0, 1, 2, 3].map((i) => (whole.includes(i) || k || chance(0.65) ? 0 : rnd(0.05, 0.3))),
    rate: [0, 1, 2, 3].map(() => rnd(0.05, 0.5)),
    pace: k ? 1 : rnd(0.4, 1.5),
    seed: k ? 0.37 : rnd(),
    at: [k ? 30 : rnd(20, 200), ...[0, 1, 2, 3].map(() => rnd(2 * Math.PI))],
  };
}

// ---------- colours ----------
const wrap = (h) => ((h % 1) + 1) % 1;
const INKS = [
  // neon on black
  () => { const h = rnd(); return [[0.12, 0.05, h], [0.6, 0.26, h], [0.72, 0.24, h + rnd(0.15, 0.35)], [0.7, 0.26, h + rnd(0.4, 0.6)], [0.93, 0.08, h + 0.1]]; },
  // neighbours on the wheel
  () => { const h = rnd(), s = rnd(0.05, 0.12); return [0.18, 0.42, 0.62, 0.78, 0.92].map((l, i) => [l, rnd(0.08, 0.2), h + i * s]); },
  // two opposites
  () => { const h = rnd(); return [[0.15, 0.06, h], [0.48, 0.18, h], [0.86, 0.07, h + 0.05], [0.68, 0.2, h + 0.5], [0.34, 0.13, h + 0.5]]; },
  // soft
  () => { const h = rnd(); return [0.72, 0.8, 0.86, 0.78, 0.94].map((l, i) => [l, rnd(0.05, 0.12), h + i * rnd(0.08, 0.25)]); },
  // earth, copper and teal
  () => [[0.2, 0.03, 0.55], [0.45, 0.07, 0.53], [0.64, 0.13, 0.12], [0.8, 0.1, 0.2], [0.93, 0.03, 0.24]],
  // embers
  () => [[0.1, 0.04, 0.02], [0.4, 0.17, 0.07], [0.62, 0.22, 0.11], [0.82, 0.17, 0.22], [0.96, 0.05, 0.27]],
  // water
  () => [[0.14, 0.06, 0.73], [0.38, 0.14, 0.71], [0.6, 0.13, 0.62], [0.82, 0.11, 0.5], [0.95, 0.04, 0.45]],
  // one colour
  () => { const h = rnd(), c = rnd(0.02, 0.18); return [0.1, 0.35, 0.6, 0.82, 0.96].map((l) => [l, c, h]); },
  // whole rainbow
  () => { const h = rnd(); return [0, 1, 2, 3, 4].map((i) => [rnd(0.55, 0.82), rnd(0.16, 0.26), h + i * 0.2]); },
];
export const inks = () => pick(INKS)().map(([l, c, h]) => [l, c, wrap(h)]);

/** OKLCH to screen colours, so equal steps look equal. */
export function toRgb([l, c, h]) {
  const a = c * Math.cos(h * 2 * Math.PI), b = c * Math.sin(h * 2 * Math.PI);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S]
    .map((x) => clamp(x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
}

// ---------- making one from nothing ----------
const some = (kind, most) => { const out = []; for (let n = Math.floor(rnd(most + 1)); n > 0; n--) out.push(block(kind, pickBlock(kind, out.map((b) => b.id)))); return out; };
const heavy = (r) => r.parts.some((p) => KINDS.form[p.form.id].cost);
function finish() {
  const f = {};
  for (const [id, b] of Object.entries(FINISH)) if (chance(b.w * 0.17)) f[id] = rnd(0.25, 0.9);
  return f;
}
export function random() {
  const r = {
    all: some('space', 2), parts: [{ space: some('space', 1), form: block('form') }], meet: null,
    color: block('color'), tint: chance(0.45) ? [block('tint')] : [], echo: chance(0.55) ? [block('echo')] : [],
    finish: finish(), ink: inks(), speed: rnd(0.4, 1.3),
  };
  if (chance(0.45)) addPart(r);
  return tidy(r);
}
function addPart(r) {
  const not = heavy(r) ? Object.keys(KINDS.form).filter((id) => KINDS.form[id].cost) : [];
  r.parts.push({ space: some('space', 1), form: block('form', pickBlock('form', not)) });
  r.meet = block('meet');
}
/** Keeps a recipe inside what a phone can draw. */
function tidy(r) {
  r.all = r.all.slice(0, 4);
  for (const p of r.parts) p.space = p.space.slice(0, 3);
  while (r.all.length + r.parts.reduce((s, p) => s + p.space.length, 0) > 6) (r.parts.find((p) => p.space.length)?.space || r.all).pop();
  if (r.parts.length < 2) r.meet = null;
  else if (!r.meet) r.meet = block('meet');
  if (r.parts.length > 1 && r.parts.every((p) => KINDS.form[p.form.id].cost)) r.parts[1].form = block('form', pickBlock('form', ['deep', 'temple']));
  r.tint = r.tint.slice(0, 2);
  r.echo = r.echo.slice(0, 2);
  return r;
}

// ---------- changing one ----------
/** Every place in a recipe where a block sits, with a way to put another one there. */
export function nodes(r) {
  const out = [];
  const list = (kind, l) => l.forEach((b, i) => out.push({ kind, b, set: (x) => (l[i] = x) }));
  list('space', r.all);
  r.parts.forEach((p) => { list('space', p.space); out.push({ kind: 'form', b: p.form, set: (x) => (p.form = x) }); });
  if (r.meet) out.push({ kind: 'meet', b: r.meet, set: (x) => (r.meet = x) });
  out.push({ kind: 'color', b: r.color, set: (x) => (r.color = x) });
  list('tint', r.tint);
  list('echo', r.echo);
  return out;
}
const spaces = (r) => [r.all, ...r.parts.map((p) => p.space)];
const CHANGES = [
  [3, (r) => { const l = pick(spaces(r)); l.splice(Math.floor(rnd(l.length + 1)), 0, block('space')); }],
  [1.5, (r) => { const l = pick(spaces(r).filter((x) => x.length)); if (l) l.splice(Math.floor(rnd(l.length)), 1); }],
  [1, (r) => { const l = pick(spaces(r).filter((x) => x.length > 1)); if (l) l.reverse(); }],
  [1, (r) => { const from = pick(spaces(r).filter((x) => x.length)); if (from) pick(spaces(r)).push(from.pop()); }],
  [2.5, (r) => { const n = pick(nodes(r).filter((x) => x.kind === 'space')); if (n) n.set(block('space')); }],
  [2.5, (r) => { pick(r.parts).form = block('form'); }],
  [1.5, (r) => { if (r.parts.length < 2) addPart(r); else if (chance(0.5)) r.parts.splice(Math.floor(rnd(2)), 1); else r.parts.reverse(); }],
  [1, (r) => { if (r.meet) r.meet = block('meet'); }],
  [1.5, (r) => { r.color = block('color'); }],
  [1, (r) => { if (r.tint.length && chance(0.5)) r.tint.pop(); else r.tint.push(block('tint')); }],
  [1.5, (r) => { if (r.echo.length && chance(0.5)) r.echo.pop(); else r.echo.push(block('echo')); }],
  [1.5, (r) => { r.finish = chance(0.5) ? finish() : { ...r.finish, ...finish() }; }],
];
function changeOne(r) {
  let at = rnd(CHANGES.reduce((s, c) => s + c[0], 0));
  for (const [w, f] of CHANGES) if ((at -= w) <= 0) return f(r);
}
/** much: 0 to 1, how far the knobs go. changes: how many blocks come, go or move. */
export function mutate(from, much = 0.35, changes = 0) {
  const r = copy(from);
  delete r.gain;
  for (let i = 0; i < changes; i++) changeOne(r);
  const far = () => (Math.random() + Math.random() - 1) * (0.25 + much);
  for (const { kind, b } of nodes(r)) {
    const whole = KINDS[kind][b.id].whole;
    for (let i = 0; i < 4; i++) {
      if (chance(0.25 + much * 0.6)) b.k[i] = clamp(b.k[i] + far() * (whole.includes(i) ? 1.4 : 1));
      if (!whole.includes(i) && chance(much * 0.3)) b.sway[i] = chance(0.4) ? 0 : clamp(b.sway[i] + far() * 0.4, 0, 0.35);
      if (chance(much * 0.3)) b.rate[i] = clamp(b.rate[i] + far() * 0.4, 0.03, 0.6);
    }
    if (chance(much * 0.4)) b.pace = clamp(b.pace + far(), 0.15, 1.8);
    if (chance(much * 0.25)) b.seed = rnd();
  }
  if (chance(0.3 + much * 0.5)) {
    const h = far() * 0.7, c = 1 + far() * 0.8;
    r.ink = r.ink.map(([l, s, hue]) => [clamp(l + far() * 0.12, 0.05, 0.98), clamp(s * c, 0, 0.3), wrap(hue + h + far() * 0.1)]);
  }
  if (chance(0.08 + much * 0.35)) r.ink = inks();
  if (chance(much * 0.6)) r.speed = clamp(r.speed * (1 + far() * 1.2), 0.15, 2);
  for (const id in r.finish) if (chance(much)) r.finish[id] = clamp(r.finish[id] + far(), 0.1, 1);
  return tidy(r);
}
/** A child of two: the bones of one, some pieces of the other. */
export function cross(a, b) {
  const r = copy(a), o = copy(b);
  delete r.gain;
  if (chance(0.5)) r.all = o.all;
  if (chance(0.4)) r.parts[0] = pick(o.parts);
  if (chance(0.4) && r.parts.length < 2) { r.parts.push(pick(o.parts)); r.parts = copy(r.parts); r.meet = block('meet'); }
  if (chance(0.5)) { r.color = o.color; r.tint = o.tint; }
  if (chance(0.5)) r.ink = o.ink;
  if (chance(0.5)) { r.echo = o.echo; r.finish = o.finish; }
  return tidy(r);
}

// ---------- from a recipe to a shader ----------
/** Two recipes with the same key share one shader: only their knobs differ. */
export const key = (r) => [r.all.map((b) => b.id), r.parts.map((p) => [p.space.map((b) => b.id), p.form.id]), r.meet?.id, r.color.id, r.tint.map((b) => b.id), r.echo.map((b) => b.id)].map((x) => JSON.stringify(x ?? 0)).join('|');

/** The functions a recipe needs, and the steps from the place p to the colour c. k, t and d say where knobs, clock and seed of block i come from. */
export function body(r, k, t, d) {
  const used = new Map();
  let n = 0;
  const call = (kind, id, args, more) => { used.set(kind + id, [kind, id]); const i = n++; return `${kind}_${id}(${args},${k(i)}${more ? `,${t(i)}` : ''}${more === 2 ? `,${d(i)}` : ''})`; };
  let m = 'S s=S(p,vec3(0),1.);\n';
  for (const b of r.all) m += `s=${call('space', b.id, 's', 2)};\n`;
  r.parts.forEach((part, i) => {
    m += `S s${i}=s; s${i}.l=vec3(0); s${i}.m=1.;\n`;
    if (i && KINDS.meet[r.meet.id].push) m += `s1.q+=(f0.x-.5+f0.y*.4)*PUSH;\n`;
    for (const b of part.space) m += `s${i}=${call('space', b.id, `s${i}`, 2)};\n`;
    m += `vec2 f${i}=${call('form', part.form.id, `s${i}.q`, 2)}; f${i}.y*=s${i}.m;\n`;
  });
  if (r.parts.length > 1) { m = m.replace('PUSH', `mix(.3,1.6,${k(n)}.x)`); m += `vec2 f=${call('meet', r.meet.id, 'f0,f1')};\n`; }
  else m += 'vec2 f=f0;\n';
  m += `f.y*=s.m; f=clamp(f,vec2(-60.),vec2(60.,1.6)); vec3 c=${call('color', r.color.id, 'f', 1)};\nc+=${['s.l', ...r.parts.map((_, i) => `s${i}.l`)].join('+')};\n`;
  for (const b of r.tint) m += `c=${call('tint', b.id, 'max(c,0.),p', 1)};\n`;
  m += 'c=clamp(c,0.,1.6);\n';
  if (r.echo.length) { m += 'if(first<.5){\n'; for (const b of r.echo) m += `c=${call('echo', b.id, 'c,p', 2)};\n`; m += '}\n'; }
  const fns = [...used.values()].map(([k, id]) => fnOf(k, id)).join('');
  return { fns, steps: `vec2 p=(gl_FragCoord.xy*2.-R)/min(R.x,R.y);\n${m}if(!(c.x+c.y+c.z<99.))c=vec3(0);\nc=clamp(c,0.,4.);\n` };
}
export function shader(r) {
  const { fns, steps } = body(r, (i) => `u[${i}]`, (i) => `w[${i}].x`, (i) => `w[${i}].y`);
  return `${HEAD}${fns}void main(){\n${steps}o=vec4(c,1.);\n}`;
}
export const needsMips = (r) => !!(r.finish.glow || r.finish.relief || r.finish.dots || r.echo.some((b) => KINDS.echo[b.id].mips));
/** How hard it is to draw. 1 is the simplest visual. */
export const cost = (r) => nodes(r).reduce((s, n) => s + (COST[n.b.id] || 0), 1);
/** How many numbers make up this visual. */
export const size = (r) => nodes(r).length * 14 + 15 + Object.keys(r.finish).length + 1;

/** The names of what is in it, for the taste. */
export function traits(r) {
  const t = {};
  for (const { kind, b } of nodes(r)) t[`${kind}:${b.id}`] = 1;
  for (const id in r.finish) t[`finish:${id}`] = r.finish[id];
  t['two forms'] = r.parts.length > 1 ? 1 : 0;
  t.busy = nodes(r).length / 8;
  t.pace = r.speed;
  for (const c of r.ink) { // Which colours it is made of
    const [R, G, B] = toRgb(c), hi = Math.max(R, G, B), d = hi - Math.min(R, G, B);
    if (d > 0.05) { const n = 'ink' + (Math.round(hi === R ? ((G - B) / d + 6) % 6 : hi === G ? (B - R) / d + 2 : (R - G) / d + 4) % 6); t[n] = (t[n] || 0) + d / 5; }
    t.inklight = (t.inklight || 0) + c[0] / 5;
  }
  return t;
}

// ---------- where it starts: your DMT toy ----------
export function dmt() {
  const b = (kind, id, k) => block(kind, id, k);
  return {
    all: [b('space', 'fold', [0.75, 0.3, 0.35, 0.7])],
    parts: [{ space: [b('space', 'mirror', [0.4, 0.8, 0.5, 0.5])], form: b('form', 'flower', [0.6, 0.4, 0.7, 0.5]) }, { space: [], form: b('form', 'blobs', [0.5, 0.25, 0.5, 0]) }],
    meet: b('meet', 'cut', [0.2, 0, 0, 0]), color: b('color', 'ramp', [0.25, 0.3, 0.35, 0.5]), tint: [], echo: [b('echo', 'trails', [0.5, 0.56, 0.55, 0.06])],
    finish: { glow: 0.55, edge: 0.3 }, ink: [[0.13, 0.05, 0.8], [0.5, 0.12, 0.5], [0.85, 0.13, 0.5], [0.68, 0.19, 0.13], [0.72, 0.13, 0.42]], speed: 0.7,
  };
}
