import * as THREE from 'three';
import { AIR } from './glsl';

/** Dome with the last light on the horizon, two far ridges and a faint river of dust. */
export function dome(u: Record<string, THREE.IUniform>) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: AIR + `varying vec3 vD; uniform sampler2D uDust; void main(){ vec3 d=normalize(vD); float az=atan(d.x,-d.z); vec3 c=air(d);
      if(d.y>.10){ vec2 q=vec2(az/6.2832+.5, asin(clamp(d.y,0.,1.))/1.5708); vec4 k=texture2D(uDust,q); c=mix(c, c*(1.-k.a*.22)+k.rgb*.42, smoothstep(.32,.80,d.y)); }
      if(d.y<.10){
      float r1=.040+.030*vnoise(vec2(az*3.1,2.))+.012*vnoise(vec2(az*13.,5.)), r2=.012+.026*vnoise(vec2(az*4.7,9.))+.010*vnoise(vec2(az*31.,1.));
      vec3 far=air(vec3(d.x,.02,d.z)); c=mix(c, mix(far*.50,vec3(.130,.205,.262),.78), smoothstep(r1+.0016,r1,d.y)); c=mix(c, mix(mix(far*.40,vec3(.108,.192,.225),.88), mix(far*.2,vec3(.052,.118,.150),.88), smoothstep(-.012,r2,d.y)), smoothstep(r2+.0016,r2,d.y));
      }
      c+=(hash1(gl_FragCoord.xy)-.5)/200.; gl_FragColor=vec4(c,1.); }` }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}
/** The dust is noisy to compute, so it is painted once. */
export function dust(): THREE.DataTexture {
  const W = 512, H = 160, d = new Uint8Array(W * H * 4), fr = (x: number) => x - Math.floor(x), h = (x: number, y: number) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453), n = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
  const f = (x: number, y: number) => { let s = 0, a = 0.5; for (let i = 0; i < 6; i++) { s += a * n(x, y); x = x * 2.07 + 9.2; y = y * 2.07 + 3.7; a *= 0.52; } return s; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const az = (x / W - 0.5) * Math.PI * 2, el = (y / H) * Math.PI / 2, v = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
    const N = [0.80, -0.33, -0.50], b = v[0] * N[0] + v[1] * N[1] + v[2] * N[2] , w = f(v[0] * 3 + 5, v[1] * 3 + v[2] * 2.2 + 8), band = Math.exp(-Math.pow((b + (w - 0.5) * 0.32) / 0.19, 2));
    const fine = f(v[0] * 9 + 1, v[1] * 9 + v[2] * 7.3), lane = Math.exp(-Math.pow((b + 0.02 + (f(v[0] * 5, v[1] * 5 + 3) - 0.5) * 0.4) / 0.055, 2)), L = band * (0.35 + fine) * (1 - lane * 0.75), i = (y * W + x) * 4;
    d[i] = Math.min(255, L * 54 + band * lane * 4); d[i + 1] = Math.min(255, L * 60 + 1); d[i + 2] = Math.min(255, L * 62 + 2); d[i + 3] = band * lane * 150;
  }
  const t = new THREE.DataTexture(d, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
export const dirOf = (az: number, el: number, r = 1) => new THREE.Vector3(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, -Math.cos(az) * Math.cos(el) * r);
export function backdropStars(u: Record<string, THREE.IUniform>, n: number) {
  const p = new Float32Array(n * 3), a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const v = dirOf(Math.random() * 6.283, Math.asin(0.04 + Math.random() * 0.96), 700); v.toArray(p, i * 3); const m = Math.pow(Math.random(), 5), t = Math.random(); a.set([0.5 + m * 1.4, 0.13 + m * 0.55, t, Math.random()], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(a, 4));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aS; uniform float uTime,uPx,uZoom; varying vec4 vC; void main(){ vec4 q=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=q.xyww; float e=position.y/700.; float s=aS.x*uPx*(1.+.25*uZoom); gl_PointSize=max(s*1.9,1.6); float tw=.90+.10*sin(uTime*(.2+aS.w*.5)+aS.w*50.); vC=vec4(mix(mix(vec3(1.,.80,.60),vec3(1.,.97,.92),smoothstep(0.,.5,aS.z)),vec3(.74,.86,1.),smoothstep(.55,1.,aS.z)), aS.y*tw*smoothstep(.05,.34,e)); }`,
    fragmentShader: `uniform float uOpen; uniform vec2 uRes; varying vec4 vC; void main(){ float cl=uOpen*smoothstep(.60,.66,gl_FragCoord.y/uRes.y)*smoothstep(.97,.92,gl_FragCoord.y/uRes.y); float d=length(gl_PointCoord-.5)*2.; float a=exp(-d*d*3.6); gl_FragColor=vec4(vC.rgb*vC.a*a*1.05*(1.-cl),1.); }` }));
  g.boundingSphere = new THREE.Sphere(); m.frustumCulled = false; m.renderOrder = -9; return m;
}
/** Two layers of soft noise, painted once and repeated across the ground. */
export function grain(): THREE.DataTexture {
  const S = 256, d = new Uint8Array(S * S * 4), h = (x: number, y: number, p: number) => { const v = Math.sin((((x % p) + p) % p) * 127.1 + (((y % p) + p) % p) * 311.7 + p) * 43758.5453; return v - Math.floor(v); };
  const n = (x: number, y: number, p: number) => { x *= p; y *= p; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (h(i, j, p) * (1 - u) + h(i + 1, j, p) * u) * (1 - v) + (h(i, j + 1, p) * (1 - u) + h(i + 1, j + 1, p) * u) * v; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const a = x / S, b = y / S, i = (y * S + x) * 4; d[i] = 255 * (0.5 * n(a, b, 8) + 0.27 * n(a, b, 16) + 0.14 * n(a, b, 32) + 0.09 * n(a, b, 64)); d[i + 1] = 255 * n(a, b, 4); d[i + 2] = 255 * n(a, b, 100); d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
