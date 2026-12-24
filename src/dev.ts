/** Development harness (not part of the production build): crowd atlas baking and visual inspection. */
import '@fontsource/barlow-condensed/700.css';
import { AmbientLight, Color, DirectionalLight, MeshBasicMaterial, NoToneMapping, OrthographicCamera, Scene, type SkinnedMesh } from 'three';
import { Engine, type Quality } from './gfx/engine';
import { type Character, CharacterFactory } from './gfx/character';
import { KEEPERS, KICKERS, nation } from './data/roster';
import { KeeperMotion } from './sim/keeper';
const q = new URLSearchParams(location.search), canvas = document.querySelector('canvas')!, F = new CharacterFactory(), W = window as unknown as Record<string, unknown>;
const done = () => { W.ready = true; };
async function lineup(e: Engine | null, scene: Scene) { const out: Character[] = []; for (const p of [...KICKERS, ...KEEPERS]) { const gk = p.id[0] === 'g', n = nation(p.nation), c = await F.create(p.look, gk ? n.keeperKit : n.kit, p.number, p.latin, gk); scene.add(c.root); out.push(c); } void e; return out; }
async function main() {
  await document.fonts.load('700 20px "Barlow Condensed"'); await F.init(); const mode = q.get('m');
  if (mode === 'bake') {
    const cw = 128, ch = 192, e = new Engine(canvas), r = e.renderer, sc = new Scene(); r.setPixelRatio(1); r.setSize(cw * 8, ch * 4, false); r.toneMapping = NoToneMapping; sc.add(new AmbientLight('#fff', 1.7)); const d = new DirectionalLight('#fff', 1.9); d.position.set(1, 3, 2); sc.add(d);
    const white = { ...nation('jpn').kit, pattern: 'plain' as const, base: '#ffffff', alt: '#fff', trim: '#ffffff', shorts: '#2b3040', number: '#ffffff' }, L: Character[] = []; for (let i = 0; i < 8; i++) L.push(await F.create(KICKERS[i].look, white, 1, '', false)); const cam = new OrthographicCamera(-0.667, 0.667, 2.0, 0, 0.1, 10); cam.position.set(0, 0.35, 5); cam.lookAt(0, 0.35, 0); cam.updateMatrixWorld();
    cam.top = 1.86; cam.bottom = -0.14; cam.updateProjectionMatrix(); r.setScissorTest(true); r.autoClear = true;
    const draw = (mask: boolean) => { r.setClearColor('#000', mask ? 1 : 0); for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) { const c = L[x]; sc.add(c.root); c.stand(x * 1.3 + 0.17, [0, 5, 3, 2][y]); c.apply(0.3); if (mask) c.root.traverse(o => { const m = o as SkinnedMesh; if (m.isSkinnedMesh) { m.userData.m ??= m.material; m.material = new MeshBasicMaterial({ color: m.name === 'kit' ? '#fff' : '#000' }); } }); r.setViewport(x * cw, (3 - y) * ch, cw, ch); r.setScissor(x * cw, (3 - y) * ch, cw, ch); r.render(sc, cam); c.root.removeFromParent(); if (mask) c.root.traverse(o => { if (o.userData.m) (o as SkinnedMesh).material = o.userData.m; }); } return canvas.toDataURL('image/png'); };
    W.color = draw(false); W.mask = draw(true); return done();
  }
  const e = new Engine(canvas); e.auto = false; await e.init(); e.setQuality((q.get('q') ?? 'high') as Quality); F.kitSize = e.preset.kit; e.setStadium(q.get('s') ?? 'sakura'); e.stadium!.setTeams('#1c3690', '#f7d417');
  const step = (n = 1) => { for (let i = 0; i < n; i++) e.frame(1 / 30); }; W.e = e; W.Color = Color;
  const cam = q.get('cam')?.split(',').map(Number); const put = (d: number[]) => { const c = cam ?? d; e.shot({ pos: [c[0], c[1], c[2]], look: [c[3], c[4], c[5]], fov: c[6] }, Infinity); };
  if (mode === 'lineup') { const L = await lineup(e, e.scene); e.goal.group.visible = false; L.forEach((c, i) => { c.root.position.set((i % 7 - 3) * 0.95, 0, 8 - Math.floor(i / 7) * 2.2); c.stand(i, Number(q.get('mood') ?? 0)); c.apply(); }); put([0, 1.5, 14, 0, 0.95, 6, 34]); }
  if (mode === 'kick') { const c = await F.create(KICKERS[0].look, nation('jpn').kit, 10, 'KUROSAKI', false), T = q.get('t')!.split(',').map(Number); const all = [c]; for (let i = 1; i < T.length; i++) all.push(await F.create(KICKERS[i % 8].look, nation(KICKERS[i % 8].nation).kit, 10, 'TEST', false)); all.forEach((k, i) => { e.scene.add(k.root); k.root.rotation.y = Math.PI; k.root.position.set((i - (T.length - 1) / 2) * 1.6, 0, 11); k.clip((q.get('c') ?? 'kick_a') as 'kick_a', T[i]); k.apply(); }); put([5, 1.6, 15, 0, 1, 11.5, 40]); }
  if (mode === 'dive') { const g = KEEPERS[Number(q.get('g') ?? 0)], P = q.get('p')!.split(';').map(s => s.split(',').map(Number)); for (const [x, y, t] of P) { const c = await F.create(g.look, nation(g.nation).keeperKit, g.number, g.latin, true), m = new KeeperMotion(g.stats, g.height); e.scene.add(c.root); if (t >= 0) m.dive(x, y); for (let k = 0; k < Math.max(0.01, t); k += 1 / 240) m.update(1 / 240); c.gaze = { x: x * 0.6, y: 1, z: 4 }; c.followKeeper(m, 0); } put([0, 1.6, 9, 0, 1.2, 0, 38]); }
  if (mode === 'view') { const k = await F.create(KICKERS[0].look, nation('jpn').kit, 10, 'KUROSAKI', false), g = await F.create(KEEPERS[1].look, nation('ger').keeperKit, 1, 'BRANDT', true), m = new KeeperMotion(KEEPERS[1].stats, 1.96); e.scene.add(k.root, g.root); k.root.rotation.y = Math.PI; k.root.position.set(0, 0, 11.1); k.clip('kick_a', 0); k.apply(); m.update(0.01); g.gaze = { x: 0, y: 0, z: 11 }; g.followKeeper(m, 0); put([1.15, 1.95, 17.3, 0.25, 1.15, 0, 31]); }
  step(3); done();
}
main().catch(x => { W.err = String(x.stack ?? x); W.ready = true; });
