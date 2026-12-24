import { clamp, clamp01, gauss, lerp, smoothstep, pickWeighted, type Rng } from '../core/math';
import type { Kicker, KeeperStats } from '../data/roster';
import { SHOT_TYPES, SHOTS, type ShotType } from '../data/shots';
import { flyToPlane, type ShotInput } from './ball';
import type { Attempt, KeeperController } from './attempt';
import { v3 } from '../core/math';

export type Difficulty = 0 | 1 | 2 | 3;
/** 0..5 = left-low, left-high, centre-low, centre-high, right-low, right-high (kicker's view; left = -x) */
export type Zone = 0 | 1 | 2 | 3 | 4 | 5;
export const zoneOf = (x: number, y: number): Zone => ((x < -1.15 ? 0 : x > 1.15 ? 4 : 2) + (y > 1.15 ? 1 : 0)) as Zone;
export const zoneCenter = (z: Zone): [number, number] => [[-2.75, 0, 2.75][z >> 1], z & 1 ? 1.8 : 0.45];

export interface ShotRecord { zone: Zone; type: ShotType }
export interface AiLevel { learn: number; react: number; speed: number; guess: number; tell: number; noise: number; early: number }
export const AI_LEVELS: AiLevel[] = [
  { learn: 0.45, react: 1.12, speed: 0.93, guess: 0.72, tell: 0.05, noise: 0.36, early: 0 },
  { learn: 0.72, react: 0.95, speed: 1.05, guess: 0.8, tell: 0.14, noise: 0.24, early: 0.03 },
  { learn: 0.88, react: 0.85, speed: 1.12, guess: 0.85, tell: 0.24, noise: 0.17, early: 0.05 },
  { learn: 1, react: 0.76, speed: 1.2, guess: 0.88, tell: 0.36, noise: 0.12, early: 0.06 },
];
/** fractional difficulty (streaks, tournament rounds) */
export function levelAt(x: number): AiLevel { const c = clamp(x, 0, 3), i = Math.min(2, Math.floor(c)), a = AI_LEVELS[i], b = AI_LEVELS[i + 1], o = {} as AiLevel; for (const k in a) o[k as keyof AiLevel] = lerp(a[k as keyof AiLevel], b[k as keyof AiLevel], c - i); return o; }
const PRIOR = [0.24, 0.12, 0.09, 0.05, 0.26, 0.14];

/**
 * Tendency model: recency-weighted frequency + first-order transitions + streak detection.
 * Confidence is capped so a readable player is punished, but never perfectly countered.
 */
export function predictZones(h: readonly ShotRecord[], strength: number): number[] {
  const f = [0, 0, 0, 0, 0, 0], tr = [0, 0, 0, 0, 0, 0], n = h.length; if (!n) return PRIOR.slice();
  let sf = 0, st = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.86 ** (n - 1 - i); f[h[i].zone] += w; f[h[i].zone ^ 1] += w * 0.3; sf += w * 1.3;
    if (i && h[i - 1].zone === h[n - 1].zone) { const u = 0.92 ** (n - 1 - i); tr[h[i].zone] += u; st += u; }
  }
  let streak = 1; while (streak < n && h[n - 1 - streak].zone === h[n - 1].zone) streak++;
  const conf = strength * Math.min(1, n / 5), wt = st > 1.5 ? 0.4 : 0.15 * Math.min(1, st);
  const p = PRIOR.map((q, i) => { const l = (1 - wt) * f[i] / sf + wt * (st ? tr[i] / st : q); return lerp(q, l, conf * 0.85); });
  if (streak >= 2) p[h[n - 1].zone] += strength * 0.12 * Math.min(4, streak - 1);
  const s = p.reduce((a, b) => a + b, 0); let out = p.map(v => v / s);
  const m = Math.max(...out), CAP = 0.68; if (m > CAP) { const k = (1 - CAP) / (1 - m); out = out.map(v => (v === m ? CAP : v * k)); }
  return out;
}
export const chipRate = (h: readonly ShotRecord[]) => { const r = h.slice(-10); return r.length ? r.filter(s => s.type === 'chip').length / r.length : 0; };

