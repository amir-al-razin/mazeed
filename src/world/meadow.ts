import * as THREE from 'three';
import { AIR, FIELD } from './glsl';
import { hill } from './field';

const mat = (u: Record<string, THREE.IUniform>, v: string, f: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: AIR + FIELD + v, fragmentShader: AIR + FIELD + f, ...o });

/** Rolling ground with a stream that carries the colour of the sky. */
export function ground(u: Record<string, THREE.IUniform>) {
  const g = new THREE.PlaneGeometry(170, 170, 120, 120); g.rotateX(-Math.PI / 2); g.translate(0, 0, -32); const q = g.getAttribute('position'); for (let i = 0; i < q.count; i++) q.setY(i, hill(q.getX(i), q.getZ(i)));
  return new THREE.Mesh(g, mat(u, `varying vec3 vW; void main(){ vec3 p=position; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, `
  varying vec3 vW; uniform sampler2D uGrain; void main(){
    vec2 p=vW.xz; vec4 k=texture2D(uGrain,p*.068); float d=abs(p.x-streamX(p.y)), n=k.r, m=texture2D(uGrain,p*.031+.3).g, fine=texture2D(uGrain,p*.05).b;
    vec3 c=mix(vec3(.042,.108,.106), vec3(.094,.192,.148), n); c=mix(c, vec3(.135,.218,.146), m*.5); c*=.86+.28*fine;
    vec3 v=normalize(vW-uEye); float dist=length(vW-uEye); c+=vec3(.16,.10,.05)*pow(max(dot(v,SUN),0.),5.)*n;
    float bank=smoothstep(1.55,1.05,d+(.5-n)*.35), calm=1./(1.+dist*.06);
    c*=1.-.45*smoothstep(2.3,1.3,d); if(bank>.003){
    vec2 w=vec2(cos(p.x*3.1+p.y*1.2+uTime*.9)+.6*cos(p.x*6.7-p.y*2.9-uTime*1.3), cos(p.y*2.3-p.x*1.1+uTime*.7)+.6*cos(p.y*5.9+p.x*3.7+uTime*1.6)+.35*cos(p.y*11.3-p.x*7.1+uTime*2.1))*.013*calm;
    vec3 r=reflect(v, normalize(vec3(w.x,1.,w.y))); float fres=.30+.70*pow(1.-max(-v.y,0.),2.5); vec3 water=mix(vec3(.020,.060,.078), air(normalize(vec3(r.x,abs(r.y),r.z))), fres);
    c=mix(c, water, bank); }
    gl_FragColor=vec4(haze(c*1.22,vW,.0135),1.); }`));
}
/** Grass that always surrounds the viewer: blades wrap around as you move, so the field has no edge. */
export function grass(u: Record<string, THREE.IUniform>, count: number, size: number, blade: { h: number; w: number }) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -0.72, 0.5, 0, 0.72, 0.5, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const o = new Float32Array(count * 4); for (let i = 0; i < count; i++) { o[i * 4] = Math.random(); o[i * 4 + 1] = Math.random(); o[i * 4 + 2] = Math.random(); o[i * 4 + 3] = Math.random(); }
  g.setAttribute('iO', new THREE.InstancedBufferAttribute(o, 4)); g.instanceCount = count;
  const m = new THREE.Mesh(g, mat({ ...u, uSize: { value: size }, uBlade: { value: new THREE.Vector2(blade.h, blade.w) }, uKeep: { value: 1 } }, `
  attribute vec4 iO; uniform float uSize, uKeep; uniform vec2 uBlade; uniform vec3 uAt; varying float vT, vS; varying vec3 vW;
  void main(){ vec2 c=uAt.xz, q=c+(fract(iO.xy-c/uSize)-.5)*uSize; float d=abs(q.x-streamX(q.y)), clump=vnoise(q*.42), edge=length((q-c)/uSize)*2.;
    float s=(.45+.9*clump)*(.7+.6*iO.z)*smoothstep(1.2,2.1,d)*smoothstep(1.,.72,edge)*uKeep; float a=iO.w*6.283, t=position.y;
    float wind=sin(uTime*.9+q.x*.35+q.y*.22)*.5+sin(uTime*2.1+iO.z*30.)*.18; vec2 dir=vec2(cos(a),sin(a));
    float wide=mix(.011,uBlade.y,smoothstep(5.,24.,distance(vec2(q),uEye.xz))); vec3 p=vec3(position.x*wide*(.7+.6*iO.w), t*uBlade.x*s, 0.); p.xz=vec2(p.x*dir.x, p.x*dir.y*.5); p.xz+=vec2(-dir.y,dir.x)*t*t*.34*uBlade.x*s; p.x+=wind*.16*t*t*uBlade.x;
    vec3 w=vec3(q.x,hill(q)-.02,q.y)+p*step(.04,s); vW=w; vT=t; vS=clump*.6+iO.z*.4; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, `
  varying float vT, vS; varying vec3 vW; void main(){ vec3 v=normalize(vW-uEye); float back=pow(max(dot(v,SUN),0.),3.);
    vec3 c=mix(vec3(.040,.106,.100), mix(vec3(.112,.232,.178), vec3(.215,.322,.212), vS), vT*vT*.9+.1*vT); c=c*1.24+vec3(.56,.33,.16)*back*vT*vT*(.25+.45*vS); gl_FragColor=vec4(haze(c,vW,.0135),1.); }`, { side: THREE.DoubleSide }));
  m.frustumCulled = false; return m;
}
/** Small wild flowers that belong to nobody. They fill the meadow and are never tapped. */
export function wild(u: Record<string, THREE.IUniform>, count: number, size: number) {
  const g = new THREE.BufferGeometry(), o = new Float32Array(count * 3), k = new Float32Array(count); for (let i = 0; i < count * 3; i++) o[i] = Math.random(); for (let i = 0; i < count; i++) k[i] = Math.random();
  g.setAttribute('position', new THREE.BufferAttribute(o, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
  const m = new THREE.Points(g, mat({ ...u, uSize: { value: size } }, `attribute float aK; uniform float uSize; uniform vec2 uRes; uniform vec3 uAt; varying float vK, vA; varying vec3 vW;
  void main(){ vec2 c=uAt.xz, q=c+(fract(position.xy-c/uSize)-.5)*uSize; float d=abs(q.x-streamX(q.y)), patchy=smoothstep(.46,.66,vnoise(q*.23+7.)), edge=length((q-c)/uSize)*2., s=patchy*smoothstep(1.7,2.4,d)*smoothstep(1.,.8,edge);
    vec3 w=vec3(q.x+sin(uTime*.9+q.x*.35+q.y*.22)*.03, hill(q)+.16+.20*position.z, q.y); vW=w; vK=aK; vec4 v=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*v; float px=(.050+.032*aK)*projectionMatrix[1][1]*uRes.y*.5/max(-v.z,.1); vA=s*min(1.,px/2.2)*smoothstep(1.2,2.6,-v.z); gl_PointSize=s<.05?0.:max(px,2.2); if(s<.05) gl_Position=vec4(2.,2.,2.,1.); }`, `
  varying float vK, vA; varying vec3 vW; void main(){ vec2 p=gl_PointCoord*2.-1.; p.y*=1.35; float r=length(p), a=atan(p.y,p.x)+vK*6.; float e=.62+.30*cos(a*5.); if(r>e+.08) discard; vec3 c=mix(vec3(.70,.68,.62), vec3(.52,.56,.70), step(.55,vK)); c=mix(c, vec3(.74,.58,.34), step(r,.2)); c*=.46; gl_FragColor=vec4(haze(c,vW,.0135), vA*smoothstep(e+.08,e-.04,r)); }`, { transparent: true, depthWrite: false }));
  m.frustumCulled = false; m.renderOrder = 1; m.geometry.boundingSphere = new THREE.Sphere(); return m;
}
