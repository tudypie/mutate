// Every block a visual can be made of. A block is a small piece of shader with four knobs from 0 to 1.
// k: the four knobs, t: the block's own clock, d: its own fixed random number.
// `knobs` names the ones it uses, in order. People see these names on the sliders of an exported shader.
// `whole` lists knobs that count in whole steps, so they never sway.

/** Helpers that every block may use, in the app and in exported shaders. Has to work in old GLSL too: no %, no loops with an open end. */
export const LIB = `#define TAU 6.2831853
#define PI 3.14159265
struct S { vec2 q; vec3 l; float m; };
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
float h21(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); }
float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+11.7; a*=.5; } return v/.9375; }
vec2 turn(vec2 p,float a){ float s=sin(a),c=cos(a); return vec2(p.x*c-p.y*s,p.x*s+p.y*c); }
float bright(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
vec3 hueTurn(vec3 c,float a){ const vec3 k=vec3(.57735); float s=sin(a),n=cos(a); return max(c*n+cross(k,c)*s+k*dot(k,c)*(1.-n),0.); }
vec2 cdiv(vec2 a,vec2 b){ return vec2(a.x*b.x+a.y*b.y,a.y*b.x-a.x*b.y)/max(dot(b,b),1e-4); }
float lineTo(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,s=b-a; return length(q-s*clamp(dot(q,s)/dot(s,s),0.,1.)); }
// Nearest cell: xy its number, z distance to its edge, w distance to its middle
vec4 cellsAt(vec2 q,float t){ vec2 n=floor(q),f=fract(q),mg,mr,id; float md=9.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),h=h22(n+g); vec2 r=g+.5+.38*sin(t+TAU*h)-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;id=n+g;} }
  float e=9.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=mg+vec2(i,j),h=h22(n+g); vec2 r=g+.5+.38*sin(t+TAU*h)-f; if(dot(mr-r,mr-r)>1e-5) e=min(e,dot(.5*(mr+r),normalize(r-mr))); }
  return vec4(id,e,sqrt(md)); }
`;

