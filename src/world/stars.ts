import * as THREE from 'three';

/** Each gratitude is one small light. Only the one being read opens, very quietly, into an eight-fold star. */
export function starMesh(u: Record<string, THREE.IUniform>) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  // iA: a private number, how present it is (0 to 1), size, growth
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec3 iDir, iCol; attribute vec4 iA; attribute float iLit; uniform float uPx; uniform vec2 uRes; varying vec2 vP; varying vec3 vC; varying vec4 vA; varying float vLit;
    void main(){ vec4 q=projectionMatrix*mat4(mat3(viewMatrix))*vec4(iDir,1.); float s=mix(mix(6.,13.,iA.y), 44., smoothstep(0.,.02,iLit)); vP=position.xy*s; vC=iCol; vA=iA; vLit=iLit; gl_Position=q; gl_Position.xy+=position.xy*s*uPx/uRes*2.*q.w*step(0.,q.w); gl_Position.z=0.; }`,
    fragmentShader: /* glsl */ `uniform float uTime,uPx,uSky,uOpen,uDim; uniform vec2 uRes; varying vec2 vP; varying vec3 vC; varying vec4 vA; varying float vLit;
    void main(){ float r=length(vP), g=vA.w; float cl=uOpen*smoothstep(.60,.66,gl_FragCoord.y/uRes.y)*smoothstep(.97,.92,gl_FragCoord.y/uRes.y);
      float breath=.92+.08*sin(uTime*(.25+vA.x*.35)+vA.x*60.), c=mix(mix(.85,1.25,vA.y)+vA.z*.35, 2.3, vLit*uSky), a=mix(mix(.20,.62,vA.y)*uDim, 1., vLit*uSky)*breath;
      float light=exp(-r*r/(c*c))+exp(-r*r/(c*c*9.))*.16+vLit*uSky*exp(-r/9.)*.10;
      float line=0.; if(vLit>.01){ float t=uTime*.012+vA.x*6.283, R=34.*mix(.86,1.,vLit); vec2 p=mat2(cos(t),-sin(t),sin(t),cos(t))*vP; float ap=R*cos(1.17810), hf=R*sin(1.17810); for(int i=0;i<8;i++){ float k=.785398*float(i); vec2 d=vec2(cos(k),sin(k)); float e=abs(dot(p,d)-ap), al=abs(dot(p,vec2(-d.y,d.x))); line=max(line,(1.-smoothstep(.25,.95,e))*(1.-smoothstep(hf-.5,hf+.5,al))*smoothstep(4.,R,al+6.)); } line*=.34*vLit*vLit*smoothstep(.75,1.,uSky); }
      gl_FragColor=vec4((mix(vC,vec3(1.,.97,.92),.35)*light*a+vC*line)*g*uSky*(1.-cl),1.); }` }));
  m.frustumCulled = false; m.renderOrder = 5; return m;
}
/** Fine threads from the one that reminded to the one that was reminded. */
export function threadMesh(u: Record<string, THREE.IUniform>, segs = 20) {
  const g = new THREE.InstancedBufferGeometry(), p: number[] = [], ix: number[] = []; for (let i = 0; i <= segs; i++) { p.push(i / segs, -1, 0, i / segs, 1, 0); if (i < segs) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...u, uMode: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `attribute vec3 iFrom, iTo, iCol; attribute vec2 iG; uniform float uMode,uPx,uTime; uniform vec2 uRes; varying float vT, vY, vG, vL; varying vec3 vC;
    vec3 at(float t){ vec3 p=mix(iFrom,iTo,t); if(uMode>.5) return normalize(p); p.y+=sin(t*3.14159)*length(iTo-iFrom)*.20; return p; }
    vec4 proj(vec3 p){ return uMode>.5 ? projectionMatrix*mat4(mat3(viewMatrix))*vec4(p,1.) : projectionMatrix*viewMatrix*vec4(p,1.); }
    void main(){ float t=position.x; vec4 a=proj(at(t)), b=proj(at(min(1.,t+.03))), c=proj(at(max(0.,t-.03))); vec2 d=normalize((b.xy/b.w-c.xy/c.w)*uRes+1e-5), n=vec2(-d.y,d.x); gl_Position=a; gl_Position.xy+=n*position.y*uPx*1.3/uRes*2.*a.w; if(uMode>.5) gl_Position.z=0.; vT=t; vY=position.y; vG=iG.x; vL=iG.y; vC=iCol; }`,
    fragmentShader: /* glsl */ `uniform float uMode,uTime,uSky,uOpen; uniform vec2 uRes; varying float vT, vY, vG, vL; varying vec3 vC; void main(){ float cl=uOpen*smoothstep(.60,.66,gl_FragCoord.y/uRes.y)*smoothstep(.97,.92,gl_FragCoord.y/uRes.y);  if(vT>vG) discard; float e=smoothstep(0.,.10,vT)*smoothstep(1.,.90,vT), line=1.-smoothstep(.12,.75,abs(vY)); float head=vG<1.?exp(-pow((vG-vT)*16.,2.))*.7:0.; float a=line*(e*.30+head)*vL; gl_FragColor=vec4(mix(vC,vec3(1.,.95,.85),.5)*a*(uMode>.5?smoothstep(.75,1.,uSky):1.-uSky)*(1.-cl),1.); }` }));
  m.frustumCulled = false; m.renderOrder = 4; return m;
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
