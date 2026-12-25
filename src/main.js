// The grid, your path and what you saved.
import { Gpu, Visual } from './gpu.js';
import { Judge } from './judge.js';
import { Taste } from './taste.js';
import { Breeder } from './round.js';
import { dmt, traits, nodes, cost } from './recipe.js';
import { KINDS, FINISH } from './blocks.js';
import { web } from './export/web.js';
import { isf } from './export/isf.js';

const $ = (id) => document.getElementById(id);
const KEY = 'mutate/1', MIDDLE = 4, HOLD = 450, TWICE = 280;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- what stays ----------
let store = {};
try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const taste = new Taste(store.taste), path = store.path || [], saved = store.saved || [];
let at = Math.min(store.at ?? path.length - 1, path.length - 1), id = store.id || 1;
/** Writing it all down takes a moment, so that waits until nothing else is going on. */
let writing;
function keep() { clearTimeout(writing); writing = setTimeout(write, 700); }
addEventListener('pagehide', () => writing && write());
addEventListener('visibilitychange', () => document.hidden && writing && write());
function write() {
  clearTimeout(writing); writing = 0;
  while (path.length > 200) { path.shift(); at = Math.max(0, at - 1); }
  for (;;) {
    try { return localStorage.setItem(KEY, JSON.stringify({ taste, path, saved, at, id, budget: Math.round(load.budget) })); }
    catch { if (path.length < 10) return say('There is no room left to save more.'); const cut = Math.min(10, at); if (!cut) return; path.splice(0, cut); at -= cut; }
  }
}

// ---------- the picture ----------
let gpu, judge;
try { gpu = new Gpu($('screen')); judge = new Judge(gpu); } catch (e) { say(`Mutate can't draw here. ${e.message}`, 1e9); throw e; }
const canvas = $('screen');
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); write(); });
canvas.addEventListener('webglcontextrestored', () => location.reload());

const cells = Array.from({ length: 9 }, (_, i) => {
  const b = document.createElement('button');
  b.innerHTML = $('which').innerHTML;
  b.setAttribute('aria-label', i === MIDDLE ? 'Yours. See it on the whole screen' : `Go on from mutation ${i < MIDDLE ? i + 1 : i}`);
  if (i === MIDDLE) b.className = 'yours';
  $('grid').append(b);
  return b;
});
const tiles = Array(9).fill(null); // { visual, item, box, alpha }. `big` is the one the whole screen shows.
let leaving = [], full = false, big = MIDDLE, W = 1, H = 1, dpr = 1, boxes = [];

// The graphics card gets a budget: pixels per frame, times how hard they are. It is shared fairly, so one heavy
// visual gets a little less sharp instead of slowing down all nine. The budget follows what this device can do.
const load = { budget: store.budget || 5e6, every: 1, times: [], sum: 0, good: 0, limit: Infinity, usual: 17, before: null, sharpest: false };
const LOW = 0.5, top = () => Math.min(devicePixelRatio || 1, 2);

