import { PX } from './px';
import { CustomToneMapping, Color, DirectionalLight, Fog, HemisphereLight, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, ShaderChunk, SRGBColorSpace, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three';
import { Post } from './post';
import { damp, lerp, type V3 } from '../core/math';
import { Goal, makeBall, Pitch } from './pitch';
import { loadCrowdAtlas, Stadium } from './stadium';
import { THEMES } from './themes';

// without the post chain (low quality) the same film curve and grade run inside each material
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', 'vec3 CustomToneMapping( vec3 color ) { vec3 c = pow( AgXToneMapping( color ), vec3( 1. / 2.2 ) ); c = mix( vec3( dot( c, vec3( .2126, .7152, .0722 ) ) ), c, 1.1 ); c = max( vec3( 0. ), c - .035 ) * 1.055; c = mix( c, c * c * ( 3. - 2. * c ), .8 ); return pow( clamp( c, 0., 1. ), vec3( 2.2 ) ); }');

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITY_ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];
interface Preset { dpr: number; shadow: number; shadow2: boolean; post: boolean; msaa: number; crowd: number; blades: number; weather: number; turf: number; kit: number; ao: number; dof: number }
const PRESETS: Record<Quality, Preset> = {
  low: { dpr: 1, shadow: 1024, shadow2: false, post: false, msaa: 0, crowd: 0.45, blades: 0, weather: 0.35, turf: 256, kit: 512, ao: 0, dof: 0 },
  medium: { dpr: 1.4, shadow: 1024, shadow2: false, post: true, msaa: 2, crowd: 0.75, blades: 4000, weather: 0.7, turf: 512, kit: 1024, ao: 8, dof: 0 },
  high: { dpr: 1.75, shadow: 2048, shadow2: true, post: true, msaa: 4, crowd: 0.85, blades: 16000, weather: 1, turf: 1024, kit: 1024, ao: 12, dof: 7 },
  ultra: { dpr: 2, shadow: 4096, shadow2: true, post: true, msaa: 4, crowd: 1, blades: 34000, weather: 1, turf: 1024, kit: 2048, ao: 18, dof: 9 },
};
export function guessQuality(): Quality {
  const c = document.createElement('canvas'), gl = c.getContext('webgl2'); let name = ''; if (gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  const mobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent), mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 'low';
  if (mobile) return /Apple GPU|Adreno \(TM\) [78]\d\d|Mali-G7[1-9]|Mali-G[67]1\d|Immortalis|Xclipse/i.test(name) && mem >= 4 ? 'medium' : 'low';
  if (/RTX|Radeon RX|RX [5-9]\d{3}|Apple M\d|Arc/i.test(name)) return 'ultra'; return /Intel|UHD|Iris/i.test(name) ? 'medium' : 'high';
}

