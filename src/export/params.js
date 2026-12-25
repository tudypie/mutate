// What every export format starts from: the list of params in a visual, and its shader with a name for each of them.
import { KINDS, FINISH, LIB, finishing } from '../blocks.js';
import { nodes, body, toRgb } from '../recipe.js';

export const ABOUT = 'Made with Mutate. Free to use, also in paid work.';
export const CREDITS = `${ABOUT}
Some helpers come from others, under the MIT licence:
h21 and h22: "Hash without Sine", Copyright (c) 2014 David Hoskins
cellsAt: after "Voronoi - distances", Copyright (c) 2013 Inigo Quilez
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice
shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY
OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR
THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const camel = (s) => s.toLowerCase().replace(/[^a-z0-9]+(.)/g, (_, c) => c.toUpperCase());
/** A number as shader code. Nine digits keep it exactly the same number on the graphics card. */
const num = (x) => { const s = String(Number(x.toPrecision(9))); return /[.e]/.test(s) ? s : `${s}.`; };
/** The same as a fraction. Compilers read long decimals a tiny bit differently, and a seed has to be exact. */
const exact = (x) => { let a = Math.fround(x), b = 1; while (a % 1) { a *= 2; b *= 2; } return `${a}./${b}.`; };
/** JSON with one thing on a line. */
export const lines = (list) => `[\n${list.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n]`;
/** The same number, without digits the graphics card would drop. Folds make tiny differences big, so no rounder than this. */
const short = (x) => Number(x.toPrecision(9));

/** { name: in the code, group and label: for people, type: 'number' or 'color', value, min, max } */
export function params(r) {
  const list = [
    { name: 'speed', group: 'Whole picture', label: 'Speed', type: 'number', value: short(r.speed), min: 0, max: 3 },
    { name: 'brightness', group: 'Whole picture', label: 'Brightness', type: 'number', value: short(r.gain || 1), min: 0, max: 4 },
  ];
  const seen = {}, blocks = nodes(r).map(({ kind, b }) => {
    const { name, knobs } = KINDS[kind][b.id], n = (seen[name] = (seen[name] || 0) + 1), group = n > 1 ? `${name} ${n}` : name;
    return knobs.map((label, i) => { const p = { name: `${camel(group)}_${camel(label)}`, group, label, type: 'number', value: short(b.k[i]), min: 0, max: 1 }; list.push(p); return p.name; });
  });
  r.ink.forEach((c, i) => list.push({ name: `colour${i + 1}`, group: 'Palette', label: `Colour ${i + 1}`, type: 'color', value: toRgb(c).map(short) }));
  for (const id in r.finish) list.push({ name: `finish_${id}`, group: 'Finish', label: FINISH[id].name, type: 'number', value: short(r.finish[id]), min: 0, max: 1 });
  return { list, blocks };
}

/**
 * The shader in pieces. `ink(name)` is how a format writes a colour as a vec3.
 * helpers and functions need: phase (seconds times speed, added up), K, first, R, old(p) and was(v,l)
 * finish needs: uv, v, R, T, gain, pic(v) and soft(v,l)
 */
export function pieces(r, ink = (name) => name) {
  const { list, blocks } = params(r), inks = (code) => code.replace(/\bC\[(\d)\]/g, (_, n) => ink(`colour${+n + 1}`));
  const { fns, steps } = body(r, (i) => `k${i}`, (i) => `t${i}`, (i) => `d${i}`);
  // The seed gets min(phase,0.) added, which is always 0. Without it compilers work with the seed ahead of time, round it differently,
  // and things that take their place from it end up somewhere else.
  const knobs = nodes(r).map(({ b }, i) => {
    const one = (j) => { const name = blocks[i][j]; return !name ? '0.' : b.sway[j] ? `clamp(${name}+${num(b.sway[j])}*sin(${num(b.at[j + 1])}+${num(b.rate[j])}*phase),0.,1.)` : name; };
    return `vec4 k${i}=vec4(${[0, 1, 2, 3].map(one).join(',')}); float t${i}=${num(b.at[0])}+${num(b.pace)}*phase,d${i}=${exact(b.seed)}+min(phase,0.);\n`;
  }).join('');
  return {
    list,
    helpers: `${LIB}vec3 ink(float i){ if(i>4.5)i-=5.; return ${[1,2,3,4].map((n) => `i<${n - 1}.5?${ink(`colour${n}`)}:`).join('')}${ink('colour5')}; }
vec3 ramp(float t){ float x=fract(t)*5.,i=floor(x),f=x-i; return mix(ink(i),ink(i+1.),f*f*(3.-2.*f)); }
`,
    functions: inks(fns),
    visual: knobs + steps,
    finish: inks(finishing((id) => id in r.finish && `finish_${id}`)),
  };
}
