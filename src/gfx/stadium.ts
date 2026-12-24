import { PX } from './px';
import { AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NormalBlending, Object3D, PlaneGeometry, Points, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, type Texture, TextureLoader, Vector2, Vector3 } from 'three';
import { makeRng } from '../core/math';
import type { Theme } from './themes';

export interface StadiumOptions { crowd: number; weather: number; detail: number }
interface Pt { x: number; z: number; nx: number; nz: number; seg: number }
const CZ = 52.5, HX = 42, HZ = 60; // inner edge of the stands (goal line z=0 -> stand starts at z=-7.5)

/** rounded-rect outline; offsetting along the normal keeps every row parallel */
function outline(corner: number, gaps: boolean): Pt[][] {
  const r = Math.max(corner, 0.01), side: Pt[][] = [], ax = HX - r, az = HZ - r, step = 3.2;
  const arc = (cx: number, cz: number, a0: number): Pt[] => { const n = Math.max(3, Math.round(r / 2.2)); return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (Math.PI / 2) * (i / n), nx = Math.cos(a), nz = Math.sin(a); return { x: cx + nx * r, z: cz + nz * r, nx, nz, seg: 1 }; }); };
  const line = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number): Pt[] => { const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / step)); return Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + (x1 - x0) * i / n, z: z0 + (z1 - z0) * i / n, nx, nz, seg: 0 })); };
  side.push(line(HX, CZ - az, HX, CZ + az, 1, 0), line(ax, CZ + HZ, -ax, CZ + HZ, 0, 1), line(-HX, CZ + az, -HX, CZ - az, -1, 0), line(-ax, CZ - HZ, ax, CZ - HZ, 0, -1));
  if (gaps) return side;
  const c = [arc(ax, CZ + az, 0), arc(-ax, CZ + az, Math.PI / 2), arc(-ax, CZ - az, Math.PI), arc(ax, CZ - az, Math.PI * 1.5)];
  const ring: Pt[] = []; side.forEach((s, i) => { ring.push(...s.slice(0, -1), ...c[i].slice(0, -1)); }); ring.push({ ...ring[0] }); return [ring];
}
class Builder {
  pos: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[], color: Color, uv = [0, 0, 1, 0, 1, 1, 0, 1]) { const o = this.pos.length / 3; this.pos.push(...a, ...b, ...c, ...d); this.uv.push(...uv); for (let i = 0; i < 4; i++) this.col.push(color.r, color.g, color.b); this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  build() { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3)); g.setIndex(this.idx); g.computeVertexNormals(); return g; }
}
const at = (p: Pt, d: number, y: number) => [p.x + p.nx * d, y, p.z + p.nz * d];

export class Stadium {
  readonly group = new Group(); private time = { value: 0 }; private ex = { value: 0.12 }; private exTarget = 0.12; private exKick = 0; private home = { value: new Color('#ffffff') }; private away = { value: new Color('#ffffff') };
  private led!: CanvasTexture; private board!: CanvasTexture; private boardCtx!: CanvasRenderingContext2D; private weather: Points | LineSegments | null = null; private wData: Float32Array | null = null; private flashes: Points | null = null; private disposables: { dispose(): void }[] = [];
  readonly topY: number = 0; readonly depth: number = 0;

