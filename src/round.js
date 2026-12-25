// Finds the eight visuals around yours: four close ones, two jumps towards your taste, two wild ones.
import { mutate, cross, random, traits, rnd, pick, copy } from './recipe.js';
import { wrong, apart } from './judge.js';

const PLAN = ['close', 'close', 'close', 'close', 'taste', 'taste', 'wild', 'wild'];
const shuffle = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd(i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };

/** Many recipes cost nothing: only the one with the best guess gets drawn. */
function best(taste, many, make) {
  let top = null, high = -Infinity;
  for (let i = 0; i < many; i++) { const r = make(), s = taste.score(traits(r)) + rnd(0.8); if (s > high) { high = s; top = r; } }
  return top;
}
export function propose(kind, parent, taste, others, tries = 0) {
  if (kind === 'close') return best(taste, 3, () => mutate(parent, 0.13 + tries * 0.1, tries > 2 || Math.random() < 0.45 ? 1 : 0));
  if (kind === 'taste') return best(taste, 40, () => {
    const x = Math.random();
    if (x < 0.4) return mutate(parent, 0.7, 3);
    if (x < 0.7 && others.length) return mutate(cross(parent, pick(others)), 0.4, 1);
    return random();
  });
  return random();
}
/** Calls show(place, {recipe, look, kind}) eight times, as soon as each is found. still() says whether anyone is waiting. */
export async function round({ plan = PLAN, parent, look, judge, taste, others, show, still }) {
  const seen = look ? [look] : [];
  await Promise.all(shuffle([...plan]).map(async (kind, place) => {
    let spare = null;
    const options = [];
    for (let tries = 0; tries < 9 && still(); tries++) {
      const recipe = propose(kind, parent, taste, others, tries), m = await judge.look(recipe);
      if (!still()) return;
      const why = wrong(m);
      if (why) continue;
      const all = { recipe, look: { ...m, traits: { ...traits(recipe), ...m.traits } }, kind };
      const near = Math.min(1, ...seen.map((s) => apart(s, m)));
      if (near < (kind === 'close' ? 0.035 : 0.08)) { spare = spare || all; continue; }
      if (kind === 'taste') { // Two are really drawn, and the better one stays.
        options.push(all);
        if (options.length < 2 && tries < 6) continue;
        options.sort((a, b) => taste.score(b.look.traits) - taste.score(a.look.traits));
        seen.push(options[0].look);
        return show(place, options[0]);
      }
      seen.push(m);
      return show(place, all);
    }
    if (!still()) return;
    const last = options[0] || spare;
    if (last) { seen.push(last.look); return show(place, last); }
    // Nothing worked: a small step from yours always does.
    const recipe = mutate(parent, 0.12), m = await judge.look(recipe);
    if (still() && m) show(place, wrong(m) === 'flashing' ? { recipe: copy(parent), look: look || { ...m, traits: { ...traits(parent), ...m.traits } }, kind } : { recipe, look: { ...m, traits: { ...traits(recipe), ...m.traits } }, kind });
  }));
}
