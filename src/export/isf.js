// One ISF file: GLSL with its params and passes written above it, for VJ apps. https://isf.video
// Written so that old GLSL takes it too: no textureLod, no arrays, no %.
import { pieces, lines, ABOUT, CREDITS } from './params.js';
import { KINDS } from '../blocks.js';

export function isf(r) {
  const { list, helpers, functions, visual, finish } = pieces(r, (name) => `${name}.rgb`);
  // ISF has no mipmaps, so every soft copy is a pass of its own, half the size of the one before.
  const grows = r.echo.some((b) => KINDS.echo[b.id].mips), copies = r.finish.glow ? 8 : grows ? 4 : r.finish.relief ? 2 : r.finish.dots ? 1 : 0;
  const soft = Array.from({ length: copies }, (_, i) => `soft${i + 1}`), all = ['last', ...soft];
  const about = {
    ISFVSN: '2', DESCRIPTION: ABOUT, CREDIT: 'Mutate', CATEGORIES: ['Generator'],
    INPUTS: list.map((p) => {
      const LABEL = p.group === 'Palette' || p.group === 'Finish' || p.group === 'Whole picture' ? p.label : `${p.group}: ${p.label.toLowerCase()}`;
      return p.type === 'color' ? { NAME: p.name, LABEL, TYPE: 'color', DEFAULT: [...p.value, 1] } : { NAME: p.name, LABEL, TYPE: 'float', DEFAULT: p.value, MIN: p.min, MAX: p.max };
    }),
    PASSES: [
      { TARGET: 'clock', PERSISTENT: true, FLOAT: true, WIDTH: '1', HEIGHT: '1' },
      { TARGET: 'last', ...(r.echo.length && { PERSISTENT: true }), FLOAT: true },
      // One pixel more, so that a tiny picture never gets a pass without any.
      ...soft.map((TARGET, i) => ({ TARGET, ...(grows && { PERSISTENT: true }), FLOAT: true, WIDTH: `$WIDTH/${2 ** (i + 1)}.0${i > 3 ? '+1.0' : ''}`, HEIGHT: `$HEIGHT/${2 ** (i + 1)}.0${i > 3 ? '+1.0' : ''}` })),
      {},
    ],
  };
  const level = all.map((name, i) => `vec3 ${name}At(vec2 v){ v=inside(v); return IMG_NORM_PIXEL(${name},v).rgb; }\n`).join('');
  return `/*{
${Object.entries(about).map(([k, x]) => `"${k}": ${Array.isArray(x) && typeof x[0] === 'object' ? lines(x) : JSON.stringify(x)}`).join(',\n')}
}*/
/*
${CREDITS}
*/
#ifdef GL_ES
precision highp float;
#endif
float phase,K,first,T; // Seconds times speed, 60ths of a second since the last picture, 1 on the first picture, seconds
vec2 R; // Size in pixels

${helpers}
// Outside the picture it goes on mirrored
vec2 inside(vec2 v){ return 1.-abs(mod(v,2.)-1.); }
${level}${copies ? `// The picture, l times half as sharp
vec3 level(vec2 v,float i){ ${all.slice(0, -1).map((name, i) => `if(i<${i}.5) return ${name}At(v); `).join('')}return ${all.at(-1)}At(v); }
vec3 was(vec2 v,float l){ l=max(l,0.); float i=floor(l); return mix(level(v,i),level(v,i+1.),l-i); }
vec3 soft(vec2 v,float l){ return was(v,l); }
` : ''}vec3 pic(vec2 v){ return lastAt(v); }
vec3 old(vec2 p){ return lastAt(p*min(R.x,R.y)/R*.5+.5); }

${functions}
vec3 visual(){
${visual}return c;
}
vec3 finished(vec2 uv){
vec2 v=uv; float gain=brightness;
${finish}return c;
}
void main(){
  R=RENDERSIZE; T=mod(TIME,1000.); K=min(TIMEDELTA,.1)*60.; first=FRAMEINDEX<1?1.:0.;
  vec2 uv=gl_FragCoord.xy/R,d=.25/R,e=vec2(d.x,-d.y),middle=vec2(.5);
  // The clock writes a 2 beside the time. A host without float buffers can't keep that, or the time: then TIME has to do.
  vec2 t=IMG_NORM_PIXEL(clock,middle).rg;
  phase=FRAMEINDEX<1&&PASSINDEX<1?0.:t.y>1.5?t.x:TIME*speed;
  vec3 c=vec3(0.);
  if(PASSINDEX==0) c=vec3(phase+min(TIMEDELTA,.1)*speed,2.,0.);
  else if(PASSINDEX==1) c=visual();
${soft.map((_, i) => `  else if(PASSINDEX==${i + 2}) c=(${['uv+d', 'uv-d', 'uv+e', 'uv-e'].map((v) => `${all[i]}At(${v})`).join('+')})*.25;\n`).join('')}  else c=finished(uv);
  gl_FragColor=vec4(c,1.);
}
`;
}
