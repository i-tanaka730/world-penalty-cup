import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, type V3 } from '../core/math';

/** 22 animated joints. Rest orientation of every joint is identity, so rotations retarget 1:1 between bodies. */
export const BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'] as const;
export type Bone = (typeof BONES)[number];
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<Bone, number>;
export const PARENT = BONES.map(b => ({ pelvis: -1, spine_01: 0, spine_02: 1, spine_03: 2, neck_01: 3, head: 4, clavicle_l: 3, upperarm_l: 6, lowerarm_l: 7, hand_l: 8, thigh_l: 0, calf_l: 10, foot_l: 11, ball_l: 12, clavicle_r: 3, upperarm_r: 14, lowerarm_r: 15, hand_r: 16, thigh_r: 0, calf_r: 18, foot_r: 19, ball_r: 20 })[b]);
const N = BONES.length;

export class Pose {
  q = Array.from({ length: N }, () => new Quaternion()); root = new Vector3();
  copy(o: Pose) { for (let i = 0; i < N; i++) this.q[i].copy(o.q[i]); this.root.copy(o.root); return this; }
  blend(o: Pose, t: number) { for (let i = 0; i < N; i++) this.q[i].slerp(o.q[i], t); this.root.lerp(o.root, t); return this; }
  mirror() {
    for (let i = 0; i < N; i++) { const b = BONES[i]; if (b.endsWith('_l')) { const j = BI[b.replace('_l', '_r') as Bone], t = this.q[i].clone(); this.q[i].copy(this.q[j]); this.q[j].copy(t); } }
    for (const q of this.q) { q.y = -q.y; q.z = -q.z; } this.root.x = -this.root.x; return this;
  }
}

export interface Clip { frames: number; fps: number; loop: boolean; hip: number; contact?: number; apex?: number; speed?: number; data: Int16Array }
export type ClipName = 'kick_a' | 'kick_b' | 'kick_c' | 'run' | 'walk' | 'jump';
export async function loadClips(base: string): Promise<Record<ClipName, Clip>> {
  const [js, bin] = await Promise.all([fetch(`${base}anims.json`).then(r => r.json()), fetch(`${base}anims.bin`).then(r => r.arrayBuffer())]);
  const out = {} as Record<ClipName, Clip>; for (const [n, c] of Object.entries<Clip & { offset: number }>(js.clips)) out[n as ClipName] = { ...c, data: new Int16Array(bin, c.offset, c.frames * (N * 4 + 3)) };
  return out;
}
const qa = new Quaternion(), qb = new Quaternion();
export function sample(c: Clip, t: number, out: Pose, hip = c.hip) {
  let f = t * c.fps; const n = c.frames; if (c.loop) f = ((f % n) + n) % n; else f = clamp(f, 0, n - 1);
  const i = Math.floor(f), j = c.loop ? (i + 1) % n : Math.min(i + 1, n - 1), k = f - i, S = N * 4 + 3, d = c.data, a = i * S, b = j * S, s = 1 / 32767;
  for (let q = 0; q < N; q++) { const o = q * 4; qa.set(d[a + o] * s, d[a + o + 1] * s, d[a + o + 2] * s, d[a + o + 3] * s); qb.set(d[b + o] * s, d[b + o + 1] * s, d[b + o + 2] * s, d[b + o + 3] * s); out.q[q].copy(qa.slerp(qb, k)).normalize(); }
  const r = N * 4, h = hip / c.hip / 5000; out.root.set((d[a + r] + (d[b + r] - d[a + r]) * k) * h, (d[a + r + 1] + (d[b + r + 1] - d[a + r + 1]) * k) * h, (d[a + r + 2] + (d[b + r + 2] - d[a + r + 2]) * k) * h); return out;
}

/** Body measurements read from the loaded skeleton. */
export interface Rig { pos: Vector3[] }
const m4 = new Matrix4(), vx = new Vector3(), vy = new Vector3(), vz = new Vector3();
/** rotation whose +axis `y` maps to dir and hinge `x` is as close as possible to hinge */
function basis(dir: Vector3, hinge: Vector3, out: Quaternion) { vy.copy(dir).normalize(); vz.crossVectors(hinge, vy).normalize(); vx.crossVectors(vy, vz); return out.setFromRotationMatrix(m4.makeBasis(vx, vy, vz)); }

