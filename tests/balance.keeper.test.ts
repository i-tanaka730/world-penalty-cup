import { beforeAll, expect, it } from 'vitest';
import { gauss, makeRng } from '../src/core/math';
import { KEEPERS, KICKERS } from '../src/data/roster';
import { assistTap, GK_SLOW, GK_SPEED, gkError, gkLead, gkSlow, KickerBrain, PlayerKeeper } from '../src/sim/ai';
import { Attempt, initPhysics } from '../src/sim/attempt';
import { makeLaunch } from '../src/sim/ball';
import { KeeperMotion } from '../src/sim/keeper';
import { rate, report } from './helpers';

beforeAll(() => initPhysics());
/** react = wall-clock seconds after the strike; aim noise models an imprecise thumb */
const human = (lv: number, react: number) => rate(70, s => {
  const r = makeRng(s), kk = KICKERS[s % KICKERS.length], gk = KEEPERS[s % 2], i = new KickerBrain(kk, lv, r).choose([]), pk = new PlayerKeeper(gk.stats), a = new Attempt(new KeeperMotion(gk.stats, gk.height, GK_SPEED), pk, r, -0.5), l = makeLaunch(i, kk.stats, 0.2, r);
  while (!a.outcome) { if (a.t >= 0 && !a.launched) a.launch(l); if (a.t >= react * GK_SLOW[lv]) pk.press(l.aim.x + (r() - 0.5) * 0.7, l.aim.y + (r() - 0.5) * 0.6, a.t); a.step(); } const o = a.outcome; a.dispose(); return o;
});
it('a human keeper is rewarded for quick, accurate taps', () => {
  const rows: Record<string, { g: number; sv: number }> = {};
  for (const lv of [0, 1, 2, 3]) for (const react of [0, 0.25, 0.5]) rows[`L${lv} tap ${react}s`] = human(lv, react);
  report('gk', rows); expect(rows['L0 tap 0.25s'].sv).toBeGreaterThan(0.5); expect(rows['L1 tap 0s'].sv).toBeGreaterThan(rows['L1 tap 0.5s'].sv); expect(rows['L3 tap 0s'].sv).toBeGreaterThan(0.28);
}, 60000);

/** average player: sees the ring, needs ~0.5 s of real time, taps within about half a metre of it */
const player = (lv: number, react: number) => rate(100, s => {
  const r = makeRng(s), kk = KICKERS[s % KICKERS.length], gk = KEEPERS[s % 2], p = gk.stats.prediction, i = new KickerBrain(kk, lv, r).choose([]), pk = new PlayerKeeper(gk.stats), lead = gkLead(lv, p), err = gkError(lv, p), a = new Attempt(new KeeperMotion(gk.stats, gk.height, GK_SPEED), pk, r, -0.5), l = makeLaunch(i, kk.stats, 0.2, r);
  const at = -lead + (react + gauss(r) * 0.1) * gkSlow(lv), tap = { x: l.aim.x + gauss(r) * (err * 0.6 + 0.45), y: l.aim.y + gauss(r) * (err * 0.35 + 0.35) };
  while (!a.outcome) { if (a.t >= 0 && !a.launched) a.launch(l); if (a.t >= at && !pk.tap) { const g = assistTap(tap, l.aim, lv); pk.press(g.x, g.y, a.t, -0.03); } a.step(); } const o = a.outcome; a.dispose(); return o;
});
it('an average player can save on every level, and harder levels stay harder', () => {
  const v = [0, 1, 2, 3].map(l => player(l, 0.5).sv), slow = [0, 1, 2, 3].map(l => player(l, 0.8).sv); report('average player', { 'react 0.5s': v, 'react 0.8s': slow });
  expect(v[0]).toBeGreaterThan(0.65); expect(v[1]).toBeGreaterThan(0.5); expect(v[3]).toBeGreaterThan(0.2); expect(v[3]).toBeLessThan(0.55); expect(v[0]).toBeGreaterThan(v[2]); expect(v[1]).toBeGreaterThan(v[3]);
}, 60000);
