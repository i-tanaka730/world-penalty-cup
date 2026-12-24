import { beforeAll, expect, it } from 'vitest';
import type { ShotRecord } from '../src/sim/ai';
import { initPhysics } from '../src/sim/attempt';
import { playShot, rate, report } from './helpers';

beforeAll(() => initPhysics());
it('repeating a corner is punished, switching is rewarded', () => {
  const same = Array<ShotRecord>(8).fill({ zone: 4, type: 'power' }), mixed = [0, 4, 1, 2, 5, 0, 4, 1].map(zone => ({ zone, type: 'power' }) as ShotRecord);
  const shot = (h: ShotRecord[], x: number) => rate(140, s => playShot({ type: 'power', x, y: 0.45, power: 0.68, bend: 1 }, s, 2, h));
  const a = shot(same, 2.8), b = shot(mixed, 2.8), c = shot(same, -2.8); report('ai', { repeat: a, mixed: b, switch: c });
  expect(a.g).toBeLessThan(b.g - 0.08); expect(c.g).toBeGreaterThan(b.g);
}, 60000);