export interface KeeperPlan { probs: number[]; zone: Zone; mode: 'guess' | 'read'; commit: number; shade: number }
/** CPU goalkeeper: decides before the kick, then reacts to what it can actually see (velocity, not spin). */
export class KeeperBrain implements KeeperController {
  plan: KeeperPlan; private reacted = false; private reactAt: number;
  constructor(stats: KeeperStats, private lv: AiLevel, history: readonly ShotRecord[], private rng: Rng, shot?: { zone: Zone; composure: number }) {
    const pred = stats.prediction / 100, probs = predictZones(history, clamp01(lv.learn * (0.5 + 0.6 * pred))), chips = chipRate(history);
    let mode: 'guess' | 'read' = rng() < lv.guess * (1 - 0.6 * chips) ? 'guess' : 'read', zone = pickWeighted(probs.map(p => p ** 1.25), rng) as Zone;
    // reading the run-up: only elite keepers, and calm kickers give little away
    if (shot && rng() < lv.tell * pred * (1.7 - 1.3 * shot.composure / 100)) { mode = 'guess'; zone = ((shot.zone & 6) | (zone & 1)) as Zone; }
    if (mode === 'guess' && zone >> 1 === 1) mode = 'read';
    const lean = probs[4] + probs[5] - probs[0] - probs[1];
    this.plan = { probs, zone, mode, commit: lerp(-0.06, -0.24, rng()) - lv.early + 0.1 * chips, shade: clamp(lean, -0.6, 0.6) * 0.42 };
    this.reactAt = lerp(0.33, 0.17, stats.reaction / 100) * lv.react * (0.92 + 0.16 * rng());
  }
  update(t: number, a: Attempt) {
    const k = a.keeper;
    if (k.phase === 'ready' && !a.launched) k.setShade(this.plan.shade);
    if (this.plan.mode === 'guess' && k.phase === 'ready' && t >= this.plan.commit) { const [x, y] = zoneCenter(this.plan.zone); k.dive(x + gauss(this.rng) * 0.25, y + gauss(this.rng) * 0.2); k.eta = 0.44 - t; }
    if (a.launched && !this.reacted && t >= this.reactAt) {
      this.reacted = true; const sp = a.spin, k2 = this.lv.learn * 0.95, e = flyToPlane(a.pos, a.vel, v3(sp.x * k2, sp.y * k2, sp.z * k2), 0.3); if (!e) return; // spin is only partly readable -> curve & knuckle deceive
      const n = this.lv.noise, x = e.p.x + gauss(this.rng) * n, y = Math.max(0.12, e.p.y + gauss(this.rng) * n * 0.6);
      if (k.phase === 'ready') k.dive(x, y); else k.adjust(x, y, 0.7 + 0.5 * this.lv.learn);
      k.eta = e.t;
    }
  }
}

/** Human goalkeeper: tap → short reflex latency → dive. */
export class PlayerKeeper implements KeeperController {
  tap: { x: number; y: number } | null = null; tapT = 0;
  private hold = -Infinity;
  constructor(private stats: KeeperStats) {}
  /** `hold`: a tap on the forecast ring is stored and the dive starts at the strike, so reacting early is never a mistake */
  press(x: number, y: number, t: number, hold = -Infinity) { if (!this.tap) { this.tap = { x, y }; this.tapT = t; this.hold = hold; } }
  update(t: number, a: Attempt) { if (this.tap && t >= this.hold && a.keeper.phase === 'ready' && t >= this.tapT + lerp(0.085, 0.01, this.stats.reaction / 100)) { a.keeper.dive(this.tap.x, this.tap.y); if (a.launched) this.pace(a); } else if (a.launched && a.keeper.phase === 'dive' && a.keeper.eta === null) this.pace(a); }
  private pace(a: Attempt) { const e = flyToPlane(a.pos, a.vel, v3(), 0.4); if (e) a.keeper.eta = e.t; }
}

