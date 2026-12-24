import { beforeAll, expect, it } from 'vitest';
import { KICKERS } from '../src/data/roster';
import { SHOT_TYPES, type ShotType } from '../src/data/shots';
import { initPhysics } from '../src/sim/attempt';
import { gaugeTime, sweetFor } from '../src/sim/ball';
import { gauss, makeRng } from '../src/core/math';
import { playShot, rate, report } from './helpers';

beforeAll(() => initPhysics());
const N = 60;
const corner = (type: ShotType, power: number, lv: number, x = 2.9, y = 0.45, k = KICKERS[0]) => rate(N, s => playShot({ type, x: s % 2 ? x : -x, y, power, bend: s % 2 ? 1 : -1 }, s, lv, [], k));
it('shot types and difficulty levels are balanced', () => {
  const rows: Record<string, { g: number }> = {};
  for (const t of SHOT_TYPES) for (const lv of [0, 1, 2, 3]) rows[`${t} L${lv}`] = corner(t, t === 'chip' ? 0.5 : 0.7, lv);
  rows['power max L1'] = corner('power', 1, 1); rows['weak control L1'] = corner('control', 0.05, 1);
  rows['centre power L1'] = rate(N, s => playShot({ type: 'power', x: 0, y: 1, power: 0.7, bend: 1 }, s, 1, [])); rows['centre chip L1'] = rate(N, s => playShot({ type: 'chip', x: 0, y: 1.6, power: 0.5, bend: 1 }, s, 1, []));
  rows['top corner L3'] = corner('power', 0.7, 3, 3.1, 2.0); rows['HAAG power L1'] = corner('power', 0.7, 1, 2.9, 0.45, KICKERS[2]);
  report('kick', rows); const g = (k: string) => rows[k].g;
  expect(g('control L0')).toBeGreaterThan(g('control L3')); expect(g('power L1')).toBeGreaterThan(0.55); expect(g('power L3')).toBeGreaterThan(0.4); expect(g('power max L1')).toBeLessThan(g('power L1') - 0.1);
}, 60000);

it('missing the gold zone sends the ball astray', () => {
  const at = (lv: number, d: number) => rate(120, s => { const sweet = sweetFor('power', lv), p = d < 0 ? sweet[0] + d : d > 0 ? sweet[1] + d : (sweet[0] + sweet[1]) / 2; return playShot({ type: 'power', x: s % 2 ? 2.8 : -2.8, y: 0.6, power: p, bend: 1, sweet }, s, lv, []); }).g;
  // a human presses with ~45 ms of timing error
  const human = [0, 1, 2, 3].map(lv => rate(200, s => { const r = makeRng(s + 5), type = SHOT_TYPES[s % 5], sweet = sweetFor(type, lv), chip = type === 'chip'; return playShot({ type, x: chip ? 0 : s % 2 ? 2.8 : -2.8, y: chip ? 1.6 : 0.6, power: (sweet[0] + sweet[1]) / 2 + gauss(r) * 0.045 / gaugeTime(lv), bend: s % 2 ? 1 : -1, sweet }, s, lv, []); }).g);
  report('gauge', { 'gold L1': at(1, 0), 'just over': at(1, 0.03), over: at(1, 0.12), 'just under': at(1, -0.03), under: at(1, -0.15), human }); expect(at(1, 0.12)).toBeLessThan(0.12); expect(at(1, -0.15)).toBeLessThan(0.3);
  expect(human[0]).toBeGreaterThan(0.6); expect(human[1]).toBeLessThan(0.68); expect(human[3]).toBeLessThan(0.42); expect(human[3]).toBeGreaterThan(0.15);
}, 60000);
