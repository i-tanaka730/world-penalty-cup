import { type Nation } from '../data/roster';
import { SHOT_TYPES, SHOTS, type ShotType } from '../data/shots';
import type { KickHud, Stage } from '../game/stage';
import { t } from '../i18n';
import { $, el, icon } from './dom';
import { flag } from './flag';
import type { Shootout } from '../sim/match';

export class Hud implements KickHud {
  root = el(`<div id="hud" hidden>
    <div class="vig"></div><header class="h-top"><div class="h-board"></div><button class="ib" data-act="pause" aria-label="${t('pause')}">${icon('pause')}</button></header>
    <div class="h-stake" hidden></div><div class="reticle" hidden><i></i><b></b></div><div class="hint" hidden><i></i><b></b></div><div class="tapmark" hidden></div><p class="h-prompt" hidden></p>
    <div class="h-kick" hidden><div class="gauge"><div class="g-sweet"></div><div class="g-fill"></div><div class="g-pin"></div></div><div class="shots">${SHOT_TYPES.map((s, i) => `<button data-shot="${s}" aria-label="${t(s)}">${icon(s)}<span>${t(s)}</span><kbd>${i + 1}</kbd></button>`).join('')}</div><p class="tip"></p><button class="kickbtn"><span>${t('kick')}</span><small>HOLD</small></button></div>
    <div class="banner" hidden><strong></strong><span></span><em></em></div><div class="coach" hidden></div><div class="skip" hidden>${t('skip')}</div></div>`);
  private stage!: Stage; private kicking = false; private keeping = false; private bannerT = 0; private kick = $('.h-kick', this.root); private ret = $('.reticle', this.root); private hin = $('.hint', this.root); private btn = $('.kickbtn', this.root);
  bind(stage: Stage, canvas: HTMLCanvasElement) {
    this.stage = stage; let drag = -1;
    canvas.addEventListener('pointerdown', e => { if (stage.isPaused) return; if (this.keeping) stage.tapKeeper?.(e.clientX, e.clientY); else if (this.kicking) { drag = e.pointerId; stage.setAimFromScreen(e.clientX, e.clientY); } else stage.skip(); });
    canvas.addEventListener('pointermove', e => { if (this.kicking && e.pointerId === drag) stage.setAimFromScreen(e.clientX, e.clientY); }); for (const n of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(n, e => { if (e.pointerId === drag) drag = -1; });
    const press = () => { if (!this.kicking || stage.isPaused || stage.aim.charging) return; stage.aim.charging = true; stage.aim.t = 0; this.btn.classList.add('on'); this.kick.classList.add('charging'); }, release = () => { if (stage.aim.charging) { stage.aim.release = true; stage.aim.charging = false; } this.btn.classList.remove('on'); };
    this.btn.addEventListener('pointerdown', e => { e.preventDefault(); try { this.btn.setPointerCapture(e.pointerId); } catch { /* synthetic */ } press(); }); this.btn.addEventListener('pointerup', release); this.btn.addEventListener('pointercancel', release); this.btn.addEventListener('contextmenu', e => e.preventDefault());
    this.root.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-shot]'); if (b && this.kicking) this.pickShot(b.dataset.shot as ShotType); });
    addEventListener('keydown', e => { if (e.repeat && e.code === 'Space') { e.preventDefault(); return; } if (!this.kicking || stage.isPaused) { if (e.code === 'Space' && !this.root.hidden) stage.skip(); return; } const a = stage.aim, s = e.shiftKey ? 0.06 : 0.18; if (e.code === 'Space') { e.preventDefault(); press(); } else if (e.code === 'ArrowLeft') a.x = Math.max(-3.62, a.x - s); else if (e.code === 'ArrowRight') a.x = Math.min(3.62, a.x + s); else if (e.code === 'ArrowUp') a.y = Math.min(2.42, a.y + s); else if (e.code === 'ArrowDown') a.y = Math.max(0.13, a.y - s); else if (/^Digit[1-5]$/.test(e.code)) this.pickShot(SHOT_TYPES[+e.code[5] - 1]); }); addEventListener('keyup', e => { if (e.code === 'Space') release(); }); addEventListener('blur', release);
  }
  private pickShot(s: ShotType) { const a = this.stage.aim; if (a.charging) return; if (a.type === s && s === 'curve') a.bend = -a.bend as 1 | -1; else if (s === 'curve') a.bend = a.x >= 0 ? 1 : -1; a.type = s; this.stage.audio.play('tick'); this.syncShot(); }
  private syncShot() { const a = this.stage.aim, sw = SHOTS[a.type].sweet; this.kick.querySelectorAll<HTMLElement>('[data-shot]').forEach(b => { b.classList.toggle('sel', b.dataset.shot === a.type); if (b.dataset.shot === 'curve') b.classList.toggle('flip', a.bend < 0); }); $('.tip', this.kick).textContent = t(`${a.type}Tip`); const g = $('.g-sweet', this.kick); g.style.left = `${sw[0] * 100}%`; g.style.width = `${(sw[1] - sw[0]) * 100}%`; this.ret.dataset.type = a.type; }
  aimStart() { this.kicking = true; this.kick.hidden = false; this.kick.classList.remove('charging'); this.ret.hidden = false; this.gauge(0); this.syncShot(); }
  aimEnd() { this.kicking = false; this.kick.hidden = true; this.ret.hidden = true; this.btn.classList.remove('on'); }
  reticle(x: number, y: number, r: number) { this.ret.style.transform = `translate(${x}px,${y}px)`; this.ret.style.setProperty('--r', `${r}px`); }
  gauge(p: number | null) { const v = (p ?? 0) * 100, a = this.stage?.aim, s = a ? SHOTS[a.type].sweet : [0, 1]; $('.g-fill', this.kick).style.width = `${v}%`; $('.g-pin', this.kick).style.left = `${v}%`; this.kick.classList.toggle('good', !!p && p >= s[0] && p <= s[1]); this.kick.classList.toggle('over', !!p && p > s[1]); }
  keepStart() { this.keeping = true; this.prompt(t('diveHint')); this.hin.hidden = true; }
  hint(p: { x: number; y: number; r: number; k: number } | null) { this.hin.hidden = !p; if (p) { this.hin.style.transform = `translate(${p.x}px,${p.y}px)`; this.hin.style.setProperty('--r', `${p.r}px`); this.hin.style.setProperty('--k', String(1 + (1 - p.k) * 1.3)); } }
  tapMark(x: number, y: number) { const m = $('.tapmark', this.root); m.hidden = false; m.style.left = `${x}px`; m.style.top = `${y}px`; m.classList.remove('go'); void m.offsetWidth; m.classList.add('go'); this.prompt(null); }
  keepEnd() { this.keeping = false; this.hin.hidden = true; this.prompt(null); }
  prompt(s: string | null) { const p = $('.h-prompt', this.root); p.hidden = !s; if (s) p.textContent = s; }
  show(on: boolean) { this.root.hidden = !on; if (!on) this.banner(null); }
  stake(s: string | null, warn = false) { const b = $('.h-stake', this.root); b.hidden = !s; b.textContent = s ?? ''; b.classList.toggle('warn', warn); }
  banner(b: { big: string; sub: string; meta?: string; tone: 'good' | 'bad' | 'gold' } | null) { const n = $('.banner', this.root); clearTimeout(this.bannerT); $('.skip', this.root).hidden = !b; if (!b) { n.hidden = true; return; } n.hidden = false; n.className = `banner ${b.tone}`; $('strong', n).textContent = b.big; $('span', n).textContent = b.sub; $('em', n).textContent = b.meta ?? ''; }
  coach(html: string) { return new Promise<void>(ok => { const c = $('.coach', this.root); c.innerHTML = `<div><p>${html}</p><button class="btn gold">${t('tutOk')}</button></div>`; c.hidden = false; $('button', c).onclick = () => { c.hidden = true; this.stage.audio.play('uiOk'); ok(); }; }); }
  duel(home: Nation, away: Nation, m: Shootout, me: 'home' | 'away' = 'home') {
    const dots = (s: 'home' | 'away') => { const k = m.of(s), n = Math.max(m.rounds, k.length + (m.next === s && !m.winner ? 1 : 0)), from = Math.max(0, n - m.rounds); return Array.from({ length: n - from }, (_, i) => { const x = k[i + from]; return `<i class="${x ? (x.goal ? 'g' : 'x') : m.next === s && i + from === k.length && !m.winner ? 'now' : ''}"></i>`; }).join(''); }; void me;
    $('.h-board', this.root).innerHTML = `<div class="duel"><div class="tm">${flag(home)}<b>${home.code}</b><div class="dots">${dots('home')}</div></div><div class="sc">${m.score('home')}<u>-</u>${m.score('away')}</div><div class="tm r"><div class="dots">${dots('away')}</div><b>${away.code}</b>${flag(away)}</div></div>`;
  }
  solo(a: [string, string | number][], lives?: number) { $('.h-board', this.root).innerHTML = `<div class="solo">${a.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}${lives !== undefined ? `<div class="lives"><small>${t('life')}</small><b>${[0, 1, 2].map(i => `<i class="${i < lives ? 'on' : ''}"></i>`).join('')}</b></div>` : ''}</div>`; }
}
