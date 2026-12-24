import type { Look } from './post';
/** Everything that gives a stadium its own atmosphere: architecture, sky, weather, light, surroundings. */
export interface Theme {
  id: string;
  sky: { top: string; mid: string; horizon: string; sun?: [x: number, y: number, z: number, color: string, size: number]; stars: number; clouds: number; cloudColor: string };
  key: { color: string; intensity: number; dir: [number, number, number] }; fill: { color: string; intensity: number; dir: [number, number, number] }; hemi: [sky: string, ground: string, intensity: number];
  exposure: number; bloom: number; fog: [color: string, near: number, far: number]; wet: number; grass: [string, string]; mow: 'stripes' | 'checker' | 'rings' | 'diagonal';
  corner: number; gaps: boolean; tiers: { rows: number; rake: number; gap: number; lift: number }[]; seat: string; concrete: string;
  roof: { kind: 'truss' | 'ring' | 'none' | 'lattice' | 'wood' | 'crown'; depth: number; rise: number; color: string; strip: string; stripPower: number };
  floods: 'roof' | 'masts' | 'none'; backdrop: 'city' | 'mountains' | 'dunes' | 'bay' | 'terrace'; weather: 'none' | 'rain' | 'petals' | 'snow' | 'dust' | 'embers';
  led: [string, string]; day: boolean; look: Look;
}
export const THEMES: Record<string, Theme> = {
  sakura: {
    id: 'sakura', sky: { top: '#050817', mid: '#111a44', horizon: '#51356f', stars: 0.5, clouds: 0.35, cloudColor: '#3a3566' },
    key: { color: '#eef3ff', intensity: 3.2, dir: [-0.6, 0.85, 0.5] }, fill: { color: '#ffd3e6', intensity: 1.6, dir: [0.75, 0.7, -0.45] }, hemi: ['#8fa4e8', '#31502c', 1.0], exposure: 1.15, bloom: 0.2, fog: ['#141432', 110, 800], wet: 0.12, grass: ['#46722a', '#2f5a1f'], mow: 'stripes',
    corner: 24, gaps: false, tiers: [{ rows: 20, rake: 0.42, gap: 0, lift: 1.1 }, { rows: 22, rake: 0.62, gap: 1.5, lift: 3.6 }], seat: '#2a3a8c', concrete: '#6a6f86', roof: { kind: 'ring', depth: 30, rise: 5, color: '#dfe6ff', strip: '#ffb3d8', stripPower: 3 },
    floods: 'roof', backdrop: 'city', weather: 'petals', led: ['#d8377f', '#1d2a86'], day: false, look: { tint: [1.0, 0.985, 1.03], shadow: [0.0, 0.0, 0.012], sat: 1.12, contrast: 0.80 },
  },
  crown: {
    id: 'crown', sky: { top: '#04070c', mid: '#0d1620', horizon: '#26313a', stars: 0, clouds: 0.9, cloudColor: '#27323c' },
    key: { color: '#fff2da', intensity: 2.8, dir: [0.65, 0.85, 0.55] }, fill: { color: '#cfe3ff', intensity: 1.3, dir: [-0.7, 0.8, -0.2] }, hemi: ['#8ca3b8', '#24421f', 0.85], exposure: 1.25, bloom: 0.28, fog: ['#141d26', 45, 330], wet: 0.75, grass: ['#40682a', '#2b5120'], mow: 'checker',
    corner: 0.5, gaps: true, tiers: [{ rows: 34, rake: 0.60, gap: 0, lift: 0.9 }], seat: '#8a1525', concrete: '#53504e', roof: { kind: 'truss', depth: 24, rise: 1.5, color: '#3a4048', strip: '#ffe2ae', stripPower: 2.2 },
    floods: 'roof', backdrop: 'terrace', weather: 'rain', led: ['#c8102e', '#101a35'], day: false, look: { tint: [0.98, 1.0, 1.02], shadow: [0.0, 0.004, 0.01], sat: 1.02, contrast: 0.80 },
  },
  sol: {
    id: 'sol', sky: { top: '#264a8a', mid: '#e07a4a', horizon: '#ffc46b', sun: [-0.62, 0.16, -1, '#ffd08a', 0.045], stars: 0, clouds: 0.62, cloudColor: '#e88f6c' },
    key: { color: '#ffcb94', intensity: 4.6, dir: [-0.85, 0.62, -0.28] }, fill: { color: '#b4c8f5', intensity: 2.0, dir: [0.5, 1, 0.8] }, hemi: ['#f0d2c0', '#3a5a22', 2.0], exposure: 1.3, bloom: 0.24, fog: ['#c98f70', 170, 1300], wet: 0, grass: ['#4b7a2c', '#386022'], mow: 'rings',
    corner: 38, gaps: false, tiers: [{ rows: 46, rake: 0.44, gap: 0, lift: 1.2 }], seat: '#e2b81f', concrete: '#b99a80', roof: { kind: 'none', depth: 0, rise: 0, color: '#fff', strip: '#ffe9b0', stripPower: 1 },
    floods: 'masts', backdrop: 'bay', weather: 'embers', led: ['#ffd21f', '#0b7a3b'], day: true, look: { tint: [1.0, 1.0, 0.99], shadow: [0.004, 0.0, 0.012], sat: 1.0, contrast: 0.75 },
  },
  alpen: {
    id: 'alpen', sky: { top: '#0f3f8c', mid: '#3a7cc4', horizon: '#a9c8e4', sun: [0.55, 0.75, 0.4, '#fffbe8', 0.02], stars: 0, clouds: 0.26, cloudColor: '#dfe6ee' },
    key: { color: '#fff6e2', intensity: 3.3, dir: [0.62, 0.95, 0.42] }, fill: { color: '#a9cfff', intensity: 0.8, dir: [-0.6, 0.6, -0.4] }, hemi: ['#cfe6ff', '#567a3a', 1.7], exposure: 1.12, bloom: 0.16, fog: ['#cfe3f5', 200, 1600], wet: 0, grass: ['#557f30', '#406a25'], mow: 'diagonal',
    corner: 12, gaps: false, tiers: [{ rows: 24, rake: 0.48, gap: 0, lift: 1.0 }], seat: '#b8372c', concrete: '#c9c4ba', roof: { kind: 'wood', depth: 19, rise: 4, color: '#8a5a33', strip: '#ffffff', stripPower: 0.4 },
    floods: 'none', backdrop: 'mountains', weather: 'snow', led: ['#d8232a', '#ffffff'], day: true, look: { tint: [1.01, 1.0, 0.99], shadow: [0.0, 0.004, 0.012], sat: 1.12, contrast: 0.80 },
  },
  jewel: {
    id: 'jewel', sky: { top: '#0a0a1f', mid: '#2a1a3c', horizon: '#a85f3a', stars: 1, clouds: 0.1, cloudColor: '#5a3a4a' },
    key: { color: '#fff0d2', intensity: 3.2, dir: [0.6, 0.85, 0.35] }, fill: { color: '#ffbf73', intensity: 1.4, dir: [-0.6, 0.7, 0.5] }, hemi: ['#d8a878', '#3f5a28', 1.0], exposure: 1.12, bloom: 0.28, fog: ['#3a2430', 110, 700], wet: 0, grass: ['#4d752b', '#375e20'], mow: 'checker',
    corner: 40, gaps: false, tiers: [{ rows: 18, rake: 0.42, gap: 0, lift: 1.1 }, { rows: 24, rake: 0.60, gap: 1.2, lift: 3.4 }], seat: '#7a1c3c', concrete: '#c4a987', roof: { kind: 'lattice', depth: 34, rise: 9, color: '#e8b860', strip: '#ffcf7a', stripPower: 4 },
    floods: 'roof', backdrop: 'dunes', weather: 'dust', led: ['#8a1538', '#e8c37a'], day: false, look: { tint: [1.03, 1.0, 0.95], shadow: [0.008, 0.002, 0.0], sat: 1.06, contrast: 0.80 },
  },
  corona: {
    id: 'corona', sky: { top: '#03040f', mid: '#0c1238', horizon: '#3b2a5e', stars: 0.8, clouds: 0.2, cloudColor: '#2b2a55' },
    key: { color: '#ffffff', intensity: 3.4, dir: [-0.55, 0.85, 0.55] }, fill: { color: '#ffd98a', intensity: 1.6, dir: [0.6, 0.8, -0.4] }, hemi: ['#a9b4f0', '#365a2c', 1.0], exposure: 1.15, bloom: 0.28, fog: ['#141338', 120, 700], wet: 0.18, grass: ['#43722c', '#2d5921'], mow: 'rings',
    corner: 32, gaps: false, tiers: [{ rows: 18, rake: 0.40, gap: 0, lift: 1.1 }, { rows: 18, rake: 0.60, gap: 1.0, lift: 3.4 }, { rows: 18, rake: 0.78, gap: 1.0, lift: 3.4 }], seat: '#1b2350', concrete: '#5a5e78', roof: { kind: 'crown', depth: 36, rise: 12, color: '#e2c5a4', strip: '#ffe6b0', stripPower: 3 },
    floods: 'roof', backdrop: 'city', weather: 'embers', led: ['#e9c46a', '#1a1f5c'], day: false, look: { tint: [1.0, 1.0, 1.0], shadow: [0.0, 0.0, 0.012], sat: 1.1, contrast: 0.85 },
  },
};
