// The grid, your path and what you saved.
import { Gpu, Visual } from './gpu.js';
import { Judge } from './judge.js';
import { Taste } from './taste.js';
import { round } from './round.js';
import { dmt, traits, nodes } from './recipe.js';
import { KINDS, FINISH } from './blocks.js';

const $ = (id) => document.getElementById(id);
const KEY = 'mutate/1', MIDDLE = 4, HOLD = 450;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- what stays ----------
let store = {};
try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const taste = new Taste(store.taste), path = store.path || [], saved = store.saved || [];
let at = Math.min(store.at ?? path.length - 1, path.length - 1), id = store.id || 1;
function keep() {
  while (path.length > 200) { path.shift(); at = Math.max(0, at - 1); }
  for (;;) {
    try { return localStorage.setItem(KEY, JSON.stringify({ taste, path, saved, at, id })); }
    catch { if (path.length < 10) return say('There is no room left to save more.'); const cut = Math.min(10, at); if (!cut) return; path.splice(0, cut); at -= cut; }
  }
}

// ---------- the picture ----------
let gpu, judge;
try { gpu = new Gpu($('screen')); judge = new Judge(gpu); } catch (e) { say(`Mutate can't draw here. ${e.message}`, 1e9); throw e; }
const canvas = $('screen');
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); keep(); });
canvas.addEventListener('webglcontextrestored', () => location.reload());

const cells = Array.from({ length: 9 }, (_, i) => {
  const b = document.createElement('button');
  b.innerHTML = $('which').innerHTML;
  b.setAttribute('aria-label', i === MIDDLE ? 'Yours. See it on the whole screen' : `Go on from mutation ${i < MIDDLE ? i + 1 : i}`);
  if (i === MIDDLE) b.className = 'yours';
  $('grid').append(b);
  return b;
});
const tiles = Array(9).fill(null); // { visual, item, box, alpha }
let leaving = [], full = false, W = 1, H = 1, dpr = 1, boxes = [];

// How sharp, and how often the eight around yours move. It steps down by itself when a phone can't follow.
const LEVELS = [[2, 1], [1.5, 1], [1.1, 1], [1, 2], [0.75, 2], [0.55, 2], [0.42, 3]];
const pace = { grid: 2, full: 1, sum: 0, n: 0, good: 0, tooMuch: { grid: -1, full: -1 } };
const mode = () => (full ? 'full' : 'grid');
const sharp = () => Math.min(LEVELS[pace[mode()]][0], devicePixelRatio || 1, 2) || 1;

function measure() {
  W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  boxes = cells.map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  fit();
}
function fit() {
  tiles.forEach((t, i) => { if (t && !(full && i !== MIDDLE)) { const b = full ? [0, 0, W, H] : boxes[i]; t.visual.resize(b[2] * sharp(), b[3] * sharp()); } });
}
addEventListener('resize', measure);

