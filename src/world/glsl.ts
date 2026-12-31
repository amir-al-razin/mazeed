/** Light shared by everything outdoors: the hour just after sunset, last warmth on the horizon. */
export const AIR = /* glsl */ `
uniform float uTime; uniform vec3 uEye;
const vec3 SUN = normalize(vec3(-0.32, 0.07, -1.0));
float hash1(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash1(i),hash1(i+vec2(1,0)),f.x),mix(hash1(i+vec2(0,1)),hash1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
vec3 air(vec3 d){
  float e = max(d.y, 0.), s = pow(max(dot(normalize(d.xz+vec2(1e-5)), normalize(SUN.xz)), 0.), 2.);
  vec3 c = mix(vec3(.225,.330,.385), vec3(.062,.150,.215), smoothstep(0., .30, e));
  c = mix(c, vec3(.014,.038,.076), smoothstep(.14, .78, e));
  c += vec3(.62,.27,.12) * exp(-e*13.) * (.16 + .84*s);
  c += vec3(.20,.12,.08) * exp(-e*5.) * s;
  return c;
}
vec3 haze(vec3 col, vec3 w, float k){ vec3 v = w - uEye; float l = length(v), f = 1. - exp(-pow(l*k, 1.6)), s = max(dot(v/l, SUN), 0.); return mix(col, vec3(.105,.190,.222) + vec3(.050,.022,.010)*s*s, f); }
`;
export const FIELD = /* glsl */ `
float streamX(float z){ return 1.6 + sin(z*.135+.6)*4.2 + sin(z*.31)*1.1; }
float hill(vec2 p){ float d = abs(p.x-streamX(p.y)); return (vnoise(p*.11)*1.3 + vnoise(p*.31)*.32)*smoothstep(1.2,6.,d) - .32*(1.-smoothstep(.9,2.3,d)); }
`;
