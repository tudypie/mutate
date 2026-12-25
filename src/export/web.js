// One web page with the shader, its sliders and a small player (player.js) inside. Needs nothing else.
import { pieces, lines, ABOUT, CREDITS } from './params.js';

const safe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export async function web(r, title) {
  const { list, helpers, functions, visual, finish } = pieces(r);
  const player = await (await fetch(new URL('./player.js', import.meta.url))).text();
  /** Only the params this code uses. */
  const uniforms = (code) => list.filter((p) => new RegExp(`\\b${p.name}\\b`).test(code)).map((p) => `uniform ${p.type === 'color' ? 'vec3' : 'float'} ${p.name};\n`).join('');
  const start = '#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n// The params\n';
  const draw = `${start}${uniforms(helpers + functions + visual)}// The player fills these in
uniform float phase; // Seconds times speed, added up
uniform float K; // How many 60ths of a second went by since the last picture
uniform float first; // 1 on the first picture
uniform vec2 R; // Size in pixels
uniform sampler2D P; // The last picture, with mipmaps
out vec4 o;

${helpers}vec3 old(vec2 p){ return texture(P,p*min(R.x,R.y)/R*.5+.5).rgb; }
vec3 was(vec2 v,float l){ return textureLod(P,v,l).rgb; }

${functions}
void main(){
${visual}o=vec4(c,1.);
}`;
  const lay = `${start}${uniforms(finish)}uniform float brightness;
// The player fills these in
uniform float T; // Seconds
uniform vec2 R; // Size in pixels
uniform sampler2D A; // The picture, with mipmaps
out vec4 o;

float bright(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
float h21(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 pic(vec2 v){ return texture(A,v).rgb; }
vec3 soft(vec2 v,float l){ return textureLod(A,v,l).rgb; }
void main(){
vec2 uv=gl_FragCoord.xy/R,v=uv; float gain=brightness;
${finish}o=vec4(c,1.);
}`;
  return `<!doctype html>
<!--
${CREDITS}

In this file: the params (JSON), the shader that draws the visual, the shader that finishes it, and a small player.
Add ?bare to the address to hide the sliders. From other code on the page: mutate.set('speed', 0.5)
-->
<html lang="en">
<head>
<meta charset="utf-8">
<title>${safe(title)}</title>
<meta name="description" content="${ABOUT}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
:root { color-scheme: dark; }
* { box-sizing: border-box; margin: 0; }
html, body { height: 100%; overflow: hidden; background: #000; color: #ecebe8; font: 14px/1.35 system-ui, sans-serif; }
canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; }
button, summary { font: inherit; color: inherit; cursor: pointer; }
#sliders { position: fixed; top: 12px; right: 12px; min-height: 44px; padding: 0 16px; border: 0; border-radius: 12px; background: #0b0b0dcc; }
#panel { position: fixed; top: 64px; right: 12px; width: min(300px, calc(100% - 24px)); max-height: calc(100% - 76px); overflow-y: auto; padding: 6px 16px; border-radius: 12px; background: #0b0b0de6; }
#panel summary { padding: 11px 0; }
#panel label { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; padding: 0 0 10px; color: #b5b3ae; }
#panel input { accent-color: #ecebe8; }
#panel input[type=range] { grid-column: 1 / -1; width: 100%; height: 24px; margin: 0; }
#panel input[type=color] { width: 44px; height: 28px; padding: 0; border: 0; background: none; }
#panel button { width: 100%; min-height: 44px; border: 0; background: none; text-align: left; padding: 0; }
:focus-visible { outline: 2px solid #ecebe8; outline-offset: 2px; }
[hidden] { display: none !important; }
</style>
</head>
<body>
<canvas></canvas>
<button id="sliders" aria-expanded="false" aria-controls="panel">Sliders</button>
<div id="panel" hidden></div>
<script type="application/json" id="params">
${lines(list).replace(/</g, '\\u003c')}
</script>
<script type="x-shader/x-fragment" id="visual">${draw}</script>
<script type="x-shader/x-fragment" id="finish">${lay}</script>
<script type="module">
${player}</script>
</body>
</html>
`;
}
