import { clamp, clamp01, damp, lerp, lerp3, smoothstep, type V3, v3 } from '../core/math';
import type { KeeperStats } from '../data/roster';

export interface KeeperBody { pelvis: V3; chest: V3; head: V3; handL: V3; handR: V3; footL: V3; footR: V3 }
export type KeeperPhase = 'ready' | 'dive' | 'fall' | 'down';
export const KEEPER_Z = 0.32;

/**
 * Kinematic goalkeeper. This is the single source of truth: collision spheres AND the rendered
 * skeleton (via IK) both follow these points, so what you see is what stops the ball.
 * Keeper faces +z; his left hand is on +x.
 */
export class KeeperMotion {
  phase: KeeperPhase = 'ready';
  body: KeeperBody; side = 0; dive01 = 0; progress = 0; low = 0;
  target = v3(0, 1, KEEPER_Z);
  /** when set: seconds until the ball is expected – the dive is paced to arrive with it instead of overshooting */
  eta: number | null = null;
  readonly vmax: number; readonly reach: number;
  private x = 0; private shade = 0; private t = 0; private td = 0; private travel = 0; private D = 1; private start!: KeeperBody; private fallV = 0; private slide = 0; private endPose!: KeeperBody; private clock: number;

  constructor(readonly stats: KeeperStats, readonly height: number, speedMul = 1, seed = 0) {
    this.vmax = (4.3 + 2.5 * stats.dive / 100) * speedMul;
    this.reach = 2.35 + 0.95 * stats.reach / 100 + (height - 1.88) * 0.8;
    this.clock = seed; this.body = this.ready();
  }
  setShade(x: number) { this.shade = clamp(x, -0.5, 0.5); }

  private ready(): KeeperBody {
    const k = this.height / 1.88, b = Math.sin(this.clock * 7.5), c = 0.02 * b, x = this.x + 0.03 * Math.sin(this.clock * 3.1), z = KEEPER_Z;
    return {
      pelvis: v3(x, (0.80 + c) * k, z - 0.12), chest: v3(x, (1.27 + c) * k, z + 0.10), head: v3(x, (1.55 + c) * k, z + 0.2),
      handL: v3(x + 0.52, (1.02 + c * 2) * k, z + 0.42), handR: v3(x - 0.52, (1.02 + c * 2) * k, z + 0.42),
      footL: v3(this.x + 0.36, 0.09, z), footR: v3(this.x - 0.36, 0.09, z),
    };
  }
  /** Start diving so that the hands meet (x,y) on the goal plane. */
  dive(x: number, y: number) {
    if (this.phase !== 'ready') return;
    this.phase = 'dive'; this.td = 0; this.travel = 0; this.start = this.body; this.aim(x, y);
  }
  /** Late correction while airborne: limited, and never to the opposite side. */
  adjust(x: number, y: number, max: number) {
    if (this.phase !== 'dive' || this.progress > 0.75) return;
    const dx = clamp(x - this.target.x, -max, max), dy = clamp(y - this.target.y, -max, max); let nx = this.target.x + dx;
    if (this.dive01 > 0.5 && Math.sign(nx) !== this.side) nx = this.side * 0.5;
    this.aim(nx, this.target.y + dy);
  }
  private aim(x: number, y: number) {
    const ox = this.start.pelvis.x, d = Math.hypot(x - ox, y - 1), k = Math.min(1, this.reach / Math.max(d, 0.01));
    const T = v3(ox + (x - ox) * k, clamp(1 + (y - 1) * k, 0.12, 2.75), KEEPER_Z + 0.12);
    this.target = T; this.side = Math.sign(T.x - ox) || 1; this.dive01 = smoothstep(0.55, 1.35, Math.abs(T.x - ox)); this.low = 1 - smoothstep(0.25, 0.95, T.y);
    const c = lerp3(this.start.handL, this.start.handR, 0.5); this.D = Math.max(0.25, Math.hypot(T.x - c.x, T.y - c.y));
  }
  /** seconds needed until the hands arrive */
  timeTo(x: number, y: number) { const d = Math.max(0.25, Math.hypot(x - this.x, y - 1)); return d / this.vmax + 0.09; }

  private divePose(): KeeperBody {
    const T = this.target, s = this.side, d = this.dive01, k = this.height / 1.88, z = KEEPER_Z, ox = this.start.pelvis.x;
    // full-stretch pose
    const th = lerp(-0.12, 0.82, clamp01(T.y / 2.4)), L = 1.2 * k, ux = Math.cos(th) * s, uy = Math.sin(th);
    const pd = v3(T.x - ux * L, Math.max(0.24, T.y - uy * L), z), n = Math.hypot(T.x - pd.x, T.y - pd.y) || 1, vx = (T.x - pd.x) / n, vy = (T.y - pd.y) / n;
    const A: KeeperBody = {
      pelvis: pd, chest: v3(pd.x + vx * 0.5 * k, pd.y + vy * 0.5 * k + 0.03, z + 0.05), head: v3(pd.x + vx * 0.74 * k, pd.y + vy * 0.74 * k + 0.10, z + 0.1),
      handL: v3(T.x - vy * 0.11, T.y + vx * 0.11, T.z), handR: v3(T.x + vy * 0.11, T.y - vx * 0.11, T.z),
      footL: v3(pd.x - vx * 0.86 * k + 0.02, Math.max(0.1, pd.y - vy * 0.86 * k + (s > 0 ? -0.05 : 0.22)), z - (s > 0 ? 0.05 : 0.25)),
      footR: v3(pd.x - vx * 0.86 * k - 0.02, Math.max(0.1, pd.y - vy * 0.86 * k + (s > 0 ? 0.22 : -0.05)), z - (s > 0 ? 0.25 : 0.05)),
    };
    // near-body pose: squat for low balls, jump for high ones
    const px = ox + (T.x - ox) * 0.72, py = clamp(T.y < 0.95 ? lerp(0.42, 0.9, T.y / 0.95) : 0.9 + Math.max(0, T.y - 1.95) * 1.0, 0.4, 1.45) * k, lean = this.low;
    const B: KeeperBody = {
      pelvis: v3(px, py, z - 0.12), chest: v3(px + (T.x - px) * 0.35, py + lerp(0.5, 0.36, lean) * k, z + lerp(0.0, 0.24, lean)), head: v3(px + (T.x - px) * 0.45, py + lerp(0.77, 0.56, lean) * k, z + lerp(0.06, 0.4, lean)),
      handL: v3(T.x + 0.1, T.y, T.z + 0.14), handR: v3(T.x - 0.1, T.y, T.z + 0.14),
      footL: v3(px + 0.26, Math.max(0.09, py - 0.93 * k), z), footR: v3(px - 0.26, Math.max(0.09, py - 0.93 * k), z),
    };
    return mix(B, A, d);
  }

