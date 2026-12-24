import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/math';
import { type Backend, merge, Save } from '../src/core/save';
import { advance, alive, createTournament, opponent } from '../src/core/tournament';
const mem = (s: string | null = null): Backend & { s: string | null } => ({ s, read() { return this.s; }, write(x) { this.s = x; } });
describe('save', () => {
  it('survives corrupt, old and hostile data', () => { for (const s of ['{', 'null', '[]', '{"settings":5,"stats":{"goals":"x"},"tournament":{"teams":["zzz"]},"profile":{"kicker":"nope","kit":"gold"}}']) { const d = new Save(mem(s)).data; expect(d.settings.sfx).toBe(0.85); expect(d.stats.goals).toBe(0); expect(d.profile.kicker).toBe('k01'); expect(d.profile.kit).toBe(''); expect(d.tournament).toBeNull(); } expect(merge({ a: 1, b: { c: 2 } }, { b: { c: 9 } })).toEqual({ a: 1, b: { c: 9 } }); });
  it('persists progress, streaks, achievements and unlocks once', () => {
    const be = mem(), s = new Save(be); for (let i = 0; i < 5; i++) s.shot({ zone: 0, type: 'curve' }, true, false); const n = s.news(); expect(n.some(x => x.name === '最初の一歩')).toBe(true); expect(n.some(x => x.name === '止まらない男')).toBe(true); expect(s.news()).toEqual([]);
    s.shot({ zone: 0, type: 'curve' }, false, false); const r = new Save(be); expect(r.data.stats).toMatchObject({ shots: 6, goals: 5, streak: 0, bestStreak: 5 }); expect(r.data.shots.length).toBe(6); expect(r.news()).toEqual([]);
  });
  it('ranks scores', () => { const s = new Save(mem()); expect(s.rank('gk', 100, 1, 'g01')).toBe(1); expect(s.rank('gk', 300, 3, 'g01')).toBe(1); expect(s.rank('gk', 200, 2, 'g01')).toBe(2); expect(s.data.stats.gkBest).toBe(3); });
});
it('tournament: win four times to be champion, lose once to be out', () => {
  for (let seed = 1; seed < 40; seed++) { const r = makeRng(seed), t = createTournament('jpn', 1, r); expect(new Set(t.teams).size).toBe(16); for (let k = 0; k < 4; k++) { expect(alive(t)).toContain('jpn'); expect(opponent(t)).not.toBe('jpn'); const l = alive(t).length, x = advance(t, 4, 3, r); expect(alive(t).length).toBe(l / 2); expect(x).toBe(k === 3 ? 'champion' : 'next'); } expect(alive(t)).toEqual(['jpn']); }
  const r = makeRng(3), t = createTournament('bra', 0, r); expect(advance(t, 2, 4, r)).toBe('out'); expect(alive(t)).not.toContain('bra');
});
