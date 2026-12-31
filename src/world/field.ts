/** The same ground shape as FIELD in glsl.ts, for placing things on the CPU. */
const fract = (x: number) => x - Math.floor(x), f32 = Math.fround;
const hash1 = (x: number, y: number) => { let a = fract(f32(x * 123.34)), b = fract(f32(y * 456.21)); const d = a * (a + 45.32) + b * (b + 45.32); a += d; b += d; return fract(a * b); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const vnoise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(hash1(i, j), hash1(i + 1, j), u), mix(hash1(i, j + 1), hash1(i + 1, j + 1), u), v); };
export const streamX = (z: number) => 1.6 + Math.sin(z * 0.135 + 0.6) * 4.2 + Math.sin(z * 0.31) * 1.1;
export const hill = (x: number, z: number) => { const d = Math.abs(x - streamX(z)); return (vnoise(x * 0.11, z * 0.11) * 1.3 + vnoise(x * 0.31, z * 0.31) * 0.32) * ss(1.2, 6, d) - 0.32 * (1 - ss(0.9, 2.3, d)); };
