export type Side = 'home' | 'away';
export interface KickResult { side: Side; goal: boolean }
/** Pure shoot-out rules: best of five, early finish, then sudden death. */
export class Shootout {
  kicks: KickResult[] = [];
  constructor(readonly first: Side = 'home', readonly rounds = 5) {}
  get next(): Side { return this.kicks.length % 2 === 0 ? this.first : this.first === 'home' ? 'away' : 'home'; }
  of(s: Side) { return this.kicks.filter(k => k.side === s); }
  score(s: Side) { return this.of(s).filter(k => k.goal).length; }
  get suddenDeath() { return this.kicks.length >= this.rounds * 2; }
  get winner(): Side | null {
    const h = this.score('home'), a = this.score('away'), nh = this.of('home').length, na = this.of('away').length;
    if (nh >= this.rounds && na >= this.rounds) return nh === na && h !== a ? (h > a ? 'home' : 'away') : null;
    if (h > a + this.rounds - na) return 'home'; if (a > h + this.rounds - nh) return 'away'; return null;
  }
  add(goal: boolean) { if (!this.winner) this.kicks.push({ side: this.next, goal }); }
  /** 0..1 – how much hangs on the upcoming kick */
  get pressure() {
    const base = Math.min(0.5, this.kicks.length * 0.055); const s = this.next;
    const wins = (goal: boolean) => { const c = new Shootout(this.first, this.rounds); c.kicks = [...this.kicks, { side: s, goal }]; return c.winner; };
    return wins(true) || wins(false) ? 1 : this.suddenDeath ? 0.8 : base;
  }
  /** what is at stake, for the on-screen banner */
  get stake(): 'win' | 'survive' | null {
    const s = this.next, t = (g: boolean) => { const c = new Shootout(this.first, this.rounds); c.kicks = [...this.kicks, { side: s, goal: g }]; return c.winner; };
    return t(true) === s ? 'win' : t(false) && t(false) !== s ? 'survive' : null;
  }
}
