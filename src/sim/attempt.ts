import RAPIER from '@dimforge/rapier3d-compat';
import { clamp01, len, type Rng, type V3, v3 } from '../core/math';
import { aero, BALL_R, DT, GOAL_H, GOAL_W, type Launch, NO_FLUTTER, POST_R, SPOT_Z } from './ball';
import { KeeperMotion } from './keeper';

export type Outcome = 'goal' | 'catch' | 'save' | 'post' | 'miss';
export type SimEvent = { type: 'kick' | 'post' | 'net' | 'ground' | 'touch' | 'catch'; speed: number; p: V3 };
export interface KeeperController { update(t: number, a: Attempt): void }
export const NET_DEPTH_TOP = 1.5, NET_DEPTH_BOTTOM = 2.1;
export const netBackZ = (y: number) => -(NET_DEPTH_BOTTOM + (NET_DEPTH_TOP - NET_DEPTH_BOTTOM) * clamp01(y / GOAL_H));

let ready: Promise<void> | null = null;
export const initPhysics = () => (ready ??= RAPIER.init());

/** One penalty: ball (Rapier rigid body + custom aerodynamics), frame, net and goalkeeper. t = 0 is the strike. */
export class Attempt {
  t = 0; launched = false; outcome: Outcome | null = null; outcomeT = 0; crossed: V3 | null = null; touched = false; hitPost = false; caught = false;
  events: SimEvent[] = []; pos = v3(0, BALL_R, SPOT_Z); vel = v3(); rot = { x: 0, y: 0, z: 0, w: 1 };
  private world: RAPIER.World; private q = new RAPIER.EventQueue(true); private ball: RAPIER.RigidBody; private parts: RAPIER.RigidBody[] = []; private tag = new Map<number, 'post' | 'ground' | 'hand' | 'body'>();
  private shot: Launch | null = null; private sph: { p: V3; r: number; hand: boolean }[] = []; private acc = 0; private inNet = false; private settle = 0; private rebound = 0; private catchOff = v3(); private prevIn = false; private lastGround = 0;

