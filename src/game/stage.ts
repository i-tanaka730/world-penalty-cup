import type { Audio } from '../audio/audio';
import { clamp, clamp01, damp, gauss, lerp, makeRng, type Rng, smoothstep, type V3 } from '../core/math';
import type { Keeper, Kicker, Kit } from '../data/roster';
import type { ShotType } from '../data/shots';
import { type Character, CharacterFactory } from '../gfx/character';
import type { Engine, Shot } from '../gfx/engine';
import { Fx } from '../gfx/fx';
import { BI, Pose } from '../gfx/pose';
import { assistTap, GK_EARLY, GK_SPEED, gkError, gkLead, gkSlow, KeeperBrain, type KeeperPlan, KickerBrain, levelAt, PlayerKeeper, type ShotRecord, type Zone, zoneOf } from '../sim/ai';
import { Attempt, type Outcome } from '../sim/attempt';
import { gaugeTime, makeLaunch, type ShotInput, shotSigma, sweetFor } from '../sim/ball';
import { KeeperMotion } from '../sim/keeper';

export class Cancelled extends Error {}
export interface KickHud {
  aimStart(o: { type: ShotType; bend: 1 | -1; sweet: [number, number] }): void; aimEnd(): void; reticle(x: number, y: number, r: number): void; gauge(p: number | null): void;
  keepStart(): void; hint(p: { x: number; y: number; r: number; k: number } | null): void; tapMark(x: number, y: number): void; keepEnd(): void;
}
export interface KickResult { outcome: Outcome; goal: boolean; input: ShotInput; at: V3 | null; speed: number; plan: KeeperPlan | null; keeperSide: number; diveZone: Zone | null; corner: boolean }
const CAM = {
  aim: { pos: [1.5, 2.45, 19.3], look: [0.2, -0.32, 0], fov: 31, hfov: 40 } as Shot, flight: { pos: [0.7, 1.9, 15.2], look: [0, 0.7, 0], fov: 29, hfov: 42 } as Shot,
  keep: { pos: [0, 2.35, -5.7], look: [0, 1.12, 11], fov: 50, hfov: 82 } as Shot,
};
/** tall screens: camera moves behind the line kicker–goal so both stay in frame */
const AIM_TALL: Shot = { pos: [-0.35, 3.3, 20.6], look: [-0.42, -1.3, 0], fov: 30, hfov: 25 }, tall = () => innerWidth / innerHeight < 0.95;
/** Actor: kicker body with run-up, strike and reaction */
class KickerActor {
  mood: 'none' | 'joy' | 'sad' = 'none'; moodT = 0; private rx = 0; private rz = 0; private yaw = Math.PI; private stand = new Pose(); private run = new Pose(); private from: { x: number; z: number } | null = null;
  constructor(readonly ch: Character, readonly mirror: boolean, readonly clip: 'kick_a' | 'kick_b' | 'kick_c') { ch.root.rotation.y = Math.PI; }
  get contact() { return this.ch.clipInfo(this.clip).contact!; }
  update(t: number, dt: number, clock: number) {
    const c = this.ch, k = this.contact; c.clip(this.clip, k + Math.max(-k, t), this.mirror);
    const idle = smoothstep(-k + 0.15, -k, t); if (idle > 0) { this.stand.copy(c.pose); c.stand(clock, 0, 1, this.stand); this.stand.root.x += c.pose.root.x; this.stand.root.z += c.pose.root.z; c.pose.blend(this.stand, idle * 0.85); }
    c.root.position.set(0, 0, 11); c.root.rotation.y = Math.PI;
    if (this.mood !== 'none') {
      this.moodT += dt; const w = smoothstep(0, 0.4, this.moodT); if (!this.from) { this.from = { x: -c.pose.root.x, z: 11 - c.pose.root.z }; this.rx = this.from.x; this.rz = this.from.z; this.yaw = Math.PI; }
      if (this.mood === 'joy') {
        const s = this.mirror ? 1 : -1, sp = 4.4 * smoothstep(0.1, 0.6, this.moodT), want = Math.PI + s * smoothstep(0, 1.1, this.moodT) * 2.2; this.yaw = want; this.rx += Math.sin(this.yaw) * sp * dt; this.rz += Math.cos(this.yaw) * sp * dt;
        c.clip('run', this.moodT * 1.08, false, this.run); c.stand(clock, 4, 1, this.stand); for (const b of [BI.clavicle_l, BI.upperarm_l, BI.lowerarm_l, BI.hand_l, BI.clavicle_r, BI.upperarm_r, BI.lowerarm_r, BI.hand_r]) this.run.q[b].copy(this.stand.q[b]);
      } else { this.yaw = damp(this.yaw, Math.PI, 3, dt); c.stand(clock, 2, 1, this.run); }
      c.pose.root.x *= 1 - w; c.pose.root.z *= 1 - w; c.root.position.set(lerp(0, this.rx, w), 0, lerp(11, this.rz, w)); if (w < 1) { c.root.position.x = this.rx + c.pose.root.x; c.root.position.z = this.rz + c.pose.root.z; } c.root.rotation.y = this.yaw; c.pose.blend(this.run, w);
    }
    c.apply(0.4);
  }
  get head(): V3 { const p = this.ch.root.position; return { x: p.x, y: 1.6, z: p.z }; }
}

