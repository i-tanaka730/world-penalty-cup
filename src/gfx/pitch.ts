import { BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace, type Texture, Vector3 } from 'three';
import { clamp01, makeRng, type V3 } from '../core/math';
import { BALL_R, GOAL_H, GOAL_W, POST_R } from '../sim/ball';
import { NET_DEPTH_BOTTOM, NET_DEPTH_TOP } from '../sim/attempt';
import { normalFrom } from './kit';
import type { Theme } from './themes';

/** Shared GLSL: mowing pattern + anti-aliased pitch markings from world position. */
const TURF = (mow: Theme['mow']) => `
uniform vec3 gA, gB; float hh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
float ln(float d, float w, float aa){ return 1.-smoothstep(w-aa, w+aa, abs(d)); }
float seg(float v, float a, float b){ return step(a,v)*step(v,b); }
float marks(vec2 p, float aa){ const float W=.06; float x=abs(p.x), z=p.y, m=0.;
  m=max(m, ln(z,W,aa)*step(x,34.06)); m=max(m, ln(z-105.,W,aa)*step(x,34.06)); m=max(m, ln(x-34.,W,aa)*seg(z,-.06,105.06)); m=max(m, ln(z-52.5,W,aa)*step(x,34.));
  m=max(m, ln(x-20.16,W,aa)*seg(z,0.,16.56)); m=max(m, ln(z-16.5,W,aa)*step(x,20.22)); m=max(m, ln(x-9.16,W,aa)*seg(z,0.,5.56)); m=max(m, ln(z-5.5,W,aa)*step(x,9.22));
  m=max(m, 1.-smoothstep(.11-aa,.11+aa, length(p-vec2(0.,11.)))); m=max(m, ln(length(p-vec2(0.,11.))-9.15,W,aa)*step(16.5,z)); m=max(m, ln(length(p-vec2(0.,52.5))-9.15,W,aa)); return m; }
vec3 turf(vec2 p){ ${mow === 'stripes' ? 'float s = step(.5, fract(p.y/11.));' : mow === 'checker' ? 'float s = mod(step(.5,fract(p.y/11.))+step(.5,fract(p.x/11.+.25)),2.);' : mow === 'diagonal' ? 'float s = step(.5, fract((p.x+p.y)/13.));' : 'float s = step(.5, fract(length(p-vec2(0.,52.5))/10.));'}
  vec3 c = mix(gA,gB,s*.95); float n = vn(p*.35)*.5+vn(p*1.7)*.3+vn(p*7.)*.2; c *= .80+.42*n; float wear = smoothstep(3.6,.4,length((p-vec2(0.,.6))*vec2(.55,1.3)))*.55 + smoothstep(.8,.05,length(p-vec2(0.,11.25)))*.3; c = mix(c, c*vec3(1.22,1.06,.8), smoothstep(.45,.8,vn(p*.9+3.))*.35); c *= .93+.14*vn(p*vec2(23.,23.)); c = mix(c, vec3(.30,.27,.12)*.62, wear*(.45+.6*vn(p*5.))); return c; }`;

