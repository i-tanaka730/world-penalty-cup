import type { Audio } from '../audio/audio';
import { ACHIEVEMENTS, type News, RULE_TEXT, type Save } from '../core/save';
import { alive, createTournament, opponent, ROUNDS } from '../core/tournament';
import { findKit, KEEPERS, KICKERS, type Keeper, type Kicker, nation, NATIONS, SPECIAL_KITS, STADIUMS, type UnlockRule } from '../data/roster';
import { cupStadium, challenge, gkChallenge, type MatchSummary, shootout } from '../game/modes';
import { Cancelled, type Stage } from '../game/stage';
import { guessQuality, type Quality } from '../gfx/engine';
import { t } from '../i18n';
import { type Difficulty, predictZones } from '../sim/ai';
import { $, el, esc, icon } from './dom';
import { flag } from './flag';
import type { Hud } from './hud';

type Mode = 'pk' | 'cup' | 'challenge' | 'gk'; type Tab = 'nation' | 'kicker' | 'keeper' | 'kit' | 'stadium';
const TABS: Record<Mode, Tab[]> = { pk: ['nation', 'kicker', 'keeper', 'kit', 'stadium'], cup: ['nation', 'kicker', 'keeper', 'kit'], challenge: ['kicker', 'kit', 'stadium'], gk: ['keeper', 'stadium'] };
const KS = [['sPower', 'power'], ['sAccuracy', 'accuracy'], ['sCurve', 'curve'], ['sComposure', 'composure'], ['sChip', 'chip']] as const, GS = [['sReaction', 'reaction'], ['sDive', 'dive'], ['sReach', 'reach'], ['sCatching', 'catching'], ['sPrediction', 'prediction']] as const;