export class Stage {
  readonly fx = new Fx(); readonly factory = new CharacterFactory(); hud!: KickHud; private clock = 0; private waiters: { t: number; ok: () => void; no: (e: Error) => void }[] = []; private tick: ((dt: number) => void) | null = null; private paused = false; private rng: Rng = makeRng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  private kicker: KickerActor | null = null; private keeper: Character | null = null; private motion: KeeperMotion | null = null; private attempt: Attempt | null = null; private slots = new Map<string, { sig: string; ch: Character }>(); private show: { ch: Character; keeper: boolean; x: number } | null = null; private showTok = 0; private orbit: number | null = null; private heart = 0; vibrate = true;
  constructor(readonly engine: Engine, readonly audio: Audio) { engine.scene.add(this.fx.group); }

  // ---- time -------------------------------------------------------------
  wait(sec: number) { return new Promise<void>((ok, no) => this.waiters.push({ t: sec, ok, no })); }
  setPaused(p: boolean) { this.paused = p; } get isPaused() { return this.paused; }
  cancel() { const w = this.waiters; this.waiters = []; w.forEach(x => x.no(new Cancelled())); this.tick = null; this.pending?.(new Cancelled()); this.pending = null; this.clearAttempt(); this.hud.aimEnd(); this.hud.keepEnd(); }
  private pending: ((e: Error) => void) | null = null; private skipFn: (() => void) | null = null;
  skip() { this.skipFn?.(); }
  /** wait that a tap can cut short */
  private async beat(min: number, max: number) { await this.wait(min); await new Promise<void>((ok, no) => { let done = false; const f = () => { if (!done) { done = true; this.skipFn = null; ok(); } }; this.skipFn = f; this.wait(max - min).then(f, no); }); }

  frame(real: number) {
    const dt = this.paused ? 0 : Math.min(real, 0.05); this.clock += dt;
    if (dt) { this.tick?.(dt); const due = this.waiters.filter(w => (w.t -= dt) <= 0); if (due.length) { this.waiters = this.waiters.filter(w => w.t > 0); due.forEach(w => w.ok()); } this.fx.update(dt, this.engine.ball.position, this.engine.camera.position); }
    if (this.show) { const { ch, keeper, x } = this.show; ch.root.position.set(x, 0, 8.6); ch.root.rotation.y = Math.sin(this.clock * 0.35) * 0.35; ch.stand(this.clock, keeper ? 0 : 1); ch.apply(); }
    if (this.orbit !== null) { this.orbit += dt * 0.045; const a = this.orbit; this.engine.shot({ pos: [Math.sin(a) * 26, 7 + Math.sin(a * 0.7) * 3, 26 + Math.cos(a) * 22], look: [Math.sin(a + 2.6) * 8, 7, 24 + Math.cos(a + 2.6) * 30], fov: 52 }, isFinite(this.orbitRate) ? 1.2 : Infinity); this.orbitRate = 1; }
    this.engine.frame(dt);
  }
  private orbitRate = Infinity;