export interface Shot { pos: [number, number, number]; look: [number, number, number]; fov: number; /** horizontal fov that must stay visible */ hfov?: number }
export class Engine {
  readonly scene = new Scene(); readonly camera = new PerspectiveCamera(40, 1, 0.08, 2600); renderer: WebGLRenderer; stadium: Stadium | null = null; pitch: Pitch | null = null; goal = new Goal(); ball = makeBall(); quality: Quality = 'medium'; auto = true; fps = 60; scaleK = 1;
  private post: Post | null = null; private key = new DirectionalLight(); private fill = new DirectionalLight(); private hemi = new HemisphereLight(); private far = new DirectionalLight(); private atlas: Awaited<ReturnType<typeof loadCrowdAtlas>> | null = null; private builtWith = '';
  private cp = new Vector3(0, 3, 20); private cl = new Vector3(); private cf = 40; private to: Shot = { pos: [0, 3, 20], look: [0, 1, 0], fov: 40 }; private rate = 3; private shakeA = 0; private clock = 0; private acc = { t: 0, n: 0, slow: 0, fast: 0 }; onQuality: ((q: Quality) => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }); r.outputColorSpace = SRGBColorSpace; r.toneMapping = CustomToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.info.autoReset = false;
    for (const l of [this.key, this.fill]) { const c = l.shadow.camera; c.left = -10; c.right = 10; c.top = 12; c.bottom = -12; c.near = 1; c.far = 90; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; l.shadow.radius = 3; l.target.position.set(0, 0, 7); this.scene.add(l, l.target); }
    this.key.castShadow = true; this.far.position.set(6, 16, -30); this.scene.add(this.far, this.hemi, this.goal.group, this.ball); this.ball.position.set(0, 0.11, 11); addEventListener('resize', () => this.resize());
  }
  get preset() { return PRESETS[this.quality]; }
  async init() { this.atlas = await loadCrowdAtlas(); }

  setQuality(q: Quality) {
    this.quality = q; this.scaleK = 1; const p = this.preset; this.fill.castShadow = p.shadow2; for (const l of [this.key, this.fill]) { l.shadow.mapSize.set(p.shadow, p.shadow); l.shadow.map?.dispose(); l.shadow.map = null; }
    this.post?.dispose(); this.post = p.post ? new Post(this.renderer, { msaa: p.msaa, ao: p.ao, dof: p.dof }) : null;
    this.resize(); if (this.stadium) this.setStadium(this.stadium.theme.id, true);
  }
  private envRT: WebGLRenderTarget | null = null;
  setStadium(id: string, force = false) {
    const sig = `${id}/${this.quality}`; if (sig === this.builtWith && !force) return; this.builtWith = sig; const t = THEMES[id] ?? THEMES.sakura, p = this.preset; this.stadium?.dispose(); this.pitch?.dispose();
    this.stadium = new Stadium(t, { crowd: p.crowd, weather: p.weather, detail: 1 }, this.atlas!); this.pitch = new Pitch(t, p.blades, p.turf, this.stadium.ledTexture); this.scene.add(this.stadium.group, this.pitch.group);
    const L = (l: DirectionalLight, c: { color: string; intensity: number; dir: [number, number, number] }) => { l.color.set(c.color); l.intensity = c.intensity; const d = new Vector3(...c.dir).normalize().multiplyScalar(45); l.position.set(d.x, d.y, d.z + 7); }; L(this.key, t.key); L(this.fill, t.fill); this.far.color.set(t.fill.color).lerp(new Color(t.key.color), 0.5); this.far.intensity = t.day ? 0.35 : 0.9; this.far.position.set(-t.key.dir[0] * 20, 16, t.key.dir[2] > 0 ? 34 : -34);
    this.hemi.color.set(t.hemi[0]); this.hemi.groundColor.set(t.hemi[1]); this.hemi.intensity = t.hemi[2] * 0.5; this.scene.fog = new Fog(new Color(t.fog[0]), t.fog[1], t.fog[2]); this.renderer.toneMappingExposure = t.exposure; this.post?.setLook(t.look, t.exposure, t.bloom);
    const pm = new PMREMGenerator(this.renderer), vis = [this.goal.group.visible, this.ball.visible]; this.goal.group.visible = this.ball.visible = false; this.scene.environment = null; this.envRT?.dispose();
    const env = this.envRT = pm.fromScene(this.scene, 0.02, 0.5, 2600, { size: 128, position: new Vector3(0, 1.6, 9) }); this.scene.environment = env.texture; this.scene.environmentIntensity = t.day ? 0.5 : 0.8; pm.dispose(); [this.goal.group.visible, this.ball.visible] = vis;
  }
  /** extra multiplier used by automated play tests on machines without a GPU */
  renderScale = 1; noRender = false;
  /** lens: sharp distance (null = the point the camera looks at) and background softness 0..1 */
  focus: number | null = null; aperture = 0.8;
  resize() {
    const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, this.preset.dpr) * this.scaleK * this.renderScale; this.renderer.setPixelRatio(d); this.renderer.setSize(w, h, false); this.post?.resize(w * d, h * d); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); PX.value = (h * d) / 720;
  }
  /** move the camera; rate = smoothing speed, Infinity = cut */
  shot(s: Shot, rate = 3) { this.to = s; this.rate = rate; if (!isFinite(rate)) { this.cp.set(...s.pos); this.cl.set(...s.look); this.cf = s.fov; } }
  shake(a: number) { this.shakeA = Math.max(this.shakeA, a); }
  /** screen point (px) -> point on the plane z = planeZ */
  pick(px: number, py: number, planeZ = 0): V3 | null { const v = new Vector3((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(this.camera).sub(this.camera.position), t = (planeZ - this.camera.position.z) / v.z; return t > 0 ? { x: this.camera.position.x + v.x * t, y: this.camera.position.y + v.y * t, z: planeZ } : null; }
  project(p: V3) { const v = new Vector3(p.x, p.y, p.z).project(this.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }
  private lookS = new Vector3();
  frame(dt: number) {
    this.clock += dt; const k = this.rate, c = this.camera, s = this.to; if (isFinite(k)) { this.cp.set(damp(this.cp.x, s.pos[0], k, dt), damp(this.cp.y, s.pos[1], k, dt), damp(this.cp.z, s.pos[2], k, dt)); this.cl.set(damp(this.cl.x, s.look[0], k, dt), damp(this.cl.y, s.look[1], k, dt), damp(this.cl.z, s.look[2], k, dt)); this.cf = damp(this.cf, s.fov, k, dt); }
    this.shakeA *= Math.exp(-dt * 7); const a = this.shakeA, t = this.clock; c.position.copy(this.cp).add(new Vector3(Math.sin(t * 61) * a, Math.sin(t * 47 + 2) * a, 0)); c.position.y += Math.sin(t * 0.6) * 0.008; this.lookS.copy(this.cl); c.lookAt(this.lookS);
    const vf = s.hfov ? Math.max(this.cf, (2 * Math.atan(Math.tan((s.hfov * Math.PI) / 360) / c.aspect) * 180) / Math.PI) : this.cf; if (Math.abs(c.fov - vf) > 0.001) { c.fov = lerp(c.fov, Math.min(vf, 100), isFinite(k) ? 0.3 : 1); c.updateProjectionMatrix(); }
    this.stadium?.update(dt); this.pitch?.update(dt); if (this.noRender) { c.updateMatrixWorld(); return; } this.renderer.info.reset(); if (this.post) this.post.render(this.scene, c, this.focus ?? this.cp.distanceTo(this.cl), this.aperture, dt); else this.renderer.render(this.scene, c);
  }
  /** call with real frame time; steps resolution first, then the preset */
  monitor(ms: number) {
    if (ms > 500) return; const A = this.acc; A.t += ms; A.n++; if (A.t < 1500) return; this.fps = Math.round((1000 * A.n) / A.t); A.t = A.n = 0; if (!this.auto) return;
    if (this.fps < 45) { A.slow++; A.fast = 0; } else { A.slow = 0; if (this.fps >= 58) A.fast++; }
    if (A.slow >= 2) { A.slow = 0; if (this.scaleK > 0.66) { this.scaleK = Math.max(0.65, this.scaleK - 0.12); this.resize(); } else this.wantLower = true; }
    else if (A.fast >= 8 && this.scaleK < 1) { A.fast = 0; this.scaleK = Math.min(1, this.scaleK + 0.08); this.resize(); }
  }
  wantLower = false;
  /** heavy preset change – the game calls this between kicks */
  settle() { if (!this.wantLower) return; this.wantLower = false; const i = QUALITY_ORDER.indexOf(this.quality); if (i > 0) { this.setQuality(QUALITY_ORDER[i - 1]); this.onQuality?.(this.quality); } }
}