export class App {
  private ui = $('#ui'); private mode: Mode = 'pk'; private tab: Tab = 'nation'; private screen = ''; private playing = false; private busy = false; private recTab = 'recOverview';
  constructor(private stage: Stage, private hud: Hud, private save: Save, private audio: Audio) {
    document.body.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (!b || (b as HTMLButtonElement).disabled) return; audio.unlock(); const a = b.dataset.act!, v = b.dataset.v ?? ''; if (a !== 'title') audio.play(a === 'back' || a === 'close' ? 'uiBack' : ['go', 'kickoff', 'again'].includes(a) ? 'uiOk' : 'ui'); void this.act(a, v, b); });
    this.ui.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.dataset.range) { const s = save.data.settings; s[i.dataset.range as 'bgm' | 'sfx'] = +i.value / 100; i.style.setProperty('--v', `${i.value}%`); audio.volumes(s.bgm, s.sfx); save.commit(); } });
    addEventListener('keydown', e => { if (e.code === 'Escape') { if (this.playing) void this.act(stage.isPaused ? 'continue' : 'pause', '', document.body); else if ($('.modal')) $('.modal').remove(); else if (['setup', 'records', 'settings', 'bracket'].includes(this.screen)) this.home(); } });
    document.addEventListener('visibilitychange', () => { audio.suspend(document.hidden); if (document.hidden && this.playing && !stage.isPaused) this.pause(); });
  }
  private set(name: string, html: string) { this.screen = name; this.ui.className = `s-${name}`; this.ui.innerHTML = html; }
  private top(title: string, right = '') { return `<header class="top"><button class="ib" data-act="back" aria-label="${t('back')}">${icon('back')}</button><h2>${title}</h2><div class="sp"></div>${right}</header>`; }
  private get p() { return this.save.data.profile; }

  title() { this.stage.menu(); this.audio.track('bgmMenu'); this.set('title', `<button class="cover" data-act="title"><span class="logo"><small>INTERNATIONAL SHOOT-OUT</small><b>WORLD</b><b class="o">PENALTY</b><b>CUP</b></span><span class="tag">${t('tagline')}</span><span class="press">${t('tapStart')}</span></button>`); }
  home() {
    if (innerHeight > innerWidth && !this.hinted) { this.hinted = true; this.toast(t('rotate')); }
    this.stage.menu(); this.playing = false; this.hud.show(false); this.audio.track('bgmMenu'); const s = this.save.data, T = s.tournament, card = (m: Mode, ic: string, k: 'modePk' | 'modeCup' | 'modeChallenge' | 'modeGk', extra = '') => `<button class="mode m-${m}" data-act="mode" data-v="${m}">${icon(ic)}<b>${t(k)}</b><span>${t(`${k}Sub`)}</span>${extra ? `<em>${extra}</em>` : ''}</button>`;
    this.set('home', `<header class="top"><div class="mini"><b>WORLD PENALTY CUP</b><span>${s.profile.title ? `「${esc(s.profile.title)}」` : t('noTitle')}</span></div><div class="sp"></div><button class="tb" data-act="records">${icon('chart')}<span>${t('records')}</span></button><button class="tb" data-act="settings">${icon('gear')}<span>${t('settings')}</span></button></header>
      <main class="modes">${card('pk', 'ball', 'modePk')}${card('cup', 'cup', 'modeCup', T ? t('resume', { n: T.round + 1 }) : '')}${card('challenge', 'bolt', 'modeChallenge', s.stats.challengeBest ? t('best', { n: s.stats.challengeBest.toLocaleString() }) : '')}${card('gk', 'glove', 'modeGk', s.stats.gkBest ? t('best', { n: s.stats.gkBest }) : '')}</main>`); this.offerUpdate();
  }
  // ---- setup -----------------------------------------------------------
  private async setup(m: Mode) { this.mode = m; if (!TABS[m].includes(this.tab)) this.tab = TABS[m][0]; this.renderSetup(); await this.preview(); }
  private lockLine(u?: UnlockRule) { return u ? `<p class="lock">${icon('lock')}<span>${t('unlockBy', { r: RULE_TEXT[u.stat](u.value) })}</span><i><u style="width:${(this.save.progress(u) / u.value) * 100}%"></u></i><small>${this.save.progress(u)}/${u.value}</small></p>` : ''; }
  private view: Partial<Record<Tab, string>> = {};
  private renderSetup() {
    const tabs = TABS[this.mode], p = this.p, sv = this.save, cur = this.tab, vid = this.view[cur] ?? { nation: p.nation, kicker: p.kicker, keeper: p.keeper, kit: p.kit || 'nat', stadium: p.stadium }[cur]; let list = '', info = '';
    const li = (id: string, label: string, art: string, u?: UnlockRule) => `<button class="it ${id === vid ? 'sel' : ''} ${sv.open(u) ? '' : 'locked'}" data-act="pick" data-v="${id}">${art}<span>${label}</span>${sv.open(u) ? '' : icon('lock')}</button>`, bars = (r: [string, number][]) => `<dl class="stats">${r.map(([k, v]) => `<div><dt>${k}</dt><dd><i style="width:${v}%"></i></dd><b>${v}</b></div>`).join('')}</dl>`;
    if (cur === 'nation') { list = NATIONS.map(n => li(n.id, n.name, flag(n))).join(''); const n = nation(p.nation); info = `<div class="who">${flag(n)}<h3>${n.name}</h3></div>`; }
    if (cur === 'kicker') { list = [...KICKERS].sort((a, b) => +!!a.unlock - +!!b.unlock).map(k => li(k.id, k.name, `<b class="no">${k.number}</b>`, k.unlock)).join(''); const k = KICKERS.find(x => x.id === vid)!; info = `<div class="who"><small>${k.latin}</small><h3>${k.name}</h3><p>${t(k.foot === 'R' ? 'footR' : 'footL')}</p></div><p class="bio">${k.bio}</p>${sv.open(k.unlock) ? '' : this.lockLine(k.unlock)}${bars(KS.map(([a, b]) => [t(a), k.stats[b]]))}`; }
    if (cur === 'keeper') { list = KEEPERS.map(k => li(k.id, k.name, `<b class="no">${k.number}</b>`, k.unlock)).join(''); const k = KEEPERS.find(x => x.id === vid)!; info = `<div class="who"><small>${k.latin}</small><h3>${k.name}</h3><p>${Math.round(k.height * 100)}cm</p></div><p class="bio">${k.bio}</p>${sv.open(k.unlock) ? '' : this.lockLine(k.unlock)}${bars(GS.map(([a, b]) => [t(a), k.stats[b]]))}`; }
    if (cur === 'kit') { const sw = (a: string, b: string) => `<i class="sw" style="background:linear-gradient(135deg,${a} 55%,${b} 55%)"></i>`, nk = nation(p.nation).kit; list = li('nat', t('nationalKit'), sw(nk.base, nk.alt === nk.base ? nk.trim : nk.alt)) + SPECIAL_KITS.map(k => li(k.id, k.name, sw(k.base, k.trim), k.unlock)).join(''); const k = SPECIAL_KITS.find(x => x.id === vid); info = `<div class="who"><h3>${k ? k.name : t('nationalKit')}</h3></div>${k && !sv.open(k.unlock) ? this.lockLine(k.unlock) : ''}`; }
    if (cur === 'stadium') { list = STADIUMS.map(s => li(s.id, s.name, `<i class="st st-${s.id}"></i>`, s.unlock)).join(''); const s = STADIUMS.find(x => x.id === vid)!; info = `<div class="who"><small>${s.city}</small><h3>${s.name}</h3></div><p class="bio">${s.blurb}</p>${sv.open(s.unlock) ? '' : this.lockLine(s.unlock)}`; }
    const i = tabs.indexOf(cur), d = sv.data.settings.difficulty, last = i === tabs.length - 1, lbl = { nation: 'tabNation', kicker: 'tabKicker', keeper: 'tabKeeper', kit: 'tabKit', stadium: 'tabStadium' } as const, old = this.screen === 'setup' ? this.ui.querySelector<HTMLElement>(`.list[data-for="${cur}"]`) : null, scroll = [old?.scrollTop ?? 0, old?.scrollLeft ?? 0];
    const mt = { pk: 'modePk', cup: 'modeCup', challenge: 'modeChallenge', gk: 'modeGk' } as const;
    this.set('setup', `${this.top(t(mt[this.mode]), `<nav class="tabs">${tabs.map(x => `<button class="${x === cur ? 'sel' : ''}" data-act="tab" data-v="${x}">${t(lbl[x])}</button>`).join('')}</nav>`)}<section class="list" data-for="${cur}">${list}</section><section class="info">${info}</section>
      <footer class="foot"><div class="seg" role="group" aria-label="${t('difficulty')}">${[0, 1, 2, 3].map(k => `<button class="${k === d ? 'sel' : ''}" data-act="diff" data-v="${k}">${t(`d${k as Difficulty}`)}</button>`).join('')}</div><div class="sp"></div>${last ? '' : `<button class="btn" data-act="tab" data-v="${tabs[i + 1]}">${t('next')}</button>`}<button class="btn gold" data-act="kickoff">${t('start')}</button></footer>`); const L = $('.list', this.ui); L.scrollTop = scroll[0]; L.scrollLeft = scroll[1]; L.querySelector('.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  private async preview() {
    const p = this.p, c = this.tab; if (c === 'stadium') { const id = this.view.stadium ?? p.stadium; this.stage.engine.setStadium(id); this.stage.menu(); return; } const x = innerWidth / innerHeight > 1.25 ? -0.05 : innerWidth / innerHeight < 0.75 ? -0.25 : 0;
    const gk = c === 'keeper', who: Kicker | Keeper = gk ? KEEPERS.find(k => k.id === (this.view.keeper ?? p.keeper))! : KICKERS.find(k => k.id === ((c === 'kicker' && this.view.kicker) || p.kicker))!, kit = gk ? nation(p.nation).keeperKit : findKit((c === 'kit' ? (this.view.kit ?? p.kit) : p.kit) || '', p.nation); await this.stage.showcase(who, kit, gk, x);
  }
  private async pick(v: string) {
    const c = this.tab, p = this.p, src: { id: string; unlock?: UnlockRule }[] = { nation: NATIONS, kicker: KICKERS, keeper: KEEPERS, kit: SPECIAL_KITS, stadium: STADIUMS }[c], o = src.find(x => x.id === v), open = v === 'nat' || this.save.open(o?.unlock); this.view = { [c]: v };
    if (open) { if (c === 'kit') p.kit = v === 'nat' ? '' : v; else p[c] = v; if (c === 'nation') p.kit = ''; this.save.commit(); this.view = {}; } this.renderSetup(); await this.preview();
  }
  // ---- play --------------------------------------------------------------
  private async play() {
    if (this.busy) return; this.busy = true; this.view = {}; const s = this.save.data, cup = this.mode === 'cup';
    if (cup && !s.tournament) { s.tournament = createTournament(s.profile.nation, s.settings.difficulty, Math.random); this.save.commit(); }
    this.set('load', `<div class="spin"></div>`); await new Promise(r => setTimeout(r, 40)); this.stage.engine.setStadium(cup ? cupStadium(s.tournament!.round) : s.profile.stadium); this.set('play', ''); this.hud.show(true); this.playing = true; this.busy = false; this.audio.track('bgmMatch'); const c = { stage: this.stage, hud: this.hud, save: this.save, audio: this.audio };
    try { const r = await (this.mode === 'challenge' ? challenge(c) : this.mode === 'gk' ? gkChallenge(c) : shootout(c, cup)); this.playing = false; this.hud.show(false); this.result(r); } catch (e) { this.playing = false; this.hud.show(false); if (!(e instanceof Cancelled)) { console.error(e); this.stage.cancel(); this.toast(t('loadError')); this.home(); } }
  }
  private result(r: MatchSummary) {
    this.audio.crowd(0.12); this.audio.track(null); const news = this.save.news(), T = this.save.data.tournament, dots = (s: 'home' | 'away') => r.match!.of(s).map(k => `<i class="${k.goal ? 'g' : 'x'}"></i>`).join('');
    const btn = r.mode === 'cup' ? (r.cup === 'next' ? `<button class="btn" data-act="home">${t('home')}</button><button class="btn gold" data-act="bracket">${t('bracket')}</button>` : `<button class="btn gold" data-act="bracket" data-v="end">${t('bracket')}</button>`) : `<button class="btn" data-act="home">${t('home')}</button><button class="btn gold" data-act="again">${t('again')}</button>`;
    this.set('result', `<section class="res ${r.win ? 'win' : ''}"><small>${r.record ? t('newRecord') : r.cup === 'out' && T ? t('eliminated', { r: ROUNDS[T.round - 1] }) : t('result')}</small><h1>${r.title}</h1>${r.match ? `<div class="final"><div>${flag(r.home!)}<b>${r.home!.name}</b><div class="dots">${dots('home')}</div></div><strong>${r.match.score('home')}<u>-</u>${r.match.score('away')}</strong><div>${flag(r.away!)}<b>${r.away!.name}</b><div class="dots">${dots('away')}</div></div></div>` : `<p class="sub">${r.sub}</p>`}<dl class="kv">${r.rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}${r.rank ? `<div><dt>${t('recRank')}</dt><dd>${t('rank', { n: r.rank })}</dd></div>` : ''}</dl>${news.length ? `<div class="news">${news.map(n => this.newsCard(n)).join('')}</div>` : ''}<div class="row">${btn}</div></section>`); if (news.length) this.audio.play('unlock', { delay: 0.6 });
  }
  private newsCard(n: News) { return `<div class="nc">${icon({ achievement: 'cup', kicker: 'ball', keeper: 'glove', kit: 'check', stadium: 'full' }[n.kind])}<div><b>${esc(n.name)}</b><span>${esc(n.sub)}</span></div></div>`; }
  private bracket(end = false) {
    const T = this.save.data.tournament; if (!T) return this.home(); this.stage.menu(); this.audio.track('bgmMenu'); const out = T.round > 0 && !alive(T).includes(T.nation), champ = T.round >= 4 && !out; end ||= out || champ; const cols = [0, 1, 2, 3].map(r => { const l = r <= T.round ? alive(T, r) : [], n = 16 >> r, res = T.results[r]; let h = ''; for (let i = 0; i < n; i += 2) { const a = l[i], b = l[i + 1], m = res?.[i / 2], row = (x: string | undefined, s?: number, w?: boolean) => `<div class="${x === T.nation ? 'me' : ''} ${w === false ? 'off' : ''}">${x ? `${flag(nation(x))}<span>${nation(x).name}</span>` : '<span>—</span>'}<b>${s ?? ''}</b></div>`; h += `<div class="mt">${row(a, m?.sa, m && m.sa > m.sb)}${row(b, m?.sb, m && m.sb > m.sa)}</div>`; } return `<div class="col"><h4>${ROUNDS[r]}</h4><div>${h}</div></div>`; }).join('');
    const opp = !end ? nation(opponent(T)) : null; if (end) { this.save.data.tournament = null; this.save.commit(); }
    this.set('bracket', `${this.top(champ ? t('champion') : t('modeCup'))}<main class="br">${cols}</main><footer class="foot">${opp ? `<p class="vs"><small>${ROUNDS[T.round]}　${t('vs')}</small>${flag(opp)}<b>${opp.name}</b></p>` : ''}<div class="sp"></div>${end ? `<button class="btn gold" data-act="home">${t('home')}</button>` : `<button class="btn" data-act="newcup">${t('restartCup')}</button><button class="btn gold" data-act="go">${T.round ? t('nextMatch') : t('start')}</button>`}</footer>`); const c = $('.br'), k = c.children[Math.min(3, T.round)] as HTMLElement; c.scrollLeft = k.offsetLeft - 20;
  }
  private pause() { this.stage.setPaused(true); if (!$('.coach', this.hud.root).hidden) return; $('.modal')?.remove(); const m = el(`<div class="modal"><div><h2>${t('pause')}</h2><button class="btn gold" data-act="continue">${t('continue')}</button><button class="btn" data-act="quit">${t('quit')}</button><p>${t('quitNote')}</p></div></div>`); document.body.append(m); }

  // ---- records & settings ----------------------------------------------
  private records() {
    this.stage.menu(); const d = this.save.data, s = d.stats, pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—'), tabs = ['recOverview', 'recRank', 'recAch', 'recTitle'] as const; let b = '';
    if (this.recTab === 'recOverview') { const z = predictZones(d.shots, 1), mx = Math.max(...z); b = `<div class="ov"><dl class="kv big">${([['matches', s.matches], ['winRate', pc(s.wins, s.matches)], ['shotRate', pc(s.goals, s.shots)], ['saveRate', pc(s.saves, s.faced)], ['bestStreak', s.bestStreak], ['bestSaveStreak', s.bestSaveStreak], ['goals', s.goals], ['cups', s.cups]] as const).map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${v}</dd></div>`).join('')}</dl><div class="heat"><h4>${t('tendency')}</h4><div class="net">${d.shots.length ? [1, 3, 5, 0, 2, 4].map(i => `<i style="--a:${(z[i] / mx) ** 1.4}"><b>${Math.round(z[i] * 100)}%</b></i>`).join('') : `<p>${t('heatEmpty')}</p>`}</div><p>${t('tendencyNote')}</p></div></div>`; }
    if (this.recTab === 'recRank') { const tb = (k: 'challenge' | 'gk', ti: string, u: string) => `<div class="rk"><h4>${ti}</h4>${d.rank[k].length ? `<ol>${d.rank[k].map(r => `<li><b>${r.score.toLocaleString()}</b><span>${r.detail} ${u}</span><span>${([...KICKERS, ...KEEPERS] as { id: string; name: string }[]).find(x => x.id === r.who)?.name ?? ''}</span><time>${new Date(r.date).toLocaleDateString('ja-JP')}</time></li>`).join('')}</ol>` : `<p>${t('noData')}</p>`}</div>`; b = `<div class="rks">${tb('challenge', t('modeChallenge'), t('goals'))}${tb('gk', t('modeGk'), t('saves'))}</div>`; }
    if (this.recTab === 'recAch') b = `<div class="ach">${ACHIEVEMENTS.map(a => `<div class="${d.achievements[a.id] ? 'got' : ''}">${icon(d.achievements[a.id] ? 'cup' : 'lock')}<b>${a.name}</b><span>${a.desc}</span></div>`).join('')}</div>`;
    if (this.recTab === 'recTitle') { const g = ACHIEVEMENTS.filter(a => a.title && d.achievements[a.id]); b = g.length ? `<div class="ttl">${g.map(a => `<button class="${d.profile.title === a.title ? 'sel' : ''}" data-act="settitle" data-v="${a.title}">${a.title}<small>${a.name}</small></button>`).join('')}</div>` : `<p class="empty">${t('noData')}</p>`; }
    this.set('records', `${this.top(t('records'), `<nav class="tabs">${tabs.map(x => `<button class="${x === this.recTab ? 'sel' : ''}" data-act="rec" data-v="${x}">${t(x)}</button>`).join('')}</nav>`)}<main class="panel">${b}</main>`);
  }
  private settings() {
    const s = this.save.data.settings, seg = (k: string, o: [string, string][], v: string) => `<div class="seg">${o.map(([a, b]) => `<button class="${a === v ? 'sel' : ''}" data-act="set" data-k="${k}" data-v="${a}">${b}</button>`).join('')}</div>`, onoff: [string, string][] = [['1', t('on')], ['0', t('off')]], rg = (k: 'bgm' | 'sfx') => `<label class="rg"><span>${t(k)}</span><input type="range" min="0" max="100" value="${Math.round(s[k] * 100)}" data-range="${k}" style="--v:${Math.round(s[k] * 100)}%"></label>`, sc = this.screen === 'settings' ? $('.panel', this.ui).scrollTop : 0;
    this.set('settings', `${this.top(t('settings'))}<main class="panel set">${rg('bgm')}${rg('sfx')}<div><span>${t('quality')}</span>${seg('quality', [['auto', t('qAuto')], ['low', t('qLow')], ['medium', t('qMedium')], ['high', t('qHigh')], ['ultra', t('qUltra')]], s.quality)}</div><div><span>${t('vibration')}</span>${seg('vibration', onoff, s.vibration ? '1' : '0')}</div><div><span>${t('showFps')}</span>${seg('showFps', onoff, s.showFps ? '1' : '0')}</div><div><span></span><div class="row">${document.fullscreenEnabled ? `<button class="btn" data-act="full">${t('fullscreen')}</button>` : ''}<button class="btn" data-act="credits">${t('credits')}</button><button class="btn danger" data-act="reset">${t('reset')}</button></div></div></main>`); $('.panel', this.ui).scrollTop = sc;
  }
  private hinted = false;
  private modal(h: string) { $('.modal')?.remove(); document.body.append(el(`<div class="modal"><div>${h}</div></div>`)); }
  update: (() => void) | null = null;
  /** never interrupts a match: shown on the home screen only */
  offerUpdate() { if (this.update && this.screen === 'home') { this.toast(t('updateReady'), [t('update'), this.update]); this.update = null; } }
  toast(s: string, act?: [string, () => void]) { const n = el(`<div class="toast"><span>${s}</span>${act ? `<button>${act[0]}</button>` : ''}</div>`); if (act) $('button', n).onclick = act[1]; document.body.append(n); setTimeout(() => n.remove(), act ? 15000 : 4200); }
  applyQuality(q: 'auto' | Quality) { const e = this.stage.engine; e.auto = q === 'auto'; e.setQuality(q === 'auto' ? guessQuality() : q); this.stage.factory.kitSize = e.preset.kit; }

  private async act(a: string, v: string, b: HTMLElement) {
    const s = this.save.data; switch (a) {
      case 'title': this.home(); this.audio.track('bgmMenu'); break;
      case 'home': case 'back': this.view = {}; this.home(); break;
      case 'mode': if (v === 'cup' && s.tournament) { this.mode = 'cup'; this.p.nation = s.tournament.nation; this.bracket(); } else { this.tab = TABS[v as Mode][0]; await this.setup(v as Mode); } break;
      case 'tab': this.view = {}; this.tab = v as Tab; this.renderSetup(); await this.preview(); break; case 'pick': await this.pick(v); break; case 'diff': s.settings.difficulty = +v as Difficulty; this.save.commit(); this.renderSetup(); break;
      case 'kickoff': if (this.mode === 'cup') { if (!s.tournament) { s.tournament = createTournament(s.profile.nation, s.settings.difficulty, Math.random); this.save.commit(); } this.bracket(); } else await this.play(); break; case 'go': case 'again': await this.play(); break;
      case 'bracket': this.bracket(v === 'end'); break; case 'newcup': s.tournament = null; this.save.commit(); this.tab = 'nation'; await this.setup('cup'); break;
      case 'pause': this.pause(); break; case 'continue': $('.modal')?.remove(); this.stage.setPaused(false); break; case 'quit': $('.modal')?.remove(); this.stage.setPaused(false); this.stage.cancel(); this.home(); break;
      case 'records': this.records(); break; case 'rec': this.recTab = v; this.records(); break; case 'settitle': s.profile.title = v; this.save.commit(); this.records(); break;
      case 'settings': this.settings(); break;
      case 'set': { const k = b.dataset.k!; if (k === 'quality') { s.settings.quality = v as Quality; this.applyQuality(v as Quality); } else if (k === 'vibration') { s.settings.vibration = v === '1'; this.stage.vibrate = v === '1'; } else s.settings.showFps = v === '1'; this.save.commit(); this.settings(); break; }
      case 'full': try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } } catch { /* not supported */ } break;
      case 'reset': this.modal(`<h2>${t('reset')}</h2><p>${t('resetAsk')}</p><button class="btn danger" data-act="doreset">${t('resetDo')}</button><button class="btn" data-act="close">${t('cancel')}</button>`); break; case 'doreset': this.save.reset(); $('.modal')?.remove(); this.home(); break;
      case 'credits': this.modal(`<h2>${t('credits')}</h2><div class="cr"><p>人体モデル・肌・髪：MakeHuman（CC0 1.0）を加工</p><p>モーション：The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.</p><p>three.js（MIT）／Rapier（Apache-2.0）／Barlow Condensed（SIL OFL 1.1）</p><p>登場する選手・企業名はすべて架空です。</p></div><button class="btn" data-act="close">${t('close')}</button>`); break; case 'close': $('.modal')?.remove(); break;
    }
  }
}