export const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec4 u[20];
uniform vec2 w[20];
uniform vec3 C[5];
uniform float K, first;
uniform vec2 R;
uniform sampler2D P;
out vec4 o;
${LIB}vec3 ramp(float t){ float x=fract(t)*5.; int i=int(x)%5; float f=x-floor(x); return mix(C[i],C[(i+1)%5],f*f*(3.-2.*f)); }
vec3 old(vec2 p){ return texture(P,p*min(R.x,R.y)/R*.5+.5).rgb; }
vec3 was(vec2 v,float l){ return textureLod(P,v,l).rgb; }
`;

// ---------- space: where the picture is folded, bent and repeated ----------
const space = {
  mirror: { name: 'Mirrors', knobs: ['Count', 'Zoom out', 'Shift across', 'Shift up'], whole: [0], w: 3, code: `
    float n=floor(2.+k.x*10.99),r=length(s.q),p=PI/n,a=atan(s.q.y,s.q.x)+t*.12;
    a=abs(mod(a,2.*p)-p);
    s.q=vec2(cos(a),sin(a))*r*mix(.6,2.,k.y)+(k.zw-.5)*1.8*vec2(cos(t*.13),sin(t*.17)+.4);` },
  fold: { name: 'Dot and Cross', knobs: ['Depth', 'Dot to cross', 'Angle', 'Push'], whole: [], w: 3, code: `
    float g=k.z*PI+t*.12,depth=1.+k.x*5.,push=mix(.25,.75,k.w)+.06*sin(t*.7),z=1.; vec2 q=s.q*1.1;
    for(int i=0;i<6;i++){ float f=clamp(depth-float(i),0.,1.); if(f<=0.)break;
      vec2 v=vec2(cos(g),sin(g)); float al=dot(q,v),ap=q.x*v.y-q.y*v.x;
      vec2 n=q-2.*min(al,0.)*v*(1.-k.y); n=turn(n,k.y*1.6*sin(ap*1.8+t*.3))*1.28-v*push;
      float fall=f/(1.+float(i)*.35);
      s.l+=(exp(-abs(al)/z*70.)*(1.-k.y)*C[3]+exp(-abs(ap)/z*70.)*k.y*C[1])*fall*.5;
      q=mix(q,n,f); z*=mix(1.,1.28,f); g+=1.05+.25*sin(t*.17+float(i)); }
    s.q=q*.7;` },
  tunnel: { name: 'Tunnel', knobs: ['Rings', 'Sides', 'Spiral', 'Stretch'], whole: [1], w: 2, code: `
    float r=length(s.q),lr=log(r+.002),n=floor(1.+k.y*5.99);
    float a=atan(s.q.y,s.q.x)/PI*n+(k.z-.5)*3.*lr;
    s.q=vec2(lr*mix(.8,2.4,k.x)-t*.5,(abs(mod(a,2.)-1.)*2.-1.)*mix(.4,1.4,k.w));
    s.m*=smoothstep(.0,.3,r);` },
  droste: { name: 'Endless spiral', knobs: ['Ring size', 'Arms', 'Zoom out', 'Twist'], whole: [1], w: 2, code: `
    float r=length(s.q)+.002,a=atan(s.q.y,s.q.x),L=mix(.6,1.8,k.x),arm=floor(k.y*3.99);
    float x=abs(mod(log(r)+a/TAU*arm*2.*L-t*.25,2.*L)-L);
    s.q=exp(x)*vec2(cos(a),sin(a))*mix(.3,.9,k.z); s.q=turn(s.q,x*(k.w-.5)*3.); s.m*=smoothstep(0.,.12,r);` },
  twist: { name: 'Twist', knobs: ['Strength', 'Tightness', 'Wobble', 'Zoom out'], whole: [], w: 2, code: `
    float r=length(s.q); s.q=turn(s.q,(k.x-.5)*9.*exp(-r*mix(.4,2.,k.y))+sin(t*.3+r*2.)*k.z*.8)*mix(.7,1.5,k.w);` },
  warp: { name: 'Smoke bend', knobs: ['Strength', 'Detail', 'Angle'], whole: [], w: 2, code: `
    vec2 q=s.q*mix(.6,2.4,k.y)+d*9.; s.q+=(vec2(fbm(q+t*.13),fbm(q+7.3-t*.11))-.5)*mix(.2,2.,k.x); s.q=turn(s.q,(k.z-.5)*1.5);` },
  swim: { name: 'Swim', knobs: ['Strength', 'Detail', 'Roughness'], whole: [], w: 3, code: `
    float f=mix(1.,2.4,k.y); for(int i=0;i<5;i++){ s.q+=mix(.2,.95,k.x)*sin(s.q.yx*f+vec2(t*.4,-t*.33)+float(i)*1.7+d*TAU)/f; f*=mix(1.3,1.9,k.z); }` },
  lens: { name: 'Glass ball', knobs: ['Size', 'Wander', 'Bend'], whole: [], w: 1, code: `
    vec2 c=vec2(sin(t*.31+d*TAU),cos(t*.23))*k.y*.7; vec2 v=s.q-c; float R0=mix(.45,1.1,k.x),r=length(v)/R0;
    if(r<1.){ float z=sqrt(1.-r*r); s.q=c+v*mix(1.,1.6*(1.-z)/max(r*r,.001)+.15,k.z*.7+.3); s.m*=.35+.65*smoothstep(0.,.35,z); s.l+=C[4]*pow(max(dot(normalize(vec3(v/R0,z)),normalize(vec3(-.5,.6,.7))),0.),40.)*.8; }` },
  mobius: { name: 'Two poles', knobs: ['Distance', 'Zoom out', 'Angle'], whole: [], w: 1.5, code: `
    vec2 a=turn(vec2(mix(.3,1.,k.x),0.),t*.15+k.z*TAU); s.q=cdiv(s.q-a,s.q+a)*mix(.6,1.8,k.y); float b=dot(s.q,s.q); s.m*=1./(1.+b*.015); s.q=turn(s.q,t*.1);` },
  kali: { name: 'Inside out', knobs: ['Folds', 'Shift across', 'Shift up', 'Light'], whole: [0], w: 1.5, code: `
    int n=int(1.+k.x*3.99); vec2 c=vec2(mix(.45,1.05,k.y),mix(.35,.95,k.z))+.05*vec2(sin(t*.23),cos(t*.19)); float tr=9.;
    for(int i=0;i<4;i++){ if(i>=n)break; s.q=abs(s.q)/clamp(dot(s.q,s.q),.12,4.)-c; tr=min(tr,abs(s.q.x+s.q.y*.4)); }
    s.l+=ramp(tr+t*.03)*exp(-tr*18.)*k.w*.5;` },
  tiles: { name: 'Mirror tiles', knobs: ['Count', 'Angle', 'Offset'], whole: [], w: 1.5, code: `
    vec2 q=turn(s.q,k.y*PI)*mix(.9,3.2,k.x)+vec2(t*.1,0.); q.x+=k.z*floor((q.y+1.)*.5); s.q=abs(mod(q+1.,4.)-2.)-1.;` },
  hex: { name: 'Honeycomb', knobs: ['Count', 'Zoom out', 'Turn', 'Dark edge'], whole: [], w: 1.5, code: `
    vec2 q=s.q*mix(.8,3.,k.x),h=vec2(1.,1.732),a=mod(q,h)-h*.5,b=mod(q-h*.5,h)-h*.5,g=dot(a,a)<dot(b,b)?a:b,id=q-g;
    vec2 ag=abs(g); float e=.5-max(ag.x,dot(ag,vec2(.5,.866))); s.m*=smoothstep(0.,.05+.12*k.w,e);
    s.q=turn(g*mix(1.4,2.6,k.y),(h21(floor(id*3.+.5))-.5)*k.z*TAU+t*.2);` },
  boxes: { name: 'Box folds', knobs: ['Folds', 'Angle', 'Shift', 'Zoom out'], whole: [0], w: 2.5, code: `
    int n=int(2.+k.x*4.99); float a=k.y*PI+t*.07,c=mix(.25,.75,k.z); for(int i=0;i<6;i++){ if(i>=n)break; s.q=turn(abs(s.q)-c,a)*1.25; } s.q*=mix(.5,1.,k.w);` },
  ripple: { name: 'Ripples', knobs: ['Count', 'Strength', 'Wander'], whole: [], w: 1.5, code: `
    vec2 c=vec2(cos(t*.21),sin(t*.27))*k.z*.8; vec2 v=s.q-c; float r=length(v)+1e-3; s.q+=v/r*sin(r*mix(3.,14.,k.x)-t*1.6)*mix(.03,.28,k.y);` },
  shards: { name: 'Shards', knobs: ['Count', 'Scatter', 'Turn', 'Dark edge'], whole: [], w: 1.5, code: `
    vec4 c=cellsAt(s.q*mix(1.,3.5,k.x)+d*20.,t*.3); s.q=turn(s.q,(h21(c.xy)-.5)*k.z*3.)+(h22(c.xy+4.)-.5)*mix(.3,2.,k.y); s.m*=smoothstep(0.,.02+.1*k.w,c.z);` },
  drip: { name: 'Drip', knobs: ['Count', 'Length', 'Sway'], whole: [], w: 1, code: `
    float f=mix(2.,9.,k.x),n=noise(vec2(s.q.x*f+d*30.,t*.15)); s.q.y+=n*n*mix(.3,2.2,k.y)+sin(s.q.x*f*.5+t*.3)*.1*k.z;` },
};

// ---------- form: what there is to see. x: where in the colours, y: how bright ----------
const form = {
  plasma: { name: 'Plasma', knobs: ['Detail', 'Bands'], whole: [], w: 1.5, code: `
    float f=mix(1.2,5.,k.x),a=sin(q.x*f+t)+sin(q.y*f*1.1-t*.8)+sin((q.x+q.y)*f*.7+t*.6)+sin(length(q+sin(t*.2))*f*1.3-t);
    return vec2(a*.125+.5,.5+.5*sin(a*mix(1.,5.,k.y)));` },
  marble: { name: 'Marble', knobs: ['Detail', 'Swirl', 'Veins', 'Cloud to vein'], whole: [], w: 2, code: `
    vec2 p=q*mix(.7,2.6,k.x)+d*17.; float a=fbm(p+t*.1),b=fbm(p+a*mix(.5,4.,k.y)+vec2(3.1,-t*.08));
    float vein=1.-abs(2.*fract(b*mix(1.,4.,k.z))-1.); return vec2(b+a*.5,mix(smoothstep(.25,.75,b),pow(vein,3.),k.w));` },
  rings: { name: 'Rings', knobs: ['Count', 'Arms', 'Width', 'Colour spread'], whole: [1], w: 1.5, code: `
    float r=length(q),arm=floor(k.y*5.99),x=r*mix(1.5,8.,k.x)-t*.5+atan(q.y,q.x)/TAU*arm;
    float e=.5+.5*sin(TAU*x); return vec2(r*mix(.2,.9,k.w)-t*.05,smoothstep(1.-mix(.35,1.,k.z),1.,e));` },
  threads: { name: 'Threads', knobs: ['Count', 'Thickness', 'Haze', 'Bend'], whole: [0], w: 2.5, code: `
    float e=0.,v=0.,n=floor(6.+k.x*12.99);
    for(int i=0;i<18;i++){ if(float(i)>=n)break; vec2 h=h22(vec2(float(i)+d*40.,3.7)),g=h22(vec2(float(i),d*70.+9.));
      float a=h.x*TAU+t*.1*(g.x-.5),b=a+mix(.8,PI,h.y)+.4*sin(t*.2+g.y*TAU); vec2 A=vec2(cos(a),sin(a))*1.5,B=vec2(cos(b),sin(b))*1.5;
      vec2 s=B-A; float along=clamp(dot(q-A,s)/dot(s,s),0.,1.); vec2 c=A+s*along+vec2(-s.y,s.x)*sin(along*PI)*(g.y-.5)*k.w; float l=length(q-c);
      float pulse=.25+.75*pow(.5+.5*cos((along*2.-t*(.2+g.x*.3)+g.y)*TAU),4.); float x=pulse*(exp(-l*mix(90.,18.,k.y))+k.z*.25*exp(-l*7.)); e+=x; v+=x*(h.x+along*.3); }
    return vec2(v/max(e,1e-3),min(e,1.5));` },
  cells: { name: 'Cells', knobs: ['Count', 'Wall', 'Wall to body', 'Rings'], whole: [], w: 1.5, code: `
    vec4 c=cellsAt(q*mix(1.2,4.,k.x)+d*20.,t*.5); float h=h21(c.xy);
    float wall=1.-smoothstep(0.,mix(.03,.2,k.y),c.z),body=smoothstep(.0,.5,c.z)*(.5+.5*sin(c.w*mix(4.,26.,k.w)-t*1.5)); return vec2(h*.5+c.w*.5,mix(wall,body,k.z));` },
  gyroid: { name: 'Coral', knobs: ['Detail', 'Thickness', 'Roughness', 'Line to solid'], whole: [], w: 2.5, code: `
    vec3 p=vec3(q*mix(1.8,6.,k.x),t*.3+d*20.); float a=dot(sin(p),cos(p.yzx)),b=dot(sin(p*2.31+1.7),cos(p.yzx*2.31))*.45*k.z,g=a+b;
    float l=1.-smoothstep(.0,mix(.15,.9,k.y),abs(g)); return vec2(g*.25+length(q)*.15,mix(l,smoothstep(-.6,1.2,g),k.w));` },
  julia: { name: 'Julia', knobs: ['Shape', 'Reach', 'Ring size', 'Line to glow'], whole: [], w: 2, code: `
    float a=k.x*TAU+sin(t*.11)*.35; vec2 c=mix(.62,.80,k.y)*vec2(cos(a),sin(a)),z=q*1.05; float n=0.,tr=9.;
    for(int i=0;i<30;i++){ z=vec2(z.x*z.x-z.y*z.y,2.*z.x*z.y)+c; tr=min(tr,abs(length(z-vec2(.2*sin(t*.2),0.))-mix(.1,.6,k.z))); if(dot(z,z)>16.)break; n+=1.; }
    float m=n>=30.?0.:n+1.-log2(max(log2(dot(z,z))*.5,1e-3)); return vec2(m*.045+tr*.5,mix(exp(-tr*9.),clamp(m*.06,0.,1.),k.w*.7)+exp(-tr*30.)*.4);` },
  truchet: { name: 'Loops', knobs: ['Count', 'Width', 'Stripes', 'Colour spread'], whole: [], w: 1.5, code: `
    vec2 p=q*mix(1.,4.,k.x)+vec2(t*.08,0.),i=floor(p),f=fract(p); if(h21(i+floor(d*90.))>.5)f.x=1.-f.x;
    vec2 a=length(f)<length(f-1.)?f:f-1.; float r=abs(length(a)-.5),W=mix(.06,.24,k.y),band=1.-smoothstep(W-.04,W,r);
    float st=.5+.5*cos(r/W*TAU*floor(1.+k.z*3.)); return vec2(r*1.2+fbm(p*.4)*k.w-t*.04,band*mix(1.,st,.75));` },
  moire: { name: 'Moire', knobs: ['Lines', 'Distance', 'Mismatch', 'Blend'], whole: [], w: 1.5, code: `
    float f=mix(8.,26.,k.x); vec2 a=vec2(cos(t*.23),sin(t*.31))*mix(.1,.7,k.y); float r1=length(q-a),r2=length(q+a);
    float x=sin(r1*f-t),y=sin(r2*f*(1.+.1*k.z)+t*.7); return vec2((r1-r2)*.5+.5,mix(abs(x-y)*.5,.5+.5*x*y,k.w));` },
  stars: { name: 'Star flight', knobs: ['Size', 'Rays', 'Twist'], whole: [], w: 1, code: `
    float e=0.,v=0.; for(int i=0;i<6;i++){ float z=fract(float(i)/6.+t*.06); vec2 p=turn(q,float(i)*1.1+k.z*z*2.)*mix(9.,.6,z)+float(i)*13.7+d*50.; vec2 c=floor(p),f=fract(p)-.5,h=h22(c)-.5;
      vec2 g=f-h*.6; float l=length(g),x=(exp(-l*l*mix(260.,40.,k.x))+k.y*.35*exp(-abs(g.x*g.y)*900.)*exp(-l*9.))*sin(z*PI); e+=x; v+=x*h21(c+9.); }
    return vec2(v/max(e,1e-3),min(e*1.6,1.5));` },
  flower: { name: 'Flower', knobs: ['Petals', 'Sharpness', 'Ribs', 'Turn'], whole: [0], w: 2, code: `
    float n=floor(3.+k.x*9.99),r=length(q),a=atan(q.y,q.x),e=0.,v=0.;
    for(int j=0;j<7;j++){ float f=float(j),sz=mix(1.7,.12,fract(f/7.+t*.03)),b=a+f*k.w*1.3+t*.05*(mod(f,2.)*2.-1.),c=abs(cos(b*n*.5)),L=sz*mix(.45,1.,pow(c,mix(.3,2.,k.y)));
      float in_=smoothstep(L,L-.02,r); float sh=r/L; float rib=.6+.4*sin(b*n*3.+sh*8.*k.z); float fade=sin(fract(f/7.+t*.03)*PI); float x=in_*fade*(.15+.85*sh*sh)*rib; e=mix(e,x,in_*fade); v=mix(v,f/7.+sh*.35,in_*fade); }
    return vec2(v,e*1.2);` },
  scales: { name: 'Scales', knobs: ['Count', 'Ribs', 'Rib strength', 'Colour spread'], whole: [], w: 1.5, code: `
    vec2 p=q*mix(1.8,5.,k.x)+vec2(sin(t*.2)*.3,-t*.12); float best=0.,v=0.,row=floor(p.y);
    for(int j=2;j>=0;j--){ float y=row+float(j)-1.; float ox=mod(y,2.)*.5; float cx=floor(p.x+ox)+.5-ox; vec2 g=p-vec2(cx,y+1.); float l=length(g*vec2(1.7,1.));
      if(l<1.&&g.y<.05){ float a=atan(g.x,-g.y),rib=.5+.5*cos(a*mix(8.,26.,k.y)); best=(1.-pow(l,6.))*mix(1.,rib,k.z*.8)*(.25+.75*l); v=h21(vec2(cx*2.,y))*k.w+l*.45; } }
    return vec2(v+length(q)*.12-t*.03,best*1.2);` },
  eyes: { name: 'Eyes', knobs: ['Count', 'Open', 'Pupil', 'Fibres'], whole: [], w: 1.5, code: `
    vec2 p=q*mix(.6,2.6,k.x); p.x+=.5*mod(floor(p.y+.5),2.); vec2 id=floor(p+.5),g=(p-id)*2.; float h=h21(id+d*9.);
    float lid=mix(.35,.95,k.y)*(.8+.2*sin(t*.5+h*TAU))*(1.-g.x*g.x); float open=smoothstep(0.,.06,lid-abs(g.y));
    vec2 look=vec2(sin(t*.37+h*TAU),cos(t*.29+h*9.))*.13; float r=length(g-look),a=atan(g.y-look.y,g.x-look.x),pu=mix(.08,.24,k.z)*(1.+.25*sin(t*.6+h*TAU));
    float ir=smoothstep(pu,pu+.03,r)*smoothstep(.5,.46,r),fib=.55+.45*sin(a*floor(mix(12.,40.,k.w))+sin(r*22.)*1.5),gl=exp(-dot(g-look-vec2(-.12,.14),g-look-vec2(-.12,.14))*260.);
    float rim=exp(-abs(lid-abs(g.y))*22.); float e=open*(ir*fib*1.1+smoothstep(.5,.56,r)*.55+gl)+rim*.6; return vec2(mix(h+.4,h*.3+r*.8,open*step(r,.5)),e);` },
  deep: { name: 'Caves', knobs: ['Detail', 'Openness', 'Roughness', 'Stripes'], whole: [], w: 1.5, cost: 3, code: `
    vec3 a=vec3(sin(t*.17)*.6,cos(t*.13)*.6,t*.45+d*30.),b=normalize(vec3(turn(q,t*.06),1.3)); float z=.05,g=0.,n=0.; vec3 fine; float sc=mix(1.1,2.2,k.x),th=mix(.15,.9,k.y);
    for(int i=0;i<38;i++){ vec3 p=(a+b*z)*sc; fine=sin(p*5.); g=th-abs(dot(sin(p),cos(p.yzx))+.2*k.z*fine.x*fine.y*fine.z); g=max(g,(.4-length(p.xy/sc-a.xy))*sc); float m=max(abs(g)*.32/sc,.006); if(abs(g)<.012||z>9.)break; z+=m; n+=1.; }
    float fog=exp(-z*.32); vec3 p=a+b*z; return vec2(p.z*.09+dot(sin(p*2.),vec3(.12)),fog*(.35+.9*n/38.)*(1.+.25*sin(p.z*mix(4.,20.,k.w))));` },
  temple: { name: 'Temple', knobs: ['Angle', 'Width', 'Depth', 'Tilt'], whole: [], w: 2, cost: 3, code: `
    vec3 a=vec3(0.,0.,t*.45+d*20.),b=normalize(vec3(turn(q,t*.05),1.15)); float z=.1,n=0.,tr=9.; float ang=k.x*PI+sin(t*.09)*.2; mat2 m1=mat2(cos(ang),sin(ang),-sin(ang),cos(ang)),m2=mat2(cos(.6+k.w),sin(.6+k.w),-sin(.6+k.w),cos(.6+k.w)); vec3 box_=vec3(mix(.35,.8,k.y),.55,mix(.2,.6,k.z));
    for(int i=0;i<40;i++){ vec3 p=a+b*z; p.z=abs(mod(p.z,4.)-2.)-1.; p.xy=abs(mod(p.xy+2.,4.)-2.); float s=1.;
      for(int j=0;j<4;j++){ p=abs(p)-box_; p.xy=m1*p.xy; p.xz=m2*p.xz; p*=1.35; s*=1.35; }
      vec3 e=abs(p)-vec3(.42,.16,.7); float g=(length(max(e,0.))+min(max(e.x,max(e.y,e.z)),0.))/s; vec2 way=(a+b*z).xy; g=max(g,.45-length(way)); tr=min(tr,length(p)/s); if(g<.004||z>9.)break; z+=max(g*.8,.004); n+=1.; }
    float fog=exp(-z*.3); return vec2(z*.11+tr*.9-t*.03,fog*(1.15-n/46.)+exp(-tr*9.)*.35*fog);` },
  blobs: { name: 'Blobs', knobs: ['Count', 'Size', 'Rings', 'Ring light'], whole: [0], w: 1.5, code: `
    float f=0.; vec2 g=vec2(0.); int n=int(3.+k.x*5.99); for(int i=0;i<8;i++){ if(i>=n)break; vec2 h=h22(vec2(float(i),d*50.)); vec2 c=vec2(sin(t*(.2+h.x*.3)+h.y*TAU),cos(t*(.17+h.y*.3)+h.x*TAU*2.))*vec2(.9,1.2),v=q-c; float r=mix(.05,.16,h.x)*mix(.6,1.6,k.y),i2=r/(dot(v,v)+.01); f+=i2; g+=-2.*v*i2/(dot(v,v)+.01); }
    float s=smoothstep(.8,1.05,f); vec3 no=normalize(vec3(-g*.35/max(f,.1),1.)); float li=max(dot(no,normalize(vec3(-.5,.7,.6))),0.);
    float rg=.5+.5*sin(log(f+.05)*mix(4.,16.,k.z)-t); return vec2(f*.12+li*.3,mix(rg*k.w,li*.9+pow(li,24.)*.6,s));` },
  glyphs: { name: 'Glyphs', knobs: ['Count', 'Dots', 'Gaps', 'Separate dots'], whole: [1], w: 1.5, code: `
    vec2 p=q*mix(1.,3.2,k.x),i=floor(p),f=fract(p); float n=floor(5.+k.y*4.99),h=h21(i+d*60.),tt=floor(t*.12+h*8.),mixT=smoothstep(.85,1.,fract(t*.12+h*8.));
    vec2 g=f*(n+2.)-1.,c=floor(g); vec2 m=abs(c-(n-1.)*.5); float inn=step(0.,min(g.x,g.y))*step(max(g.x,g.y),n);
    float b0=step(mix(.35,.65,k.z),h21(m+i*7.3+tt*3.1)),b1=step(mix(.35,.65,k.z),h21(m+i*7.3+(tt+1.)*3.1)); vec2 e=abs(fract(g)-.5); float dot_=smoothstep(.5,.42,max(e.x,e.y));
    return vec2(h*.6+length(m)*.09+t*.02,inn*mix(b0,b1,mixT)*mix(1.,dot_,k.w)+.06);` },
  ridges: { name: 'Mountains of lines', knobs: ['Count', 'Detail', 'Height', 'Narrow'], whole: [0], w: 1.2, code: `
    float n=floor(8.+k.x*12.99),e=0.,v=0.; for(int i=0;i<20;i++){ if(float(i)>=n)break; float f=float(i)/n,y=mix(-1.7,1.5,f)-.1; float hi=pow(noise(vec2(q.x*mix(1.5,5.,k.y)+f*31.,f*9.+t*.35)),2.)*mix(.2,1.1,k.z)*exp(-q.x*q.x*k.w*1.6);
      float l=q.y-y-hi; if(l<0.){ float ln=exp(l*70.); e=ln+.12*exp(l*5.); v=f+hi*.5; break; } } return vec2(v,e);` },
};

// ---------- how two forms meet. A and B are both vec2(where, bright) ----------
const meet = {
  add: { name: 'Together', knobs: ['Balance', 'Colour shift'], whole: [], w: 2, code: `return vec2((A.x*A.y+B.x*B.y)/max(A.y+B.y,1e-3)+k.y*.3,A.y*mix(.5,1.,k.x)+B.y*mix(.5,1.,1.-k.x));` },
  cut: { name: 'Cut out', knobs: ['Threshold', 'Colour shift', 'Light behind'], whole: [], w: 2, code: `float m=smoothstep(k.x*.6,k.x*.6+.25,A.y); return mix(vec2(B.x+.5*k.y,B.y*mix(.3,1.,k.z)),A,m);` },
  differ: { name: 'Difference', knobs: ['Colour difference'], whole: [], w: 1.5, code: `return vec2(A.x-B.x*k.x,abs(A.y-B.y));` },
  color: { name: 'Coloured by', knobs: ['Colour shift', 'Shading'], whole: [], w: 2, code: `return vec2(B.x+B.y*k.x,A.y*mix(1.,.3+B.y,k.y));` },
  push: { name: 'Pushed by', knobs: ['Strength', 'Colour shift', 'Shading'], whole: [], w: 2, push: true, code: `return vec2(B.x+A.x*k.y*.5,B.y*mix(1.,.4+A.y,k.z));` },
};

// ---------- colour: from (where, bright) to a colour ----------
const color = {
  ramp: { name: 'Colours', knobs: ['Colour spread', 'Colour shift', 'Contrast'], whole: [], w: 3, code: `return ramp(f.x*mix(.5,2.6,k.x)+k.y+.1*sin(t*.2))*pow(max(f.y,0.),mix(.6,1.8,k.z));` },
  ink: { name: 'Ink', knobs: ['Colour spread', 'Colour shift', 'Threshold', 'Background'], whole: [], w: 2, code: `return mix(C[0]*mix(.12,.9,k.w),ramp(f.x*mix(.4,2.,k.x)+k.y+.1*sin(t*.17)),smoothstep(k.z*.5,k.z*.5+.45,f.y));` },
  neon: { name: 'Neon', knobs: ['Lines', 'Colour shift', 'Thickness', 'Fill'], whole: [], w: 2, code: `float x=f.x*mix(2.,9.,k.x)-t*.15,l=abs(fract(x)-.5); return ramp(f.x+k.y)*(exp(-l*mix(30.,8.,k.z))*(.35+f.y)+f.y*f.y*.55*k.w);` },
  bands: { name: 'Bands', knobs: ['Count', 'Colour shift', 'Smooth', 'Dark lines'], whole: [0], w: 1.2, code: `float n=floor(3.+k.x*6.99),x=f.x*n+.8*sin(t*.15); vec3 c=ramp(floor(x)/n+k.y); float s=floor(clamp(f.y,0.,1.)*3.99)/3.; return c*mix(.15,1.,mix(s,f.y,k.z))*(1.-k.w*.7*smoothstep(.42,.5,abs(fract(x)-.5)));` },
  oil: { name: 'Oil', knobs: ['Swirl', 'Colour spread', 'Colour shift', 'Shine'], whole: [], w: 2, code: `float x=f.x+f.y*mix(.3,2.2,k.x)+.12*sin(f.x*14.+t*.4); return ramp(x*mix(.6,1.8,k.y)+k.z)*(.25+.85*f.y)+C[4]*pow(clamp(f.y,0.,1.),9.)*k.w*.7;` },
};

// ---------- tint: from a colour to a colour ----------
const tint = {
  shift: { name: 'Colour change', knobs: ['Outwards', 'Over time'], whole: [], w: 2, code: `return hueTurn(c,length(p)*(k.x-.5)*4.+sin(t*.15)*k.y*1.5);` },
  solar: { name: 'Solar', knobs: ['Bands', 'Shift', 'Strength'], whole: [], w: 1, code: `return mix(c,abs(sin(c*mix(2.,6.,k.x)+k.y*2.)),mix(.3,.9,k.z));` },
  punch: { name: 'Contrast', knobs: ['Contrast', 'Brightness', 'Colour'], whole: [], w: 1.5, code: `c=pow(c,vec3(mix(.75,1.9,k.x)))*mix(1.,1.5,k.y); return mix(vec3(bright(c)),c,mix(.8,1.7,k.z));` },
  haze: { name: 'Haze', knobs: ['Density', 'Strength'], whole: [], w: 1, code: `float m=fbm(p*1.3+t*.05)*mix(.2,.7,k.x); return mix(c,C[2],m*k.y*smoothstep(.2,1.6,length(p)));` },
  aura: { name: 'Aura', knobs: ['Size', 'Width', 'Dark middle'], whole: [], w: 1.2, code: `float r=length(p); return c*mix(1.,smoothstep(.02,.5,r),k.z)+C[3]*exp(-abs(r-mix(.2,1.,k.x)-.05*sin(t*.6))*mix(14.,4.,k.y))*.45;` },
};

// ---------- echo: what stays of the last picture. K: how many 60ths of a second went by ----------
const echo = {
  trails: { name: 'Trails', knobs: ['Length', 'Turn', 'Zoom', 'Colour change'], whole: [], w: 3, code: `
    vec3 l=old(turn(p,(k.y-.5)*.05*K)*(1.-(k.z-.4)*.05*K)); return max(c,hueTurn(l,k.w*.09*K)*pow(mix(.80,.975,k.x),K)-.0015);` },
  flow: { name: 'Flow', knobs: ['Length', 'Detail', 'Speed'], whole: [], w: 2, code: `
    float a=fbm(p*mix(.8,3.,k.y)+t*.07)*TAU*2.; vec3 l=old(p+vec2(cos(a),sin(a))*mix(.002,.018,k.z)*K); return mix(c,max(l-.001,0.),pow(mix(.75,.965,k.x),K)*(1.-.35*bright(c)));` },
  bloom: { name: 'Growing edges', knobs: ['Length', 'Size', 'Zoom', 'Turn'], whole: [], w: 1.5, mips: true, code: `
    vec2 v=turn(p,(k.w-.5)*.02*K)*(1.-(k.z-.4)*.02*K)*min(R.x,R.y)/R*.5+.5; vec3 l=was(v,0.),b=was(v,mix(1.5,3.5,k.y)); return clamp(mix(c,l+(l-b)*.22,pow(mix(.80,.95,k.x),K)),0.,1.2);` },
  mirrorEcho: { name: 'Mirror echo', knobs: ['Count', 'Zoom', 'Turn', 'Colour change'], whole: [0], w: 1.5, code: `
    float n=floor(2.+k.x*5.99); vec3 l=old(turn(p,TAU/n+(k.z-.5)*.02)*mix(1.12,.88,k.y)); return max(c,hueTurn(l,k.w*.12)*.82);` },
  melt: { name: 'Melt', knobs: ['Length', 'Detail', 'Speed', 'Wobble'], whole: [], w: 1, code: `
    float g=noise(vec2(p.x*mix(4.,16.,k.y),d*40.)); vec3 l=old(p+vec2((noise(vec2(p.x*7.,p.y*5.-t*.3))-.5)*.01*k.w,mix(.002,.014,k.z)*(.3+g))*K); return mix(c,l,pow(mix(.80,.965,k.x),K));` },
};

// ---------- finish: laid over the picture. All of them live in one shader, and an exported one gets only its own ----------
// a: how much. v: where, S: the short side in pixels, c: the colour so far. pic(v) is the picture there, soft(v,l) the same
// but l times half as sharp.
export const FINISH = {
  glow: { name: 'Glow', w: 3, code: `
    float m=log2(S); vec3 g=vec3(0.); for(int i=0;i<4;i++) g+=max(soft(v,m-6.5+float(i))-.12,0.); c+=g*.42*a;` },
  relief: { name: 'Relief', w: 1, code: `
    vec2 e=vec2(2.5)/S*S/R; float l=1.2,x=bright(soft(v+vec2(e.x,0.),l))-bright(soft(v-vec2(e.x,0.),l)),y=bright(soft(v+vec2(0.,e.y),l))-bright(soft(v-vec2(0.,e.y),l));
    vec3 n=normalize(vec3(-x*5.,-y*5.,1.)); float d=max(dot(n,normalize(vec3(-.5,.6,.8))),0.); c=mix(c,c*(.35+.95*d)+pow(d,30.)*.25,a);` },
  split: { name: 'Colour split', w: 1.5, code: `
    vec2 s=(v-.5)*a*.05; c=vec3(pic(v+s).r,c.g,pic(v-s).b);` },
  lines: { name: 'Old screen', w: .3, code: `
    c*=1.-a*.5*(.5+.5*cos(v.y*R.y/S*140.*6.2832));` },
  dots: { name: 'Newsprint', w: .3, code: `
    float n=mix(90.,42.,a); vec2 g=v*R/S*n; g=(floor(g)+.5)/n*S/R; c=soft(g,1.); vec2 f=fract(v*R/S*n)-.5; float r=sqrt(clamp(bright(c),0.,1.))*.72;
    c=mix(C[0]*.12,c/max(bright(c),.25)*.8,smoothstep(r+.08,r-.08,length(f)));` },
  grain: { name: 'Grain', w: .5, code: `
    c+=(h21(floor(v*R)+floor(T*24.)*7.)-.5)*a*.1;` },
  edge: { name: 'Dark edge', w: 2, code: `
    vec2 q=uv-.5; c*=1.-a*smoothstep(.12,.62,dot(q,q)*1.6);` },
  few: { name: 'Few colours', w: .3, code: `
    float n=mix(6.,3.,a); vec2 q=floor(v*R/S*150.); float b=h21(q); c=floor(clamp(c,0.,1.)*n+mix(.5,b,.6))/n;` },
};
/** From where on the screen (uv, v) to the finished colour c. amount(id): how much of a finish, or nothing if it isn't there. */
export function finishing(amount) {
  const lay = (id) => (amount(id) ? `if(${amount(id)}>0.){ float a=${amount(id)};${FINISH[id].code} }\n` : '');
  const dots = lay('dots'), sharp = `c=pic(v);\n${lay('split')}${lay('relief')}`;
  return `float S=min(R.x,R.y); vec3 c;
