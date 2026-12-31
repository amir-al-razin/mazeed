import type { Species } from './plants';

export interface Entry {
  id: string; text: string; lang: string; en?: string; date: number;
  shared: boolean; fromOther: boolean;
  species: Species; hue: number; seed: number;
}
const KEY = 'mazeed.garden.v1';
const demo = new URLSearchParams(location.search).get('garden');
let mem: Entry[] | null = null;

export const isDemo = demo !== null;
export function load(): Entry[] {
  if (mem) return mem;
  if (isDemo) return (mem = []);
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    mem = Array.isArray(raw) ? raw.filter((e) => e && typeof e.text === 'string' && e.species) : [];
  } catch { mem = []; }
  return mem!;
}
/** Returns false when the browser refuses to store (private mode, full disk). */
export function save(list: Entry[]): boolean {
  mem = list;
  if (isDemo) return true;
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; }
}
export const flag = {
  get: (k: string) => { try { return localStorage.getItem('mazeed.' + k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem('mazeed.' + k, v); } catch { /* not essential */ } },
};