function measure() {
  W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  boxes = cells.map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  fit(true);
}
/** How sharp each visual may be. Only changes one that is really off, because a new size costs a moment too. */
function fit(force) {
  const b = (i) => (full ? [0, 0, W, H] : boxes[i]), here = full ? [big] : [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const need = (every) => here.reduce((s, i) => s + (b(i)[2] * b(i)[3] * Math.sqrt(tiles[i]?.cost || 5)) / (i === MIDDLE ? 1 : every), 0);
  // Not enough for all? First the eight around yours move less often, only then everything gets less sharp.
  let s;
  for (load.every = 1; ; load.every++) { s = Math.sqrt(load.budget / need(load.every)); if (full || s > 1.1 || load.every === 3) break; }
  load.sharpest = true;
  load.sharp = here.map((i) => { const x = Math.max(LOW, Math.min(top(), s * (tiles[i]?.cost || 5) ** -0.25)); if (x < top()) load.sharpest = false; return x; });
  here.forEach((i, n) => {
    const t = tiles[i];
    if (!t) return;
    const w = b(i)[2] * load.sharp[n], off = w / t.visual.w;
    if (force || off > 1.25 || off < 0.87) t.visual.resize(w, b(i)[3] * load.sharp[n]);
  });
}
const sharpAt = (i) => load.sharp[full ? 0 : i];
addEventListener('resize', measure);

let last = 0, frame = 0;
function draw(now) {
  requestAnimationFrame(draw);
  const dt = Math.min((now - last) / 1000, 0.05) || 0.016, gl = gpu.gl, ease = calm ? 1 : 1 - Math.exp(-dt * 13);
  last = now; frame++;
  const go = (t, i) => {
    t.wait = (t.wait || 0) + dt;
    if (i === MIDDLE || (frame + i) % load.every === 0) { t.visual.step(Math.min(t.wait, 0.1) * (calm ? 0.5 : 1)); t.wait = 0; }
  };
  tiles.forEach((t, i) => { if (t && !(full && i !== big && t.alpha < 0.02)) go(t, i); });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.clearColor(0.043, 0.043, 0.051, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const put = (t, i, want, alpha) => {
    t.box = t.box ? t.box.map((x, j) => (Math.abs(want[j] - x) < 0.4 ? want[j] : x + (want[j] - x) * ease)) : want;
    t.alpha = (t.alpha ?? 0) + (alpha - (t.alpha ?? 0)) * (calm ? 1 : 1 - Math.exp(-dt * (alpha ? 14 : 16)));
    if (t.alpha < 0.01) return;
    const [x, y, w, h] = t.box, s = 0.92 + 0.08 * (i === MIDDLE ? 1 : t.alpha);
    gpu.put(t.visual, [(x + w * (1 - s) / 2) / W, 1 - (y + h * (1 + s) / 2) / H, w * s / W, h * s / H], { w: canvas.width, h: canvas.height, alpha: Math.min(1, t.alpha), round: full && w > W * 0.98 ? 0 : 12 * dpr });
  };
  leaving = leaving.filter((t) => { put(t, -1, t.box, 0); if (t.alpha < 0.02) { t.visual.free(); return false; } return true; });
  tiles.forEach((t, i) => t && i !== MIDDLE && i !== big && put(t, i, boxes[i], full ? 0 : 1));
  for (const i of new Set([MIDDLE, big])) if (tiles[i]) put(tiles[i], i, full && i === big ? [0, 0, W, H] : boxes[i], full && i !== big ? 0 : 1);
  watch(now);
}
/** Every third of a second: are we keeping up? The middle time counts, so one hiccup changes nothing. */
let then = 0, quiet = 0;
function watch(now) {
  const ms = now - then; then = now;
  if (document.hidden || now < quiet || ms > 1500) { load.times.length = load.sum = 0; return; }
  load.times.push(ms); load.sum += ms;
  if (load.sum < 330 || load.times.length < 5) return;
  const mid = load.times.sort((a, b) => a - b)[load.times.length >> 1], l = load;
  l.times = []; l.sum = 0;
  if (mid > l.usual * 1.2) {
    // Two cuts that do not help: something else holds it back, such as a phone that saves its battery.
    if (l.before && mid > l.before.mid * 0.88 && ++l.before.failed >= 2) { l.usual = mid; l.budget = l.before.budget; l.before = null; }
    else {
      l.before ||= { mid, budget: l.budget, failed: 0 }; l.before.mid = mid;
      l.limit = l.budget; l.budget = Math.max(1.5e5, l.budget * Math.max(0.35, (l.usual / mid) * 0.95));
    }
    l.good = 0; fit(); quiet = now + 120;
  } else {
    l.before = null;
    if (++l.good % 9 === 0 && !l.sharpest && l.budget * 1.2 < l.limit) { l.budget *= 1.2; fit(); quiet = now + 120; }
    if (l.good > 90) { l.limit *= 1.4; l.good = 0; }
  }
}

// ---------- a round ----------
const breeder = new Breeder(judge, taste);
let turn = 0, searching = false;
async function place(i, item) {
  const prog = await gpu.shaderFor(item.recipe);
  if (!prog) return null;
  const b = full && i === big ? [0, 0, W, H] : boxes[i], hard = cost(item.recipe), s = Math.max(LOW, Math.min(top(), sharpAt(i) * ((tiles[i]?.cost || 5) / hard) ** 0.25));
  return { item, cost: hard, visual: new Visual(gpu, item.recipe, prog, b[2] * s, b[3] * s), alpha: 0 };
}
const goodbye = (i) => { if (tiles[i]) { leaving.push(tiles[i]); tiles[i] = null; } };
async function around(plan) {
  const mine = ++turn, here = path[at];
  searching = true;
  if (full && big !== MIDDLE) open(false); // The one you look at is about to leave
  for (let i = 0; i < 9; i++) if (i !== MIDDLE) goodbye(i);
  const others = [...saved, ...path.slice(-12)].filter((x) => x.id !== here.id).map((x) => x.recipe);
  await breeder.round({
    plan, id: here.id, parent: tiles[MIDDLE].visual.moment(), look: here.look, others, still: () => mine === turn,
    show: async (n, { recipe, look, kind }) => {
      const i = n < MIDDLE ? n : n + 1, t = await place(i, { id: id++, recipe, look, kind });
      if (!t) return;
      if (mine !== turn) return t.visual.free();
      tiles[i] = t;
      if (shown().length === 8) fit();
    },
  });
  if (mine !== turn) return;
  searching = false;
  const now = () => [tiles[MIDDLE], ...shown()].filter(Boolean);
  breeder.prepare({ tiles: now().map((t) => t.item), others, moment: (id) => now().find((t) => t.item.id === id)?.visual.moment() });
}
const shown = () => tiles.filter((t, i) => t && i !== MIDDLE);

function choose(i) {
  const t = tiles[i];
  if (!t || t.alpha < 0.3) return;
  taste.choose(t.item.look.traits, shown().filter((x) => x !== t).map((x) => x.item.look.traits));
  goodbye(MIDDLE);
  tiles[MIDDLE] = t; tiles[i] = null; big = MIDDLE;
  path.push(store_(t)); at = path.length - 1;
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
/** What is written down about a visual. Its small picture follows a moment later. */
function store_(t) {
  const { id, look } = t.item, recipe = t.visual.moment(), short = (n) => Math.round(n * 1e4) / 1e4;
  const item = { id, recipe: JSON.parse(JSON.stringify(recipe, (_, n) => (typeof n === 'number' ? short(n) : n))), look: { small: Array.from(look.small, short), traits: Object.fromEntries(Object.entries(look.traits).map(([k, n]) => [k, short(n)])) }, picture: '' };
  portrait(t.visual).then((p) => { item.picture = p; for (const b of document.querySelectorAll('.step')) if (b.item === item) b.style.backgroundImage = `url(${p})`; keep(); });
  return item;
}
async function portrait(v) {
  const N = 88, gl = gpu.gl, a = v.w / v.h, to = gpu.texture(N, N, [gl.RGBA8, gl.UNSIGNED_BYTE]);
  gpu.put(v, [0, 0, 1, 1], { to: to.f, w: N, h: N, crop: a > 1 ? [0.5 - 0.5 / a, 0, 1 / a, 1] : [0, 0.5 - 0.5 * a, 1, a] });
  const [d] = await gpu.read(to), c = Object.assign(document.createElement('canvas'), { width: N, height: N }), x = c.getContext('2d'), p = x.createImageData(N, N);
  gpu.free(to);
  for (let y = 0; y < N; y++) p.data.set(d.subarray(y * N * 4, (y + 1) * N * 4), (N - 1 - y) * N * 4);
  x.putImageData(p, 0, 0);
  return c.toDataURL('image/jpeg', 0.8);
}
let showSaved = false;
function strip() {
  const s = $('strip'), list = showSaved ? saved : path, have = new Map([...s.children].map((b) => [b.item, b]));
  s.replaceChildren(...list.map((item, n) => {
    let b = have.get(item);
    if (!b) {
      b = Object.assign(document.createElement('button'), { className: 'step', item });
      if (item.picture) b.style.backgroundImage = `url(${item.picture})`;
    }
    b.setAttribute('aria-label', showSaved ? `Saved visual ${n + 1}` : `Step ${n + 1}`);
    if (showSaved ? item.id === path[at]?.id : n === at) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    b.onclick = () => (showSaved ? visit(item) : n !== at && visit(item, n));
    return b;
  }));
  if (showSaved) {
    if (!list.length) s.append(Object.assign(document.createElement('p'), { textContent: 'Double tap a visual to save it here.' }));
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
function open(on, i = big) {
  if (on && !tiles[i]) return;
  full = on; big = i;
  if (on) opened = performance.now();
  document.body.classList.toggle('full', on);
  $('full').hidden = !on;
  formats(false);
  quiet = performance.now() + 150;
  fit(true); tools();
  (on ? $('close') : cells[big]).focus({ preventScroll: true });
}
function tools() {
  const t = tiles[big];
  if (!t) return;
  const r = t.item.recipe;
  $('made').textContent = [...new Set([...nodes(r).filter((n) => n.kind !== 'meet').map((n) => KINDS[n.kind][n.b.id].name), ...Object.keys(r.finish).map((f) => FINISH[f].name)])].join(', ');
  $('keep').setAttribute('aria-pressed', saved.some((x) => x.id === t.item.id));
}
async function picture() {
  const t = tiles[big], gl = gpu.gl;
  gpu.put(t.visual, [0, 0, 1, 1], { w: canvas.width, h: canvas.height });
  gl.flush();
  give(await new Promise((go) => canvas.toBlob(go, 'image/png')), `mutate-${t.item.id}.png`);
}
/** A file for the person: the share sheet on a phone, a download elsewhere. */
function give(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function formats(on) { $('formats').hidden = !on; $('shader').setAttribute('aria-expanded', on); }
/** The visual as a shader, from this very moment on. */
async function shaderFile(kind) {
  const t = tiles[big], r = t.visual.moment(), name = `mutate-${t.item.id}`;
  formats(false); $('shader').focus({ preventScroll: true });
  try { give(kind === 'web' ? new Blob([await web(r, name)], { type: 'text/html' }) : new Blob([isf(r)], { type: 'text/plain' }), `${name}.${kind === 'web' ? 'html' : 'fs'}`); }
  catch (e) { console.error(e); $('made').textContent = 'That did not work. Is Mutate still running?'; }
}

// ---------- hands ----------
// A tap counts when the finger leaves. Browsers swallow the click of a tap that comes right after a swipe.
let press = null, opened = 0, holding = false;
// One tap waits a moment, because a second one may follow and mean something else.
let tapped = null, before = null;
function tap(on, once, twice) {
  if (before === on) { before = null; return twice(); }
  tapped = { on, timer: setTimeout(() => { tapped = null; once(); }, TWICE) };
}
addEventListener('pointerdown', () => { before = tapped?.on ?? null; clearTimeout(tapped?.timer); tapped = null; holding = false; }, true);
addEventListener('pointerup', () => { if (holding) { holding = false; opened = performance.now(); } }, true);
$('grid').addEventListener('pointerdown', (e) => {
  clearTimeout(press?.timer);
  press = null;
  const i = cells.findIndex((c) => c.contains(e.target));
  if (i < 0 || e.button) return;
  press = { i, x: e.clientX, y: e.clientY, at: e.timeStamp, id: e.pointerId, timer: setTimeout(() => { press = null; before = null; holding = true; if (tiles[i]) navigator.vibrate?.(12); open(true, i); }, HOLD) };
});
addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) clearTimeout(press.timer); });
addEventListener('pointerup', (e) => {
  if (!press || e.pointerId !== press.id) return;
  const { i, x, y, timer } = press, dx = e.clientX - x, dy = e.clientY - y;
  clearTimeout(timer); press = null;
  if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx)) { if (dy < 0) others(); else back(); }
  else if (Math.hypot(dx, dy) < 24) {
    const t = tiles[i];
    tap(i, () => { if (i === MIDDLE) say('Hold any of them to see it on the whole screen.'); else if (tiles[i] === t) choose(i); }, () => save(i));
  }
});
addEventListener('pointercancel', () => { clearTimeout(press?.timer); press = null; });
addEventListener('contextmenu', (e) => { if (e.target.closest('#grid, #close')) e.preventDefault(); });
// Clicks without a finger or mouse: the keyboard and screen readers.
cells.forEach((c, i) => (c.onclick = (e) => { if (e.detail === 0) { if (i === MIDDLE) open(true, i); else choose(i); } }));
const back = () => { if (at > 0) visit(path[at - 1], at - 1); };
$('close').onclick = (e) => {
  if (!$('formats').hidden) formats(false);
  else if (e.detail === 0) open(false);
  else if (performance.now() - opened > 400) tap('close', () => open(false), () => save(big)); // Not the click of the hold that opened it
};
$('keep').onclick = () => save(big);
$('picture').onclick = picture;
$('shader').onclick = () => formats($('formats').hidden);
$('web').onclick = () => shaderFile('web');
$('isf').onclick = () => shaderFile('isf');
$('others').onclick = others;
$('which').onclick = () => { showSaved = !showSaved; $('which').setAttribute('aria-pressed', showSaved); $('which').setAttribute('aria-label', showSaved ? 'Show your path' : 'Show saved visuals'); strip(); };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (full) { if (e.key === 'Escape') { if ($('formats').hidden) open(false); else { formats(false); $('shader').focus(); } } return; }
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
  else if (path.length === 5 && taste.n <= 5) say('Double tap one to save it. Hold one to see it on the whole screen.', 5000);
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
window.mutate = { tiles, path, saved, taste, load, breeder, get searching() { return searching; }, choose, others };
