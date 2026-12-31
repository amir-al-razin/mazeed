/** The hour decides which dyed paper the garden is painted on. */
export type LightName = 'dawn' | 'day' | 'dusk' | 'night';
export interface Light {
  ground: string; tuft: string; tuftHi: string; vine: string; vineLeaf: string;
  water: string; waterDeep: string; ripple: string; stone: string; stoneInk: string; tile: string;
  leaf: string; leafDark: string; leafHi: string; stem: string; bark: string; barkHi: string;
  line: string; wild: string[];
}
export const LIGHTS: Record<LightName, Light> = {
  dawn: {
    ground: '#ecc4ae', tuft: '#d9a78f', tuftHi: '#f4d8c6', vine: '#b0713a', vineLeaf: '#c58850',
    water: '#79a9b3', waterDeep: '#6496a4', ripple: '#d6e8e4', stone: '#f7eadb', stoneInk: '#7c4a3c', tile: '#b4533c',
    leaf: '#4f7d5b', leafDark: '#355f49', leafHi: '#8fb184', stem: '#466f50', bark: '#6d4636', barkHi: '#9a6a51',
    line: '#3a231d', wild: ['#faf0e4', '#c9707a'],
  },
  day: {
    ground: '#aac392', tuft: '#8dab77', tuftHi: '#c2d5ab', vine: '#94701f', vineLeaf: '#a9842b',
    water: '#3d8b98', waterDeep: '#2f7886', ripple: '#c0e0da', stone: '#f6ecd6', stoneInk: '#4c3a22', tile: '#b9472c',
    leaf: '#2f6a4a', leafDark: '#1f4f39', leafHi: '#74a668', stem: '#2b5c40', bark: '#5b3a2b', barkHi: '#8a5d43',
    line: '#241a14', wild: ['#f8f2e2', '#e79a9f', '#f8f2e2'],
  },
  dusk: {
    ground: '#bd6540', tuft: '#a65231', tuftHi: '#d08059', vine: '#efbd66', vineLeaf: '#e3a94c',
    water: '#2c5870', waterDeep: '#22485f', ripple: '#e5a981', stone: '#f0d3b0', stoneInk: '#4a2020', tile: '#7c2434',
    leaf: '#24513f', leafDark: '#173a30', leafHi: '#7d9b5b', stem: '#1f4536', bark: '#3b2024', barkHi: '#6b3b35',
    line: '#29110f', wild: ['#f3cfa4', '#7c2434'],
  },
  night: {
    ground: '#243a60', tuft: '#304a75', tuftHi: '#1b2d4e', vine: '#c9a14e', vineLeaf: '#b18a3c',
    water: '#122746', waterDeep: '#0d1e38', ripple: '#86a8cb', stone: '#a9b4c4', stoneInk: '#15203a', tile: '#31507e',
    leaf: '#4d8b77', leafDark: '#2f6a5f', leafHi: '#8dbd9c', stem: '#4a8371', bark: '#7d6660', barkHi: '#a58c80',
    line: '#0e1730', wild: ['#8ea3c4', '#6f86ad'],
  },
};
export function lightForHour(h: number): LightName {
  if (h >= 4 && h < 8) return 'dawn';
  if (h >= 8 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'dusk';
  return 'night';
}
