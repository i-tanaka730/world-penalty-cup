import { AgXToneMapping, DepthTexture, GLSL3, HalfFloatType, LinearFilter, type PerspectiveCamera, RedFormat, type Scene, ShaderMaterial, type Texture, UnsignedByteType, UnsignedIntType, Vector2, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export interface PostOptions { msaa: number; ao: number; dof: number }
export interface Look { tint: [number, number, number]; shadow: [number, number, number]; sat: number; contrast: number }
const VS = 'out vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = 'uniform highp sampler2D dep; uniform vec2 nf; float lin(vec2 p){ float z = texture(dep, p).r*2.-1.; return 2.*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x)); }';

/** Camera-like finishing: contact occlusion, lens blur behind the subject, bloom, filmic grade, grain. */
export class Post {
  private scene: WebGLRenderTarget; private ao: WebGLRenderTarget | null = null; private comp: WebGLRenderTarget; private bloom: UnrealBloomPass; private quad = new FullScreenQuad(); private aoM: ShaderMaterial | null = null; private compM: ShaderMaterial | null = null; private outM: ShaderMaterial;
  constructor(private r: WebGLRenderer, readonly o: PostOptions) {
    const depth = o.ao > 0 || o.dof > 0; this.scene = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: o.msaa }); if (depth) this.scene.depthTexture = new DepthTexture(4, 4, UnsignedIntType);
    this.comp = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false }); this.bloom = new UnrealBloomPass(new Vector2(4, 4), 0.4, 0.62, 1.15);
    if (o.ao) {
      this.ao = new WebGLRenderTarget(4, 4, { format: RedFormat, type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
      this.aoM = new ShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, uniforms: { dep: { value: null }, nf: { value: new Vector2() }, px: { value: new Vector2() }, pj: { value: new Vector2() } }, vertexShader: VS,
        fragmentShader: `in vec2 u; out vec4 o; uniform vec2 px, pj; ${DEPTH} vec3 P(vec2 p){ p = (floor(p/px)+.5)*px; float d = lin(p); return vec3((p*2.-1.)*pj*d, -d); }
          void main(){ vec2 c0 = (floor(u/px)+.5)*px; vec3 p = P(c0); if (-p.z > 45.) { o = vec4(1.); return; }
            vec3 l = P(c0-vec2(px.x,0.)), r = P(c0+vec2(px.x,0.)), b = P(c0-vec2(0.,px.y)), t = P(c0+vec2(0.,px.y)); vec3 dx = abs(l.z-p.z) < abs(r.z-p.z) ? p-l : r-p, dy = abs(b.z-p.z) < abs(t.z-p.z) ? p-b : t-p; vec3 n = normalize(cross(dx, dy));
            float a = fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(.06711056,.00583715)))), s = 0., W = 0.; float R = .42; vec2 rs = vec2(R)/(pj*-p.z)*.5; rs = min(rs, vec2(.16));
            for (int i = 0; i < ${o.ao}; i++) { float k = (float(i)+a)/${o.ao}.; float g = float(i)*2.39996+a*6.2831; vec3 q = P(c0 + vec2(cos(g),sin(g))*rs*k*k) - p; float d = length(q); s += max(0., dot(q, n)/(d+1e-4) - .10 - .004*-p.z)*smoothstep(R*1.6, R*.3, d); }
            o = vec4(pow(clamp(1. - 1.9*s/${o.ao}., 0., 1.), 1.35)); }` });
    }
    if (depth) this.compM = new ShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, uniforms: { tex: { value: null }, ao: { value: null }, dep: { value: null }, nf: { value: new Vector2() }, px: { value: new Vector2() }, focus: { value: 10 }, ap: { value: 1 } }, vertexShader: VS,
      fragmentShader: `in vec2 u; out vec4 o; uniform sampler2D tex, ao; uniform vec2 px; uniform float focus, ap; ${DEPTH}
        float coc(float d){ return clamp((1. - focus/max(d,.1) - .10)*ap, 0., 1.); }
        void main(){ float d = lin(u); vec3 c = texture(tex, u).rgb;
          ${o.dof ? `float k = coc(d); if (k > .04) { float R = k*${o.dof.toFixed(1)}*px.y*1080./1080.*(1./(px.y*1080.)); vec2 asp = vec2(px.x/px.y, 1.); float a = fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(.06711056,.00583715))))*6.2831, w = 1.; c = min(c, vec3(9.));
            for (int i = 0; i < 22; i++) { float r = sqrt((float(i)+.5)/22.), g = float(i)*2.39996+a; vec2 q = u + vec2(cos(g),sin(g))*r*R*asp; float dq = lin(q), wq = step(d*.72, dq)*max(.02, smoothstep(0., .25, coc(dq)*1.2 - r*k*.4 + .1)); vec3 s = min(texture(tex, q).rgb, vec3(9.)); c += s*wq; w += wq; } c /= w; }` : ''}
          ${o.ao ? `if (d < 45.) { float s = 0., w = 0.; for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 q = u + (vec2(x,y)-.5)*px*2.; float e = 1./(.02 + abs(lin(q)-d)/d*8.); s += texture(ao, q).r*e; w += e; } float a = mix(s/w, 1., smoothstep(28.,45.,d)); c *= mix(vec3(a), sqrt(vec3(a)), clamp(c*.6, 0., 1.)) * mix(vec3(1.03,1.,.98), vec3(1.), a); }` : ''}
          o = vec4(c, 1.); }` });
    this.outM = new ShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tex: { value: null }, toneMappingExposure: { value: 1 }, px: { value: new Vector2() }, t: { value: 0 }, tint: { value: new Vector3(1, 1, 1) }, shd: { value: new Vector3() }, sat: { value: 1 }, con: { value: 1 } }, vertexShader: VS,
      fragmentShader: `in vec2 u; out vec4 o; uniform sampler2D tex; uniform vec2 px; uniform float t, sat, con; uniform vec3 tint, shd;
        #define saturate(a) clamp(a, 0., 1.)
        #include <tonemapping_pars_fragment>
        void main(){ vec3 c = texture(tex, u).rgb; vec3 n = texture(tex, u+vec2(px.x,0.)).rgb + texture(tex, u-vec2(px.x,0.)).rgb + texture(tex, u+vec2(0.,px.y)).rgb + texture(tex, u-vec2(0.,px.y)).rgb; vec3 sh = c + (c - n*.25)*.35; c = clamp(sh, c*.7, c*1.35);
          vec2 q = u-.5; c *= tint * (1. - .55*smoothstep(.25, 1.05, length(q*vec2(1.15,1.))*1.25)); c = AgXToneMapping(c);
          c = pow(c, vec3(1./2.2)); float g = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(g), c, sat); c = max(vec3(0.), c - .035)*1.055; c = mix(c, c*c*(3.-2.*c), con); c += shd*(1.-g)*(1.-g);
          float gr = fract(sin(dot(gl_FragCoord.xy + fract(t)*vec2(511.,317.), vec2(12.9898,78.233)))*43758.5453) - .5; c += gr*.022*(1.1-g); o = vec4(saturate(c), 1.); }` });
    this.outM.toneMapped = false; void AgXToneMapping;
  }
  setLook(l: Look, exposure: number, bloom: number) { const s = this.outM.uniforms; s.tint.value.set(...l.tint); s.shd.value.set(...l.shadow); s.sat.value = l.sat; s.con.value = l.contrast; s.toneMappingExposure.value = exposure; this.bloom.strength = bloom; }
  resize(w: number, h: number) { w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h)); this.scene.setSize(w, h); this.comp.setSize(w, h); this.ao?.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); this.bloom.setSize(w, h); const p = new Vector2(1 / w, 1 / h); this.outM.uniforms.px.value = p; if (this.compM) this.compM.uniforms.px.value = p; if (this.aoM) this.aoM.uniforms.px.value = p; }
  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.quad.render(this.r); }
  render(scene: Scene, cam: PerspectiveCamera, focus: number, aperture: number, dt: number) {
    const r = this.r, ac = r.autoClear; r.setRenderTarget(this.scene); r.clear(); r.render(scene, cam); let src = this.scene; r.autoClear = false; const dep = this.scene.depthTexture as Texture | null;
    if (this.aoM && this.ao) { const U = this.aoM.uniforms, ty = Math.tan((cam.fov * Math.PI) / 360); U.dep.value = dep; U.nf.value.set(cam.near, cam.far); U.pj.value.set(ty * cam.aspect, ty); this.pass(this.aoM, this.ao); }
    if (this.compM) { const U = this.compM.uniforms; U.tex.value = this.scene.texture; U.ao.value = this.ao?.texture ?? null; U.dep.value = dep; U.nf.value.set(cam.near, cam.far); U.focus.value = focus; U.ap.value = aperture; this.pass(this.compM, this.comp); src = this.comp; }
    this.bloom.renderToScreen = false; this.bloom.render(r, this.comp, src, dt, false); const U = this.outM.uniforms; U.tex.value = src.texture; U.t.value = (U.t.value + dt * 7.13) % 10; this.pass(this.outM, null); r.autoClear = ac;
  }
  dispose() { this.scene.depthTexture?.dispose(); this.scene.dispose(); this.ao?.dispose(); this.comp.dispose(); this.bloom.dispose(); this.aoM?.dispose(); this.compM?.dispose(); this.outM.dispose(); this.quad.dispose(); }
}