  // ---- showcase (menus) -------------------------------------------------
  private async char(slot: string, p: Kicker | Keeper, kit: Kit, gk: boolean) { const sig = `${p.id}|${kit.id}|${this.factory.kitSize}`, s = this.slots.get(slot); if (s?.sig === sig) return s.ch; const ch = await this.factory.create(p.look, kit, p.number, p.latin, gk); const o = this.slots.get(slot); if (o) { o.ch.dispose(); } this.slots.set(slot, { sig, ch }); ch.root.visible = false; this.engine.scene.add(ch.root); return ch; }
  private hideAll() { this.slots.forEach(s => { s.ch.root.visible = false; }); this.show = null; this.kicker = null; this.keeper = null; this.orbit = null; }
  menu() { this.showTok++; this.clearAttempt(); this.hideAll(); this.engine.ball.visible = true; this.engine.ball.position.set(0, 0.11, 11); this.engine.goal.reset(); this.orbit = 0.6; this.orbitRate = Infinity; this.engine.stadium?.excite(0.22); this.audio.crowd(0.1); }
  async showcase(p: Kicker | Keeper, kit: Kit, gk: boolean, x: number) { const tok = ++this.showTok, ch = await this.char('show', p, kit, gk); if (tok !== this.showTok) return; const fresh = !this.show; this.hideAll(); ch.root.visible = true; this.show = { ch, keeper: gk, x }; this.engine.ball.position.set(x + 0.42, 0.11, 8.95); this.engine.shot({ pos: [0, 1.28, 14.1], look: [0, 0.94, 8.6], fov: 24 }, fresh ? Infinity : 5); }
  winner(win: boolean) { const k = this.slots.get('kicker')?.ch; this.clearAttempt(); this.hideAll(); if (!k) return; k.root.visible = true; k.root.position.set(-1.1, 0, 9); k.root.rotation.y = 0.15; this.engine.shot(tall() ? { pos: [-0.7, 1.3, 16.4], look: [-1.1, 0.35, 8.6], fov: 30 } : { pos: [0.6, 1.1, 14.4], look: [0.35, 1.05, 8.6], fov: 27 }, Infinity); this.tick = () => { k.stand(this.clock, win ? 3 : 2); k.apply(); }; if (win) { this.fx.confetti(['#e9c46a', '#ffffff', ...this.engine.stadium!.theme.led], 420); this.engine.stadium?.excite(0.75, 0.4); } else this.engine.stadium?.excite(0.15); }

  // ---- one penalty ------------------------------------------------------
  private clearAttempt() { this.attempt?.dispose(); this.attempt = null; this.tick = null; this.skipFn = null; this.fx.stopTrail(); this.engine.goal.keeperView(false); }
  async prepare(kicker: Kicker, kKit: Kit, keeper: Keeper, gKit: Kit, side: string) { this.showTok++; const [k, g] = await Promise.all([this.char(side === 'home' ? 'kicker' : 'cpuKicker', kicker, kKit, false), this.char(side === 'home' ? 'cpuKeeper' : 'keeper', keeper, gKit, true)]); this.clearAttempt(); this.hideAll(); k.root.visible = g.root.visible = true; this.keeper = g; this.kicker = new KickerActor(k, kicker.foot === 'L', (['kick_a', 'kick_b', 'kick_c'] as const)[Math.floor(this.rng() * 3)]); this.engine.goal.reset(); this.engine.ball.visible = true; this.engine.ball.quaternion.identity(); this.fx.clear(); this.engine.settle(); }