let last = 0, frame = 0;
function draw(now) {
  requestAnimationFrame(draw);
  const dt = Math.min((now - last) / 1000, 0.05) || 0.016, gl = gpu.gl, ease = calm ? 1 : 1 - Math.exp(-dt * 13);
  last = now; frame++;
  const every = LEVELS[pace[mode()]][1];
  const go = (t, i) => {
    t.wait = (t.wait || 0) + dt;
    if (i === MIDDLE || (frame + i) % every === 0) { t.visual.step(Math.min(t.wait, 0.1) * (calm ? 0.5 : 1)); t.wait = 0; }
  };
  tiles.forEach((t, i) => { if (t && !(full && i !== MIDDLE && t.alpha < 0.02)) go(t, i); });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.clearColor(0.043, 0.043, 0.051, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const put = (t, i, want, alpha) => {
    t.box = t.box ? t.box.map((x, j) => (Math.abs(want[j] - x) < 0.4 ? want[j] : x + (want[j] - x) * ease)) : want;
    t.alpha = (t.alpha ?? 0) + (alpha - (t.alpha ?? 0)) * (calm ? 1 : 1 - Math.exp(-dt * (alpha ? 7 : 11)));
    if (t.alpha < 0.01) return;
    const [x, y, w, h] = t.box, s = 0.92 + 0.08 * (i === MIDDLE ? 1 : t.alpha);
    gpu.put(t.visual, [(x + w * (1 - s) / 2) / W, 1 - (y + h * (1 + s) / 2) / H, w * s / W, h * s / H], { w: canvas.width, h: canvas.height, alpha: Math.min(1, t.alpha), round: full && w > W * 0.98 ? 0 : 12 * dpr });
  };
  leaving = leaving.filter((t) => { put(t, -1, t.box, 0); if (t.alpha < 0.02) { t.visual.free(); return false; } return true; });
  tiles.forEach((t, i) => t && i !== MIDDLE && put(t, i, boxes[i], full ? 0 : 1));
  if (tiles[MIDDLE]) put(tiles[MIDDLE], MIDDLE, full ? [0, 0, W, H] : boxes[MIDDLE], 1);
  watch(now, dt);
}
/** Only counts while nothing is being searched, because new shaders make it stutter. */
function watch(now, dt) {
  if (searching || document.hidden || now < quiet) { pace.sum = pace.n = 0; return; }
  pace.sum += dt; pace.n++;
  if (pace.n < 45) return;
  const ms = pace.sum / pace.n * 1000, m = mode();
  pace.sum = pace.n = 0;
  if (ms > 21 && pace[m] < LEVELS.length - 1) { pace.tooMuch[m] = Math.max(pace.tooMuch[m], pace[m]); pace[m]++; pace.good = 0; fit(); quiet = now + 300; }
  else if (ms < 17.6 && ++pace.good > 8 && pace[m] - 1 > pace.tooMuch[m] && LEVELS[pace[m]][0] < dpr) { pace[m]--; pace.good = 0; fit(); quiet = now + 300; }
}

// ---------- a round ----------
let turn = 0, searching = false, quiet = 0;
async function place(i, item) {
  const prog = await gpu.shaderFor(item.recipe);
  if (!prog) return null;
  const b = boxes[i];
  return { item, visual: new Visual(gpu, item.recipe, prog, b[2] * sharp(), b[3] * sharp()), alpha: 0 };
}
const goodbye = (i) => { if (tiles[i]) { leaving.push(tiles[i]); tiles[i] = null; } };
async function around(plan) {
  const mine = ++turn, here = path[at];
  searching = true;
  for (let i = 0; i < 9; i++) if (i !== MIDDLE) goodbye(i);
  const parent = tiles[MIDDLE].visual.moment(), look = (await judge.look(parent)) || here.look;
  if (mine !== turn) return;
  await round({
    plan, parent, look, judge, taste, still: () => mine === turn,
    others: [...saved, ...path.slice(-12)].filter((x) => x.id !== here.id).map((x) => x.recipe),
    show: async (n, { recipe, look, kind }) => {
      const i = n < MIDDLE ? n : n + 1, t = await place(i, { id: id++, recipe, look, kind });
      if (!t) return;
      if (mine !== turn) return t.visual.free();
      tiles[i] = t;
    },
  });
  if (mine === turn) { searching = false; quiet = performance.now() + 800; }
}
const shown = () => tiles.filter((t, i) => t && i !== MIDDLE);

function choose(i) {
  const t = tiles[i];
  if (!t || t.alpha < 0.3) return;
  taste.choose(t.item.look.traits, shown().filter((x) => x !== t).map((x) => x.item.look.traits));
  goodbye(MIDDLE);
  tiles[MIDDLE] = t; tiles[i] = null;
  path.push(store_(t)); at = path.length - 1;
  const b = boxes[MIDDLE]; t.visual.resize(b[2] * sharp(), b[3] * sharp());
  after();
  around();
}
function others() {
  const now = shown();
  if (searching && now.length < 4) return;
  taste.choose(path[at].look.traits, now.map((t) => t.item.look.traits), 0.35);
  keep();
  around();
}
async function visit(item, n) {
  if (n === undefined) { path.push(item); n = path.length - 1; }
  const mine = ++turn;
  at = n;
  const t = await place(MIDDLE, item);
  if (!t || mine !== turn) return t?.visual.free();
  t.box = boxes[MIDDLE];
  goodbye(MIDDLE);
  tiles[MIDDLE] = t;
  after();
  around();
}
function after() { keep(); strip(); hints(); }

// ---------- your path and what you saved ----------
/** What is written down about a visual, with a small picture of it. */
function store_(t) {
  const { id, look } = t.item, recipe = t.visual.moment(), N = 88, gl = gpu.gl, v = t.visual, a = v.w / v.h;
  store_.to ||= gpu.texture(N, N, [gl.RGBA8, gl.UNSIGNED_BYTE]);
  gpu.put(v, [0, 0, 1, 1], { to: store_.to.f, w: N, h: N, crop: a > 1 ? [0.5 - 0.5 / a, 0, 1 / a, 1] : [0, 0.5 - 0.5 * a, 1, a] });
  const d = new Uint8Array(N * N * 4), c = Object.assign(document.createElement('canvas'), { width: N, height: N }), x = c.getContext('2d'), p = x.createImageData(N, N);
  gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, d);
  for (let y = 0; y < N; y++) p.data.set(d.subarray(y * N * 4, (y + 1) * N * 4), (N - 1 - y) * N * 4);
  x.putImageData(p, 0, 0);
  const short = (n) => Math.round(n * 1e4) / 1e4;
  return { id, recipe: JSON.parse(JSON.stringify(recipe, (_, n) => (typeof n === 'number' ? short(n) : n))), look: { small: Array.from(look.small, short), traits: Object.fromEntries(Object.entries(look.traits).map(([k, n]) => [k, short(n)])) }, picture: c.toDataURL('image/jpeg', 0.8) };
}
let showSaved = false;
function strip() {
  const s = $('strip'), list = showSaved ? saved : path;
  s.replaceChildren(...list.map((item, n) => {
    const b = document.createElement('button');
    b.className = 'step';
    b.style.backgroundImage = `url(${item.picture})`;
    b.setAttribute('aria-label', showSaved ? `Saved visual ${n + 1}` : `Step ${n + 1}`);
    if (showSaved ? item.id === path[at]?.id : n === at) b.setAttribute('aria-current', 'true');
    b.onclick = () => (showSaved ? visit(item) : n !== at && visit(item, n));
    return b;
  }));
  if (showSaved) {
    if (!list.length) s.append(Object.assign(document.createElement('p'), { textContent: 'Hold a visual to save it here.' }));
    if (taste.n) {
      const b = Object.assign(document.createElement('button'), { className: 'word', textContent: 'Forget my taste' });
      b.onclick = () => { if (b.dataset.sure) { taste.w = {}; taste.n = 0; keep(); strip(); say('Your taste starts from zero again.'); } else { b.dataset.sure = 1; b.textContent = 'Tap again to forget'; } };
      s.append(b);
    }
  }
  s.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}
