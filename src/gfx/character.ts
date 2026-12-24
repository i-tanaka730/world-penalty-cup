import { Bone as TBone, Color, DoubleSide, Group, MathUtils, type Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, type SkinnedMesh, SRGBColorSpace, type Texture, TextureLoader, Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Kit, Look } from '../data/roster';
import { BI, type Bone, BONES, type Clip, type ClipName, loadClips, Pose, type Rig, sample, Solver } from './pose';
import { clothNormal, paintKit } from './kit';
import { clamp01, lerp, smoothstep, type V3 } from '../core/math';
import type { KeeperMotion } from '../sim/keeper';

const BASE = import.meta.env.BASE_URL + 'assets/';
/** Loads and caches shared character resources. */
export class CharacterFactory {
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); private tl = new TextureLoader(); private models = new Map<string, Promise<Group>>(); private tex = new Map<string, Promise<Texture>>(); clips!: Record<ClipName, Clip>; private cloth = clothNormal();
  kitSize = 1024;
  async init() { this.clips = await loadClips(BASE + 'anims/'); }
  private model(id: string) { let p = this.models.get(id); if (!p) { p = this.gltf.loadAsync(`${BASE}characters/${id}.glb`).then(g => g.scene as unknown as Group); p.catch(() => this.models.delete(id)); this.models.set(id, p); } return p; }
  private texture(n: string) { let p = this.tex.get(n); if (!p) { p = this.tl.loadAsync(`${BASE}characters/${n}.webp`).then(t => { t.flipY = false; t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; }); p.catch(() => this.tex.delete(n)); this.tex.set(n, p); } return p; }
  async create(look: Look, kit: Kit, number: number, name: string, keeper: boolean): Promise<Character> {
    const [src, skin, hair, brow, lash, eye] = await Promise.all([this.model(look.model), this.texture(`skin_${look.skin}`), look.hair ? this.texture(`hair_${look.hair}`) : null, this.texture(look.brow), this.texture('lashes'), this.texture(`eye_${look.eye}`)]);
    const root = cloneSkinned(src) as Group, tint = new Color(look.skinTint ?? '#ffffff'), kitTex = paintKit(kit, { number, name, long: keeper }, this.kitSize), hairCol = new Color(look.hairColor).multiplyScalar(1.7);
    const cn = this.cloth.clone(); cn.repeat.set(7, 5); cn.needsUpdate = true;
    const mats: Record<string, MeshStandardMaterial> = {
      skin: new MeshPhysicalMaterial({ map: skin, color: tint, roughness: 0.56, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new Color('#ff9a7a'), clearcoat: 0.12, clearcoatRoughness: 0.45 }),
      kit: new MeshPhysicalMaterial({ map: kitTex, roughness: 0.82, normalMap: cn, normalScale: new Vector2(0.5, 0.5), sheen: 0.35, sheenRoughness: 0.6, sheenColor: new Color('#ffffff').multiplyScalar(0.35), side: DoubleSide }),
      boots: bootMaterial(look.boots), gloves: gloveMaterial(keeper ? kit.alt : '#fff', kit.trim),
      hair: new MeshStandardMaterial({ map: hair, color: hairCol, roughness: 0.62, alphaTest: 0.4, side: DoubleSide, alphaToCoverage: true }),
      brows: new MeshStandardMaterial({ map: brow, color: hairCol, roughness: 0.9, transparent: true, depthWrite: false }), lashes: new MeshStandardMaterial({ map: lash, color: '#241a14', roughness: 0.9, transparent: true, depthWrite: false, side: DoubleSide }),
      eyes: new MeshPhysicalMaterial({ map: eye, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
    };
    root.traverse(o => { const m = o as SkinnedMesh; if (!m.isSkinnedMesh) return; const n = (m.material as MeshStandardMaterial).name; m.material = mats[n] ?? mats.skin; m.castShadow = !['brows', 'lashes', 'eyes'].includes(n); m.receiveShadow = true; m.frustumCulled = false; m.name = n; });
    return new Character(root, this.clips, look, kitTex, cn, keeper);
  }
}
function bootMaterial([main, accent]: [string, string]) {
  const m = new MeshPhysicalMaterial({ color: main, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 }), a = new Color(accent);
  m.onBeforeCompile = s => { s.uniforms.uAcc = { value: a }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = (bindMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform vec3 uAcc;').replace('#include <color_fragment>', 'float h = vRest.y; float sw = smoothstep(.004, .0, abs(h - .055 - .32 * (vRest.z - .06)) - .010) * step(-.02, vRest.z); float lace = step(.5, fract(vRest.z * 60.)) * step(.075, h) * step(.05, vRest.z) * step(vRest.z, .13); diffuseColor.rgb = mix(diffuseColor.rgb, uAcc, clamp(sw + step(h, .024) + lace * .8, 0., 1.));'); };
  return m;
}
function gloveMaterial(main: string, accent: string) {
  const m = new MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.75 }), a = new Color(accent), b = new Color(main);
  m.onBeforeCompile = s => { s.uniforms.uA = { value: a }; s.uniforms.uB = { value: b }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvG = uv;'); s.vertexShader = s.vertexShader.includes('attribute vec2 uv') ? s.vertexShader : s.vertexShader;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform vec3 uA, uB;').replace('#include <color_fragment>', 'float pf = smoothstep(.46, .54, vG.x); vec3 bk = mix(uB, uA, step(.5, fract(vG.y * 7.)) * .85); diffuseColor.rgb = mix(bk, diffuseColor.rgb, pf); diffuseColor.rgb = mix(diffuseColor.rgb, uA, step(vG.y, .17));'); };
  return m;
}

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), v = (p: V3) => new Vector3(p.x, p.y, p.z);
const E = (x: number, y: number, z: number) => new Quaternion().setFromAxisAngle(Y, y).multiply(new Quaternion().setFromAxisAngle(X, x)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), z));