  constructor(readonly theme: Theme, readonly opt: StadiumOptions, crowd: { map: Texture; mask: Texture }) {
    const t = theme, rng = makeRng(t.id.length * 977 + t.corner * 31), runs = outline(t.corner, t.gaps), conc = new Color(t.concrete), seat = new Color(t.seat), B = new Builder(), dark = conc.clone().multiplyScalar(0.2), riser = conc.clone().multiplyScalar(0.26);
    const seats: number[] = []; let d = 0, y = 0;
    t.tiers.forEach((tier, ti) => {
      d += tier.gap; y += tier.lift; const d0 = d, y0 = y;
      for (const run of runs) for (let i = 0; i < run.length - 1; i++) {
        const p = run[i], q = run[i + 1];
        B.quad(at(p, d0, y0 - tier.lift), at(q, d0, y0 - tier.lift), at(q, d0, y0 + 0.9), at(p, d0, y0 + 0.9), ti ? seat.clone().multiplyScalar(0.55) : dark); // fascia
        B.quad(at(p, d0, y0 + 0.9), at(q, d0, y0 + 0.9), at(q, d0 + 0.25, y0 + 0.9), at(p, d0 + 0.25, y0 + 0.9), conc);
        for (let r = 0; r < tier.rows; r++) {
          const dr = d0 + 0.6 + r * 0.82, yr = y0 + r * tier.rake, c = seat.clone().lerp(conc, 0.12).multiplyScalar(0.34 + 0.2 * ((r * 7 + i * 3) % 5) / 5);
          B.quad(at(p, dr, yr), at(q, dr, yr), at(q, dr + 0.82, yr), at(p, dr + 0.82, yr), c); B.quad(at(p, dr + 0.82, yr), at(q, dr + 0.82, yr), at(q, dr + 0.82, yr + tier.rake), at(p, dr + 0.82, yr + tier.rake), riser);
        }
        const db = d0 + 0.6 + tier.rows * 0.82, yb = y0 + tier.rows * tier.rake; B.quad(at(p, db, yb), at(q, db, yb), at(q, db, yb + 2.6), at(p, db, yb + 2.6), dark);
        // seats
        const L = Math.hypot(q.x - p.x, q.z - p.z), aisle = i % 5 === 0;
        for (let r = 0; r < tier.rows; r++) { const dr = d0 + 1.05 + r * 0.82, ax = p.x + p.nx * dr, az = p.z + p.nz * dr, bx = q.x + q.nx * dr, bz = q.z + q.nz * dr, len = p.seg || q.seg ? Math.hypot(bx - ax, bz - az) : L, n = Math.floor(len / 0.56);
          for (let s = 0; s < n; s++) if (rng() < 0.95 && !(aisle && s * 0.56 < 1.1)) { const k = (s + 0.5 + (rng() - 0.5) * 0.25) / n; seats.push(ax + (bx - ax) * k, y0 + r * tier.rake, az + (bz - az) * k, Math.atan2(-(p.nx + (q.nx - p.nx) * k), -(p.nz + (q.nz - p.nz) * k))); } }
      }
      d = d0 + 0.6 + tier.rows * 0.82; y = y0 + tier.rows * tier.rake;
    });
    this.topY = y + 2.6; this.depth = d;
    if (t.gaps) for (const run of runs) for (const p of [run[0], run[run.length - 1]]) { const f = at(p, 0, 0), b = at(p, d, 0), tp = at(p, d, this.topY), fr = at(p, 0, 1.6); B.quad(f, b, tp, fr, conc.clone().multiplyScalar(0.45)); }
    // outer facade
    for (const run of runs) for (let i = 0; i < run.length - 1; i++) B.quad(at(run[i], d + 0.3, this.topY), at(run[i + 1], d + 0.3, this.topY), at(run[i + 1], d + 2, -1), at(run[i], d + 2, -1), conc.clone().multiplyScalar(0.7));
    const bowl = new Mesh(B.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide })); bowl.receiveShadow = false; this.add(bowl);
    this.people = this.staff(rng); this.dress(runs, rng); this.roof(runs); this.boards(runs[0], runs); this.crowd(seats, crowd, rng); this.sky(); this.backdrop(rng); this.lights(runs); this.screens(); this.weatherInit(rng); this.props(rng);
  }
  private add<T extends Object3D>(o: T): T { this.group.add(o); o.traverse(c => { const m = c as Mesh; if ((c as InstancedMesh).isInstancedMesh) this.disposables.push(c as InstancedMesh); if (m.geometry) this.disposables.push(m.geometry); const mt = m.material as MeshStandardMaterial | undefined; if (mt?.dispose) { this.disposables.push(mt); if (mt.map && mt.map !== undefined) this.disposables.push(mt.map); } }); return o; }

  private people: number[] = [];
  /** hi-vis stewards facing the stands' feet, photographers behind the boards */
  private staff(rng: () => number) {
    const o: number[] = [], put = (x: number, z: number, y: number, a: number, k: number) => o.push(x, y, z, a + k * 100);
    for (let x = -36; x <= 36; x += 4.5) put(x + rng() * 2, -6.55 - rng() * 0.3, 0.52, 0, 1); for (let x = -31; x <= 31; x += 1.05) if (Math.abs(x) > 5.2 && rng() < 0.62) put(x, -6.25, 0.12 - rng() * 0.12, 0, -1);
    for (let z = 2; z < 104; z += 7) for (const s of [-1, 1]) put(s * (39.8 + rng()), z + rng() * 3, 0.52, s > 0 ? -Math.PI / 2 : Math.PI / 2, 1); for (let x = -34; x <= 34; x += 6) put(x + rng() * 3, 111.6, 0.18, Math.PI, 1); return o;
  }
  /** fan banners on the front walls, hand rails, stair edges */
  private dress(runs: Pt[][], rng: () => number) {
    const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 512; const g = cv.getContext('2d')!, texts = ['ALL THE WAY', '夢をつかめ', 'FORZA!', 'ONE LIFE ONE GAME', 'NUNCA SOLOS', 'ELEVEN METRES', '魂', 'NORTH END', 'ALLEZ ALLEZ', 'SINCE 1974', 'KEEP DREAMING', 'ULTRAS'], pal: [string, string][] = [['#c9ccd2', '#7a1620'], ['#1a2550', '#d9c48a'], ['#7d1420', '#e6e2d8'], ['#e3dfd2', '#15203f'], ['#1c4a2e', '#e3dfd2'], ['#c79a2c', '#1b1b1f'], ['#16181f', '#cfd2d8'], ['#2c5d8f', '#e8e6df']];
    for (let i = 0; i < 32; i++) { const x = (i % 8) * 256, y = Math.floor(i / 8) * 128, [bg, fg] = pal[(i * 5) % 8]; g.fillStyle = bg; g.fillRect(x, y, 256, 128); g.fillStyle = fg; if (i % 3 === 1) g.fillRect(x, y + 98, 256, 14); if (i % 3 === 2) { g.fillRect(x, y, 26, 128); g.fillRect(x + 230, y, 26, 128); } g.font = `700 ${i % 2 ? 58 : 70}px "Barlow Condensed", "Hiragino Sans", "Noto Sans CJK JP", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(texts[i % 12], x + 128, y + 62, i % 3 === 2 ? 190 : 236); for (let k = 0; k < 9; k++) { const q = g.createLinearGradient(x + k * 30, 0, x + k * 30 + 30, 0); q.addColorStop(0, '#0000'); q.addColorStop(0.5, `rgba(0,0,0,${0.1 + rng() * 0.22})`); q.addColorStop(1, '#0000'); g.fillStyle = q; g.fillRect(x + k * 30, y, 30, 128); } }
    const tx = new CanvasTexture(cv); tx.colorSpace = SRGBColorSpace; tx.anisotropy = 8; const B = new Builder(), R = new Builder(), w = new Color('#fff'), rail = new Color(this.theme.day ? '#d8dade' : '#8d939e'); let d = 0, y = 0;
    this.theme.tiers.forEach((t, ti) => { d += t.gap; y += t.lift; for (const run of runs) for (let i = 0; i < run.length - 1; i++) { const p = run[i], q = run[i + 1], y1 = y + 0.9;
      if (rng() < (ti ? 0.35 : 0.8)) { const n = Math.floor(rng() * 32), u = (n % 8) / 8, v = 1 - (Math.floor(n / 8) + 1) / 4, k0 = rng() * 0.14, k1 = 1 - rng() * 0.14, L = (k: number, o: number, h: number) => { const a = at(p, o, h), b = at(q, o, h); return [a[0] + (b[0] - a[0]) * k, h, a[2] + (b[2] - a[2]) * k]; }, top = y1 - 0.03 - rng() * 0.1, h = ti ? 0.8 : 0.95 + rng() * 0.25; B.quad(L(k1, d - 0.05, top - h), L(k0, d - 0.03, top - h + rng() * 0.06), L(k0, d - 0.03, top), L(k1, d - 0.03, top), w, [u + 0.002, v + 0.004, u + 0.123, v + 0.004, u + 0.123, v + 0.246, u + 0.002, v + 0.246].map((e, k) => k % 2 ? e : 2 * u + 0.125 - e)); }
      for (const h of [0.28, 0.5]) { R.quad(at(p, d + 0.1, y1 + h), at(q, d + 0.1, y1 + h), at(q, d + 0.1, y1 + h + 0.045), at(p, d + 0.1, y1 + h + 0.045), rail); } R.quad(at(p, d + 0.08, y1), at(p, d + 0.12, y1), at(p, d + 0.12, y1 + 0.54), at(p, d + 0.08, y1 + 0.54), rail); { const t0 = at(p, d + 0.1, y1), c = [t0[0] + (at(q, d, 0)[0] - at(p, d, 0)[0]) * 0.012, 0, t0[2] + (at(q, d, 0)[2] - at(p, d, 0)[2]) * 0.012]; R.quad(t0, [c[0], y1, c[2]], [c[0], y1 + 0.54, c[2]], [t0[0], y1 + 0.54, t0[2]], rail); } 
      // aisle steps
      if (i % 5 === 0) for (let r = 0; r < t.rows; r++) { const dr = d + 0.6 + r * 0.82, yr = y + r * t.rake; for (const [o, h] of [[0.02, 0.012], [0.42, t.rake * 0.5]] as const) { const a = at(p, dr + o, yr + h), b = at(q, dr + o, yr + h), l = Math.hypot(b[0] - a[0], b[2] - a[2]), f = 1.05 / l, e = [a[0] + (b[0] - a[0]) * f, a[1], a[2] + (b[2] - a[2]) * f], nx = p.nx * 0.07, nz = p.nz * 0.07; R.quad(a, e, [e[0] + nx, e[1], e[2] + nz], [a[0] + nx, a[1], a[2] + nz], ti ? rail : new Color('#b9a43a')); } } }
      d += 0.6 + t.rows * 0.82; y += t.rows * t.rake; });
    this.add(new Mesh(B.build(), new MeshStandardMaterial({ map: tx, roughness: 0.95, side: DoubleSide }))); this.add(new Mesh(R.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3, side: DoubleSide })));
  }
  /** colour of the LED ribbon, for its reflection on the turf */
  get ledTexture() { return this.led; }
  private roof(runs: Pt[][]) {
    const t = this.theme, R = t.roof; if (R.kind === 'none') return;
    const B = new Builder(), U = new Builder(), c = new Color(R.color), y0 = this.topY + 3.2, d1 = this.depth + 2, d0 = Math.max(-6, this.depth - R.depth), n = 6, wave = (i: number) => R.kind === 'crown' ? Math.abs(Math.sin(i * 0.22)) * 5 : R.kind === 'lattice' ? Math.sin(i * 0.35) * 1.4 : 0;
    const prof = (k: number, i: number): [number, number] => [d1 + (d0 - d1) * k, y0 + R.rise * Math.sin(k * Math.PI * 0.5) + wave(i) * k];
    const strips = new Builder(), sc = new Color(R.strip).multiplyScalar(R.stripPower), white = new Color('#fff');
    for (const run of runs) for (let i = 0; i < run.length - 1; i++) {
      const p = run[i], q = run[i + 1];
      for (let k = 0; k < n; k++) { const [da, ya] = prof(k / n, i), [db, yb] = prof((k + 1) / n, i), [dc, yc] = prof((k + 1) / n, i + 1), [dd, yd] = prof(k / n, i + 1); B.quad(at(p, da, ya + 0.7), at(p, db, yb + 0.7), at(q, dc, yc + 0.7), at(q, dd, yd + 0.7), c); U.quad(at(p, da, ya), at(q, dd, yd), at(q, dc, yc), at(p, db, yb), white, [i, k, i + 1, k, i + 1, k + 1, i, k + 1]); }
      const [da, ya] = prof(1, i), [db, yb] = prof(1, i + 1); strips.quad(at(p, da, ya - 0.25), at(q, db, yb - 0.25), at(q, db, yb + 0.7), at(p, da, ya + 0.7), sc);
      const [de, ye] = prof(0.5, i), [df, yf] = prof(0.5, i + 1); if (R.kind !== 'wood' && R.kind !== 'truss') strips.quad(at(p, de, ye - 0.05), at(q, df, yf - 0.05), at(q, df + 0.35, yf - 0.05), at(p, de + 0.35, ye - 0.05), sc);
      if (i % 5 === 2) { const w = 0.35, a = at(p, d1 - 1, 0), h = y0; for (const s of [-1, 1]) B.quad([a[0] - p.nz * w * s, 0, a[2] + p.nx * w * s], [a[0] + p.nx * w, 0, a[2] + p.nz * w], [a[0] + p.nx * w, h, a[2] + p.nz * w], [a[0] - p.nz * w * s, h, a[2] + p.nx * w * s], c); }
    }
    this.add(new Mesh(B.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: R.kind === 'wood' ? 0 : 0.4, side: DoubleSide })));
    // underside pattern
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d')!; g.fillStyle = `#${c.clone().multiplyScalar(R.kind === 'wood' ? 0.75 : 0.22).getHexString()}`; g.fillRect(0, 0, 256, 256); g.strokeStyle = `#${c.clone().multiplyScalar(R.kind === 'wood' ? 0.4 : 0.85).getHexString()}`; g.lineWidth = R.kind === 'lattice' ? 16 : 9;
    g.beginPath(); if (R.kind === 'wood') for (let i = 0; i < 9; i++) { g.lineWidth = i % 4 ? 3 : 14; g.moveTo(i * 32, 0); g.lineTo(i * 32, 256); } else { g.moveTo(0, 0); g.lineTo(256, 256); g.moveTo(256, 0); g.lineTo(0, 256); g.moveTo(0, 0); g.lineTo(0, 256); g.moveTo(256, 0); g.lineTo(256, 256); if (R.kind !== 'lattice') { g.moveTo(0, 128); g.lineTo(256, 128); } } g.stroke();
    const tex = new CanvasTexture(cv); tex.wrapS = tex.wrapT = RepeatWrapping; tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
    this.add(new Mesh(U.build(), new MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.2, side: DoubleSide, emissive: new Color(R.strip), emissiveMap: tex, emissiveIntensity: R.kind === 'lattice' ? 0.34 : R.kind === 'crown' ? 0.16 : this.theme.day ? 0.12 : 0.16 })));
    this.add(new Mesh(strips.build(), new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: true })));
  }

  private boards(_: Pt[], runs: Pt[][]) {
    const [a, b] = this.theme.led, cv = document.createElement('canvas'); cv.width = 2048; cv.height = 64; const g = cv.getContext('2d')!; const ads = ['WORLD PENALTY CUP', 'NOVA AIR', 'KAZE SPORTS', '勝利の一蹴', 'ORBITA', 'LUMEN BANK', 'AURORA COLA', 'ONE KICK. ONE DREAM.'];
    ads.forEach((s, i) => { const x = i * 256; const gr = g.createLinearGradient(x, 0, x + 256, 0); gr.addColorStop(0, i % 2 ? a : b); gr.addColorStop(1, i % 2 ? b : a); g.fillStyle = gr; g.fillRect(x, 0, 256, 64); g.fillStyle = '#fff'; g.font = '700 34px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#0008'; g.shadowBlur = 6; g.fillText(s, x + 128, 34, 236); g.shadowBlur = 0; });
    g.fillStyle = '#0002'; for (let x = 0; x < 2048; x += 2) g.fillRect(x, 0, 1, 64); g.fillStyle = '#0005'; for (let x = 0; x < 2048; x += 32) g.fillRect(x, 0, 1, 64); const t = this.led = new CanvasTexture(cv); t.wrapS = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
    const B = new Builder(), w = new Color('#fff'); const strip = (x0: number, z0: number, x1: number, z1: number) => { const L = Math.hypot(x1 - x0, z1 - z0) / 64; B.quad([x0, 0.04, z0], [x1, 0.04, z1], [x1, 1.0, z1], [x0, 1.0, z0], w, [0, 0, L, 0, L, 1, 0, 1]); };
    strip(-39, -5.9, 39, -5.9); strip(-39, 108, -39, -5.9); strip(39, -5.9, 39, 108); strip(39, 110.9, -39, 110.9);
    const m = new MeshBasicMaterial({ map: t, side: DoubleSide }); m.color.setScalar(this.theme.day ? 1.0 : 1.5); this.add(new Mesh(B.build(), m));
    if (this.theme.tiers.length > 1) { const r = new Builder(); let dd = 0, yy = 0; this.theme.tiers.forEach((tr, i) => { dd += tr.gap; yy += tr.lift; if (i) for (const run of runs) { let u = 0; for (let k = 0; k < run.length - 1; k++) { const p = run[k], q = run[k + 1], l = Math.hypot(q.x + q.nx * dd - p.x - p.nx * dd, q.z + q.nz * dd - p.z - p.nz * dd) / 64; r.quad(at(q, dd - 0.06, yy - 0.4), at(p, dd - 0.06, yy - 0.4), at(p, dd - 0.06, yy + 0.75), at(q, dd - 0.06, yy + 0.75), w, [u + l, 0, u, 0, u, 1, u + l, 1]); u += l; } } dd += 0.6 + tr.rows * 0.82; yy += tr.rows * tr.rake; }); const rm = new MeshBasicMaterial({ map: t, side: DoubleSide }); rm.color.setScalar(1.2); this.add(new Mesh(r.build(), rm)); }
  }

  private crowd(seats: number[], tex: { map: Texture; mask: Texture }, rng: () => number) {
    const keep = this.opt.crowd, plane = new PlaneGeometry(0.92, 1.38); plane.translate(0, 0.69, 0);
    seats = seats.concat(this.people); // stewards and photographers use the same sprites
    // chunks by angle for frustum culling
    const chunks: number[][] = Array.from({ length: 12 }, () => []); const total = seats.length / 4; for (let i = 0; i < total; i++) { const nearGoal = seats[i * 4 + 2] < 8; if (Math.abs(seats[i * 4 + 3]) > 50 || rng() < (nearGoal ? Math.min(1, keep * 1.8) : keep)) chunks[Math.floor((Math.atan2(seats[i * 4 + 2] - CZ, seats[i * 4]) / Math.PI + 1) * 5.999)].push(i); }
    const mat = new ShaderMaterial({
      uniforms: { map: { value: tex.map }, mask: { value: tex.mask }, t: this.time, exc: this.ex, home: this.home, away: this.away, light: { value: new Color(this.theme.key.color).multiplyScalar(this.theme.day ? 0.72 : 0.36).add(new Color(this.theme.hemi[0]).multiplyScalar(0.14)) }, fogC: { value: new Color(this.theme.fog[0]) }, fogR: { value: new Vector2(this.theme.fog[1], this.theme.fog[2]) } }, side: DoubleSide,
      vertexShader: `attribute vec4 ip; attribute vec4 ic; uniform float t, exc; varying vec2 vU; varying vec3 vC; varying float vTint, vD, vSh; uniform vec3 home, away;
        float h(float n){ return fract(sin(n)*43758.5453); }
        void main(){ float s = ic.w, ex = ic.x > 2.5 ? 0. : exc, beat = floor(t*(1.1+h(s)*.9)+s*7.), r = h(s*13.7+beat*1.37), e = clamp(ex*(.75+.5*h(s*3.1)),0.,1.);
          float pose = r < e*.8 ? 2. : r < e*1.1+.12 ? 1. : (r > .94 ? 3. : 0.); float person = floor(fract(s*91.7)*8.);
          vU = vec2((person+uv.x)/8., 1.-(pose+1.-uv.y)/4.); float jump = e*abs(sin(t*6.5+s*2.*(1.-e)*6.))*.34*step(.25,e); float sway = sin(t*1.7+s*30.)*.03;
          float rw = ic.x > 3.5 ? ip.w + 100. : ic.x > 2.5 ? ip.w - 100. : ip.w; float c = cos(rw), n = sin(rw); vec3 p = position; p.x += sway*p.y; p *= .94+.14*h(s*5.); vec3 w = ip.xyz + vec3(p.x*c, p.y-.18+jump, -p.x*n);
          float grp = h(s*17.3), pk = h(s*41.7); vTint = 1.; vec3 civ = pk < .24 ? vec3(.035,.04,.055) : pk < .40 ? vec3(.05,.075,.16) : pk < .52 ? vec3(.16,.165,.175) : pk < .62 ? vec3(.62,.61,.58) : pk < .72 ? vec3(.33,.05,.05) : pk < .79 ? vec3(.10,.17,.10) : pk < .87 ? vec3(.30,.24,.17) : pk < .93 ? vec3(.12,.22,.38) : vec3(.5,.33,.08);
          vC = ic.x < .5 ? (grp < .72 ? home : civ) : ic.x < 1.5 ? (grp < .72 ? away : civ) : ic.x < 2.5 ? (grp < .10 ? home : grp < .18 ? away : civ) : ic.x < 3.5 ? vec3(.62,.85,.06) : vec3(.05,.055,.07); vC = min(vC, vec3(.46)); vC *= .6+.6*h(s*2.3); vSh = (.42+.58*smoothstep(0.,.75,uv.y))*(.78+.34*h(s*77.7));
          vec4 mv = viewMatrix*modelMatrix*vec4(w,1.); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map, mask; uniform vec3 light, fogC; uniform vec2 fogR; varying vec2 vU; varying vec3 vC; varying float vD, vSh;
        void main(){ vec4 c = texture2D(map, vU); if (c.a < .45) discard; float m = texture2D(mask, vU).r; vec3 col = mix(c.rgb*.82, c.rgb*vC*1.3, m)*light*vSh; col = mix(col, fogC, smoothstep(fogR.x, fogR.y, vD)*.8); gl_FragColor = vec4(col, 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    });
    for (const ch of chunks) { if (!ch.length) continue; const g = new InstancedBufferGeometry(); g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.setAttribute('uv', plane.attributes.uv); const ip = new Float32Array(ch.length * 4), ic = new Float32Array(ch.length * 4);
      ch.forEach((i, k) => { ip.set(seats.slice(i * 4, i * 4 + 4), k * 4); const x = seats[i * 4], z = seats[i * 4 + 2], team = seats[i * 4 + 3] > 50 ? 3 : seats[i * 4 + 3] < -50 ? 4 : z < 30 && x < 20 ? 0 : z > 78 ? 1 : x > 34 && z < 40 ? 1 : 2; ic.set([team, 0.15 + rng() * 0.85, 0.12 + rng() * 0.8, rng()], k * 4); });
      g.setAttribute('ip', new InstancedBufferAttribute(ip, 4)); g.setAttribute('ic', new InstancedBufferAttribute(ic, 4)); g.instanceCount = ch.length; const m = new Mesh(g, mat); g.computeBoundingSphere = () => {}; const c = new Vector3(); for (let k = 0; k < ch.length; k++) c.add(new Vector3(ip[k * 4], ip[k * 4 + 1], ip[k * 4 + 2])); c.divideScalar(ch.length); let rad = 0; for (let k = 0; k < ch.length; k++) rad = Math.max(rad, c.distanceTo(new Vector3(ip[k * 4], ip[k * 4 + 1], ip[k * 4 + 2]))); g.boundingSphere = plane.boundingSphere?.clone() ?? null; plane.computeBoundingSphere(); g.boundingSphere = plane.boundingSphere!.clone(); g.boundingSphere.center.copy(c); g.boundingSphere.radius = rad + 2; this.group.add(m); this.disposables.push(g); }
    this.disposables.push(mat);
    // camera flashes
    const n = Math.min(260, total), fp = new Float32Array(n * 3), fs = new Float32Array(n); for (let k = 0; k < n; k++) { const i = Math.floor(rng() * total) * 4; fp.set([seats[i], seats[i + 1] + 1.3, seats[i + 2]], k * 3); fs[k] = rng(); }
    const fg = new BufferGeometry(); fg.setAttribute('position', new BufferAttribute(fp, 3)); fg.setAttribute('s', new BufferAttribute(fs, 1));
    this.flashes = this.add(new Points(fg, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { t: this.time, ex: this.ex, px: PX }, vertexShader: `uniform float px; attribute float s; uniform float t, ex; varying float a; void main(){ float k = fract(t*(.13+s*.2)+s*17.); a = step(k, .012+.02*ex)*(this_day()); vec4 mv = viewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = a > 0. ? px*260./-mv.z*1.6 : 0.; }`.replace('this_day()', this.theme.day ? '.25' : '1.'), fragmentShader: `varying float a; void main(){ float d = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(vec3(1.6,1.7,2.)*pow(max(0.,1.-d),3.)*a, 1.); }` }))); this.flashes.frustumCulled = false;
  }

  private sky() {
    const s = this.theme.sky, sun = s.sun; const m = new ShaderMaterial({ side: BackSide, depthWrite: false, uniforms: { a: { value: new Color(s.top) }, b: { value: new Color(s.mid) }, c: { value: new Color(s.horizon) }, sd: { value: sun ? new Vector3(sun[0], sun[1], sun[2]).normalize() : new Vector3(0, -1, 0) }, sc: { value: new Color(sun ? sun[3] : '#000') }, ss: { value: sun ? sun[4] : 0 }, st: { value: s.stars }, cl: { value: s.clouds }, cc: { value: new Color(s.cloudColor) }, t: this.time },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 a,b,c,sd,sc,cc; uniform float ss,st,cl,t; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fbm(vec2 p){ float v=0.,k=.5; for(int i=0;i<5;i++){ v+=k*n(p); p=p*2.03+7.; k*=.5; } return v; }
        void main(){ vec3 r = normalize(d); float y = max(r.y,0.); vec3 col = mix(c,b,smoothstep(0.,.22,y)); col = mix(col,a,smoothstep(.12,.75,y)); float sa = max(dot(r,sd),0.); col += sc*(smoothstep(1.-ss,1.-ss*.6,sa)*6. + pow(sa,24.)*.55 + pow(sa,4.)*.16)*step(.0001,ss);
          vec2 q = r.xz/(y+.16); if (cl>0.){ float f = fbm(q*1.6+t*.006); float k = smoothstep(1.-cl*.75,1.25-cl*.5,f+.22)*smoothstep(.0,.14,y); col = mix(col, cc*(.65+.7*f), k*.85); }
          if (st>0.){ vec2 g = floor(q*70.); float x = h(g); vec2 sf = fract(q*70.)-.5; col += vec3(step(.9965,x)*smoothstep(.22,.0,length(sf))*(.5+.5*sin(t*2.+x*900.))*st*smoothstep(.1,.4,y)); } gl_FragColor = vec4(col,1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    const k = new Mesh(new SphereGeometry(1, 32, 20), m); k.frustumCulled = false; k.renderOrder = -10; this.add(k);
  }

  private backdrop(rng: () => number) {
    const t = this.theme, kind = t.backdrop, base = 150;
    if (kind === 'city' || kind === 'bay' || kind === 'terrace') {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d')!; g.fillStyle = '#05060c'; g.fillRect(0, 0, 128, 256); for (let y = 4; y < 256; y += 8) for (let x = 4; x < 128; x += 8) if (rng() < 0.45) { g.fillStyle = ['#ffd99a', '#fff1d0', '#b9d3ff', '#ffb870'][Math.floor(rng() * 4)]; g.globalAlpha = 0.3 + rng() * 0.7; g.fillRect(x, y, 4.5, 4); } g.globalAlpha = 1;
      const tx = new CanvasTexture(cv); this.disposables.push(tx); tx.colorSpace = SRGBColorSpace; tx.wrapS = tx.wrapT = RepeatWrapping; const n = kind === 'city' ? 260 : kind === 'bay' ? 160 : 180, im = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new MeshStandardMaterial({ color: t.day ? '#b08a78' : '#161a2c', emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: t.day ? 0.35 : 1.1, roughness: 0.7 }), n), o = new Object3D();
      for (let i = 0; i < n; i++) { const a = rng() * Math.PI * 2, r = base + 20 + rng() * (kind === 'terrace' ? 60 : 260), tall = kind === 'city' ? 40 + rng() ** 2.4 * 210 : kind === 'bay' ? 20 + rng() * 55 : 14 + rng() * 16; o.position.set(Math.cos(a) * r, -2, CZ + Math.sin(a) * r * 1.05); o.scale.set(14 + rng() * 26, tall, 14 + rng() * 26); o.rotation.y = rng() * 0.6; o.updateMatrix(); im.setMatrixAt(i, o.matrix); } this.add(im);
    }
    if (kind !== 'city' && kind !== 'terrace') {
      const seg = 220, rows = 10, g = new BufferGeometry(), P: number[] = [], C: number[] = [], I: number[] = [], amp = kind === 'mountains' ? 430 : kind === 'bay' ? 250 : 42, r0 = kind === 'dunes' ? 190 : kind === 'bay' ? 520 : 620, no = (x: number, y: number) => { let v = 0, k = 1; for (let o = 0; o < 5; o++) { const s = Math.sin(x * (3 + o * 5.3) + o * 2.1 + y * 2.3) * Math.cos(x * (2 + o * 3.7) + y * (3 + o)); v += (kind === 'mountains' ? 1 - Math.abs(s) * 1.6 : s) * k; k *= 0.5; } return v; };
      const low = new Color(kind === 'mountains' ? '#4f6b4a' : kind === 'bay' ? '#4a3340' : '#8a5230'), hi = new Color(kind === 'mountains' ? '#f7fbff' : kind === 'bay' ? '#8a5648' : '#d79a5e');
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, k = j / rows, x = Math.cos(a), z = Math.sin(a), rr = r0 + k * (kind === 'dunes' ? 260 : 380); let h = Math.max(0, (no(a, k * 2) * 0.5 + 0.55)) * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.62) * amp; if (kind === 'bay') h = Math.max(0, Math.sin(a * 5 + 1) * 0.5 + Math.sin(a * 9.3) * 0.5 - 0.1) ** 0.65 * Math.sin(k * Math.PI) * amp; P.push(x * rr, h - 6, CZ + z * rr); const c = low.clone().lerp(hi, Math.min(1, Math.max(0, kind === 'mountains' ? (h - 120 + no(a * 7, k) * 60) / 90 : h / amp))); C.push(c.r, c.g, c.b); }
      for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
      g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(C), 3)); g.setIndex(I); g.computeVertexNormals(); this.add(new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide, flatShading: kind === 'mountains' })));
    }
  }

  private lights(runs: Pt[][]) {
    const t = this.theme; if (t.floods === 'none') return; const pos: Vector3[] = [], o = new Object3D(), M: Matrix4[] = [];
    if (t.floods === 'roof') { const din = Math.max(-6, this.depth - t.roof.depth) + 0.5, y = this.topY + 3.2 + t.roof.rise - 0.9; for (const run of runs) for (let i = 1; i < run.length - 1; i += 2) { const p = run[i], w = t.roof.kind === 'crown' ? Math.abs(Math.sin(i * 0.22)) * 5 : 0; o.position.set(p.x + p.nx * din, y + w, p.z + p.nz * din); o.lookAt(0, 0, CZ); o.updateMatrix(); M.push(o.matrix.clone()); pos.push(o.position.clone()); } }
    else for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const X0 = x * (HX + this.depth * 0.55 + 4), Z0 = CZ + z * (HZ + this.depth * 0.55 + 2), H = this.topY + 24; const mast = new Mesh(new CylinderGeometry(0.5, 1.1, H, 8), new MeshStandardMaterial({ color: '#8b8f99', metalness: 0.6, roughness: 0.5 })); mast.position.set(X0, H / 2, Z0); this.add(mast); for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) { o.position.set(X0, H + r * 1.7, Z0); o.lookAt(0, 0, CZ); o.translateX((c - 2.5) * 1.8); o.updateMatrix(); M.push(o.matrix.clone()); } pos.push(new Vector3(X0, H + 3.4, Z0)); }
    const im = new InstancedMesh(new BoxGeometry(t.floods === 'roof' ? 2.6 : 1.4, t.floods === 'roof' ? 0.75 : 1.2, 0.3), new MeshBasicMaterial({ color: new Color(t.key.color).multiplyScalar(t.day ? 2.2 : 5) }), M.length); M.forEach((m, i) => im.setMatrixAt(i, m)); this.add(im);
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos.flatMap(p => [p.x, p.y, p.z])), 3)); const size = t.floods === 'masts' ? 26 : 7;
    const glow = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, uniforms: { px: PX, c: { value: new Color(t.key.color).multiplyScalar(0.5).multiplyScalar(t.day ? 0.16 : t.weather === 'rain' ? 0.3 : 0.15) } }, vertexShader: `uniform float px; void main(){ vec4 mv = viewMatrix*vec4(position,1.); mv.z += 2.; gl_Position = projectionMatrix*mv; gl_PointSize = px*min(420., ${size.toFixed(1)}*projectionMatrix[1][1]*400./-mv.z); }`, fragmentShader: 'uniform vec3 c; void main(){ vec2 q = gl_PointCoord-.5; float d = length(q)*2.; float s = pow(max(0.,1.-d),2.6); float ray = pow(max(0.,1.-abs(q.y)*22.),2.)*pow(max(0.,1.-d),2.)*.6; gl_FragColor = vec4(c*(s+ray),1.); }' })); glow.frustumCulled = false; this.add(glow);
    if (!t.day) { // light shafts
      const B = new Builder(), c = new Color(t.key.color); const pick = t.floods === 'roof' ? pos.filter((_, i) => i % Math.ceil(pos.length / 14) === 0) : pos;
      for (const p of pick) { const tgt = new Vector3(p.x * 0.15, 0, CZ + (p.z - CZ) * 0.45), side = new Vector3().subVectors(tgt, p).cross(new Vector3(0, 1, 0)).normalize(), a = p.clone().addScaledVector(side, -1.2), b = p.clone().addScaledVector(side, 1.2), e = tgt.clone().addScaledVector(side, 13), f = tgt.clone().addScaledVector(side, -13); B.quad(a.toArray(), b.toArray(), e.toArray(), f.toArray(), c); }
      const m = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { c: { value: c.multiplyScalar(t.weather === 'rain' ? 0.07 : 0.025) } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 c; varying vec2 u; void main(){ float e = sin(u.x*3.14159); gl_FragColor = vec4(c*e*e*pow(1.-u.y,1.6),1.); }' }); this.add(new Mesh(B.build(), m));
    }
  }

  private screens() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; this.boardCtx = cv.getContext('2d')!; const tx = this.board = new CanvasTexture(cv); tx.colorSpace = SRGBColorSpace; tx.anisotropy = 4;
    const y = this.theme.roof.kind === 'none' ? this.topY + 7 : this.topY + 1.2, off = this.theme.roof.kind === 'none' ? this.depth + 1 : this.depth - 9;
    for (const s of [-1, 1]) { const m = new Mesh(new PlaneGeometry(20, 10), new MeshBasicMaterial({ map: tx })); (m.material as MeshBasicMaterial).color.setScalar(1.25); m.position.set(0, y, CZ + s * (HZ + off)); m.rotation.y = s > 0 ? Math.PI : 0; const f = new Mesh(new BoxGeometry(20.8, 10.8, 0.6), new MeshStandardMaterial({ color: '#0b0d14' })); f.position.copy(m.position); f.position.z += s * 0.35; this.add(m); this.add(f); }
    this.setBoard('WORLD PENALTY CUP', '', '');
  }
  setBoard(top: string, mid: string, bottom: string) {
    const g = this.boardCtx, [a, b] = this.theme.led; const gr = g.createLinearGradient(0, 0, 1024, 512); gr.addColorStop(0, '#0a0f26'); gr.addColorStop(1, this.theme.day ? a : b); g.fillStyle = gr; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#e9c46a'; g.fillRect(0, 92, 1024, 5); g.fillRect(0, 420, 1024, 5); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; const F = '"Barlow Condensed", "Hiragino Sans", "Noto Sans CJK JP", sans-serif';
    g.font = `700 62px ${F}`; g.fillText(top, 512, 50, 980); g.font = `700 210px ${F}`; g.fillText(mid || 'WPC', 512, 265, 980); g.font = `700 60px ${F}`; g.fillText(bottom, 512, 470, 980); this.board.needsUpdate = true;
  }
  setTeams(home: string, away: string) { this.home.value.set(home); this.away.value.set(away); }
  /** crowd energy: base level + a decaying burst */
  excite(base: number, burst = 0) { this.exTarget = base; this.exKick = Math.max(this.exKick, burst); }

  private props(rng: () => number) { // photographers & stewards' kit behind the goal, dugouts
    const im = new InstancedMesh(new BoxGeometry(0.11, 0.11, 0.34), new MeshStandardMaterial({ color: '#15171d', roughness: 0.35 }), 26), o = new Object3D(); for (let i = 0; i < 26; i++) { o.position.set((i < 13 ? -1 : 1) * (5.5 + rng() * 14), 1.09, -5.95); o.rotation.y = rng() - 0.5; o.updateMatrix(); im.setMatrixAt(i, o.matrix); } this.add(im);
    for (const s of [-1, 1]) { const flag = new Mesh(new CylinderGeometry(0.02, 0.02, 1.5, 6), new MeshStandardMaterial({ color: '#f5e04a' })); flag.position.set(s * 34, 0.75, 0); this.add(flag); const f = new Mesh(new PlaneGeometry(0.42, 0.3), new MeshStandardMaterial({ color: this.theme.led[0], side: DoubleSide })); f.position.set(s * 34 + 0.21, 1.34, 0); this.add(f); }
  }

  private weatherInit(rng: () => number) {
    const w = this.theme.weather; if (w === 'none' || !this.opt.weather) return; const cfg = { rain: [2600, 0], petals: [320, 0], snow: [380, 0], dust: [260, 0], embers: [160, 0] }[w]; const n = Math.round(cfg[0] * this.opt.weather), s = this.wData = new Float32Array(n * 4); for (let i = 0; i < n; i++) s.set([(rng() - 0.5) * 30, rng() * 11, -6 + rng() * 30, rng()], i * 4);
    if (w === 'rain') { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(n * 6), 3).setUsage(DynamicDrawUsage)); this.weather = this.add(new LineSegments(g, new LineBasicMaterial({ color: '#a9c4d8', transparent: true, opacity: 0.2, depthWrite: false }))); }
    else { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage)); const col = { petals: '#ffc2da', snow: '#ffffff', dust: '#ffdca8', embers: '#ffe08a' }[w], sz = { petals: 26, snow: 15, dust: 7, embers: 8 }[w];
      this.weather = this.add(new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: w === 'petals' || w === 'snow' ? NormalBlending : AdditiveBlending, uniforms: { px: PX, c: { value: new Color(col) }, a: { value: w === 'dust' ? 0.35 : w === 'embers' ? 0.7 : 0.85 }, t: this.time }, vertexShader: `uniform float px; varying float r; uniform float t; void main(){ r = position.x*3.+t*2.; vec4 mv = viewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = px*clamp(${sz.toFixed(1)}*3./-mv.z, 1., 22.); }`, fragmentShader: `uniform vec3 c; uniform float a; varying float r; void main(){ vec2 q = gl_PointCoord-.5; q = mat2(cos(r),sin(r),-sin(r),cos(r))*q; q.y *= ${w === 'petals' ? '1.9' : '1.'}; float d = length(q)*2.; if (d>1.) discard; gl_FragColor = vec4(c, a*smoothstep(1.,.5,d)); }` }))); }
    this.weather.frustumCulled = false;
  }
  update(dt: number) {
    this.time.value += dt; this.led.offset.x = (this.led.offset.x + dt * 0.035) % 1; this.exKick *= Math.exp(-dt * 0.42); this.ex.value += (Math.min(1, this.exTarget + this.exKick) - this.ex.value) * Math.min(1, dt * 5);
    const s = this.wData, w = this.weather; if (!s || !w) return; const p = w.geometry.attributes.position.array as Float32Array, k = this.theme.weather, t = this.time.value, n = s.length / 4;
    const vy = { rain: -13, petals: -0.75, snow: -0.6, dust: 0.06, embers: 0.22, none: 0 }[k], vx = { rain: -1.6, petals: 0.7, snow: 0.35, dust: 0.5, embers: 0.12, none: 0 }[k];
    for (let i = 0; i < n; i++) { const o = i * 4; s[o + 1] += vy * (0.8 + s[o + 3] * 0.4) * dt; s[o] += vx * dt; if (s[o + 1] < 0) s[o + 1] += 11; else if (s[o + 1] > 11) s[o + 1] -= 11; if (s[o] > 15) s[o] -= 30; else if (s[o] < -15) s[o] += 30; if (k === 'rain') p.set([s[o], s[o + 1], s[o + 2], s[o] + 0.035, s[o + 1] + 0.30, s[o + 2]], i * 6); else { const q = s[o + 3] * 40; p.set([s[o] + Math.sin(t * 0.9 + q) * 0.35, s[o + 1], s[o + 2] + Math.cos(t * 0.7 + q) * 0.3], i * 3); } }
    w.geometry.attributes.position.needsUpdate = true;
  }
  dispose() { for (const d of new Set(this.disposables)) d.dispose(); this.led.dispose(); this.board.dispose(); this.group.removeFromParent(); }
}
export async function loadCrowdAtlas() { const l = new TextureLoader(), b = import.meta.env.BASE_URL + 'assets/'; const [map, mask] = await Promise.all([l.loadAsync(b + 'crowd.webp'), l.loadAsync(b + 'crowd_mask.webp')]); map.colorSpace = SRGBColorSpace; map.anisotropy = 2; return { map, mask }; }
