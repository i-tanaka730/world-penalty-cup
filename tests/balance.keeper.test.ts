import { beforeAll, expect, it } from 'vitest';
import { gauss, makeRng, type Rng } from '../src/core/math';
import { KEEPERS, KICKERS } from '../src/data/roster';
import { assistTap, GK_SPEED, gkError, gkLead, gkSlow, KickerBrain, PlayerKeeper } from '../src/sim/ai';
import { Attempt, initPhysics } from '../src/sim/attempt';
import { makeLaunch } from '../src/sim/ball';
import { KeeperMotion } from '../src/sim/keeper';
import { rate, report } from './helpers';

beforeAll(() => initPhysics());
const play = (lv: number, how: (r: Rng, ball: { x: number; y: number }, lead: number, err: number) => { at: number; x: number; y: number; ring: boolean }) => rate(160, s => {
  const r = makeRng(s), kk = KICKERS[s % KICKERS.length], gk = KEEPERS[s % 2], p = gk.stats.prediction, i = new KickerBrain(kk, lv, r).choose([]), pk = new PlayerKeeper(gk.stats), a = new Attempt(new KeeperMotion(gk.stats, gk.height, GK_SPEED), pk, r, -0.5), l = makeLaunch(i, kk.stats, 0.2, r), h = how(r, l.aim, gkLead(lv, p), gkError(lv, p));
  while (!a.outcome) { if (a.t >= 0 && !a.launched) a.launch(l); if (a.t >= h.at && !pk.tap) { const g = assistTap(h, l.aim, lv); pk.press(g.x, g.y, a.t, h.ring ? -0.03 : undefined); } a.step(); } const o = a.outcome; a.dispose(); return o;
}).sv;
/** reacts to the ring after `sec` of real time, taps within about half a metre */
const react = (lv: number, sec: number) => play(lv, (r, b, lead, err) => ({ at: -lead + (sec + gauss(r) * 0.07) * gkSlow(lv), x: b.x + gauss(r) * (err * 0.6 + 0.4), y: b.y + gauss(r) * (err * 0.35 + 0.3), ring: true }));
/** picks a side blindly just before the strike */
const guess = (lv: number) => play(lv, r => ({ at: -0.05, x: [-2.4, 2.4, 0][Math.floor(r() * 2.3)], y: 0.5 + r() * 0.8, ring: false }));
it('goalkeeping: easy is forgiving, legend is half guesswork', () => {
  const L = [0, 1, 2, 3], q = L.map(l => react(l, 0.38)), n = L.map(l => react(l, 0.5)), s = L.map(l => react(l, 0.7)), g = L.map(guess); report('keeper', { 'quick 0.38s': q, 'normal 0.5s': n, 'slow 0.7s': s, guess: g });
  expect(n[0]).toBeGreaterThan(0.6); expect(n[1]).toBeGreaterThan(0.35); expect(n[1]).toBeLessThan(0.65); expect(n[3]).toBeLessThan(0.15); expect(g[3]).toBeGreaterThan(n[3]); expect(g[3]).toBeLessThan(0.4); for (const l of [0, 1, 2]) expect(n[l]).toBeGreaterThan(n[l + 1]);
}, 60000);
