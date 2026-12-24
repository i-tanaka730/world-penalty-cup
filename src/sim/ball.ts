import { gauss, lerp, type Rng, type V3, v3 } from '../core/math';
import { SHOTS, type ShotType } from '../data/shots';
import type { KickerStats } from '../data/roster';

export const BALL_R = 0.11, SPOT_Z = 11, GOAL_W = 7.32, GOAL_H = 2.44, POST_R = 0.06, DT = 1 / 240;
const G = 9.81, DRAG = 0.0125, MAGNUS = 0.0052;

/** seeded, band-limited lateral force that makes a knuckleball wander */
export interface Flutter { amp: number; p: number[] }
export const NO_FLUTTER: Flutter = { amp: 0, p: [0, 0, 0, 0] };

/** Semi-implicit step of gravity + quadratic drag + Magnus + flutter. Mutates v. */
export function aero(v: V3, w: V3, t: number, f: Flutter, dt: number) {
  const s = Math.hypot(v.x, v.y, v.z), k = DRAG * s;
  let ax = -k * v.x + MAGNUS * (w.y * v.z - w.z * v.y);
  let ay = -k * v.y + MAGNUS * (w.z * v.x - w.x * v.z) - G;
  const az = -k * v.z + MAGNUS * (w.x * v.y - w.y * v.x);
  if (f.amp && s > 8) {
    const a = f.amp * Math.min(1, s / 26);
    ax += a * (Math.sin(t * 15 + f.p[0]) + 0.6 * Math.sin(t * 27 + f.p[1]));
    ay += a * 0.7 * (Math.sin(t * 13 + f.p[2]) + 0.6 * Math.sin(t * 24 + f.p[3]));
  }
  v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
}

/** Fly from p to the plane z=planeZ (ball centre). Returns null when it never arrives. */
export function flyToPlane(p0: V3, v0: V3, w: V3, planeZ = 0, f = NO_FLUTTER, t0 = 0, trace?: V3[]): { p: V3; t: number } | null {
  const p = { ...p0 }, v = { ...v0 };
  for (let t = 0; t < 3; t += DT) {
    aero(v, w, t0 + t, f, DT);
    const z = p.z; p.x += v.x * DT; p.y += v.y * DT; p.z += v.z * DT;
    if (p.y < BALL_R && v.y < 0) { p.y = BALL_R; v.y *= -0.55; v.x *= 0.93; v.z *= 0.93; }
    trace?.push({ ...p });
    if (p.z <= planeZ) { const k = (z - planeZ) / (z - p.z); return { p: v3(p.x - v.x * DT * (1 - k), p.y - v.y * DT * (1 - k), planeZ), t: t + DT * k }; }
  }
  return null;
}

export interface Launch { v: V3; w: V3; flutter: Flutter; time: number; speed: number }
/** Find the launch velocity that reaches `target` (goal plane) in `time` seconds with the given spin. */
export function solveLaunch(target: V3, time: number, w: V3): V3 {
  const from = v3(0, BALL_R, SPOT_Z), v = v3(target.x / time, (target.y - from.y) / time + 0.5 * G * time, -SPOT_Z / time);
  const n = Math.round(time / DT);
  for (let it = 0; it < 14; it++) {
    const p = { ...from }, u = { ...v };
    for (let i = 0; i < n; i++) { aero(u, w, i * DT, NO_FLUTTER, DT); p.x += u.x * DT; p.y += u.y * DT; p.z += u.z * DT; }
    const ex = target.x - p.x, ey = target.y - p.y, ez = -p.z;
    v.x += ex / time; v.y += ey / time; v.z += ez / time;
    if (Math.abs(ex) + Math.abs(ey) + Math.abs(ez) < 0.002) break;
  }
  return v;
}

export interface ShotInput { /** set for human kicks: missing this window mishits the ball */ sweet?: [number, number]; type: ShotType; x: number; y: number; power: number; /** curve direction: ball bends towards +x (1) or -x (-1) */ bend: 1 | -1 }

/** 1-sigma placement error at the goal in metres. Also used to draw the aiming reticle. */
/** the gold zone a human must hit: narrower on harder levels (level may be fractional) */
export function sweetFor(type: ShotType, level: number): [number, number] { const [a, b] = SHOTS[type].sweet, c = (a + b) / 2, L = Math.max(0, Math.min(3, level)), W = [0.17, 0.125, 0.1, 0.08], i = Math.min(2, Math.floor(L)), w = lerp(W[i], W[i + 1], L - i) / 2; return [c - w, c + w]; }
/** seconds for the gauge to fill once */
export const gaugeTime = (level: number) => lerp(1.15, 0.62, Math.max(0, Math.min(1, level / 3)));
export function shotSigma(type: ShotType, power: number, s: KickerStats, pressure: number, sweet = SHOTS[type].sweet): number {
  const spec = SHOTS[type], skill = (s.accuracy * 0.6 + s[spec.skill] * 0.4) / 100, [lo, hi] = sweet;
  const over = Math.max(0, (power - hi) / (1 - hi)), under = Math.max(0, (lo - power) / lo);
  return spec.spread * (2.25 - 1.35 * skill) * (1 + pressure * 0.9 * (1 - s.composure / 100)) * (power >= lo && power <= hi ? 0.8 : 1 + 0.15 * under + 2.1 * over ** 1.4);
}

export function makeLaunch(i: ShotInput, s: KickerStats, pressure: number, rng: Rng): Launch & { aim: V3 } {
  const spec = SHOTS[i.type], sig = shotSigma(i.type, i.power, s, pressure, i.sweet), over = Math.max(0, (i.power - spec.sweet[1]) / (1 - spec.sweet[1]));
  const cap = (g: number) => Math.max(-2.4, Math.min(2.4, g));
  let x = i.x + cap(gauss(rng)) * sig, y = Math.max(BALL_R + 0.01, i.y + cap(gauss(rng)) * sig * 0.75 + over ** 1.5 * (0.15 + 0.75 * rng()) * (i.type === 'chip' ? 1.4 : 1));
  const stat = i.type === 'chip' ? s.chip : i.type === 'curve' ? s.curve : s.power;
  let scuff = 1;
  if (i.sweet) { // mistimed: the ball flies somewhere else entirely – over the gold skies it, under the gold scuffs it
    const d = Math.max(i.sweet[0] - i.power, i.power - i.sweet[1]), side = rng() < 0.5 ? -1 : 1, m = Math.min(1, d / 0.25), wild = 0.75 + 0.5 * rng();
    if (d > 0) { x += side * (1.3 + 4.2 * m) * wild; if (i.power > i.sweet[1]) y += (1.1 + 3.6 * m) * wild; else { y = Math.max(BALL_R + 0.02, y * 0.35); scuff = 0.82 - 0.2 * m; } }
  }
  const speed = scuff * lerp(spec.speed[0], spec.speed[1], i.power) * (i.type === 'chip' ? 1 : 0.9 + 0.16 * (stat / 100));
  const time = Math.hypot(SPOT_Z, x) / speed, curveK = 0.72 + 0.42 * (s.curve / 100);
  const w = v3(spec.back, -i.bend * spec.side * curveK, 0); // +x back spin lifts a ball flying to -z
  const flutter = spec.flutter ? { amp: spec.flutter * (0.75 + 0.35 * s.power / 100), p: [0, 1, 2, 3].map(() => rng() * 6.283) } : NO_FLUTTER;
  const aim = v3(x, y, 0);
  return { v: solveLaunch(aim, time, w), w, flutter, time, speed, aim };
}
