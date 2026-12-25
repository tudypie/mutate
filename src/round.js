// Finds the eight visuals around yours: four close ones, two jumps towards your taste, two wild ones.
// Building a new shader takes far longer than drawing it. So while you look, the next ones are already being made:
// wild ones, jumps, and children of the visuals you may choose.
import { mutate, cross, random, traits, nodes, rnd, pick, copy } from './recipe.js';
import { wrong, apart } from './judge.js';

const PLAN = ['close', 'close', 'close', 'close', 'taste', 'taste', 'wild', 'wild'];
const shuffle = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd(i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };

/** A child that was made a moment ago goes on from where its parent is now. */
function catchUp(child, parent) {
  const now = new Map(nodes(parent).map((n) => [n.b.id + n.b.seed, n.b.at]));
  for (const { b } of nodes(child)) if (now.has(b.id + b.seed)) b.at = [...now.get(b.id + b.seed)];
  return child;
}

export class Breeder {
  constructor(judge, taste) { Object.assign(this, { judge, taste, wild: [], jumps: [], kids: new Map(), shift: 0 }); }
  /** Many recipes cost nothing: only the one with the best guess gets drawn. */
  best(many, make) {
    let top = null, high = -Infinity;
    for (let i = 0; i < many; i++) { const r = make(), s = this.taste.score(traits(r)) + rnd(0.8); if (s > high) { high = s; top = r; } }
    return top;
  }
  close(parent, much, changes) { return this.best(3, () => mutate(parent, much, changes)); }
  jump(parent, others) {
    return this.best(40, () => {
      const x = Math.random();
      if (x < 0.4) return mutate(parent, 0.7, 3);
      if (x < 0.7 && others.length) return mutate(cross(parent, pick(others)), 0.4, 1);
      return random();
    });
  }
  async judged(recipe, kind) {
    const m = await this.judge.look(recipe);
    return { recipe, kind, why: wrong(m), look: m && { ...m, traits: { ...traits(recipe), ...m.traits } } };
  }

  // ---------- while you look ----------
  /** tiles: what is on the screen now, [{id, recipe, look}], yours first. moment(id): that recipe as it is right now. */
  async prepare({ tiles, others, moment, kids = 2 }) {
    const mine = ++this.shift, still = () => mine === this.shift, taste = this.taste;
    for (const id of this.kids.keys()) if (!tiles.some((t) => t.id === id)) this.kids.delete(id);
    const add = async (list, make, kind) => { const x = await this.judged(make(), kind); if (!x.why) list.push(x); };
    for (let tries = 0; still() && this.wild.length < 4 && tries < 12; tries++) await add(this.wild, random, 'wild');
    for (let tries = 0; still() && this.jumps.length < 5 && tries < 12; tries++) await add(this.jumps, () => this.jump(moment(tiles[0].id) || tiles[0].recipe, others), 'taste');
    // The ones you will most likely choose come first.
    const likely = [...tiles].sort((a, b) => taste.score(b.look.traits) - taste.score(a.look.traits));
    for (let many = 1; many <= kids; many++) for (const t of likely) for (let tries = 0; tries < 3 && still(); tries++) {
      const list = this.kids.get(t.id) || [];
      if (list.length >= many) break;
      this.kids.set(t.id, list);
      await add(list, () => this.close(moment(t.id) || t.recipe, 0.16, 1), 'close');
    }
  }

  // ---------- when you chose ----------
  /** Calls show(place, {recipe, look, kind}) eight times, as soon as each is found. still() says whether anyone is waiting. */
  async round({ plan = PLAN, id, parent, look, others, show, still }) {
    this.shift++; // The work ahead stops, so this goes first.
    const seen = look ? [look] : [], taste = this.taste;
    const far = (x) => Math.min(1, ...seen.map((s) => apart(s, x.look)));
    const take = (list, enough) => { const i = list.findIndex((x) => far(x) >= enough); return i < 0 ? null : list.splice(i, 1)[0]; };
    const kids = (this.kids.get(id) || []).map((x) => ({ ...x, recipe: catchUp(x.recipe, parent) }));
    this.kids.delete(id);
    this.jumps.sort((a, b) => taste.score(b.look.traits) - taste.score(a.look.traits));
    const late = [], began = performance.now();
    shuffle([...plan]).forEach((kind, place) => {
      const x = kind === 'close' ? take(kids, 0.03) : take(kind === 'wild' ? this.wild : this.jumps, 0.08);
      if (!x) return late.push([kind, place]);
      seen.push(x.look);
      show(place, x);
    });
    this.jumps.length = Math.min(this.jumps.length, 1); // The rest was made for an older taste.
    await Promise.all(late.map(async ([kind, place]) => {
      let spare = null;
      for (let tries = 0; tries < 9 && still(); tries++) {
        // Close ones only turn knobs, so they use the shader that already runs.
        const recipe = kind === 'close' ? this.close(parent, 0.16 + tries * 0.1, 0) : kind === 'taste' ? this.jump(parent, others) : random();
        const x = await this.judged(recipe, kind);
        if (!still()) return;
        if (x.why) continue;
        if (far(x) < (kind === 'close' ? 0.035 : 0.08)) { // Too much alike. Look on for a moment, but don't keep anyone waiting.
          if (!spare || far(x) > far(spare)) spare = x;
          if (performance.now() - began > 160) break;
          continue;
        }
        spare = x;
        break;
      }
      if (!still()) return;
      // Nothing worked: a small step from yours always does.
      let x = spare || (await this.judged(mutate(parent, 0.12), kind));
      if (!x.look || x.why === 'flashing') x = { recipe: copy(parent), look, kind };
      if (!still()) return;
      seen.push(x.look);
      show(place, x);
    }));
  }
}