  private begin(keeper: Keeper, speed: number) { this.motion = new KeeperMotion(keeper.stats, keeper.height, speed, this.rng() * 9); this.attempt = new Attempt(this.motion, null, this.rng, -1e6); return this.attempt; }
  private sync(a: Attempt, dt: number, t: number, look: V3 | null) {
    const b = this.engine.ball; b.position.set(a.pos.x, a.pos.y, a.pos.z); b.quaternion.set(a.rot.x, a.rot.y, a.rot.z, a.rot.w); this.kicker!.update(t, dt, this.clock); const g = this.keeper!; g.gaze = look ?? a.pos; const m = a.outcome && a.t - a.outcomeT > 0.75 ? (a.outcome === 'goal' ? 'sad' : 'joy') : 'none'; g.followKeeper(a.keeper, this.clock, m, m === 'none' ? 0 : a.t - a.outcomeT - 0.75); this.engine.goal.update(dt, a.launched ? a.pos : null); this.events(a);
  }
  private events(a: Attempt) {
    for (const e of a.events) { const pan = this.audio.pan(e.p.x), v = clamp01(e.speed / 26);
      if (e.type === 'kick') { this.audio.play('kick', { vol: 0.7 + 0.4 * v, rate: 1.1 - 0.2 * v }); if (e.speed > 17) this.audio.play('whoosh', { vol: 0.45 * v, rate: 0.8 + v * 0.5, delay: 0.05 }); this.engine.shake(0.05 * v); this.buzz(18); }
      else if (e.type === 'net') this.audio.play('net', { vol: 0.35 + 0.8 * v, pan }); else if (e.type === 'post') { this.audio.play('post', { vol: 0.5 + 0.6 * v, pan }); this.engine.shake(0.07); this.fx.impact(e.p, '#ffffff'); this.buzz(30); }
      else if (e.type === 'ground') this.audio.play('bounce', { vol: Math.min(0.6, e.speed * 0.12), pan }); else if (e.type === 'touch') { this.audio.play('punch', { vol: 0.8, pan }); this.engine.shake(0.05); this.fx.impact(e.p, '#fff3cf'); this.fx.ring(e.p, '#ffe9a8'); this.buzz(35); } else { this.audio.play('catch', { vol: 1, pan }); this.fx.ring(e.p, '#ffe9a8'); this.buzz(35); } }
    a.events.length = 0;
  }
  private buzz(ms: number) { if (this.vibrate) try { navigator.vibrate?.(ms); } catch { /* unsupported */ } }
  private heartbeat(dt: number, pressure: number) { if (pressure < 0.75) return; this.heart -= dt; if (this.heart <= 0) { this.heart = 1.05 - 0.3 * pressure; this.audio.play('heart', { vol: 0.8 }); } }
  private result(a: Attempt, input: ShotInput, speed: number, plan: KeeperPlan | null, dive: Zone | null): KickResult { const at = a.crossed ?? { ...a.pos }, goal = a.outcome === 'goal'; return { outcome: a.outcome!, goal, input, at, speed, plan, keeperSide: a.keeper.phase === 'ready' ? 0 : a.keeper.dive01 > 0.3 ? a.keeper.side : 0, diveZone: dive, corner: goal && Math.abs(at.x) > 2.75 && (at.y > 1.65 || at.y < 0.6) }; }
  private run(step: (dt: number) => boolean) { return new Promise<void>((ok, no) => { this.pending = no; this.tick = dt => { if (step(dt)) { this.pending = null; ok(); } }; }); }

  /** The player takes a penalty. */
  aim = { x: 2.4, y: 0.7, type: 'power' as ShotType, bend: 1 as 1 | -1, charging: false, t: 0, release: false, active: false, level: 1 };
  async playerKick(o: { kicker: Kicker; keeper: Keeper; level: number; pressure: number; history: readonly ShotRecord[]; onAim?: () => void }): Promise<KickResult> {
    const e = this.engine, L = o.kicker.foot === 'L' ? -1 : 1, lv = levelAt(o.level), a = this.begin(o.keeper, lv.speed), st = o.kicker.stats, aim = this.aim; const flip = (s: Shot): Shot => ({ ...s, pos: [s.pos[0] * L, s.pos[1], s.pos[2]], look: [s.look[0] * L, s.look[1], s.look[2]] });
    e.shot(flip(tall() ? AIM_TALL : CAM.aim), Infinity); this.audio.crowd(0.16 + 0.12 * o.pressure); e.stadium?.excite(0.18 + 0.25 * o.pressure); Object.assign(aim, { level: o.level, charging: false, release: false, t: 0, active: true });
    this.hud.aimStart({ type: aim.type, bend: aim.bend, sweet: sweetFor(aim.type, o.level) }); o.onAim?.(); let power = 0; const rate = (1 + 0.45 * clamp01(o.pressure * (1.25 - st.composure / 100))) / gaugeTime(o.level);
    await this.run(dt => { // aim & charge
      this.heartbeat(dt, o.pressure); a.keeper.update(dt); a.pos = { x: 0, y: 0.11, z: 11 }; this.sync(a, dt, -99, { x: 0, y: 1, z: 11 });
      if (aim.charging) { aim.t += dt * rate; const c = aim.t % 2; power = c < 1 ? c : 2 - c; this.hud.gauge(power); } const sw = sweetFor(aim.type, o.level), sig = shotSigma(aim.type, (sw[0] + sw[1]) / 2, st, o.pressure, sw), wob = o.pressure * (1 - st.composure / 100) * 0.35, c = e.project({ x: aim.x + Math.sin(this.clock * 2.3) * wob, y: aim.y + Math.cos(this.clock * 1.9) * wob * 0.6, z: 0 }), r = e.project({ x: aim.x + sig * 1.35, y: aim.y, z: 0 }), c0 = e.project({ x: aim.x, y: aim.y, z: 0 }); this.hud.reticle(c.x, c.y, Math.max(12, Math.abs(r.x - c0.x)));
      return aim.release && aim.t > 0;
    });
    aim.active = false; this.hud.aimEnd(); const input: ShotInput = { type: aim.type, x: aim.x, y: aim.y, power: Math.max(0.03, power), bend: aim.bend, sweet: sweetFor(aim.type, o.level) }, brain = new KeeperBrain(o.keeper.stats, lv, o.history, this.rng, { zone: zoneOf(input.x, input.y), composure: st.composure }); a.ctrl = brain; a.t = -this.kicker!.contact;
    const res = await this.fly(a, input, () => makeLaunch(input, st, o.pressure, this.rng), flip(tall() ? { ...AIM_TALL, pos: [-0.2, 2.5, 17.2] } : CAM.flight), 0.72, true, 0.12); return this.result(a, input, res, brain.plan, null);
  }