export class Pitch {
  readonly group = new Group(); private uni: { gA: { value: Color }; gB: { value: Color } }; private wind = { value: 0 }; private tex: { dispose(): void }[] = [];
  constructor(t: Theme, blades: number, size: number, led: Texture) {
    this.uni = { gA: { value: new Color(t.grass[0]) }, gB: { value: new Color(t.grass[1]) } }; const { map, nrm } = grassTextures(size); this.tex.push(map, nrm);
    const g = new PlaneGeometry(400, 420).rotateX(-Math.PI / 2).translate(0, 0, 52.5), m = new MeshStandardMaterial({ map, normalMap: nrm, roughness: 0.95 - t.wet * 0.5 }); m.normalScale.setScalar(0.9);
    m.onBeforeCompile = s => { Object.assign(s.uniforms, this.uni, { ledT: { value: led }, ledO: { value: led.offset } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D ledT; uniform vec2 ledO;${TURF(t.mow)}`).replace('#include <map_fragment>', `vec2 wp = vW.xz; float dst = length(vW - cameraPosition); float gz = dot(texture2D(map, wp*.62).rgb, vec3(.333)); float gz2 = dot(texture2D(map, wp*.171+.3).rgb, vec3(.333)); float det = mix(gz, gz2, smoothstep(6.,45.,dst)); vec3 tc = turf(wp)*(.30+1.4*det); float aa = max(fwidth(wp.y), fwidth(wp.x))*.75 + .004; float ml = marks(wp, aa); tc = mix(tc, vec3(.66,.69,.64)*(.55+.6*det), ml*.93); float off = smoothstep(39., 40., abs(wp.x)) + smoothstep(-6.,-6.6,wp.y) + smoothstep(111.,112.,wp.y); tc = mix(tc, vec3(.06,.065,.075), clamp(off,0.,1.)); diffuseColor.rgb = tc;`)
        .replace('#include <normal_fragment_maps>', `vec3 mapN = texture2D(normalMap, vW.xz*.62).xyz*2.-1.; mapN.xy *= .85*(1.-smoothstep(4.,40.,length(vW-cameraPosition))); normal = normalize(normal + (viewMatrix*vec4(mapN.x,0.,mapN.y,0.)).xyz);`)
        .replace('#include <emissivemap_fragment>', `float ld = max(0., vW.z+5.9); vec3 lc = texture2D(ledT, vec2((vW.x+39.)/64.+ledO.x+(hh(floor(vW.xz*40.))-.5)*.03, .5), 4.).rgb; totalEmissiveRadiance += lc*exp(-ld*${t.wet > 0.4 ? '.42' : '.95'})*${t.day ? '.02' : t.wet > 0.4 ? '.22' : '.10'}*step(-5.9,vW.z)*step(abs(vW.x),39.)*(.4+1.2*det);`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness; ${t.wet > 0.4 ? 'roughnessFactor *= .95+.45*vn(vW.xz*.5);' : ''}`); };
    const p = new Mesh(g, m); p.receiveShadow = true; this.group.add(p); if (blades > 0) this.blades(t, blades);
  }
  /** real blades around the penalty spot, where the camera is closest */
  private blades(t: Theme, n: number) {
    // one instance = a tuft of nine bent blades; xz in metres, y = 0..1
    const P: number[] = [], Nn: number[] = [], I: number[] = [], q = makeRng(3); for (let k = 0; k < 9; k++) { const a = q() * 6.28, cx = (q() - 0.5) * 0.09, cz = (q() - 0.5) * 0.09, ca = Math.cos(a), sa = Math.sin(a), h = 0.55 + q() * 0.45, bend = 0.006 + q() * 0.016, w = 0.0016 + q() * 0.0008, b = P.length / 3; for (const [x, y, f] of [[-w, 0, 0], [w, 0, 0], [-w * 0.75, 0.55, 0.3], [w * 0.75, 0.55, 0.3], [0, 1, 1]]) { P.push(cx + x * ca - f * bend * sa, y * h, cz + x * sa + f * bend * ca); Nn.push(0, 1, 0); } I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.setAttribute('normal', new BufferAttribute(new Float32Array(Nn), 3));
    const m = new MeshStandardMaterial({ roughness: 0.75 - t.wet * 0.3, side: DoubleSide }), im = new InstancedMesh(g, m, n), r = makeRng(5), o = new Object3D(), W = 8.4, D = 10.4;
    for (let i = 0; i < n; i++) { { const near = r() < 0.55, u = r() - 0.5; o.position.set(near ? u * Math.abs(u) * 2 * W * 0.7 : u * W, 0, near ? 10 + r() * 6 : 7 + r() ** 0.8 * D); } o.rotation.y = r() * 6.28; const h = 0.017 + r() * 0.013; o.scale.set(1, h, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
    m.onBeforeCompile = s => { Object.assign(s.uniforms, this.uni, { wt: this.wind }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vH; varying float vB; uniform float wt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y; vB = float(gl_VertexID/5)*.19; vec4 iw = instanceMatrix*vec4(0.,0.,0.,1.); vW = iw.xyz; transformed.x += sin(wt*2.+iw.x*3.+iw.z*2.)*.004*vH; float fd = smoothstep(4.2,3.,abs(iw.x))*smoothstep(7.,8.5,iw.z); transformed.y *= fd;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying float vH; varying float vB;${TURF(t.mow)}`).replace('#include <color_fragment>', 'vec3 tc = turf(vW.xz); tc = mix(tc, vec3(.66,.69,.64), marks(vW.xz,.012)*.9); float bh = hh(floor(vW.xz*700.)+floor(vB*50.)); diffuseColor.rgb = tc*(.42+1.15*vH)*(.78+.5*bh); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34,.30,.13)*.8, step(.93,bh)*.5);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz + normal*.25);'); };
    im.receiveShadow = true; im.frustumCulled = false; this.group.add(im);
  }
  update(dt: number) { this.wind.value += dt; }
  dispose() { this.group.traverse(o => { const m = o as Mesh; if (m.isMesh) { (m as InstancedMesh).isInstancedMesh && (m as InstancedMesh).dispose(); m.geometry.dispose(); (m.material as MeshStandardMaterial).dispose(); } }); this.tex.forEach(t => t.dispose()); this.group.removeFromParent(); }
}
function grassTextures(size: number) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!, r = makeRng(9); g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, size, size); g.lineCap = 'round'; const n = size * size / 34;
  for (let i = 0; i < n; i++) { const x = r() * size, y = r() * size, a = r() * 6.28, l = size * (0.008 + r() * 0.016), v = Math.floor(50 + (i / n) * 130 + r() * 50); g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = size / 512 * (0.8 + r() * 0.9); for (const dx of [0, x < 24 ? size : x > size - 24 ? -size : 0]) for (const dy of [0, y < 24 ? size : y > size - 24 ? -size : 0]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l); g.stroke(); } }
  const map = new CanvasTexture(c); map.wrapS = map.wrapT = RepeatWrapping; map.anisotropy = 16; map.minFilter = LinearMipmapLinearFilter; map.magFilter = LinearFilter; const d = g.getImageData(0, 0, size, size).data, h = new Float32Array(size * size); for (let i = 0; i < h.length; i++) h[i] = d[i * 4] / 255; return { map, nrm: normalFrom(h, size, 1.6) };
}

/** Goal frame + verlet cloth net that reacts to the ball. */
export class Goal {
  readonly group = new Group(); private P!: Float32Array; private Q!: Float32Array; private R!: Float32Array; private pin!: Uint8Array; private links!: Int32Array; private rest!: Float32Array; private geo!: BufferGeometry; private awake = 0; private mat: MeshStandardMaterial; private frame: MeshPhysicalMaterial;
  constructor() {
    const white = this.frame = new MeshPhysicalMaterial({ color: '#f7f8fa', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.15 }), hw = GOAL_W / 2 + POST_R, H = GOAL_H + POST_R;
    const add = (g: BufferGeometry, x: number, y: number, z: number, rz = 0) => { const m = new Mesh(g, white); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = m.receiveShadow = true; this.group.add(m); };
    for (const s of [-1, 1]) add(new CylinderGeometry(POST_R, POST_R, H, 20), s * hw, H / 2, 0); add(new CapsuleGeometry(POST_R, hw * 2, 8, 20), 0, H, 0, Math.PI / 2);
    const grey = new MeshStandardMaterial({ color: '#c9ccd2', roughness: 0.5, metalness: 0.4 });
    for (const s of [-1, 1]) { const pts = [new Vector3(s * hw, GOAL_H, 0), new Vector3(s * hw, GOAL_H, -NET_DEPTH_TOP), new Vector3(s * hw, 0, -NET_DEPTH_BOTTOM), new Vector3(s * hw, 0.03, 0)]; for (let i = 0; i < 3; i++) this.bar(pts[i], pts[i + 1], 0.02, grey); } this.bar(new Vector3(-hw, 0.03, -NET_DEPTH_BOTTOM), new Vector3(hw, 0.03, -NET_DEPTH_BOTTOM), 0.02, grey);
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.clearRect(0, 0, 128, 128); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(0, 0, 128, 128); const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 16; t.colorSpace = SRGBColorSpace;
    this.mat = new MeshStandardMaterial({ map: t, transparent: true, side: DoubleSide, depthWrite: false, roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.08, emissiveMap: t }); this.net();
  }
  private bar(a: Vector3, b: Vector3, r: number, m: MeshStandardMaterial) { const L = a.distanceTo(b), k = new Mesh(new CylinderGeometry(r, r, L, 8), m); k.position.copy(a).add(b).multiplyScalar(0.5); k.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize()); this.group.add(k); }
  private net() {
    // one sheet draped over: top front -> top back -> bottom back, plus the two sides
    const hw = GOAL_W / 2, C = 0.2, pos: number[] = [], uv: number[] = [], idx: number[] = [], pin: number[] = [], L: number[] = [], CELL = 0.115;
    const sheet = (nu: number, nv: number, f: (u: number, v: number) => [number, number, number], isPin: (i: number, j: number) => boolean, lu: number, lv: (v: number, u: number) => number, luv?: (u: number, v: number) => number) => { const o = pos.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...f(i / nu, j / nv)); uv.push((luv ? luv(i / nu, j / nv) : (i / nu) * lu) / CELL, lv(j / nv, i / nu) / CELL); pin.push(isPin(i, j) ? 1 : 0); const a = o + j * (nu + 1) + i; if (i < nu) L.push(a, a + 1); if (j < nv) L.push(a, a + nu + 1); if (i < nu && j < nv) idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } };
    const back = Math.hypot(GOAL_H, NET_DEPTH_BOTTOM - NET_DEPTH_TOP), tot = NET_DEPTH_TOP + back, nu = Math.round(GOAL_W / C), nv = Math.round(tot / C);
    sheet(nu, nv, (u, v) => { const s = v * tot, x = (u - 0.5) * GOAL_W; if (s < NET_DEPTH_TOP) return [x, GOAL_H - 0.10 * Math.sin(Math.PI * s / NET_DEPTH_TOP) * Math.sin(Math.PI * u), -s]; const k = (s - NET_DEPTH_TOP) / back; return [x, GOAL_H * (1 - k), -(NET_DEPTH_TOP + (NET_DEPTH_BOTTOM - NET_DEPTH_TOP) * k) + 0.12 * Math.sin(Math.PI * k) * Math.sin(Math.PI * u)]; }, (i, j) => j === 0 || j === nv || i === 0 || i === nu, GOAL_W, v => v * tot);
    for (const s of [-1, 1]) { const n2 = Math.round(NET_DEPTH_BOTTOM / C), n3 = Math.round(GOAL_H / C); sheet(n2, n3, (u, v) => { const y = GOAL_H * (1 - v), d = NET_DEPTH_TOP + (NET_DEPTH_BOTTOM - NET_DEPTH_TOP) * v; return [s * (hw - 0.05 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)), y, -u * d]; }, (i, j) => i === 0 || i === n2 || j === 0 || j === n3, 0, v => v * GOAL_H, (u, v) => u * (NET_DEPTH_TOP + (NET_DEPTH_BOTTOM - NET_DEPTH_TOP) * v)); }
    this.P = new Float32Array(pos); this.Q = this.P.slice(); this.R = this.P.slice(); this.pin = new Uint8Array(pin); this.links = new Int32Array(L); this.rest = new Float32Array(L.length / 2); for (let i = 0; i < L.length; i += 2) this.rest[i / 2] = Math.hypot(pos[L[i] * 3] - pos[L[i + 1] * 3], pos[L[i] * 3 + 1] - pos[L[i + 1] * 3 + 1], pos[L[i] * 3 + 2] - pos[L[i + 1] * 3 + 2]) * 1.045;
    const g = this.geo = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(this.P, 3).setUsage(DynamicDrawUsage)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 3; this.group.add(m);
  }
  /** seen from behind the goal: bright frame and crisp net so the target area reads at a glance */
  keeperView(on: boolean) { this.mat.opacity = on ? 0.6 : 1; this.mat.emissiveIntensity = on ? 0.5 : 0.08; this.frame.emissiveIntensity = on ? 0.55 : 0; }
  reset() { this.P.set(this.R); this.Q.set(this.R); this.geo.attributes.position.needsUpdate = true; this.awake = 0; }
  update(dt: number, ball: V3 | null) {
    if (ball && ball.z < 0.1 && ball.z > -3.2 && Math.abs(ball.x) < 4.4 && ball.y < 3) this.awake = 2.4; if (this.awake <= 0) return; this.awake -= dt; const { P, Q, R, pin, links, rest } = this, n = pin.length, sub = 2, h = Math.min(dt, 0.033) / sub, damp = Math.exp(-h * 2.6);
    for (let s = 0; s < sub; s++) {
      for (let i = 0; i < n; i++) if (!pin[i]) { const o = i * 3; for (let k = 0; k < 3; k++) { const p = P[o + k]; P[o + k] += (p - Q[o + k]) * damp + (R[o + k] - p) * 26 * h * h; Q[o + k] = p; } }
      if (ball) { const rr = BALL_R + 0.05; for (let i = 0; i < n; i++) if (!pin[i]) { const o = i * 3, dx = P[o] - ball.x, dy = P[o + 1] - ball.y, dz = P[o + 2] - ball.z, d = dx * dx + dy * dy + dz * dz; if (d < rr * rr * 2.4) { const l = Math.sqrt(d) || 0.01, k = Math.max(0, rr * 1.35 - l) / l; P[o] += dx * k; P[o + 1] += dy * k; P[o + 2] += dz * k; if (R[o + 2] < -1.3 && ball.z - BALL_R < P[o + 2]) P[o + 2] = ball.z - BALL_R; } } }
      for (let it = 0; it < 4; it++) for (let l = 0; l < rest.length; l++) { const a = links[l * 2] * 3, b = links[l * 2 + 1] * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.hypot(dx, dy, dz); if (d <= rest[l]) continue; const wa = pin[a / 3] ? 0 : 1, wb = pin[b / 3] ? 0 : 1; if (!(wa + wb)) continue; const k = (d - rest[l]) / d / (wa + wb); P[a] += dx * k * wa; P[a + 1] += dy * k * wa; P[a + 2] += dz * k * wa; P[b] -= dx * k * wb; P[b + 1] -= dy * k * wb; P[b + 2] -= dz * k * wb; }
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

/** Match ball: truncated-icosahedron panels computed per texel, with stitched seams in the normal map. */
export function makeBall(size = 1024): Mesh {
  const W = size, H = size / 2, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, im = g.createImageData(W, H), hgt = new Float32Array(W * W), p = (1 + Math.sqrt(5)) / 2, ic: Vector3[] = []; for (const a of [-1, 1]) for (const b of [-p, p]) ic.push(new Vector3(0, a, b), new Vector3(a, b, 0), new Vector3(b, 0, a)); ic.forEach(v => v.normalize());
  const faces: { v: Vector3; penta: boolean }[] = ic.map(v => ({ v, penta: true })); for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (ic[i].dot(ic[j]) > 0.4 && ic[j].dot(ic[k]) > 0.4 && ic[i].dot(ic[k]) > 0.4) faces.push({ v: ic[i].clone().add(ic[j]).add(ic[k]).normalize(), penta: false });
  const n = new Vector3();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const th = (y + 0.5) / H * Math.PI, ph = (x + 0.5) / W * Math.PI * 2; n.set(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)); let b0 = -9, b1 = -9, f0 = 0; for (let f = 0; f < faces.length; f++) { const d = n.dot(faces[f].v) - (faces[f].penta ? 0.0 : 0.0162); if (d > b0) { b1 = b0; b0 = d; f0 = f; } else if (d > b1) b1 = d; }
    const seam = clamp01((b0 - b1) / 0.016), F = faces[f0], ang = Math.acos(Math.min(1, n.dot(F.v))), o = (y * W + x) * 4; let r = 246, gg = 247, b = 250; if (F.penta) { const q = ang < 0.17 ? 0 : ang < 0.215 ? 1 : 2; [r, gg, b] = q === 0 ? [14, 22, 62] : q === 1 ? [226, 182, 74] : [14, 22, 62]; } else if (ang > 0.10 && ang < 0.118) [r, gg, b] = [226, 182, 74]; const s = 0.35 + 0.65 * Math.min(1, seam * 1.4); im.data[o] = r * s; im.data[o + 1] = gg * s; im.data[o + 2] = b * s; im.data[o + 3] = 255; const hv = Math.min(1, seam) ** 0.5; hgt[y * 2 * W + x] = hgt[(y * 2 + 1) * W + x] = hv; }
  g.putImageData(im, 0, 0); const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 16; const nm = normalFrom(hgt, W, 1.5); nm.flipY = true;
  const m = new Mesh(new SphereGeometry(BALL_R, 48, 32), new MeshPhysicalMaterial({ map, normalMap: nm, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3 })); m.castShadow = true; m.receiveShadow = true; return m;
}
