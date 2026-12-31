import * as THREE from 'three';
import { AIR } from './glsl';

/** Six kinds of flower, each one mesh that can unfold from bud to bloom. */
export const KINDS = ['poppy', 'anemone', 'tulip', 'cosmos', 'lily', 'bells'] as const;
export type Kind = (typeof KINDS)[number];

class Build {
  pos: number[] = []; bud: number[] = []; nor: number[] = []; info: number[] = []; idx: number[] = [];
  vert(p: number[], b: number[], n: number[], part: number, t: number, s = 0) { this.pos.push(...p); this.bud.push(...b); this.nor.push(...n); this.info.push(part, t, s); return this.pos.length / 3 - 1; }
  /** part: 0 stem, 1 leaf, 2 petal, 3 heart */
  petal(az: number, len: number, wid: (v: number) => number, open: [number, number], shut: [number, number], cup: number, r0 = 0.02, y0 = 0, tone = 0, nv = 6, notch = 0) {
    const nu = 6, start = this.pos.length / 3, ca = Math.cos(az), sa = Math.sin(az);
    const pose = (ang: [number, number], squeeze: number) => {
      const out: number[][] = []; let r = r0, y = y0;
      for (let j = 0; j <= nv; j++) {
        const v = j / nv, th = ang[0] + (ang[1] - ang[0]) * v; if (j) { r += (Math.cos(th) * len) / nv; y += (Math.sin(th) * len) / nv; }
        for (let i = 0; i <= nu; i++) {
          const s = (i / nu) * 2 - 1, w = wid(v) * squeeze, lift = cup * s * s * w, dip = notch && j === nv ? (Math.abs(s) < 0.3 ? -notch * len : 0) : 0;
          const rr = r - Math.sin(th) * lift + dip * Math.cos(th), yy = y + Math.cos(th) * lift + dip * Math.sin(th);
          out.push([ca * rr - sa * s * w, yy, sa * rr + ca * s * w]);
        }
      }
      return out;
    };
    const A = pose(open, 1), B = pose(shut, 0.55), W = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const at = (a: number, b: number) => A[Math.min(nv, Math.max(0, b)) * W + Math.min(nu, Math.max(0, a))];
      const p = at(i + 1, j), q = at(i - 1, j), u = at(i, j + 1), d = at(i, j - 1), e = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], f = [u[0] - d[0], u[1] - d[1], u[2] - d[2]];
      let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map((x) => -x / l);
      this.vert(A[j * W + i], B[j * W + i], n, 2 + tone * 0.1, j / nv, (i / nu) * 2 - 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = start + j * W + i; this.idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
  }
  heart(r: number, h: number, y0 = 0) {
    const c = this.vert([0, y0 + h, 0], [0, y0 + h * 0.6, 0], [0, 1, 0], 3, 1), n = 9;
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, q = ring ? r : r * 0.62, y = ring ? y0 : y0 + h * 0.8; this.vert([Math.cos(a) * q, y, Math.sin(a) * q], [Math.cos(a) * q * 0.5, y, Math.sin(a) * q * 0.5], [Math.cos(a) * 0.7, 0.6, Math.sin(a) * 0.7], 3, ring ? 0 : 0.6); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.idx.push(c, c + 1 + j, c + 1 + i, c + 1 + i, c + 1 + j, c + 1 + n + i, c + 1 + j, c + 1 + n + j, c + 1 + n + i); }
  }
  stem(leaves: number, leafLen: number) {
    const seg = 6, s0 = this.pos.length / 3, R = 0.017;
    for (let j = 0; j <= seg; j++) for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2, y = j / seg, r = R * (1.3 - y * 0.6); const p = [Math.cos(a) * r, y, Math.sin(a) * r]; this.vert(p, p, [Math.cos(a), 0, Math.sin(a)], 0, y); }
    for (let j = 0; j < seg; j++) for (let i = 0; i < 4; i++) { const a = s0 + j * 4 + i, b = s0 + j * 4 + ((i + 1) % 4); this.idx.push(a, a + 4, b, b, a + 4, b + 4); }
    for (let k = 0; k < leaves; k++) {
      const az = k * 2.4 + 0.5, y0 = 0.04 + (k / leaves) * 0.5, st = this.pos.length / 3, n = 5, len = leafLen * (1 - k * 0.09);
      for (let j = 0; j <= n; j++) for (const s of [-1, 0, 1]) {
        const v = j / n, r = v * len * 0.62, y = y0 + len * (0.85 * v - 0.62 * v * v), w = 0.055 * Math.sin(Math.PI * Math.pow(v, 0.7) * 0.97 + 0.05) * (leafLen > 0.5 ? 1.15 : 0.9), p = [Math.cos(az) * r - Math.sin(az) * s * w, y + Math.abs(s) * w * 0.5, Math.sin(az) * r + Math.cos(az) * s * w];
        this.vert(p, p, [Math.cos(az) * -0.4, 0.9, Math.sin(az) * -0.4], 1, v);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < 2; i++) { const a = st + j * 3 + i; this.idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    }
  }
  done() {
    const g = new THREE.InstancedBufferGeometry(), f = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
    f('position', this.pos, 3); f('aBud', this.bud, 3); f('normal', this.nor, 3); f('aInfo', this.info, 3); g.setIndex(this.idx); return g;
  }
}
const round = (w: number) => (v: number) => w * Math.sin(Math.PI * (0.1 + 0.74 * Math.pow(v, 0.85))), point = (w: number) => (v: number) => w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.88)), 0.85) + 0.004;
export function flowerGeometry(k: Kind) {
  const b = new Build(), T = Math.PI * 2;
  const ring = (n: number, off: number, f: (az: number, i: number) => void) => { for (let i = 0; i < n; i++) f((i / n) * T + off, i); };
  if (k === 'poppy') { b.stem(3, 0.42); ring(3, 0, (a) => b.petal(a, 0.4, round(0.27), [0.15, 1.05], [1.45, 1.75], 0.5)); ring(3, T / 6, (a) => b.petal(a, 0.36, round(0.25), [0.45, 1.25], [1.5, 1.8], 0.5, 0.02, 0.015, 1)); b.heart(0.085, 0.09, 0.02); }
  if (k === 'anemone') { b.stem(3, 0.4); ring(8, 0, (a) => b.petal(a, 0.38, round(0.12), [0.2, 0.5], [1.45, 1.8], 0.35)); ring(8, T / 16, (a) => b.petal(a, 0.31, round(0.11), [0.45, 0.85], [1.5, 1.8], 0.35, 0.02, 0.02, 1)); b.heart(0.08, 0.06, 0.03); }
  if (k === 'tulip') { b.stem(3, 0.72); ring(3, 0, (a) => b.petal(a, 0.46, point(0.19), [0.35, 1.62], [1.0, 1.85], 0.55)); ring(3, T / 6, (a) => b.petal(a, 0.45, point(0.18), [0.55, 1.75], [1.1, 1.9], 0.55, 0.015, 0.01, 1)); b.heart(0.03, 0.12, 0.02); }
  if (k === 'cosmos') { b.stem(4, 0.34); ring(8, 0, (a, i) => b.petal(a, 0.42, (v) => 0.03 + 0.115 * Math.pow(v, 0.8), [0.12 + (i % 2) * 0.1, 0.3], [1.45, 1.75], 0.18, 0.03, 0, i % 2, 6, 0.06)); b.heart(0.075, 0.05, 0.01); }
  if (k === 'lily') { b.stem(5, 0.46); ring(3, 0, (a) => b.petal(a, 0.56, point(0.13), [1.05, -0.5], [1.35, 1.75], 0.4, 0.015, 0, 0, 7)); ring(3, T / 6, (a) => b.petal(a, 0.52, point(0.1), [1.05, -0.3], [1.4, 1.75], 0.4, 0.015, 0, 1, 7)); b.heart(0.028, 0.2, 0.04); }
  if (k === 'bells') { b.stem(4, 0.42); const n = 13; for (let i = 0; i < n; i++) { const v = i / n, a = i * 2.39996, y = -0.62 + v * 0.95, s = 0.15 * (1 - v * 0.62), r0 = 0.03 + s * 0.3, start = b.pos.length / 3, m = 6;
    for (let ringI = 0; ringI < 3; ringI++) for (let j = 0; j < m; j++) { const t = (j / m) * T, rr = [0.18, 0.42, 0.6][ringI] * s, dn = [0, 0.55, 1.05][ringI] * s, out = r0 + dn * 0.75, yy = y - dn * 0.66, lx = Math.cos(t) * rr, lz = Math.sin(t) * rr; const f = (g: number) => [Math.cos(a) * (out * g + lx * 0.66 * g) - Math.sin(a) * lz * g, yy + lx * 0.75 * g + (1 - g) * dn * 0.5, Math.sin(a) * (out * g + lx * 0.66 * g) + Math.cos(a) * lz * g]; b.vert(f(1), f(0.35), [Math.cos(a) * 0.5 + Math.cos(t) * 0.4, 0.35, Math.sin(a) * 0.5 + Math.sin(t) * 0.4], 2 + (i % 2) * 0.1, ringI / 2); }
    for (let q = 0; q < 2; q++) for (let j = 0; j < m; j++) { const A = start + q * m + j, B = start + q * m + ((j + 1) % m); b.idx.push(A, B, A + m, B, B + m, A + m); } } }
  return b.done();
}

