import { NATIONS, KICKERS, KEEPERS, SPECIAL_KITS, STADIUMS, type UnlockRule } from '../data/roster';
import type { ShotRecord, Zone, Difficulty } from '../sim/ai';
import type { ShotType } from '../data/shots';
import type { Quality } from '../gfx/engine';

export interface Stats { matches: number; wins: number; losses: number; shots: number; goals: number; faced: number; saves: number; streak: number; bestStreak: number; saveStreak: number; bestSaveStreak: number; challengeBest: number; gkBest: number; cups: number; suddenWins: number; perfect: number; corners: number; goalsBy: Record<ShotType, number>; stadiums: string[] }
export interface RankRow { score: number; detail: number; who: string; date: number }
export interface TournamentState { teams: string[]; round: number; results: { a: string; b: string; sa: number; sb: number }[][]; difficulty: Difficulty; nation: string }
export interface SaveData {
  v: 1; settings: { bgm: number; sfx: number; quality: 'auto' | Quality; difficulty: Difficulty; vibration: boolean; showFps: boolean };
  profile: { kicker: string; keeper: string; nation: string; kit: string; stadium: string; title: string };
  stats: Stats; achievements: Record<string, number>; seen: string[]; rank: { challenge: RankRow[]; gk: RankRow[] }; shots: ShotRecord[]; dives: Zone[]; tournament: TournamentState | null; cups: { date: number; nation: string; place: string }[]; tutorial: { kick: boolean; keep: boolean };
}
const fresh = (): SaveData => ({
  v: 1, settings: { bgm: 0.55, sfx: 0.85, quality: 'auto', difficulty: 1, vibration: true, showFps: false }, profile: { kicker: 'k01', keeper: 'g01', nation: 'jpn', kit: '', stadium: 'sakura', title: '' },
  stats: { matches: 0, wins: 0, losses: 0, shots: 0, goals: 0, faced: 0, saves: 0, streak: 0, bestStreak: 0, saveStreak: 0, bestSaveStreak: 0, challengeBest: 0, gkBest: 0, cups: 0, suddenWins: 0, perfect: 0, corners: 0, goalsBy: { power: 0, curve: 0, knuckle: 0, chip: 0, control: 0 }, stadiums: [] },
  achievements: {}, seen: [], rank: { challenge: [], gk: [] }, shots: [], dives: [], tournament: null, cups: [], tutorial: { kick: false, keep: false },
});
const KEY = 'wpc.save.v1', isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** keeps defaults for anything missing or of the wrong type, so old/corrupt saves never crash the game */
export function merge<T>(base: T, got: unknown): T {
  if (isObj(base) && !isObj(got)) return base; if (!isObj(base) || !isObj(got)) return (Array.isArray(base) ? Array.isArray(got) : base === null || typeof base === typeof got) && got !== undefined ? (got as T) : base;
  const o: Record<string, unknown> = { ...base }; for (const k in got) o[k] = k in base ? merge((base as Record<string, unknown>)[k], got[k]) : got[k]; return o as T;
}
/** storage backend is swappable (IndexedDB / cloud) without touching game code */
export interface Backend { read(): string | null; write(s: string): void }
const local: Backend = { read: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, write: s => { try { localStorage.setItem(KEY, s); } catch { /* private mode / quota: play on without persistence */ } } };

export interface Achievement { id: string; name: string; desc: string; title?: string; test: (s: Stats) => boolean }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', name: '最初の一歩', desc: '初めてゴールを決める', title: 'ルーキー', test: s => s.goals >= 1 },
  { id: 'wall', name: '守護神の目覚め', desc: '初めてセーブする', title: '門番', test: s => s.saves >= 1 },
  { id: 'win', name: '歓喜の輪', desc: 'PK戦に初勝利', title: '勝負師', test: s => s.wins >= 1 },
  { id: 'streak5', name: '止まらない男', desc: '5本連続でゴール', title: 'スナイパー', test: s => s.bestStreak >= 5 },
  { id: 'streak10', name: '伝説の右足', desc: '10本連続でゴール', title: '伝説のキッカー', test: s => s.bestStreak >= 10 },
  { id: 'save3', name: '三重の壁', desc: '3本連続でセーブ', title: '鉄壁', test: s => s.bestSaveStreak >= 3 },
  { id: 'save30', name: '百戦の守護者', desc: '通算30セーブ', title: '守護神', test: s => s.saves >= 30 },
  { id: 'chip', name: 'あざ笑うループ', desc: 'チップシュートで5ゴール', title: '魔術師', test: s => s.goalsBy.chip >= 5 },
  { id: 'curve', name: '虹を描く者', desc: 'カーブシュートで10ゴール', title: '軌道の芸術家', test: s => s.goalsBy.curve >= 10 },
  { id: 'knuckle', name: '揺れる弾丸', desc: '無回転シュートで10ゴール', title: '無回転の使い手', test: s => s.goalsBy.knuckle >= 10 },
  { id: 'all', name: '五つの刃', desc: '全種類のシュートでゴール', title: '千両役者', test: s => Object.values(s.goalsBy).every(n => n > 0) },
  { id: 'corner', name: '針の穴', desc: 'ゴール四隅ぎりぎりに10本決める', title: '精密機械', test: s => s.corners >= 10 },
  { id: 'perfect', name: '完全試合', desc: '全キック成功でPK戦に勝利', title: 'パーフェクト', test: s => s.perfect >= 1 },
  { id: 'sudden', name: '極限の先へ', desc: 'サドンデスを制する', title: '不屈の心', test: s => s.suddenWins >= 1 },
  { id: 'world', name: '世界を巡る', desc: '4つのスタジアムでプレー', title: '旅人', test: s => s.stadiums.length >= 4 },
  { id: 'cup', name: '世界の頂点', desc: 'トーナメント優勝', title: '世界王者', test: s => s.cups >= 1 },
  { id: 'cup3', name: '黄金時代', desc: 'トーナメントを3回制覇', title: '生ける伝説', test: s => s.cups >= 3 },
];
export const RULE_TEXT: Record<UnlockRule['stat'], (n: number) => string> = { goals: n => `通算${n}ゴール`, saves: n => `通算${n}セーブ`, wins: n => `PK戦で${n}勝`, cups: n => (n > 1 ? `トーナメント${n}回優勝` : 'トーナメント優勝'), bestStreak: n => `${n}本連続ゴール`, bestSaveStreak: n => `${n}本連続セーブ`, gkBest: n => `GKチャレンジで${n}セーブ` };
export interface News { kind: 'achievement' | 'kicker' | 'keeper' | 'kit' | 'stadium'; name: string; sub: string }

