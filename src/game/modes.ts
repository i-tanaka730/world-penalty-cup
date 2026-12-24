import type { Audio } from '../audio/audio';
import { makeRng } from '../core/math';
import type { Save } from '../core/save';
import { advance, opponent, ROUND_STADIUMS } from '../core/tournament';
import { findKit, KEEPERS, type Keeper, KICKERS, type Kicker, type Kit, type Nation, nation, NATIONS } from '../data/roster';
import { SHOT_TYPES } from '../data/shots';
import { t } from '../i18n';
import { type Difficulty, zoneOf } from '../sim/ai';
import { Shootout } from '../sim/match';
import type { Hud } from '../ui/hud';
import type { KickResult, Stage } from './stage';

export interface MatchSummary { mode: 'pk' | 'cup' | 'challenge' | 'gk'; win: boolean; title: string; sub: string; rows: [string, string | number][]; home?: Nation; away?: Nation; match?: Shootout; rank?: number; record?: boolean; cup?: 'out' | 'next' | 'champion' }
interface Ctx { stage: Stage; hud: Hud; save: Save; audio: Audio }
const pick = <T,>(a: readonly T[], r = Math.random) => a[Math.floor(r() * a.length)];
const me = (s: Save) => { const p = s.data.profile; return { kicker: KICKERS.find(k => k.id === p.kicker)!, keeper: KEEPERS.find(k => k.id === p.keeper)!, nation: nation(p.nation), kit: findKit(p.kit, p.nation) }; };
const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const clash = (a: string, b: string) => { const x = lum(a), y = lum(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 95; };
/** opponent squad: a body/face from the roster, re-dressed and re-named */
const SURNAMES: Record<string, string[]> = { jpn: ['AOKI', 'HAYAMA'], bra: ['SOUZA', 'PRATES'], arg: ['VIDELA', 'OCAMPO'], fra: ['LEFORT', 'MARCHAND'], ger: ['KELLER', 'VOGT'], eng: ['ASHWORTH', 'HOLLIS'], esp: ['SORIA', 'BELTRAN'], ned: ['DE WITTE', 'KUIPER'], por: ['TEIXEIRA', 'LEAL'], kor: ['SEO', 'YOON'], nor: ['SOLBERG', 'NESS'], sen: ['FAYE', 'SARR'], cmr: ['ETAME', 'BELLA'], swe: ['HOLM', 'EKSTROM'], mar: ['ALAOUI', 'TAZI'], mex: ['CAMARGO', 'NAVA'] };
const FITS: Record<string, string[]> = { asian: ['jpn', 'kor'], dark: ['sen', 'cmr', 'fra', 'bra'], light: ['ger', 'eng', 'nor', 'swe', 'ned'], tan: ['arg', 'esp', 'por', 'mar', 'mex'] };
function squad(n: Nation, skill: number, r: () => number, avoid: string[]) {
  const by = <T extends Kicker | Keeper>(l: T[]) => { const f = l.filter(x => FITS[x.look.skin].includes(n.id) && !avoid.includes(x.id)); return pick(f.length ? f : l.filter(x => !avoid.includes(x.id)), r); }, adj = (v: number) => Math.max(45, Math.min(97, Math.round(v + (n.rank - 84) * 0.5 + (skill - 1.5) * 7)));
  const names = SURNAMES[n.id], k = by(KICKERS), g = by(KEEPERS), map = <O extends object>(o: O) => Object.fromEntries(Object.entries(o).map(([a, b]) => [a, adj(b as number)])) as O;
  return { kicker: { ...k, id: `${k.id}@${n.id}`, latin: names[0], nation: n.id, number: pick([7, 8, 9, 10, 11], r), stats: map(k.stats) }, keeper: { ...g, id: `${g.id}@${n.id}`, latin: names[1], nation: n.id, stats: map(g.stats) } };
}
function kickBanner(hud: Hud, r: KickResult, combo = 0) {
  const kmh = `${Math.round(r.speed * 3.6)} km/h`, side = Math.sign(r.input.x) * (Math.abs(r.input.x) > 1 ? 1 : 0), read = r.keeperSide !== 0 && r.keeperSide === side;
  if (r.goal) hud.banner({ big: 'GOAL!!', sub: read ? t('beat') : t('fooled'), meta: combo > 1 ? `${t('combo', { n: combo })}　${kmh}` : kmh, tone: 'good' }); else hud.banner({ big: r.outcome === 'post' ? 'POST!' : r.outcome === 'miss' ? 'MISS' : r.outcome === 'catch' ? 'CAUGHT' : 'SAVED', sub: r.outcome === 'post' ? t('frame') : r.outcome === 'miss' ? (r.input.power > 0.85 ? t('overPower') : t('wide')) : t('readYou'), meta: kmh, tone: 'bad' });
}
function saveBanner(hud: Hud, r: KickResult, combo = 0) {
  const kmh = `${Math.round(r.speed * 3.6)} km/h`;
  if (!r.goal) { const m = r.outcome === 'miss' || r.outcome === 'post', far = r.at && Math.abs(r.at.x) > 2.3; hud.banner({ big: m ? 'MISS!' : far ? 'SUPER SAVE!' : 'SAVED!', sub: m ? t('cpuMiss') : r.outcome === 'catch' ? t('gotIt') : t('parry'), meta: combo > 1 ? `${t('combo', { n: combo })}　${kmh}` : kmh, tone: 'gold' }); }
  else hud.banner({ big: 'GOAL', sub: r.diveZone === null ? t('noDive') : r.keeperSide && r.at && Math.sign(r.at.x) === r.keeperSide ? t('sooClose') : t('wrongWay'), meta: kmh, tone: 'bad' });
}
async function kick(c: Ctx, k: Kicker, kit: Kit, g: Keeper, gk: Kit, level: number, pressure: number, combo: number, done: (goal: boolean, r: KickResult) => void) {
  c.hud.banner(null); await c.stage.prepare(k, kit, g, gk, 'home'); if (!c.save.data.tutorial.kick) { c.stage.setPaused(true); void c.hud.coach(t('tutKick')).then(() => { c.stage.setPaused(false); c.save.data.tutorial.kick = true; c.save.commit(); }); }
  const r = await c.stage.playerKick({ kicker: k, keeper: g, level, pressure, history: c.save.data.shots }); c.hud.stake(null); c.save.shot({ zone: zoneOf(r.input.x, r.input.y), type: r.input.type }, r.goal, r.corner); done(r.goal, r); kickBanner(c.hud, r, r.goal ? combo + 1 : 0); await c.stage.aftermath(r, true); return r;
}
async function keep(c: Ctx, k: Kicker, kit: Kit, g: Keeper, gk: Kit, level: number, pressure: number, combo: number, done: (goal: boolean, r: KickResult) => void) {
  c.hud.banner(null); await c.stage.prepare(k, kit, g, gk, 'away'); const first = !c.save.data.tutorial.keep;
  const r = await c.stage.playerSave({ kicker: k, keeper: g, level, pressure, dives: c.save.data.dives, onReady: first ? () => c.hud.coach(t('tutKeep')).then(() => { c.save.data.tutorial.keep = true; c.save.commit(); }) : undefined }); c.hud.stake(null); c.save.keep(!r.goal && r.outcome !== 'miss' && r.outcome !== 'post', r.diveZone); done(r.goal, r); saveBanner(c.hud, r, r.goal ? 0 : combo + 1); await c.stage.aftermath(r, false); return r;
}

export async function shootout(c: Ctx, cup: boolean): Promise<MatchSummary> {
  const { stage, hud, save } = c, m = me(save), T = save.data.tournament, diff = cup ? T!.difficulty : save.data.settings.difficulty, level = cup ? Math.min(3, diff + T!.round * 0.45) : diff, away = cup ? nation(opponent(T!)) : pick(NATIONS.filter(n => n.id !== m.nation.id)), r = makeRng(Date.now() >>> 0), opp = squad(away, level, r, [m.kicker.id, m.keeper.id]);
  const awayKit = clash(m.kit.base, away.kit.base) ? { ...away.kit, id: away.kit.id + '-alt', base: away.kit.alt, alt: away.kit.base, number: clash(away.kit.alt, away.kit.number) ? '#ffffff' : away.kit.number } : away.kit; const S = new Shootout(r() < 0.5 ? 'home' : 'away'); const board = () => { hud.duel(m.nation, away, S); stage.engine.stadium?.setBoard(`${m.nation.code}  -  ${away.code}`, `${S.score('home')} - ${S.score('away')}`, S.suddenDeath ? 'SUDDEN DEATH' : 'PENALTY SHOOT-OUT'); };
  save.visit(stage.engine.stadium!.theme.id); stage.engine.stadium?.setTeams(m.kit.base, awayKit.base); board();
  while (!S.winner) {
    const mine = S.next === 'home', st = S.stake, p = S.pressure; board(); hud.stake(st ? t(mine ? (st === 'win' ? 'winKick' : 'mustScore') : st === 'survive' ? 'winSave' : 'mustSave') : S.suddenDeath ? t('sudden') : `${t(mine ? 'yourKick' : 'yourSave')}　${t('round', { n: S.of(S.next).length + 1 })}`, st !== null && (mine ? st !== 'win' : st === 'win'));
    const done = (g: boolean) => { S.add(g); board(); }; if (mine) await kick(c, m.kicker, m.kit, opp.keeper, away.keeperKit, level, p, 0, done); else await keep(c, opp.kicker, awayKit, m.keeper, m.nation.keeperKit, level, p, 0, done);
  }
  hud.banner(null); hud.stake(null); const win = S.winner === 'home', h = S.score('home'), a = S.score('away'), of = S.of('home'); save.match(win, S.suddenDeath && S.kicks.length > 10, win && of.every(k => k.goal)); c.audio.play('whistle', { vol: 0.6 }); c.audio.play('whistle', { vol: 0.6, delay: 0.5, rate: 0.96 });
  let res: MatchSummary['cup']; if (cup) { res = advance(T!, h, a, r); if (res === 'champion') { save.data.stats.cups++; save.data.cups.unshift({ date: Date.now(), nation: m.nation.id, place: 'champion' }); } else if (res === 'out') save.data.cups.unshift({ date: Date.now(), nation: m.nation.id, place: `r${T!.round - 1}` }); save.data.cups = save.data.cups.slice(0, 12); save.commit(); }
  await stage.prepare(m.kicker, m.kit, opp.keeper, away.keeperKit, 'home'); stage.winner(win); if (win) c.audio.play('fanfare', { vol: 0.8 });
  return { mode: cup ? 'cup' : 'pk', win, title: res === 'champion' ? t('champion') : t(win ? 'win' : 'lose'), sub: `${m.nation.name} ${h} - ${a} ${away.name}`, rows: [[t('goals'), `${h}/${of.length}`], [t('saves'), S.of('away').filter(k => !k.goal).length]], home: m.nation, away, match: S, cup: res };
}

export async function challenge(c: Ctx): Promise<MatchSummary> {
  const { stage, hud, save } = c, m = me(save), base = save.data.settings.difficulty * 0.55; let n = 0, score = 0; const used = new Set<string>(); save.visit(stage.engine.stadium!.theme.id); let foe = pick(NATIONS.filter(x => x.id !== m.nation.id)), opp = squad(foe, base, Math.random, [m.kicker.id]); stage.engine.stadium?.setTeams(m.kit.base, foe.kit.base); const best = save.data.stats.challengeBest;
  const board = () => { hud.solo([[t('score'), score.toLocaleString()], [t('streak'), n], [t('best', { n: '' }).trim(), Math.max(best, score).toLocaleString()]]); stage.engine.stadium?.setBoard('CHALLENGE', String(n), `SCORE ${score}`); };
  for (;;) {
    if (n && n % 5 === 0) { foe = pick(NATIONS.filter(x => x.id !== m.nation.id && x.id !== foe.id)); opp = squad(foe, base + n * 0.1, Math.random, [m.kicker.id]); } board(); hud.stake(n % 5 === 0 ? `${t('level', { n: Math.floor(n / 5) + 1 })}　${foe.name}` : null); const r = await kick(c, m.kicker, m.kit, opp.keeper, foe.keeperKit, Math.min(3, base + n * 0.11), Math.min(1, n * 0.06), n, (g, r) => { if (!g) return; n++; const fresh = !used.has(r.input.type); used.add(r.input.type); if (used.size === SHOT_TYPES.length) used.clear(); score += Math.round((100 + (r.corner ? 60 : 0) + (fresh ? 40 : 0)) * (1 + Math.min(20, n - 1) * 0.1)); board(); }); if (!r.goal) break;
  }
  hud.banner(null); const rank = n ? save.rank('challenge', score, n, m.kicker.id) : 0; stage.winner(score > best); return { mode: 'challenge', win: score > best, title: score.toLocaleString(), sub: `${t('combo', { n })}`, rows: [[t('goals'), n], [t('best', { n: '' }).trim(), save.data.stats.challengeBest.toLocaleString()]], rank, record: score > best };
}

export async function gkChallenge(c: Ctx): Promise<MatchSummary> {
  const { stage, hud, save } = c, m = me(save), base = save.data.settings.difficulty * 0.55; let saves = 0, streak = 0, top = 0, lives = 3, faced = 0, score = 0; save.visit(stage.engine.stadium!.theme.id); const best = save.data.stats.gkBest; let foe = pick(NATIONS.filter(x => x.id !== m.nation.id)); stage.engine.stadium?.setTeams(m.nation.keeperKit.base, foe.kit.base);
  const board = () => { hud.solo([[t('saves'), saves], [t('streak'), streak], [t('best', { n: '' }).trim(), Math.max(best, saves)]], lives); stage.engine.stadium?.setBoard('KEEPER', String(saves), `STREAK ${streak}`); };
  while (lives > 0) {
    const lv = Math.min(3, base + saves * 0.13); if (faced % 3 === 0) foe = pick(NATIONS.filter(x => x.id !== m.nation.id && x.id !== foe.id)); const opp = squad(foe, lv, Math.random, [m.keeper.id]); board(); hud.stake(`${t('level', { n: Math.floor(lv * 3) + 1 })}　${foe.name} ${opp.kicker.latin}`); await keep(c, opp.kicker, foe.kit, m.keeper, m.nation.keeperKit, lv, lives === 1 ? 0.8 : Math.min(0.7, streak * 0.08), streak, (g, r) => { faced++; if (g) { lives--; streak = 0; } else if (r.outcome === 'save' || r.outcome === 'catch') { saves++; streak++; top = Math.max(top, streak); score += Math.round((100 + (r.outcome === 'catch' ? 40 : 0)) * (1 + (streak - 1) * 0.15)); } board(); });
  }
  hud.banner(null); const rank = saves ? save.rank('gk', score, saves, m.keeper.id) : 0; await stage.prepare(m.kicker, m.kit, m.keeper, m.nation.keeperKit, 'home'); stage.winner(saves > best); return { mode: 'gk', win: saves > best, title: `${saves} ${t('saves')}`, sub: `${t('score')} ${score.toLocaleString()}`, rows: [[t('bestSaveStreak'), top], [t('best', { n: '' }).trim(), save.data.stats.gkBest]], rank, record: saves > best };
}
export const cupStadium = (round: number) => ROUND_STADIUMS[Math.min(3, round)];
export type { Difficulty };