export const flowerMaterial = (uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
  uniforms, side: THREE.DoubleSide,
  vertexShader: AIR + /* glsl */ `
  attribute vec3 aBud; attribute vec3 aInfo; attribute vec3 iPos; attribute vec4 iA; attribute vec4 iB; attribute vec3 iCol; attribute vec3 iDeep;
  varying vec3 vW, vN, vCol, vDeep; varying vec3 vI; varying float vLit; uniform float uSmall; uniform vec4 uSel;
  mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
  void main(){
    float seed=iA.x, H=iA.y, S=iA.z*uSmall, g=iA.w; float part=floor(aInfo.x+.05);
    float up=smoothstep(0.,.55,g), open=smoothstep(.48,1.,g)*mix(.66,1.04,smoothstep(0.,1.,iB.w));
    float gust = sin(uTime*.9 + iPos.x*.35 + iPos.z*.22)*.5 + sin(uTime*1.7+seed*40.)*.22;
    vec2 lean = iB.xy + vec2(gust*.055, gust*.02);
    vec3 p, n=normal; float h=H*up;
    // Neighbours standing in front of the open one bow out of the way.
    vec3 q=iPos+vec3(0.,h,0.); float clear=1.-uSel.w*(1.-smoothstep(.02,.25,iB.w))*(1.-smoothstep(.07,.17,acos(clamp(dot(normalize(q-uEye),normalize(uSel.xyz-uEye)),-1.,1.))))*smoothstep(-.2,.5,distance(uSel.xyz,uEye)-distance(q,uEye)); clear=min(clear, 1.-uSel.w*(1.-smoothstep(.02,.25,iB.w))*smoothstep(.4,1.6,distance(uSel.xyz,uEye)-distance(q,uEye))); S*=mix(.02,1.,clear); H*=mix(.12,1.,clear); h=H*up;
    if(part<1.5){ p=position; float fat = mix(1., 1.6, uSmall-1.); p.xz*=part<.5?fat*(.5+.5*up):up; p.y*= part<.5 ? h : mix(H,.9,.55)*up; p.xz += lean*p.y*p.y/max(H,.1); }
    else { p=mix(aBud, position, open); p*=S*(1.+.16*iB.w)*mix(.32,1.,smoothstep(.36,.95,g))*step(.2,g)*smoothstep(1.7,3.7,distance(iPos+vec3(0,h,0),uEye)); p.xz=rot(seed*6.283)*p.xz; n.xz=rot(seed*6.283)*n.xz;
      float t=iB.z; p.yz=rot(-t)*p.yz; n.yz=rot(-t)*n.yz; float r=lean.x*1.1; p.xy=rot(r)*p.xy; p += vec3(lean.x*h, h, lean.y*h); }
    vec4 w = vec4(p+iPos,1.); vW=w.xyz; vN=n; vI=aInfo; vCol=iCol; vDeep=iDeep; vLit=iB.w; gl_Position = projectionMatrix*viewMatrix*w;
  }`,
  fragmentShader: AIR + /* glsl */ `
  varying vec3 vW, vN, vCol, vDeep; varying vec3 vI; varying float vLit; uniform float uFade,uDim;
  void main(){
    float part=floor(vI.x+.05), tone=fract(vI.x+.05)-.05; vec3 n=normalize(vN), v=normalize(uEye-vW); if(dot(n,v)<0.) n=-n; if(part>1.5) n=normalize(n+vec3(0.,.75,0.)+v*.45);
    float sky=.5+.5*n.y, back=pow(max(dot(-v,SUN),0.),2.), through=max(dot(-n,SUN),0.), front=max(dot(n,normalize(vec3(.25,.6,.7))),0.);
    vec3 c;
    if(part<1.5){ c=mix(vec3(.018,.058,.052), vec3(.085,.180,.128), vI.y*(part<.5?1.:.8)); c*=.55+.6*sky; c+=vec3(.30,.20,.10)*through*(.1+.5*back)*vI.y; }
    else if(part<2.5){ float e=abs(vI.z), vein=.5+.5*cos(vI.z*19.); c=mix(vDeep, vCol, smoothstep(.0,.55,vI.y+tone*1.2)); c*=1.-.09*vein*(1.-vI.y*.7); c=mix(c, c*1.10+.02, smoothstep(.5,1.,max(e,vI.y)));
      c*=vec3(.36,.40,.46)+vec3(.24,.26,.30)*sky+vec3(.17,.17,.18)*front; c+=vCol*vec3(.80,.52,.36)*through*(.22+.45*back); }
    else { c=mix(vec3(.26,.16,.07), vec3(.86,.68,.38), vI.y)*(.6+.4*sky); }
    c=mix(mix(vec3(dot(c,vec3(.33))),c,.72)*uDim, c*(.98+.20*(1.-vI.y)), vLit);
    c=haze(c,vW,.0135); gl_FragColor=vec4(mix(air(normalize(vW-uEye)),c,uFade),1.);
  }`,
});