function save(i) {
  const t = tiles[i];
  if (!t) return;
  const n = saved.findIndex((x) => x.id === t.item.id);
  if (n >= 0) { saved.splice(n, 1); say('No longer saved'); }
  else {
    saved.push(store_(t));
    const rest = shown().filter((x) => x !== t).map((x) => x.item.look.traits);
    if (rest.length) taste.choose(t.item.look.traits, rest, 0.5);
    cells[i].classList.remove('saved'); void cells[i].offsetWidth; cells[i].classList.add('saved');
    navigator.vibrate?.(12);
    if (full) say('Saved');
  }
  keep(); strip(); tools();
}

// ---------- the whole screen ----------
function open(on) {
  full = on;
  if (on) opened = performance.now();
  document.body.classList.toggle('full', on);
  $('full').hidden = !on;
  pace.sum = pace.n = 0; quiet = performance.now() + 700;
  fit(); tools();
  (on ? $('close') : cells[MIDDLE]).focus({ preventScroll: true });
}
function tools() {
  const t = tiles[MIDDLE];
  if (!t) return;
  const r = t.item.recipe;
  $('made').textContent = [...new Set([...nodes(r).filter((n) => n.kind !== 'meet').map((n) => KINDS[n.kind][n.b.id].name), ...Object.keys(r.finish).map((f) => FINISH[f].name)])].join(', ');
  $('keep').setAttribute('aria-pressed', saved.some((x) => x.id === t.item.id));
}
async function picture() {
  const t = tiles[MIDDLE], gl = gpu.gl;
  gpu.put(t.visual, [0, 0, 1, 1], { w: canvas.width, h: canvas.height });
  gl.flush();
  const blob = await new Promise((go) => canvas.toBlob(go, 'image/png')), file = new File([blob], `mutate-${t.item.id}.png`, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---------- hands ----------
// A tap counts when the finger leaves. Browsers swallow the click of a tap that comes right after a swipe.
let press = null, opened = 0;
const act = (i) => { if (i !== MIDDLE) choose(i); else if (tiles[MIDDLE]) open(true); };
$('grid').addEventListener('pointerdown', (e) => {
  clearTimeout(press?.timer);
  press = null;
  const i = cells.findIndex((c) => c.contains(e.target));
  if (i < 0 || e.button) return;
  press = { i, x: e.clientX, y: e.clientY, at: e.timeStamp, id: e.pointerId, timer: setTimeout(() => { press = null; save(i); }, HOLD) };
});
addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) clearTimeout(press.timer); });
addEventListener('pointerup', (e) => {
  if (!press || e.pointerId !== press.id) return;
  const { i, x, y, timer } = press, dx = e.clientX - x, dy = e.clientY - y;
  clearTimeout(timer); press = null;
  if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx)) { if (dy < 0) others(); else back(); }
  else if (Math.hypot(dx, dy) < 24) act(i);
});
addEventListener('pointercancel', () => { clearTimeout(press?.timer); press = null; });
addEventListener('contextmenu', (e) => { if (e.target.closest('#grid')) e.preventDefault(); });
// Clicks without a finger or mouse: the keyboard and screen readers.
cells.forEach((c, i) => (c.onclick = (e) => { if (e.detail === 0) act(i); }));
const back = () => { if (at > 0) visit(path[at - 1], at - 1); };
$('close').onclick = () => { if (performance.now() - opened > 400) open(false); }; // Not the click of the tap that opened it
$('keep').onclick = () => save(MIDDLE);
$('picture').onclick = picture;
$('others').onclick = others;
$('which').onclick = () => { showSaved = !showSaved; $('which').setAttribute('aria-pressed', showSaved); $('which').setAttribute('aria-label', showSaved ? 'Show your path' : 'Show saved visuals'); strip(); };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (full) { if (e.key === 'Escape') open(false); return; }
  if (/^[1-9]$/.test(e.key)) cells[Number(e.key) - 1].click();
  else if (e.key === 'o') others();
  else if (e.key === 'Backspace') back();
});

