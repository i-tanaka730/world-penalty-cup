import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import type { Kit } from '../data/roster';

/** Atlas (metres on a 1.82 m body, 2.6 x 1.95 m): row 0 shirt front|back, row 1 shorts, row 2 socks. Matches tools/assets/build_characters.py */
const W = 2.6;
export interface KitText { number: number; name: string; long: boolean }
export function paintKit(k: Kit, t: KitText, size: number): CanvasTexture {
  const c = document.createElement('canvas'); c.width = size; c.height = size * 0.75; const g = c.getContext('2d')!, S = size / W; g.scale(S, S);
  const rect = (x: number, y: number, w: number, h: number, f: string | CanvasGradient) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
  for (const back of [0, 1]) {
    g.save(); g.beginPath(); g.rect(back * 1.3, 0, 1.3, 0.75); g.clip(); g.translate(back * 1.3 + 0.65, 1.55); // origin: body centre at ground, y up = -y
    const Y = (y: number) => -y; rect(-0.65, Y(1.55), 1.3, 0.75, k.base);
    const alt = k.alt;
    switch (k.pattern) {
      case 'stripes': for (let i = -7; i <= 7; i += 2) rect(i * 0.058 - 0.029, Y(1.6), 0.058, 0.9, alt); break;
      case 'hoops': for (let i = 0; i < 8; i += 2) rect(-0.7, Y(1.5 - i * 0.075), 1.4, 0.075, alt); break;
      case 'pin': for (let i = -28; i <= 28; i++) rect(i * 0.021 - 0.0018, Y(1.6), 0.0036, 0.9, alt); break;
      case 'halves': rect(0, Y(1.6), 0.7, 0.9, alt); break;
      case 'gradient': { const q = g.createLinearGradient(0, Y(1.45), 0, Y(0.9)); q.addColorStop(0, k.base); q.addColorStop(1, alt); rect(-0.65, Y(1.55), 1.3, 0.75, q); break; }
      case 'sash': g.save(); g.translate(0, Y(1.2)); g.rotate(back ? 0.75 : -0.75); rect(-0.8, -0.055, 1.6, 0.11, alt); g.restore(); break;
      case 'chevron': g.strokeStyle = alt; g.lineWidth = 0.05; for (const o of [0, 0.09]) { g.beginPath(); g.moveTo(-0.4, Y(1.42 - o)); g.lineTo(0, Y(1.2 - o)); g.lineTo(0.4, Y(1.42 - o)); g.stroke(); } break;
      case 'check': for (let i = -9; i < 9; i++) for (let j = 0; j < 10; j++) if ((i + j) & 1) { g.globalAlpha = 0.25 + 0.65 * (j / 10); rect(i * 0.07, Y(1.5 - j * 0.07), 0.07, 0.07, alt); } g.globalAlpha = 1; break;
      default: break;
    }
    // shoulder/arm trim, side panel, hem
    g.strokeStyle = k.trim; g.lineWidth = 0.012;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.10, Y(1.53)); g.lineTo(s * 0.62, Y(t.long ? 1.13 : 1.02)); g.stroke(); }
    if (!back) {
      g.fillStyle = k.trim; g.beginPath(); g.moveTo(-0.085, Y(1.56)); g.quadraticCurveTo(0, Y(1.36), 0.085, Y(1.56)); g.lineTo(0.068, Y(1.56)); g.quadraticCurveTo(0, Y(1.385), -0.068, Y(1.56)); g.fill();
      // crest
      g.save(); g.translate(0.095, Y(1.325)); g.fillStyle = '#e9c768'; g.beginPath(); g.moveTo(-0.028, -0.032); g.lineTo(0.028, -0.032); g.quadraticCurveTo(0.03, 0.02, 0, 0.038); g.quadraticCurveTo(-0.03, 0.02, -0.028, -0.032); g.fill(); g.fillStyle = k.trim; g.beginPath(); g.arc(0, -0.002, 0.014, 0, 7); g.fill(); g.restore();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = k.number; g.strokeStyle = k.base; g.lineJoin = 'round';
    if (back) { g.save(); g.scale(0.01, 0.01); g.font = '700 5.4px "Barlow Condensed", sans-serif'; g.fillText(t.name, 0, Y(141)); g.font = '700 27px "Barlow Condensed", sans-serif'; g.lineWidth = 1.2; g.strokeText(String(t.number), 0, Y(123.5)); g.fillText(String(t.number), 0, Y(123.5)); g.restore(); }
    else { g.save(); g.scale(0.01, 0.01); g.font = '700 10px "Barlow Condensed", sans-serif'; g.lineWidth = 0.6; g.strokeText(String(t.number), 0, Y(121)); g.fillText(String(t.number), 0, Y(121)); g.restore(); }
    g.restore();
    // shorts
    g.save(); g.beginPath(); g.rect(back * 1.3, 0.75, 1.3, 0.65); g.clip(); g.translate(back * 1.3 + 0.65, 1.8); rect(-0.65, -1.05, 1.3, 0.65, k.shorts);
    for (const s of [-1, 1]) { g.save(); g.translate(s * 0.19, -0.8); g.rotate(s * -0.12); rect(-0.012, -0.3, 0.024, 0.75, k.trim); g.restore(); }
    if (!back) { g.fillStyle = k.shorts === k.number ? k.trim : k.number; g.save(); g.scale(0.01, 0.01); g.font = '700 7.5px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText(String(t.number), 13, -66); g.restore(); }
    g.restore();
    // socks
    rect(back * 1.3, 1.4, 1.3, 0.55, k.socks); rect(back * 1.3, 1.95 - 0.44, 1.3, 0.018, k.trim); rect(back * 1.3, 1.95 - 0.405, 1.3, 0.018, k.trim);
  }
  // fabric weave
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.05; g.fillStyle = '#000'; for (let y = 0; y < c.height; y += 3) g.fillRect(0, y, c.width, 1);
  const x = new CanvasTexture(c); x.flipY = false; x.colorSpace = SRGBColorSpace; x.anisotropy = 8; return x;
}

/** Tileable cloth normal map: long folds + knit weave. */
export function clothNormal(size = 256): DataTexture {
  const h = new Float32Array(size * size), T = Math.PI * 2; let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const waves = Array.from({ length: 26 }, () => ({ x: Math.round((r() - 0.5) * 5), y: Math.round((r() - 0.5) * 3), p: r() * T, a: 0.3 + r() }));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0; for (const w of waves) v += w.a * Math.sin(T * (w.x * x + w.y * y) / size + w.p + Math.sin(T * (y * 2 + x) / size));
    h[y * size + x] = Math.tanh(v * 0.35) * 0.9 + 0.07 * ((x >> 1) + (y >> 1) & 1);
  }
  return normalFrom(h, size, 1.1);
}
export function normalFrom(h: Float32Array, size: number, k: number): DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (i: number, j: number) => h[((y + j + size) % size) * size + ((x + i + size) % size)], dx = (at(-1, 0) - at(1, 0)) * k, dy = (at(0, -1) - at(0, 1)) * k, n = Math.hypot(dx, dy, 1), o = (y * size + x) * 4;
    d[o] = (dx / n * 0.5 + 0.5) * 255; d[o + 1] = (dy / n * 0.5 + 0.5) * 255; d[o + 2] = (1 / n * 0.5 + 0.5) * 255; d[o + 3] = 255;
  }
  const t = new DataTexture(d, size, size, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
