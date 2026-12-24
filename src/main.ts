import '@fontsource/barlow-condensed/latin-500.css'; import '@fontsource/barlow-condensed/latin-700.css'; import '@fontsource/barlow-condensed/latin-700-italic.css';
import './ui/style.css';
import { registerSW } from 'virtual:pwa-register';
import { Audio } from './audio/audio';
import { Save } from './core/save';
import { Stage } from './game/stage';
import { Engine, guessQuality } from './gfx/engine';
import { t } from './i18n';
import { initPhysics } from './sim/attempt';
import { App } from './ui/app';
import { $ } from './ui/dom';
import { Hud } from './ui/hud';

const boot = $('#boot'), bar = $('u', boot), msg = $('span', boot);
const fail = (s: string) => { msg.innerHTML = `${s}<br><br><button class="btn gold" onclick="location.reload()">${t('retry')}</button>`; };
async function main() {
  const canvas = $<HTMLCanvasElement>('#view'); if (!document.createElement('canvas').getContext('webgl2')) return fail(t('noWebgl'));
  const save = new Save(), audio = new Audio(); audio.volumes(save.data.settings.bgm, save.data.settings.sfx); let n = 0; const step = <T,>(p: Promise<T>) => p.then(v => { bar.style.width = `${(++n / 5) * 90}%`; return v; });
  const engine = new Engine(canvas), stage = new Stage(engine, audio), hud = new Hud(); stage.hud = hud; hud.bind(stage, canvas); document.body.insertBefore(hud.root, $('#ui'));
  await Promise.all([step(initPhysics()), step(engine.init()), step(stage.factory.init()), step(document.fonts.load('700 20px "Barlow Condensed"')), step(document.fonts.ready)]);
  const q = save.data.settings.quality; engine.auto = q === 'auto'; engine.setQuality(q === 'auto' ? guessQuality() : q); engine.onQuality = () => { stage.factory.kitSize = engine.preset.kit; }; stage.factory.kitSize = engine.preset.kit; stage.vibrate = save.data.settings.vibration; engine.setStadium(save.data.profile.stadium);
  const app = new App(stage, hud, save, audio); app.title(); addEventListener('pointerdown', () => audio.unlock(), { capture: true });
  const fps = document.createElement('div'); fps.id = 'fps'; document.body.append(fps); let last = performance.now(); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
  const loop = (now: number) => { const ms = now - last; last = now; stage.frame(ms / 1000); engine.monitor(ms); fps.textContent = save.data.settings.showFps ? `${engine.fps} FPS · ${engine.quality}${engine.scaleK < 1 ? ` ${Math.round(engine.scaleK * 100)}%` : ''}` : ''; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  bar.style.width = '100%'; setTimeout(() => { boot.style.opacity = '0'; setTimeout(() => boot.remove(), 500); }, 200); const rs = new URLSearchParams(location.search).get('rs'); if (rs) { engine.renderScale = Math.max(0.05, Math.min(1, +rs || 1)); engine.resize(); }
  if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as Record<string, unknown>).wpc = { engine, stage, app, save, audio };
  const update = registerSW({ onOfflineReady: () => app.toast(t('offlineReady')), onNeedRefresh: () => app.toast(t('updateReady'), [t('update'), () => void update(true)]) });
}
main().catch(e => { console.error(e); fail(t('loadError')); });