  update(dt: number) {
    this.clock += dt; this.t += dt;
    if (this.phase === 'ready') { this.x = damp(this.x, this.shade, 4, dt); this.body = this.ready(); return; }
    if (this.phase === 'dive') {
      this.td += dt; const ta = 0.18;
      if (this.eta !== null) this.eta -= dt;
      const need = this.eta !== null && this.eta > 0.02 ? (this.D - this.travel) / this.eta : Infinity;
      this.travel += Math.min(this.vmax * Math.min(1, this.td / ta), Math.max(need, this.vmax * 0.35)) * dt;
      const p = this.progress = clamp01(this.travel / this.D), q = p, E = this.divePose(), b = mix(this.start, E, q);
      // body leads slightly, hands snap out late; push-off foot stays planted
      const lift = Math.sin(Math.PI * q) * 0.10 * this.dive01 * (0.4 + this.target.y * 0.4), h = 0.5 - 0.5 * Math.cos(Math.PI * q);
      for (const key of ['pelvis', 'chest', 'head'] as const) b[key].y += lift;
      const push = this.side > 0 ? 'footL' : 'footR', pl = smoothstep(0.35, 1, q);
      b[push] = lerp3(this.start[push], E[push], pl); b.handL = lerp3(this.start.handL, E.handL, lerp(q, h, 0.4)); b.handR = lerp3(this.start.handR, E.handR, lerp(q, h, 0.4));
      this.body = b;
      if (p >= 1) { this.phase = 'fall'; this.td = 0; this.endPose = b; this.fallV = this.dive01 * (0.2 + 0.5 * clamp01(this.target.y - 0.8)); this.slide = this.side * this.dive01 * this.vmax * 0.24; }
      return;
    }
    if (this.phase === 'fall' || this.phase === 'down') {
      this.td += dt; const d = this.dive01, e = this.endPose; this.fallV -= 9.81 * dt; this.slide *= Math.exp(-3.2 * dt);
      const move = (p: V3, floor: number, v = 1): V3 => v3(p.x + this.slide * dt, Math.max(floor, p.y + this.fallV * dt * v), p.z);
      const standing = d < 0.4;
      const b = this.body = {
        pelvis: move(this.body.pelvis, standing ? Math.max(0.42, Math.min(e.pelvis.y, 0.9)) : 0.19), chest: move(this.body.chest, standing ? Math.max(0.75, Math.min(e.chest.y, 1.4)) : 0.21), head: move(this.body.head, standing ? Math.max(0.9, Math.min(e.head.y, 1.7)) : 0.25),
        handL: move(this.body.handL, standing ? Math.min(e.handL.y, 1.3) : 0.12, 0.92), handR: move(this.body.handR, standing ? Math.min(e.handR.y, 1.3) : 0.12, 0.92), footL: move(this.body.footL, 0.09), footR: move(this.body.footR, 0.09),
      };
      if (!standing) b.head.y = Math.max(b.head.y, b.chest.y + 0.04);
      if (this.td > 0.9) this.phase = 'down';
    }
  }
  /** [centre, radius, isHand] spheres used by the physics world */
  static readonly SPHERES = 21;
  spheres(out: { p: V3; r: number; hand: boolean }[]) {
    const b = this.body; let i = 0;
    const put = (p: V3, r: number, hand = false) => { const o = (out[i++] ??= { p, r, hand }); o.p = p; o.r = r; o.hand = hand; };
    put(b.pelvis, 0.17); put(lerp3(b.pelvis, b.chest, 0.5), 0.17); put(b.chest, 0.19); put(b.head, 0.13);
    const ax = b.chest.x - b.pelvis.x, ay = b.chest.y - b.pelvis.y, n = Math.hypot(ax, ay) || 1, sx = ay / n * 0.18, sy = -ax / n * 0.18;
    for (const L of [true, false]) {
      const sh = v3(b.chest.x + (L ? sx : -sx), b.chest.y + (L ? sy : -sy), b.chest.z), h = L ? b.handL : b.handR, f = L ? b.footL : b.footR;
      put(lerp3(sh, h, 0.3), 0.07); put(lerp3(sh, h, 0.6), 0.065); put(h, 0.125, true);
      for (const k of [0.25, 0.5, 0.75, 1]) put(lerp3(b.pelvis, f, k), 0.09);
    }
    return out;
  }
}
function mix(a: KeeperBody, b: KeeperBody, t: number): KeeperBody {
  const o = {} as KeeperBody; for (const k in a) o[k as keyof KeeperBody] = lerp3(a[k as keyof KeeperBody], b[k as keyof KeeperBody], t); return o;
}
