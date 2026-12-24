import { beforeAll, describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/math';
import { SHOT_TYPES, type ShotType } from '../src/data/shots';
import { predictZones, type ShotRecord } from '../src/sim/ai';
import { initPhysics } from '../src/sim/attempt';
import { BALL_R, flyToPlane, makeLaunch, NO_FLUTTER, SPOT_Z } from '../src/sim/ball';
import { Shootout } from '../src/sim/match';

beforeAll(() => initPhysics());
const perfect = { power: 100, accuracy: 100, curve: 100, composure: 100, chip: 100 };

describe('ball', () => {
  it('solver lands the spin-affected ball on target', () => {
    for (const type of SHOT_TYPES) for (const [x, y] of [[-3.2, 0.3], [0, 1.2], [3.1, 2.1]]) {
      const l = makeLaunch({ type, x, y, power: 0.6, bend: 1 }, perfect, 0, makeRng(3)); const e = flyToPlane({ x: 0, y: BALL_R, z: SPOT_Z }, l.v, l.w, 0, NO_FLUTTER)!;
      expect(Math.hypot(e.p.x - l.aim.x, e.p.y - l.aim.y)).toBeLessThan(0.08);
    }
  });
  it('shot types really differ', () => {
    const mid = (type: ShotType) => { const tr: { x: number; y: number; z: number }[] = []; const l = makeLaunch({ type, x: 2.5, y: 1, power: 0.65, bend: 1 }, perfect, 0, makeRng(5)); flyToPlane({ x: 0, y: BALL_R, z: SPOT_Z }, l.v, l.w, 0, l.flutter, 0, tr); return { apex: Math.max(...tr.map(p => p.y)), dev: Math.max(...tr.map(p => Math.abs(p.x - l.aim.x * (1 - p.z / SPOT_Z)))), t: l.time }; };
    const m = Object.fromEntries(SHOT_TYPES.map(t => [t, mid(t)])); 
    expect(m.curve.dev).toBeGreaterThan(m.power.dev * 3); expect(m.chip.apex).toBeGreaterThan(1.8); expect(m.power.t).toBeLessThan(m.control.t); expect(m.chip.t).toBeGreaterThan(0.8);
  });
});

describe('prediction', () => {
  it('learns repetition but stays capped', () => {
    const same = Array<ShotRecord>(8).fill({ zone: 4, type: 'power' });
    expect(predictZones(same, 1)[4]).toBeGreaterThan(0.5); expect(Math.max(...predictZones(same, 1))).toBeLessThanOrEqual(0.6801);
  });
});

describe('shootout', () => {
  const run = (s: string) => { const m = new Shootout(); for (const c of s) m.add(c === 'o'); return m; };
  it('finishes early, draws go to sudden death', () => {
    expect(run('oxoxox').winner).toBe('home'); expect(run('oooooooooo').winner).toBeNull(); expect(run('oooooooooo').suddenDeath).toBe(true);
    expect(run('ooooooooooox').winner).toBe('home'); expect(run('ooooooooooo').winner).toBeNull(); expect(run('ooooooooooxo').winner).toBe('away'); expect(run('ooooooooox').winner).toBe('home');
  });
});
