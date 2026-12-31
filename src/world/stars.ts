import * as THREE from 'three';

/** Each gratitude is a point of light that opens, as you come near, into its own geometric rosette. */
export function starMesh(u: Record<string, THREE.IUniform>) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec3 iDir, iCol; attribute vec4 iA; attribute float iLit; uniform float uTime,uZoom,uPx,uSky; uniform vec2 uRes; varying vec2 vP; varying vec3 vC; varying vec4 vA; varying float vPx, vLit;
    void main(){ vec4 q=projectionMatrix*mat4(mat3(viewMatrix))*vec4(iDir,1.); float g=iA.w, s=mix(23.,86.,uZoom)*(.72+.5*iA.z)*(1.+iLit*mix(.95,.22,uZoom))*uPx*smoothstep(0.,.5,g);
      vP=position.xy; vC=iCol; vA=iA; vPx=s; vLit=iLit; gl_Position=q; gl_Position.xy+=position.xy*s/uRes*2.*q.w*step(0.,q.w); gl_Position.z=0.; }`,
    fragmentShader: /* glsl */ `uniform float uTime,uZoom,uPx,uSky,uOpen,uFoot; uniform vec2 uRes; varying vec2 vP; varying vec3 vC; varying vec4 vA; varying float vPx, vLit;
    void main(){ float cl=uOpen*smoothstep(.60,.66,gl_FragCoord.y/uRes.y)*smoothstep(.97,.92,gl_FragCoord.y/uRes.y); cl=max(cl,.88*uSky*smoothstep(uFoot+.05,uFoot-.03,gl_FragCoord.y/uRes.y)); float r=length(vP); if(r>1.) discard; float n=floor(vA.y+.5), g=smoothstep(.45,1.,vA.w), near=max(smoothstep(.12,.75,uZoom), vLit*.9)*g, tw=.90+.10*sin(uTime*(.5+vA.x)+vA.x*60.);
      float px=1./vPx, core=exp(-r*r*mix(95.,230.,near))*1.5, halo=exp(-r*mix(7.,9.,near))*.34*(1.-smoothstep(.7,1.,r));
      float a=vA.x*6.283+uTime*.018*(vA.x>.5?1.:-1.), lines=0., R=.78*mix(.35,1.,g), k=n>11.?5.:3.; vec2 p=mat2(cos(a),-sin(a),sin(a),cos(a))*vP;
      if(near>.01){ float w=.62*uPx*px; for(int pass=0;pass<2;pass++){ float kk=k-float(pass), Rr=pass==0?R:R*.62, ap=Rr*cos(3.14159*kk/n), hf=Rr*sin(3.14159*kk/n); for(int i=0;i<16;i++){ if(float(i)>=n) break; float t=6.28318*float(i)/n+(pass==0?0.:3.14159/n); vec2 d=vec2(cos(t),sin(t)); float e=abs(dot(p,d)-ap), al=abs(dot(p,vec2(-d.y,d.x))); lines=max(lines,(1.-smoothstep(w*.35,w*1.5,e))*(1.-smoothstep(hf,hf+px*2.,al))*(pass==0?1.:.6)); } } float c=abs(r-R*1.06); lines=max(lines,(1.-smoothstep(w*.3,w*1.3,c))*.35); }
      vec3 col=mix(vC,vec3(1.,.98,.94),core*.7)*(core+halo)*tw + mix(vC,vec3(1.),.15)*lines*near*(.50+.5*vLit); gl_FragColor=vec4(col*uSky*(1.-cl),1.); }` }));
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
    void main(){ float t=position.x; vec4 a=proj(at(t)), b=proj(at(min(1.,t+.03))), c=proj(at(max(0.,t-.03))); vec2 d=normalize((b.xy/b.w-c.xy/c.w)*uRes+1e-5), n=vec2(-d.y,d.x); gl_Position=a; gl_Position.xy+=n*position.y*uPx*1.6/uRes*2.*a.w; if(uMode>.5) gl_Position.z=0.; vT=t; vY=position.y; vG=iG.x; vL=iG.y; vC=iCol; }`,
    fragmentShader: /* glsl */ `uniform float uMode,uTime,uSky,uOpen,uFoot; uniform vec2 uRes; varying float vT, vY, vG, vL; varying vec3 vC; void main(){ float cl=uOpen*smoothstep(.60,.66,gl_FragCoord.y/uRes.y)*smoothstep(.97,.92,gl_FragCoord.y/uRes.y); cl=max(cl,.88*uSky*smoothstep(uFoot+.05,uFoot-.03,gl_FragCoord.y/uRes.y)); if(vT>vG) discard; float e=smoothstep(0.,.10,vT)*smoothstep(1.,.90,vT), line=1.-smoothstep(.12,.75,abs(vY)); float head=vG<1.?exp(-pow((vG-vT)*16.,2.))*1.6:0.; float a=line*(e*mix(.20,.85,vL)+head); gl_FragColor=vec4(mix(vC,vec3(1.,.95,.85),.5)*a*(uMode>.5?uSky:1.-uSky)*(1.-cl),1.); }` }));
  m.frustumCulled = false; m.renderOrder = 4; return m;
}
export function setInst(g: THREE.BufferGeometry, name: string, data: Float32Array, size: number) {
  const a = g.getAttribute(name) as THREE.InstancedBufferAttribute | undefined;
  if (a && a.array.length >= data.length) { (a.array as Float32Array).set(data); a.needsUpdate = true; } else { const big = new Float32Array(Math.ceil(data.length * 1.5 + size * 8)); big.set(data); const b = new THREE.InstancedBufferAttribute(big, size); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); }
}

/** The small light at the heart of every flower: the same light as its star. */
export function heartPoints(u: Record<string, THREE.IUniform>) {
  const g = new THREE.BufferGeometry(), m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 iA, iB; uniform float uPx,uTime,uSky; varying float vA, vL; void main(){ float up=smoothstep(0.,.55,iA.w), h=iA.y*up, gust=sin(uTime*.9+position.x*.35+position.z*.22)*.5+sin(uTime*1.7+iA.x*40.)*.22; vec2 l=iB.xy+vec2(gust*.055,gust*.02);
      vec4 v=viewMatrix*vec4(position+vec3(l.x*h,h+.07,l.y*h),1.); float d=-v.z; v.z+=.22; gl_Position=projectionMatrix*v; float far=smoothstep(5.,32.,d); vL=iB.w; vA=mix(.16,.85,far)*smoothstep(.1,.6,iA.w)*(1.-uSky); vA=max(vA, iB.w*.55*(1.-uSky)); gl_PointSize=uPx*mix(16.,12.,far)*(1.+iB.w*1.1); }`,
    fragmentShader: /* glsl */ `varying float vA, vL; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(1.,.87,.64)*(exp(-d*d*24.)+exp(-d*d*5.)*.15*(1.-smoothstep(.8,1.,d)))*vA,1.); }` }));
  g.boundingSphere = new THREE.Sphere(); m.frustumCulled = false; m.renderOrder = 6; return m;
}
export function setPts(g: THREE.BufferGeometry, name: string, data: Float32Array, size: number) {
  const a = g.getAttribute(name) as THREE.BufferAttribute | undefined;
  if (a && a.array.length >= data.length) { (a.array as Float32Array).set(data); a.needsUpdate = true; } else { const big = new Float32Array(Math.ceil(data.length * 1.5 + size * 8)); big.set(data); g.setAttribute(name, new THREE.BufferAttribute(big, size)); }
}
