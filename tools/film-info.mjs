// Filmlerin plan sürelerini ve altyazılarını dışarı verir (ses bandı ve sinema.json için).
import { FILMS } from '../www/js/film/films.js';
const out = {};
for (const [k, f] of Object.entries(FILMS)) { let t = 0; out[k] = { baslik: f.baslik, muzik: f.muzik, planlar: f.planlar.map(p => { const o = { t0: +t.toFixed(3), d: p.d, env: p.env, then: !!p.then, under: !!p.under, black: !!p.black, snd: p.snd, flash: p.flash, lvl: p.lvl, caps: (p.caps || []).filter(c => c[0]).map(c => [c[0], +(t + c[1]).toFixed(2), +(t + c[2]).toFixed(2), c[3] === 'baslik' ? 1 : 0, c[4] || '']) }; t += p.d; return o; }) }; out[k].sure = +t.toFixed(2); }
console.log(JSON.stringify(out));