  /** The player defends a penalty. Tap = dive. */
  tapKeeper: ((px: number, py: number) => void) | null = null;
  async playerSave(o: { kicker: Kicker; keeper: Keeper; level: number; pressure: number; dives: readonly Zone[]; onReady?: () => Promise<void> }): Promise<KickResult> {
    const e = this.engine, a = this.begin(o.keeper, GK_SPEED), pk = new PlayerKeeper(o.keeper.stats), brain = new KickerBrain(o.kicker, o.level, this.rng); a.ctrl = pk; let input = brain.choose(o.dives); const launch0 = () => makeLaunch(input, o.kicker.stats, o.pressure, this.rng); let l = launch0(); const c = this.kicker!.contact, slow = gkSlow(o.level); let dive: Zone | null = null, switched = false;
    e.shot(CAM.keep, Infinity); e.goal.keeperView(true); this.audio.crowd(0.18 + 0.12 * o.pressure); e.stadium?.excite(0.2 + 0.25 * o.pressure); this.hud.keepStart(); let hold = 0.7 + this.rng() * 0.9, t = -c;
    const st = o.keeper.stats, err = gkError(o.level, st.prediction), hx = gauss(this.rng) * err * 0.6, hy = gauss(this.rng) * err * 0.35, lead = gkLead(o.level, st.prediction);
    this.tapKeeper = (px, py) => { const p = e.pick(px, py, 0.3); if (!p || pk.tap || t < -c + 0.02) return; const x = clamp(p.x, -4, 4), y = clamp(p.y, 0.1, 2.7); const seen = t >= -lead, g = t >= GK_EARLY ? assistTap({ x, y }, l.aim, o.level) : { x, y }; pk.press(g.x, g.y, a.t, seen ? -0.03 : -Infinity); dive = zoneOf(g.x, g.y); this.hud.tapMark(px, py); if (t < GK_EARLY && !switched) { switched = true; const n = KickerBrain.punish(input, x, this.rng, o.level); if (n !== input) { input = n; l = launch0(); } } };
    a.t = -1e6; let shown = false; const target = (dt: number) => { hold -= dt; a.keeper.update(dt); a.pos = { x: 0, y: 0.11, z: 11 }; this.heartbeat(dt, o.pressure); this.sync(a, dt, -99, { x: 0, y: 1, z: 11 }); return hold <= 0; };
    await o.onReady?.(); await this.run(target); a.t = -c; const hint = () => { if (pk.tap || a.t < -lead || a.outcome) { if (shown) { shown = false; this.hud.hint(null); } return; } shown = true; const k = clamp01((a.t + lead) / (lead + l.time)), f = a.t > 0 ? 1 - k * 0.75 : 1, p = e.project({ x: l.aim.x + hx * f, y: Math.max(0.15, l.aim.y + hy * f), z: 0.3 }), q = e.project({ x: l.aim.x + hx * f + 0.5 + err * 0.3 * f, y: l.aim.y, z: 0.3 }); this.hud.hint({ x: p.x, y: p.y, r: Math.abs(q.x - p.x), k }); };
    const sp = await this.fly(a, input, () => l, null, slow, false, lead, () => { t = a.t; hint(); }); this.tapKeeper = null; this.hud.keepEnd(); return this.result(a, input, sp, null, dive);
  }

