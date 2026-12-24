// Real-input play-through. usage: node tools/play.mjs <url> <mode pk|cup|challenge|gk> <outDir> [w h touch]
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [url, mode, out, w = 1280, h = 720, touch = ''] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, hasTouch: !!touch, isMobile: !!touch, serviceWorkers: 'block' }); const errs = [];
await ctx.addInitScript(() => { if (!localStorage.getItem('wpc.save.v1')) localStorage.setItem('wpc.save.v1', JSON.stringify({ v: 1, settings: { quality: 'low' } })); });
const p = await ctx.newPage(); p.on('pageerror', e => errs.push('PAGE ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CON ' + m.text()); });
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a); let n = 0; const shot = async s => { await p.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${s}.jpg`, quality: 80, type: 'jpeg' }); };
const tap = async (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)), click = async s => { const q = await p.locator(s).first().boundingBox(); if (!q) throw new Error('no ' + s); await tap(q.x + q.width / 2, q.y + q.height / 2); };
await p.goto(url + (url.includes('?') ? '' : `?debug&rs=${process.env.RS ?? 0.22}`)); await p.waitForSelector('.cover', { timeout: 40000 }); await p.waitForTimeout(900); log('title'); await shot('title'); await click('.cover'); await p.waitForSelector('.modes'); await p.waitForTimeout(300); await shot('home');
await click(`[data-v="${mode}"]`); await p.waitForSelector('.list .it'); await p.waitForTimeout(1200); await shot('setup'); await click('[data-act="kickoff"]'); if (mode === 'cup') { await p.waitForSelector('.br'); await shot('bracket'); await click('[data-act="go"]'); }
const seen = new Set(), once = async s => { if (!seen.has(s)) { seen.add(s); await shot(s); } }; const BAD = +(process.env.BAD ?? 0), SAME = !!process.env.SAME; let kicks = 0, dives = 0, lastBanner = ''; const end = Date.now() + 1000 * (process.env.SEC ?? 100), K = [['power', 2.9, 0.6], ['curve', -2.8, 1.7], ['control', 3.1, 1.6], ['chip', 0.2, 1.7], ['knuckle', -2.7, 0.7]];
while (Date.now() < end) {
  const s = await p.evaluate(() => { const v = q => { const e = document.querySelector(q); return e && !e.hidden && e.offsetParent !== null; }; const W = window.wpc, a = W.stage; return { coach: !document.querySelector('.coach').hidden, res: !!document.querySelector('.res'), kick: !document.querySelector('.h-kick').hidden, hint: !document.querySelector('.hint').hidden && document.querySelector('.hint').style.transform, ban: document.querySelector('.banner').hidden ? '' : document.querySelector('.banner').innerText.replace(/\n/g, ' '), board: document.querySelector('.h-board').innerText.replace(/\n/g, ' '), charging: a.aim.charging }; });
  if (s.res) { await p.waitForTimeout(500); await shot('result'); log('RESULT', (await p.locator('.res').innerText()).replace(/\n/g, ' ')); break; }
  if (s.coach) { await once(s.kick ? 'coach-kick' : 'coach-keep'); await click('.coach button'); await p.waitForTimeout(80); continue; }
  if (s.ban && s.ban !== lastBanner) { log(s.board, '|', s.ban); await once('banner-' + s.ban.split(/[ !]/)[0]); } lastBanner = s.ban;
  if (s.kick && !s.charging) {
    const [type, x, y] = K[SAME ? 0 : kicks % 5], q = await p.evaluate(([x, y]) => { const r = window.wpc.engine.project({ x, y, z: 0 }); return [r.x, r.y]; }, [x, y]); await tap(...q); await click(`[data-shot="${type}"]`); await once('aim');
    const k = await p.locator('.kickbtn').boundingBox(), cx = k.x + k.width / 2, cy = k.y + k.height / 2; let cdp;
    if (touch) { cdp = await ctx.newCDPSession(p); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] }); } else { await p.mouse.move(cx, cy); await p.mouse.down(); }
    await p.waitForFunction(() => document.querySelector('.h-kick').classList.contains('good') || document.querySelector('.h-kick').hidden, null, { polling: 'raf', timeout: 8000 }).catch(() => log('no sweet')); if (!seen.has('charge')) await once('charge'); if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); else await p.mouse.up(); kicks++; await p.waitForFunction(() => document.querySelector('.h-kick').hidden, null, { timeout: 5000 }); if (kicks === 2) { await p.waitForFunction(() => window.wpc.stage.attempt?.t > 0.15, null, { polling: 'raf', timeout: 9000 }).catch(() => {}); await once('flight'); } continue;
  }
  if (s.hint) { if (Math.random() < BAD) { await tap(w / 2 + (Math.random() < 0.5 ? -1 : 1) * w * 0.25, h * 0.6); dives++; await p.waitForTimeout(400); continue; } const m = s.hint.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/); await tap(Math.max(2, Math.min(w - 2, +m[1])), Math.max(2, Math.min(h - 2, +m[2]))); dives++; await once('dive'); await p.waitForTimeout(150); continue; }
  if (s.ban) await tap(w / 2, h * 0.6); await p.waitForTimeout(25);
}
log(`kicks=${kicks} dives=${dives}`, 'errors:', errs.length ? errs.slice(0, 5) : 'none'); await b.close();
