import { NATIONS, nation } from '../data/roster';
import { type Rng } from './math';
import type { TournamentState } from './save';
import type { Difficulty } from '../sim/ai';
import { Shootout } from '../sim/match';

export const ROUNDS = ['ラウンド16', '準々決勝', '準決勝', '決勝'];
export const ROUND_STADIUMS = ['sakura', 'crown', 'jewel', 'corona'];
export function createTournament(me: string, difficulty: Difficulty, r: Rng): TournamentState {
  const o = NATIONS.map(n => n.id).filter(i => i !== me); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return { teams: [me, ...o.slice(0, 15)], round: 0, results: [], difficulty, nation: me };
}
/** teams still alive entering the given round, in bracket order */
export function alive(t: TournamentState, round = t.round): string[] { let l = t.teams; for (let i = 0; i < round; i++) l = t.results[i].map(m => (m.sa > m.sb ? m.a : m.b)); return l; }
export const opponent = (t: TournamentState) => { const l = alive(t), i = l.indexOf(t.nation); return l[i ^ 1]; };
function simulate(a: string, b: string, r: Rng) { const p = (x: string) => 0.55 + nation(x).rank / 400, m = new Shootout(r() < 0.5 ? 'home' : 'away'); while (!m.winner) m.add(r() < p(m.next === 'home' ? a : b)); return { a, b, sa: m.score('home'), sb: m.score('away') }; }
/** stores my result, simulates the rest of the round */
export function advance(t: TournamentState, mine: number, theirs: number, r: Rng): 'out' | 'next' | 'champion' {
  const l = alive(t), res: TournamentState['results'][number] = []; for (let i = 0; i < l.length; i += 2) res.push(l[i] === t.nation ? { a: l[i], b: l[i + 1], sa: mine, sb: theirs } : l[i + 1] === t.nation ? { a: l[i], b: l[i + 1], sa: theirs, sb: mine } : simulate(l[i], l[i + 1], r));
  t.results.push(res); t.round++; return mine < theirs ? 'out' : t.round >= 4 ? 'champion' : 'next';
}