  private async fly(a: Attempt, input: ShotInput, launch: () => ReturnType<typeof makeLaunch>, cam: Shot | null, slow: number, mine: boolean, slowFrom: number, each?: () => void): Promise<number> {
    const e = this.engine; let speed = 0, stop = 0, wh = false;
    await this.run(dt => {
      if (!wh) { wh = true; this.audio.play('whistle', { vol: 0.5 }); }
      if (stop > 0) { stop -= dt; return false; }
      const near = a.launched && a.t > -0.05 && !a.outcome, ts = a.t < -slowFrom ? 1.12 : mine ? (near ? slow : 0.85) : slow; let s = dt * ts;
      while (s > 0) { const h = Math.min(s, 1 / 240); s -= h; a.advance(h); if (!a.launched && a.t >= 0) { const l = launch(); speed = Math.hypot(l.v.x, l.v.y, l.v.z); a.launch(l); if (mine) stop = 0.045; this.fx.turf({ x: 0, y: 0, z: 11 }, e.stadium!.theme.wet > 0.4); this.fx.startTrail({ power: '#ffb35c', curve: '#6ec8ff', knuckle: '#c79bff', chip: '#ffe58a', control: '#9dffc8' }[input.type], input.type === 'power' || input.type === 'knuckle' ? 1 : 0.7); if (cam) e.shot({ ...cam, look: [clamp(l.aim.x, -3.5, 3.5) * 0.35, 1.05, 0] }, 3.2); break; } }
      this.sync(a, dt * ts, a.t, null); each?.(); return a.outcome !== null;
    });
    this.fx.stopTrail(); const goal = a.outcome === 'goal', big = goal === mine; this.kicker!.mood = 'none';
    if (goal) { this.audio.play(mine ? 'cheer' : 'groan', { vol: mine ? 1 : 0.8 }); if (mine) { this.audio.goal(true); e.shake(0.05); } } else if (mine) this.audio.play('groan', { vol: 0.95 }); else this.audio.goal(a.touched); e.stadium?.excite(big ? 0.8 : 0.12, big ? 0.35 : 0); this.buzz(big ? 60 : 20);
    this.tick = dt => { const ts = a.t - a.outcomeT < 0.35 ? 0.55 : 1; a.advance(dt * ts); this.sync(a, dt * ts, a.t, null); }; return speed;
  }
  /** short aftermath; a tap moves straight on */
  async aftermath(r: KickResult, mine: boolean) {
    await this.wait(0.75); if (this.kicker) this.kicker.mood = r.goal ? 'joy' : 'sad'; const e = this.engine, x = this.motion?.body.pelvis.x ?? 0;
    if (mine === r.goal) { // your moment: cut to a close-up that follows the hero
      const base = this.tick, k = this.kicker!, sd = k.mirror ? -1 : 1; let first = true;
      this.tick = dt => { base?.(dt); const p = mine ? { x: k.ch.root.position.x, z: k.ch.root.position.z } : { x: this.motion?.body.pelvis.x ?? x, z: 0.3 }, yaw = mine ? k.ch.root.rotation.y : 0, d = (mine ? 4.6 : 5.2) * (tall() ? 1.45 : 1), a = yaw + (mine ? 0.45 * sd : -0.3); e.shot({ pos: [p.x + Math.sin(a) * d, 1.15, p.z + Math.cos(a) * d], look: [p.x, 1.12, p.z], fov: 33 }, first ? Infinity : 6); first = false; };
    }
    e.goal.keeperView(false); await this.beat(0.35, 1.55); this.tick = null;
  }
  setAimFromScreen(px: number, py: number) { const p = this.engine.pick(px, py, 0); if (p) { this.aim.x = clamp(p.x, -3.62, 3.62); this.aim.y = clamp(p.y, 0.13, 2.42); } }
}
