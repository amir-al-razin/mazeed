import * as THREE from 'three';
import { AIR, FIELD } from './glsl';

/** Each gratitude is one small light. The one being read simply grows brighter, with a soft glow around it, as a bright star does in damp air. */
export function starMesh(u: Record<string, THREE.IUniform>) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  // iA: a private number, how present it is (0 to 1), size, growth
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec3 iDir, iCol; attribute vec4 iA; attribute float iLit; uniform float uPx; uniform vec2 uRes; varying vec2 vP; varying vec3 vC; varying vec4 vA; varying float vLit;
    void main(){ vec4 q=projectionMatrix*mat4(mat3(viewMatrix))*vec4(iDir,1.); float s=mix(mix(6.,13.,iA.y), 92., smoothstep(0.,.02,iLit)); vP=position.xy*s; vC=iCol; vA=iA; vLit=iLit; gl_Position=q; gl_Position.xy+=position.xy*s*uPx/uRes*2.*q.w*step(0.,q.w); gl_Position.z=0.; }`,
    fragmentShader: /* glsl */ `uniform float uTime,uPx,uSky,uOpen,uDim; uniform vec2 uRes; varying vec2 vP; varying vec3 vC; varying vec4 vA; varying float vLit;
    void main(){ float r=length(vP), g=vA.w; float cl=uOpen*smoothstep(.60,.66,gl_FragCoord.y/uRes.y)*smoothstep(.97,.92,gl_FragCoord.y/uRes.y);
      float breath=.92+.08*sin(uTime*(.25+vA.x*.35)+vA.x*60.), c=mix(mix(.85,1.25,vA.y)+vA.z*.35, 2.3, vLit*uSky), a=mix(mix(.20,.62,vA.y)*uDim, 1., vLit*uSky)*breath;
      float l=vLit*uSky, edge=1.-smoothstep(50.,90.,r), shimmer=.93+.07*sin(uTime*2.3+vA.x*40.)*sin(uTime*1.1+vA.x*9.);
      float light=exp(-r*r/(c*c))+exp(-r*r/(c*c*9.))*(.16+.30*l)+(exp(-r/8.)*.34+exp(-r/24.)*.13)*l*edge*shimmer;
      gl_FragColor=vec4((mix(vC,vec3(1.,.97,.92),.35)*light*a)*g*uSky*(1.-cl),1.); }` }));
  m.frustumCulled = false; m.renderOrder = 5; return m;
}
/** When one line reminds somebody, a few seeds drift on the wind from its flower to the new one. */
export function seedPoints(u: Record<string, THREE.IUniform>) {
  const g = new THREE.BufferGeometry(), m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec3 aTo; attribute vec4 aK; uniform float uPx,uTime,uSky; uniform vec2 uRes; varying float vA, vR;
    void main(){ float t=fract(aK.x+uTime*.045), s=aK.y; vec3 p=mix(position,aTo,t); float len=length(aTo-position), mid=sin(t*3.14159);
      p+=mid*vec3(sin(s*40.+uTime*.7)*.5+(s-.5)*1.6, len*(.08+.12*s)+sin(uTime*.9+s*30.)*.22, cos(s*23.+uTime*.5)*.6);
      vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; vA=aK.w*(1.-uSky)*smoothstep(0.,.08,t)*smoothstep(1.,.9,t)*step(t,aK.z)*(.6+.4*s); vR=s*6.283+uTime*.4; gl_PointSize=clamp(.17*projectionMatrix[1][1]*uRes.y*.5/max(-v.z,.5), 5.*uPx, 17.*uPx); }`,
    fragmentShader: /* glsl */ `varying float vA, vR; void main(){ vec2 p=gl_PointCoord*2.-1.; float c=cos(vR*.25-.6), s=sin(vR*.25-.6); p=mat2(c,-s,s,c)*p; float d=length(p-vec2(0.,.45)); float fluff=(1.-smoothstep(.0,.62,length((p-vec2(0.,-.28))*vec2(1.,1.35))))*.34, seed=1.-smoothstep(.08,.22,d); gl_FragColor=vec4(vec3(1.,.95,.84)*(fluff+seed*.8)*vA,1.); }` }));
  g.boundingSphere = new THREE.Sphere(); m.frustumCulled = false; m.renderOrder = 7; return m;
}
/** Fireflies over the grass. They belong to nobody; they only keep the evening company. */
export function fireflies(u: Record<string, THREE.IUniform>, count: number, size: number) {
  const g = new THREE.BufferGeometry(), o = new Float32Array(count * 3), k = new Float32Array(count); for (let i = 0; i < count * 3; i++) o[i] = Math.random(); for (let i = 0; i < count; i++) k[i] = Math.random();
  g.setAttribute('position', new THREE.BufferAttribute(o, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...u, uSize: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: AIR + FIELD + /* glsl */ `attribute float aK; uniform float uSize,uPx,uSky; uniform vec2 uRes; uniform vec3 uAt; varying float vA;
    void main(){ vec2 c=uAt.xz, w=vec2(sin(uTime*.23+aK*50.)+.5*sin(uTime*.61+aK*90.),cos(uTime*.19+aK*70.)+.5*cos(uTime*.53+aK*30.))*.9, f=fract(position.xy-c/uSize), q=c+(f-.5)*uSize+w; float edge=length(f-.5)*2.;
      vec4 v=viewMatrix*vec4(q.x, hill(q)+.35+position.z*1.5+sin(uTime*.4+aK*20.)*.2, q.y, 1.); gl_Position=projectionMatrix*v; float blink=pow(max(0.,sin(uTime*(.5+aK*.5)+aK*44.)),2.5); vA=blink*(1.-smoothstep(.75,1.,edge))*(1.-uSky)*smoothstep(2.,5.,-v.z); gl_PointSize=clamp(.42*projectionMatrix[1][1]*uRes.y*.5/max(-v.z,.5), 7.*uPx, 26.*uPx); }`,
    fragmentShader: /* glsl */ `varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(1.,.86,.50)*(exp(-d*d*42.)+exp(-d*d*7.)*.22*(1.-smoothstep(.75,1.,d)))*vA,1.); }` }));
  g.boundingSphere = new THREE.Sphere(); m.frustumCulled = false; m.renderOrder = 6; return m;
}
export function setInst(g: THREE.BufferGeometry, name: string, data: Float32Array, size: number) {
  const a = g.getAttribute(name) as THREE.InstancedBufferAttribute | undefined;
  if (a && a.array.length >= data.length) { (a.array as Float32Array).set(data); a.needsUpdate = true; } else { const big = new Float32Array(Math.ceil(data.length * 1.5 + size * 8)); big.set(data); const b = new THREE.InstancedBufferAttribute(big, size); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); }
}