/** Solves poses in model space (y up, facing +z). Writes local rotations into a Pose. */
export class Solver {
  G = Array.from({ length: N }, () => new Quaternion()); P = Array.from({ length: N }, () => new Vector3());
  constructor(readonly rig: Rig) {}
  /** forward kinematics of a pose -> model-space G, P */
  fk(p: Pose) { for (let i = 0; i < N; i++) this.fkOne(p, i); }
  private fkOne(p: Pose, i: number) { const u = PARENT[i]; if (u < 0) { this.G[0].copy(p.q[0]); this.P[0].copy(p.root); } else { this.G[i].multiplyQuaternions(this.G[u], p.q[i]); this.P[i].copy(this.rig.pos[i]).sub(this.rig.pos[u]).applyQuaternion(this.G[u]).add(this.P[u]); } }
  private down(p: Pose, i: number) { this.fkOne(p, i); for (let c = i + 1; c < N; c++) if (PARENT[c] === i) this.down(p, c); }
  setG(p: Pose, i: number, g: Quaternion) { const u = PARENT[i]; if (u < 0) p.q[i].copy(g); else p.q[i].copy(this.G[u]).invert().multiply(g); this.down(p, i); }
  /** two-bone IK; hinge = world axis the joint bends around */
  limb(p: Pose, a: number, target: Vector3, hinge: Vector3, bendSign: number, end?: Quaternion) {
    const b = a + 1, c = a + 2, R = this.rig.pos, l1 = R[a].distanceTo(R[b]), l2 = R[b].distanceTo(R[c]);
    if (a === BI.upperarm_l || a === BI.upperarm_r) { // relaxed shoulder: the clavicle sinks when the arm hangs, lifts when it is raised
      const sd = a === BI.upperarm_l ? 1 : -1, k = clamp((target.y - this.P[a].y) / 0.5, -1, 0.7); this.setG(p, a - 1, this.G[a - 1].clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), sd * k * 0.24)));
    }
    const A = this.P[a], d = new Vector3().subVectors(target, A), L = clamp(d.length(), Math.abs(l1 - l2) + 0.03, (l1 + l2) * 0.9985); d.normalize();
    const cosA = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), h = hinge.clone().addScaledVector(d, -hinge.dot(d)).normalize(); if (h.lengthSq() < 0.5) h.set(1, 0, 0);
    const d1 = d.clone().applyAxisAngle(h, bendSign * Math.acos(cosA)), knee = A.clone().addScaledVector(d1, l1), d2 = A.clone().addScaledVector(d, L).sub(knee).normalize();
    const r1 = new Vector3().subVectors(R[b], R[a]), r2 = new Vector3().subVectors(R[c], R[b]), arm = a === BI.upperarm_l || a === BI.upperarm_r;
    const rh = arm ? new Vector3().crossVectors(r1, r2).normalize().multiplyScalar(bendSign < 0 ? 1 : -1) : new Vector3(1, 0, 0);
    const q0 = new Quaternion(), q1 = new Quaternion();
    this.setG(p, a, basis(d1, h, q1).multiply(basis(r1, rh, q0).invert())); this.setG(p, b, basis(d2, h, q1).multiply(basis(r2, rh, q0).invert()));
    if (end) this.setG(p, c, end);
  }
  /** pelvis->chest chain along the given points with a blended twist */
  trunk(p: Pose, pelvis: V3, chest: V3, face: Vector3, headDir?: Vector3) {
    const up = new Vector3(chest.x - pelvis.x, chest.y - pelvis.y, chest.z - pelvis.z).normalize(), right = new Vector3().crossVectors(up, face).normalize(), g = basis(up, right, new Quaternion());
    p.root.set(pelvis.x, pelvis.y, pelvis.z); const legs = g.clone().slerp(new Quaternion(), 0.25); this.setG(p, 0, legs);
    for (let i = 1; i <= 3; i++) this.setG(p, i, legs.clone().slerp(g, i / 3));
    this.setG(p, BI.clavicle_l, g); this.setG(p, BI.clavicle_r, g);
    const f = headDir ?? face, hu = new Vector3(0, 1, 0).lerp(up, 0.55).normalize(), hr = new Vector3().crossVectors(hu, f).normalize(), hg = basis(hu, hr, new Quaternion());
    this.setG(p, BI.neck_01, g.clone().slerp(hg, 0.5)); this.setG(p, BI.head, hg);
  }
}