${dots ? `${dots}else {\n${sharp}}\n` : sharp}${['glow', 'few', 'lines', 'grain', 'edge'].map(lay).join('')}c=max(c,0.)*gain; c=c/(1.+max(bright(c)-.7,0.)*.7);
c+=(h21(gl_FragCoord.xy)-.5)/255.;
`;
}

export const SHOW = `#version 300 es
precision highp float;
uniform sampler2D A; uniform vec2 R; uniform vec4 crop; uniform float F[8]; uniform vec3 C[5]; uniform float T,alpha,round,gain; uniform vec2 px;
in vec2 uv; out vec4 o;
float bright(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
float h21(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 pic(vec2 v){ return texture(A,v).rgb; }
vec3 soft(vec2 v,float l){ return textureLod(A,v,l).rgb; }
void main(){
vec2 v=crop.xy+uv*crop.zw;
${finishing((id) => `F[${Object.keys(FINISH).indexOf(id)}]`)}
  float a=alpha; if(round>0.){ vec2 q=abs((uv-.5)*px)-px*.5+round; a*=clamp(.5-(length(max(q,0.))-round),0.,1.); }
  o=vec4(c*a,a);
}`;

export const VERT = `#version 300 es
uniform vec4 rect; out vec2 uv;
void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1); uv=p; gl_Position=vec4((rect.xy+p*rect.zw)*2.-1.,0.,1.); }`;

/** What a block costs the graphics card, next to the simplest visual. Measured. What is not here costs next to nothing. */
export const COST = {
  temple: 14, deep: 9, cells: 6, shards: 6, threads: 5.4, ridges: 4.2, warp: 3.9, marble: 3.9, stars: 3.3, julia: 2.5, flow: 2.3, flower: 2.2, truchet: 2.1, haze: 1.9, fold: 1.8, blobs: 1.6, melt: 1.3,
  bloom: 0.9, swim: 0.8, scales: 0.8, glyphs: 0.6, droste: 0.6, lens: 0.6, trails: 0.6, mirror: 0.6, eyes: 0.6, drip: 0.6, mirrorEcho: 0.6, tunnel: 0.5, hex: 0.5, kali: 0.4, mobius: 0.4, boxes: 0.4, aura: 0.3, shift: 0.3, punch: 0.3,
};

export const KINDS = { space, form, meet, color, tint, echo };

const SIGN = {
  space: ['S', 'S s,vec4 k,float t,float d', 'return s;'], form: ['vec2', 'vec2 q,vec4 k,float t,float d', ''],
  meet: ['vec2', 'vec2 A,vec2 B,vec4 k', ''], color: ['vec3', 'vec2 f,vec4 k,float t', ''],
  tint: ['vec3', 'vec3 c,vec2 p,vec4 k,float t', ''], echo: ['vec3', 'vec3 c,vec2 p,vec4 k,float t,float d', ''],
};
export const fnOf = (kind, id) => {
  const [type, args, end] = SIGN[kind];
  return `${type} ${kind}_${id}(${args}){${KINDS[kind][id].code}${end}}\n`;
};
