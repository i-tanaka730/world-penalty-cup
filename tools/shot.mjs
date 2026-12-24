// node tools/shot.mjs <out.png> <query> [w] [h]  (needs `npm run dev`)
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [out, query, w = 1280, h = 720] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', m => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.text().slice(0, 600))); p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto('http://localhost:5173/dev.html?' + query); await p.waitForFunction('window.ready', null, { timeout: 100000 }); const err = await p.evaluate('window.err'); if (err) console.log(err);
if (query.includes('m=bake')) { const [c, m] = await p.evaluate('[window.color, window.mask]'); writeFileSync(out + '_c.png', Buffer.from(c.split(',')[1], 'base64')); writeFileSync(out + '_m.png', Buffer.from(m.split(',')[1], 'base64')); } else await p.screenshot({ path: out });
await b.close();
