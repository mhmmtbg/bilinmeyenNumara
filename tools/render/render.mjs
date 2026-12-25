// Oyunun 3B dünyasından fotoğraf ve sahne kapaklarını üretir.
// Kullanım: CHROME=/usr/bin/google-chrome node tools/render/render.mjs [foto|kapak] [anahtar…]   (playwright-core gerekir)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright-core');
const root = new URL('../../', import.meta.url).pathname, T = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const [mod = 'hepsi', ...pick] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage(); p.on('pageerror', e => console.log('HATA', e.message)); await p.goto(`http://localhost:${srv.address().port}/tools/render/sahne.html`); await p.waitForFunction('window.liste');
const save = (f, d) => { fs.writeFileSync(root + f, Buffer.from(d.split(',')[1], 'base64')); console.log(f, fs.statSync(root + f).size); };
if (mod !== 'kapak') { await p.evaluate(() => kur(1200, 900)); for (const k of await p.evaluate('liste')) if (!pick.length || pick.includes(k)) save(`www/img/foto/${k}.jpg`, await p.evaluate(k => foto(k), k)); }
const KAPAK = { prolog: 16.5, gun1_son: 8.5, gun2_son: 3.2, gun3_son: 3, gun4_son: 23.5, itiraf: 9.5, gun5_son: 14.6, nazli: 6, gun6_son: 2.6, mektup: 32.5, son_can: 5, son_kuru: 10, son_eksik: 10, son_sinyal: 8 };
if (mod !== 'foto') { await p.evaluate(() => kur(540, 960)); if (!pick.length || pick.includes('giris')) save('www/img/giris.jpg', await p.evaluate('giris()')); for (const k in KAPAK) if (!pick.length || pick.includes(k)) save(`www/sinema/k_${k}.jpg`, await p.evaluate(([k, t]) => kapak(k, t), [k, KAPAK[k]])); }
await b.close(); srv.close();