export class Save {
  data: SaveData;
  constructor(private be: Backend = local) { let got: unknown = null; try { got = JSON.parse(be.read() ?? 'null'); } catch { /* corrupt -> defaults */ } this.data = merge(fresh(), got); this.sanitize(); }
  private sanitize() { const p = this.data.profile; if (!KICKERS.some(k => k.id === p.kicker && this.open(k.unlock))) p.kicker = 'k01'; if (!KEEPERS.some(k => k.id === p.keeper && this.open(k.unlock))) p.keeper = 'g01'; if (!NATIONS.some(n => n.id === p.nation)) p.nation = 'jpn'; if (!STADIUMS.some(s => s.id === p.stadium && this.open(s.unlock))) p.stadium = 'sakura'; if (p.kit && !SPECIAL_KITS.some(k => k.id === p.kit && this.open(k.unlock))) p.kit = ''; const t = this.data.tournament; if (t && (!Array.isArray(t.teams) || t.teams.some(x => !NATIONS.some(n => n.id === x)))) this.data.tournament = null; }
  commit() { this.be.write(JSON.stringify(this.data)); }
  reset() { const s = this.data.settings; this.data = fresh(); this.data.settings = s; this.commit(); }
  open(u?: UnlockRule) { return !u || this.data.stats[u.stat] >= u.value; }
  progress(u: UnlockRule) { return Math.min(this.data.stats[u.stat], u.value); }

  shot(r: ShotRecord, goal: boolean, corner: boolean) { const s = this.data.stats; s.shots++; if (goal) { s.goals++; s.goalsBy[r.type]++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); if (corner) s.corners++; } else s.streak = 0; this.data.shots = [...this.data.shots, r].slice(-40); this.commit(); }
  keep(saved: boolean, dive: Zone | null) { const s = this.data.stats; s.faced++; if (saved) { s.saves++; s.saveStreak++; s.bestSaveStreak = Math.max(s.bestSaveStreak, s.saveStreak); } else s.saveStreak = 0; if (dive !== null) this.data.dives = [...this.data.dives, dive].slice(-20); this.commit(); }
  match(win: boolean, sudden: boolean, perfect: boolean) { const s = this.data.stats; s.matches++; if (win) { s.wins++; if (sudden) s.suddenWins++; if (perfect) s.perfect++; } else s.losses++; this.commit(); }
  visit(id: string) { const s = this.data.stats; if (!s.stadiums.includes(id)) { s.stadiums.push(id); this.commit(); } }
  rank(mode: 'challenge' | 'gk', score: number, detail: number, who: string) { if (mode === 'challenge') this.data.stats.challengeBest = Math.max(this.data.stats.challengeBest, score); else this.data.stats.gkBest = Math.max(this.data.stats.gkBest, detail); const row = { score, detail, who, date: Date.now() }, l = [...this.data.rank[mode], row].sort((a, b) => b.score - a.score).slice(0, 10); this.data.rank[mode] = l; this.commit(); return l.indexOf(row) + 1; }

  /** newly earned achievements / unlocks since the last call */
  news(): News[] {
    const d = this.data, out: News[] = []; for (const a of ACHIEVEMENTS) if (!d.achievements[a.id] && a.test(d.stats)) { d.achievements[a.id] = Date.now(); if (a.title) d.profile.title = a.title; out.push({ kind: 'achievement', name: a.name, sub: a.title ? `称号「${a.title}」を獲得` : a.desc }); }
    const chk = (kind: News['kind'], l: { id: string; name: string; unlock?: UnlockRule }[], sub: string) => { for (const x of l) if (x.unlock && !d.seen.includes(x.id) && this.open(x.unlock)) { d.seen.push(x.id); out.push({ kind, name: x.name, sub }); } };
    chk('kicker', KICKERS, '新キッカー解放'); chk('keeper', KEEPERS, '新GK解放'); chk('kit', SPECIAL_KITS, '新ユニフォーム解放'); chk('stadium', STADIUMS, '新スタジアム解放'); if (out.length) this.commit(); return out;
  }
}
