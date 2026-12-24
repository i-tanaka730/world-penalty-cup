import { makeRng } from '../src/core/math';
import { KEEPERS, KICKERS } from '../src/data/roster';
import { AI_LEVELS, KeeperBrain, type ShotRecord, zoneOf } from '../src/sim/ai';
import { Attempt, type Outcome } from '../src/sim/attempt';
import { makeLaunch, type ShotInput } from '../src/sim/ball';
import { KeeperMotion } from '../src/sim/keeper';
import { appendFileSync } from 'node:fs';
/** balance tables: BALANCE_LOG=file npx vitest run */
export const report = (title: string, rows: Record<string, unknown>) => { const f = process.env.BALANCE_LOG; if (f) appendFileSync(f, `\n${title}\n` + Object.entries(rows).map(([k, v]) => k.padEnd(20) + JSON.stringify(v)).join('\n') + '\n'); };
export function playShot(i: ShotInput, seed: number, level: number, hist: ShotRecord[], kicker = KICKERS[0], keeper = KEEPERS[0]): Outcome {
  const r = makeRng(seed), lv = AI_LEVELS[level], k = new KeeperMotion(keeper.stats, keeper.height, lv.speed);
  const a = new Attempt(k, new KeeperBrain(keeper.stats, lv, hist, r, { zone: zoneOf(i.x, i.y), composure: kicker.stats.composure }), r, -0.5);
  while (a.t < 0) a.step();
  a.launch(makeLaunch(i, kicker.stats, 0.2, r)); while (!a.outcome) a.step();
  const o = a.outcome; a.dispose(); return o;
}
export const rate = (n: number, f: (s: number) => Outcome) => { const c = { goal: 0, save: 0, catch: 0, miss: 0, post: 0 }; for (let s = 0; s < n; s++) c[f(s * 7919 + 13)]++; return { ...c, g: c.goal / n, sv: (c.save + c.catch) / n }; };
