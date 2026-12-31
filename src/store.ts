export interface Entry {
  id: string; text: string; lang: string; en?: string; date: number;
  shared: boolean; fromOther: boolean;
  species: string; hue: number; seed: number;
}
const KEY = 'mazeed.garden.v1';
const demo = new URLSearchParams(location.search).get('garden');
let mem: Entry[] | null = null;

export const isDemo = import.meta.env.DEV && demo !== null;
export function load(): Entry[] {
  if (mem) return mem;
  if (isDemo) return (mem = []);
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    mem = Array.isArray(raw) ? raw.filter((e) => e && typeof e.text === 'string' && e.species) : [];
  } catch { mem = []; }
  return mem!;
}
let heard: (() => void) | null = null;
export const onSave = (f: () => void) => { heard = f; };
/** Returns false when the browser refuses to store (private mode, full disk). quiet: it came from another device, so do not send it back. */
export function save(list: Entry[], quiet = false): boolean {
  mem = list; if (!quiet) heard?.();
  if (isDemo) return true;
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; }
}
export const flag = {
  get: (k: string) => { try { return localStorage.getItem('mazeed.' + k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem('mazeed.' + k, v); } catch { /* not essential */ } },
};