  constructor(readonly keeper: KeeperMotion, public ctrl: KeeperController | null, private rng: Rng, startT = -2) {
    this.t = startT; const w = this.world = new RAPIER.World({ x: 0, y: 0, z: 0 }); w.timestep = DT; const R = RAPIER;
    const fixed = (d: RAPIER.ColliderDesc, tag: 'post' | 'ground') => { const c = w.createCollider(d.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS)); this.tag.set(c.handle, tag); };
    fixed(R.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.5, 0).setRestitution(0.58).setFriction(0.55), 'ground');
    const hw = GOAL_W / 2 + POST_R, q = Math.SQRT1_2;
    for (const s of [-1, 1]) fixed(R.ColliderDesc.capsule((GOAL_H + POST_R) / 2, POST_R).setTranslation(s * hw, (GOAL_H + POST_R) / 2, 0).setRestitution(0.68).setFriction(0.2), 'post');
    fixed(R.ColliderDesc.capsule(hw, POST_R).setTranslation(0, GOAL_H + POST_R, 0).setRotation({ x: 0, y: 0, z: q, w: q }).setRestitution(0.68).setFriction(0.2), 'post');
    fixed(R.ColliderDesc.cuboid(45, 0.5, 0.1).setTranslation(0, 0.5, -6.2).setRestitution(0.35), 'ground');
    for (const s of keeper.spheres(this.sph)) {
      const b = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(s.p.x, s.p.y, s.p.z));
      const c = w.createCollider(R.ColliderDesc.ball(s.r).setRestitution(s.hand ? 0.25 : 0.4).setFriction(0.5).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), b); this.tag.set(c.handle, s.hand ? 'hand' : 'body'); this.parts.push(b);
    }
    this.ball = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, BALL_R, SPOT_Z).setCcdEnabled(true).setCanSleep(false));
    w.createCollider(R.ColliderDesc.ball(BALL_R).setMass(0.43).setRestitution(0.6).setFriction(0.45).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), this.ball);
  }
  launch(l: Launch) {
    this.shot = l; this.launched = true; this.t = 0; this.ball.setLinvel(l.v, true); this.ball.setAngvel(l.w, true); this.events.push({ type: 'kick', speed: l.speed, p: { ...this.pos } });
  }
  get spin(): V3 { return this.shot?.w ?? v3(); }
  dispose() { this.q.free(); this.world.free(); }

  advance(dt: number) { this.acc += Math.min(dt, 0.1); while (this.acc >= DT) { this.acc -= DT; this.step(); } }

  step() {
    this.t += DT; this.ctrl?.update(this.t, this); this.keeper.update(DT);
    this.keeper.spheres(this.sph); this.sph.forEach((s, i) => this.parts[i].setNextKinematicTranslation(s.p));
    const b = this.ball;
    if (this.caught) {
      const h = this.keeper.body, c = v3((h.handL.x + h.handR.x) / 2 + this.catchOff.x, Math.max(BALL_R, (h.handL.y + h.handR.y) / 2), (h.handL.z + h.handR.z) / 2 + 0.08);
      for (const k of ['x', 'y', 'z'] as const) this.pos[k] += (c[k] - this.pos[k]) * 0.2;
      this.catchOff.x *= 0.97; return;
    }
    if (this.launched) {
      const v = { ...b.linvel() }, w = b.angvel(), p = b.translation();
      aero(v, w, this.t, this.shot && !this.touched && !this.hitPost ? this.shot.flutter : NO_FLUTTER, DT);
      if (p.y < BALL_R + 0.02) { const s = Math.hypot(v.x, v.z), k = Math.max(0, 1 - (1.6 * DT) / Math.max(s, 0.01)); v.x *= k; v.z *= k; }
      this.net(p, v); b.setLinvel(v, true);
    }
    this.world.step(this.q);
    if (this.launched) this.q.drainCollisionEvents((h1, h2, on) => { if (on) this.contact(this.tag.get(h1) ?? this.tag.get(h2)); });
    const p = b.translation(), v = b.linvel(), r = b.rotation(); this.pos = v3(p.x, p.y, p.z); this.vel = v3(v.x, v.y, v.z); this.rot = { x: r.x, y: r.y, z: r.z, w: r.w };
    this.judge();
  }

  /** soft net: damped spring just beyond the panel, from the inside or the outside */
  private net(p: V3, v: V3) {
    const hw = GOAL_W / 2, inside = this.outcome === 'goal' || (this.prevIn && Math.abs(p.x) < hw + 0.8);
    if (inside && p.z < 0.1) {
      const push = (pen: number, axis: 'x' | 'y' | 'z', dir: number) => {
        if (pen <= 0) return; if (!this.inNet) { this.inNet = true; this.events.push({ type: 'net', speed: len(v), p: { ...p } }); }
        v[axis] += dir * (190 * pen + 60 * pen * Math.max(0, -v[axis] * dir)) * DT * 1.6; const k = Math.exp(-9 * DT * (1 + pen * 4)); v.x *= k; v.y *= k; v.z *= k;
      };
      push(netBackZ(p.y) + BALL_R - p.z, 'z', 1); push(p.x + BALL_R - hw, 'x', -1); push(-hw - p.x + BALL_R, 'x', 1); push(p.y + BALL_R - GOAL_H, 'y', -1);
    } else if (this.crossed && !inside && p.z < 0 && p.z > netBackZ(p.y) - 0.2 && Math.abs(p.x) < hw + BALL_R && p.y < GOAL_H + BALL_R) {
      if (!this.inNet) { this.inNet = true; this.events.push({ type: 'net', speed: len(v) * 0.5, p: { ...p } }); }
      if (p.y > GOAL_H - 0.4 && Math.abs(p.x) < hw) v.y += 60 * DT; else v.x += Math.sign(p.x) * 70 * DT; const k = Math.exp(-3 * DT); v.x *= k; v.z *= k;
    }
  }

  private contact(tag?: 'post' | 'ground' | 'hand' | 'body') {
    const v = this.ball.linvel(), sp = len(this.vel), p = { ...this.pos };
    if (tag === 'ground') { if (this.t - this.lastGround > 0.08 && Math.abs(this.vel.y) > 0.6) this.events.push({ type: 'ground', speed: Math.abs(this.vel.y), p }); this.lastGround = this.t; }
    else if (tag === 'post') { this.hitPost = true; this.events.push({ type: 'post', speed: sp, p }); }
    else if ((tag === 'hand' || tag === 'body') && this.outcome !== 'goal') {
      const first = !this.touched, k = this.keeper; this.touched = true; if (!first) return;
      const st = k.stats, stretch = clamp01((Math.abs(k.target.x) - 0.6) / 2.6), h = k.body, cx = (h.handL.x + h.handR.x) / 2, cy = (h.handL.y + h.handR.y) / 2, off = Math.hypot(p.x - cx, p.y - cy);
      const pc = 0.45 + 0.75 * (st.catching / 100) - (sp - 15) / 26 - stretch * 0.42 - (tag === 'body' ? 0.25 : 0) - Math.max(0, off - 0.12);
      if (!this.outcome && this.rng() < pc) { this.caught = true; this.catchOff = v3(p.x - cx, 0, 0); this.events.push({ type: 'catch', speed: sp, p }); this.finish('catch'); return; }
      this.events.push({ type: 'touch', speed: sp, p });
      // strong wrists turn it away; a fingertip on a fierce shot may only slow it down
      const q = clamp01(1.12 - off * 1.7 + (st.catching - 70) / 200 - (sp - 20) / 60 + (this.rng() - 0.5) * 0.3), side = Math.sign(p.x - k.body.pelvis.x) || 1;
      if (tag === 'hand') {
        if (q > 0.32) this.ball.setLinvel({ x: side * (2 + 5 * stretch) * (0.6 + this.rng() * 0.7) + this.vel.x * 0.15, y: 1 + this.rng() * 3, z: 2.5 + sp * 0.16 * q + this.rng() * 2 }, true);
        else this.ball.setLinvel({ x: this.vel.x * 0.75 + side * 2.2, y: this.vel.y * 0.7 + 1.5, z: this.vel.z * 0.55 }, true);
      } else if (v.z < 1.5) this.ball.setLinvel({ x: v.x, y: v.y, z: Math.max(v.z, 1.5 + sp * 0.1) }, true);
    }
  }
  private finish(o: Outcome) { this.outcome = o; this.outcomeT = this.t; }

  private judge() {
    if (this.outcome || !this.launched) return;
    const p = this.pos, hw = GOAL_W / 2, within = Math.abs(p.x) < hw && p.y < GOAL_H;
    if (!this.crossed && p.z < 0) { this.crossed = { ...p }; this.prevIn = within; }
    if (this.crossed && p.z > 0) { this.crossed = null; this.prevIn = false; }
    if (p.z < -BALL_R) { if (this.prevIn) this.finish('goal'); else this.finish(this.touched ? 'save' : this.hitPost ? 'post' : 'miss'); return; }
    if ((this.touched || this.hitPost) && this.vel.z > -0.4) { this.rebound += DT; if (this.rebound > 0.35) this.finish(this.touched ? 'save' : 'post'); } else this.rebound = 0;
    if (len(this.vel) < 0.3) { this.settle += DT; if (this.settle > 0.3) this.finish(this.touched ? 'save' : 'miss'); }
    if (this.t > 4) this.finish(this.touched ? 'save' : 'miss');
  }
}