// ---------- words ----------
let quietAt;
function say(text, ms = 2200) { $('hint').textContent = text; $('hint').classList.add('on'); clearTimeout(quietAt); quietAt = setTimeout(() => $('hint').classList.remove('on'), ms); }
function hints() {
  if (path.length === 1 && !taste.n) say('Tap the one you like. Yours is in the middle.', 9000);
  else if (path.length === 3 && taste.n === 2) say('Swipe up for eight others.', 5000);
  else if (path.length === 5 && taste.n <= 5) say('Hold one to save it.', 5000);
  else if (!full) $('hint').classList.remove('on');
}

// ---------- start ----------
measure();
if (!path.length) {
  const recipe = dmt(), look = await judge.look(recipe);
  const item = { id: id++, recipe, look: { ...look, traits: { ...traits(recipe), ...look?.traits } } };
  const t = await place(MIDDLE, item);
  for (let i = 0; i < 40; i++) t.visual.step(1 / 60);
  tiles[MIDDLE] = t;
  path.push(store_(t)); at = 0;
  after();
  requestAnimationFrame(draw);
  around(Array(8).fill('wild'));
} else {
  requestAnimationFrame(draw);
  visit(path[at], at);
}
window.mutate = { tiles, path, saved, taste, pace, get searching() { return searching; }, choose, others, level: () => LEVELS[pace[mode()]] };