export class Character {
  readonly pose = new Pose(); readonly rig: Rig; readonly solver: Solver; private bones: TBone[] = []; private fingers: { b: TBone; ax: Vector3; thumb: boolean }[] = []; private tmp = new Pose(); private tmp2 = new Pose(); readonly hip: number; gaze: V3 | null = null; private grip = 0.35;
  constructor(readonly root: Group, private clips: Record<ClipName, Clip>, readonly look: Look, private kitTex: Texture, private cn: Texture, readonly keeper: boolean) {
    const by = new Map<string, TBone>(); root.traverse(o => { if ((o as TBone).isBone || BONES.includes(o.name as Bone) || o.name === 'Root') by.set(o.name, o as TBone); });
    root.updateMatrixWorld(true); const pos = BONES.map(b => { const o = by.get(b)!; this.bones.push(o); return new Vector3().setFromMatrixPosition(o.matrixWorld); });
    this.rig = { pos }; this.solver = new Solver(this.rig); this.hip = pos[0].y;
    for (const s of ['l', 'r']) { const P = (n: string) => new Vector3().setFromMatrixPosition(by.get(`${n}_${s}`)!.matrixWorld), across = P('pinky_01').sub(P('index_01')).normalize(); for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) for (const k of ['01', '02', '03']) { const b = by.get(`${f}_${k}_${s}`); if (b) this.fingers.push({ b, ax: across.clone().multiplyScalar(s === 'l' ? 1 : -1), thumb: f === 'thumb' }); } }
  }
  dispose() { this.root.traverse(o => { const m = o as Mesh; if (m.isMesh) (m.material as MeshStandardMaterial).dispose(); }); this.kitTex.dispose(); this.cn.dispose(); this.root.removeFromParent(); }

  /** write the pose to the bones */
  apply(grip = this.grip) {
    for (let i = 0; i < BONES.length; i++) this.bones[i].quaternion.copy(this.pose.q[i]); this.bones[0].position.copy(this.pose.root).sub(this.bones[0].parent!.position);
    for (const f of this.fingers) f.b.quaternion.setFromAxisAngle(f.ax, (f.thumb ? 0.35 : 1) * grip);
  }
  clip(n: ClipName, t: number, mirror = false, out = this.pose) { sample(this.clips[n], t, out, this.hip); if (mirror) out.mirror(); return out; }
  clipInfo(n: ClipName) { return this.clips[n]; }

  /** Standing, breathing, weight shifting. mood: 0 calm, 1 hands on hips, 2 head in hands, 3 arms aloft, 4 arms wide, 5 clap */
  stand(t: number, mood: number, k = 1, out = this.pose) {
    const p = k < 1 ? this.tmp.copy(out) : out, s = this.solver, br = Math.sin(t * 1.9) * 0.006, sw = Math.sin(t * 0.7) * 0.018, h = this.hip, sc = h / 0.95, sad = mood === 2 ? 1 : 0, bounce = mood === 3 || mood === 4 ? Math.abs(Math.sin(t * 7)) * 0.05 : 0;
    for (const q of p.q) q.identity();
    const lean = sad * 0.24 - (mood >= 3 ? 0.05 : 0); s.trunk(p, { x: sw, y: h - 0.02 - sad * 0.05 + bounce, z: 0 }, { x: sw * 0.4, y: h + 0.44 + br - sad * 0.08 + bounce, z: 0.02 + lean }, new Vector3(0, -lean * 2, 1), new Vector3(Math.sin(t * 0.43) * 0.12, -sad * 0.9 + (mood >= 3 ? 0.25 : 0), 1).normalize());
    for (const [a, sd] of [[BI.thigh_l, 1], [BI.thigh_r, -1]] as const) s.limb(p, a, new Vector3(sd * 0.13 * sc + (sd > 0 ? 0.02 : 0), this.rig.pos[BI.foot_l].y + Math.max(0, bounce - 0.03), sd > 0 ? 0.05 : -0.04), X, -1, E(0, sd * 0.22, 0));
    for (const [a, sd] of [[BI.upperarm_l, 1], [BI.upperarm_r, -1]] as const) {
      const sh = s.P[a], hd = s.P[BI.head]; let T: Vector3, hinge = new Vector3(1, 0, sd * 0.25);
      if (mood === 1) { T = new Vector3(sd * 0.185 + sw, h + 0.05, 0.03); hinge = new Vector3(0, 1, 0).multiplyScalar(sd); }
      else if (mood === 2) { T = hd.clone().add(new Vector3(sd * 0.10, 0.13, 0.04)); hinge = new Vector3(0.6, 0.2 * sd, sd).multiplyScalar(1); }
      else if (mood === 3) { T = sh.clone().add(new Vector3(sd * 0.22, 0.50 + bounce, 0.10)); hinge = new Vector3(1, 0, 0); }
      else if (mood === 4) { T = sh.clone().add(new Vector3(sd * 0.52, 0.12 + 0.05 * Math.sin(t * 5), 0.12)); hinge = new Vector3(0, -sd, 0.2); }
      else if (mood === 5) { T = new Vector3(sd * (0.05 + 0.09 * Math.abs(Math.sin(t * 9))), h + 0.45, 0.36); hinge = new Vector3(0.6, sd * 0.6, 0); }
      else T = sh.clone().add(new Vector3(sd * 0.11, -0.53 * sc, 0.07 + sw * 0.6));
      s.limb(p, a, T, hinge, 1);
      const G = s.G[a + 1]; s.setG(p, a + 2, G.clone());
    }
    if (k < 1) out.blend(p, k); return out;
  }

  /** GK: skeleton follows the physics points */
  followKeeper(m: KeeperMotion, t: number, mood: 'none' | 'joy' | 'sad' = 'none', moodT = 0) {
    const b = m.body, p = this.pose, s = this.solver, d = m.dive01, prog = m.phase === 'ready' ? 0 : smoothstep(0, 0.7, m.progress), side = m.side, air = d * prog;
    for (const q of p.q) q.identity();
    const up = v(b.chest).sub(v(b.pelvis)).normalize(), face = new Vector3(0, 0, 1).addScaledVector(up, -up.z); // chest opens towards the shot
    const look = new Vector3(this.gaze ? this.gaze.x - b.head.x : 0, this.gaze ? this.gaze.y - b.head.y : 0, this.gaze ? Math.max(0.6, this.gaze.z - b.head.z) : 1).normalize();
    if (m.phase === 'down' || m.phase === 'fall') look.lerp(new Vector3(0, -0.2, 1), 0.5).normalize();
    s.trunk(p, b.pelvis, b.chest, face.normalize(), look);
    const foot = this.rig.pos[BI.foot_l].y - 0.09;
    for (const [a, f, sd] of [[BI.thigh_l, b.footL, 1], [BI.thigh_r, b.footR, -1]] as const) {
      const lead = sd === side, T = v(f); T.y = Math.max(foot + 0.05, T.y); const hinge = new Vector3(1, 0, 0).applyQuaternion(s.G[0]).lerp(new Vector3(1, 0, -sd * 0.7), 1 - air).normalize();
      if (air > 0.3 && !lead) T.lerp(s.P[a], 0.28 * air); // top leg tucks
      s.limb(p, a, T, hinge, -1); const plant = E(0, sd * 0.35, 0), pointed = s.G[a + 1].clone().multiply(E(0.7, 0, 0)); s.setG(p, a + 2, plant.slerp(pointed, clamp01(air * 1.4)));
    }
    for (const [a, h, sd] of [[BI.upperarm_l, b.handL, 1], [BI.upperarm_r, b.handR, -1]] as const) {
      const T = v(h).add(new Vector3(0, 0, -0.05)), wrist = v(h).sub(s.P[a]).normalize(); T.addScaledVector(wrist, -0.09 * lerp(0.6, 1, air));
      const hinge = new Vector3(1, sd * 0.25, sd * 0.5).lerp(new Vector3(0, 0, 0).crossVectors(up, new Vector3(0, 0, 1)).multiplyScalar(-1).normalize(), air).normalize(); if (hinge.lengthSq() < 0.1) hinge.set(1, 0, 0);
      s.limb(p, a, T, hinge, 1);
      // open palms towards the ball
      const fwd = s.G[a + 1], r0 = new Vector3().subVectors(this.palmTip(a + 2), this.rig.pos[a + 2]).normalize(), want = wrist.clone().lerp(new Vector3(0, 0.8, 0.35), 0.55 * (1 - air)).normalize(), n0 = this.palmNormal(sd), q1 = new Quaternion().setFromUnitVectors(r0, want), n1 = n0.clone().applyQuaternion(q1), nw = new Vector3(-sd * 0.15, 0, 1).addScaledVector(want, -(new Vector3(-sd * 0.15, 0, 1).dot(want))).normalize();
      const ang = Math.atan2(new Vector3().crossVectors(n1, nw).dot(want), n1.dot(nw)); const g = new Quaternion().setFromAxisAngle(want, ang).multiply(q1); s.setG(p, a + 2, fwd.clone().slerp(g, 0.92));
    }
    if (mood !== 'none' && moodT > 0) { // get up and react
      const k = smoothstep(0, d > 0.4 ? 0.75 : 0.35, moodT), arc = Math.sin(k * Math.PI) * 0.12; const px = b.pelvis.x; this.tmp2.copy(p); this.stand(t, mood === 'joy' ? 3 : 2, 1, this.tmp2); this.tmp2.root.x += px; this.tmp2.root.z += b.pelvis.z; p.blend(this.tmp2, k); p.root.y += arc * (mood === 'joy' ? 1 : 0.3) * d;
    }
    this.apply(lerp(0.32, 0.12, prog));
  }
  private palmTip(hand: number) { const s = hand === BI.hand_l ? 'l' : 'r'; let o = this.palmCache[s]; if (!o) { const b = this.bones[hand].children.find(c => c.name.startsWith('middle_01'))!; o = this.palmCache[s] = this.rig.pos[hand].clone().add(b.position); } return o; }
  private palmCache: Record<string, Vector3> = {}; private nCache: Record<string, Vector3> = {};
  private palmNormal(sd: number) { const s = sd > 0 ? 'l' : 'r'; let n = this.nCache[s]; if (!n) { const c = this.bones[sd > 0 ? BI.hand_l : BI.hand_r].children, i = c.find(x => x.name.startsWith('index_01'))!.position, k = c.find(x => x.name.startsWith('pinky_01'))!.position; n = this.nCache[s] = new Vector3().crossVectors(i, k).normalize().multiplyScalar(sd); } return n; }

  faceTo(angle: number) { this.root.rotation.y = angle; }
  static readonly deg = MathUtils.degToRad;
}