/** CPU kicker: personal preferences, plus avoidance of the side you keep diving to. */
export class KickerBrain {
  constructor(private k: Kicker, private level: number, private rng: Rng) {}
  choose(dives: readonly Zone[]): ShotInput {
    const s = this.k.stats, r = this.rng, L = clamp01(this.level / 3), natural = this.k.foot === 'R' ? 0 : 4;
    const w = [0.22, 0.12, 0.07, 0.05, 0.22, 0.12]; w[natural] += 0.14; w[natural + 1] += 0.05;
    dives.slice(-4).forEach((z, i) => { const c = (z >> 1) * 2, k = 1 - L * 0.16 * (i + 1); w[c] *= k; w[c + 1] *= k; });
    const zone = pickWeighted(w, r) as Zone, side = (zone >> 1) - 1, high = zone & 1;
    const tw = SHOT_TYPES.map(t => ({ power: 0.3 + s.power / 250, curve: s.curve / 190, knuckle: L * s.power / 300, chip: side === 0 ? s.chip / 70 : 0.02, control: 0.5 - 0.25 * L }[t]));
    const type = SHOT_TYPES[pickWeighted(tw, r)], [lo, hi] = SHOTS[type].sweet;
    const edge = lerp(2.15, 3.0, L * 0.75 + r() * 0.25), x = side * edge + (side ? 0 : (r() - 0.5) * 0.8), y = high ? lerp(1.35, 1.95, r()) : lerp(0.25, 0.8, r());
    const p = lerp(lo, hi, r()) + (r() < 0.16 * (1.4 - s.composure / 100) ? 0.16 : 0) - (1 - L) * 0.22;
    return { type, x, y: type === 'chip' ? lerp(1.2, 1.9, r()) : y, power: clamp(p, 0.15, 1), bend: x > 0 ? 1 : -1 };
  }
  /** changes sides if the keeper leaves too early */
  static punish(i: ShotInput, diveX: number, rng: Rng, level: number): ShotInput {
    return Math.sign(i.x) === Math.sign(diveX) && Math.abs(i.x) > 1 && rng() < 0.15 + 0.25 * level ? { ...i, x: -i.x, bend: -i.bend as 1 | -1 } : i;
  }
}

/** GK mode, per level: when the forecast ring appears (s, relative to the strike), time dilation from then on, tap assistance, ring error (m). */
export const GK_SPEED = 1.25;
const GK = { ring: [-0.13, -0.11, -0.09, -0.03], slow: [0.34, 0.39, 0.46, 0.68], assist: [0.85, 0.78, 0.74, 0.74], error: [0.3, 0.4, 0.5, 0.6] };
const byLevel = (a: number[], lv: number) => { const c = clamp(lv, 0, 3), i = Math.min(2, Math.floor(c)); return lerp(a[i], a[i + 1], c - i); };
export const gkSlow = (lv: number) => byLevel(GK.slow, lv);
/** seconds before the strike at which the ring appears (negative: after it); a keeper with better prediction sees it a little sooner */
export const gkLead = (lv: number, prediction: number) => (prediction - 75) / 100 * 0.12 - byLevel(GK.ring, lv);
export const gkError = (lv: number, prediction: number) => byLevel(GK.error, lv) * lerp(1.4, 0.6, prediction / 100);
/** leaving earlier than this (s) lets the kicker see it and change sides */
export const GK_EARLY = -0.3;
/** pulls an imprecise tap towards the ball; taps on the wrong side get no help */
export function assistTap(tap: { x: number; y: number }, ball: { x: number; y: number }, lv: number) { const d = Math.hypot(tap.x - ball.x, (tap.y - ball.y) * 0.7), k = byLevel(GK.assist, lv) * (1 - smoothstep(1.3, 2.6, d)); return { x: lerp(tap.x, ball.x, k), y: lerp(tap.y, ball.y, k) }; }