/** The small light at the heart of every flower: the same light as its star. */
export function heartPoints(u: Record<string, THREE.IUniform>) {
  const g = new THREE.BufferGeometry(), m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 iA, iB; uniform float uPx,uTime,uSky,uDim; varying float vA, vL; void main(){ float up=smoothstep(0.,.55,iA.w), h=iA.y*up, gust=sin(uTime*.9+position.x*.35+position.z*.22)*.5+sin(uTime*1.7+iA.x*40.)*.22; vec2 l=iB.xy+vec2(gust*.055,gust*.02);
      vec4 v=viewMatrix*vec4(position+vec3(l.x*h,h+.07,l.y*h),1.); float d=-v.z; v.z+=.22; gl_Position=projectionMatrix*v; float far=smoothstep(5.,32.,d); vL=iB.w; vA=mix(.05,.40,far)*uDim*smoothstep(.1,.6,iA.w)*(1.-uSky); vA=max(vA, iB.w*.5*(1.-uSky)); gl_PointSize=uPx*mix(14.,9.,far)*(1.+iB.w*1.2); }`,
    fragmentShader: /* glsl */ `varying float vA, vL; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(1.,.87,.64)*(exp(-d*d*24.)+exp(-d*d*5.)*.15*(1.-smoothstep(.8,1.,d)))*vA,1.); }` }));
  g.boundingSphere = new THREE.Sphere(); m.frustumCulled = false; m.renderOrder = 6; return m;
}
export function setPts(g: THREE.BufferGeometry, name: string, data: Float32Array, size: number) {
  const a = g.getAttribute(name) as THREE.BufferAttribute | undefined;
  if (a && a.array.length >= data.length) { (a.array as Float32Array).set(data); a.needsUpdate = true; } else { const big = new Float32Array(Math.ceil(data.length * 1.5 + size * 8)); big.set(data); g.setAttribute(name, new THREE.BufferAttribute(big, size)); }
}
