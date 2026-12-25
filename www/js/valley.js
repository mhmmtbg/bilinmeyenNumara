// "Ilgındere şu an": vadinin hikâyedeki güne, saate ve su seviyesine göre canlı görünümü.
import { acquire, release, governor, fit, webglOk } from './film/theater.js';
import { storyTime } from './engine.js';

const $ = id => document.getElementById(id);
let on = null;

// Su seviyesi: gün ve saate göre (filmlerle aynı değerler)
const LEVEL = [[1, 0, -.6], [2, 6, .6], [2, 14, 1.0], [2, 17.3, 2.9], [3, 8, 3.0], [4, 8, 3.9], [5, 8, 4.3], [5, 15, 4.75], [6, 8, 5.2], [7, 0, 5.6], [7, 8, 5.9], [7, 17, 7.0], [7, 20.9, 7.9]];
export function waterLevel(gun, hour) {
  const x = gun + hour / 24; let a = LEVEL[0], b = a;
  for (const p of LEVEL) { if (p[0] + p[1] / 24 <= x) { a = p; b = LEVEL[LEVEL.indexOf(p) + 1] || p; } }
  const xa = a[0] + a[1] / 24, xb = b[0] + b[1] / 24; return a === b ? a[2] : a[2] + (b[2] - a[2]) * Math.min(1, Math.max(0, (x - xa) / (xb - xa)));
}
export function skyFor(gun, h, over) {
  if (over) return h >= 6 && h < 9 ? 'golsabah' : h >= 9 && h < 17 ? 'gun' : h >= 17 && h < 19 ? 'aksam' : h >= 19 && h < 20.5 ? 'alaca' : 'gece';
  if (gun === 6 && (h >= 18 || h < 6)) return 'firtina';
  if (h < 5.5 || h >= 20.5) return 'gece';
  if (h < 8) return 'safak';
  if (h < 17) return gun === 5 || gun === 7 || (gun === 6 && h >= 13) ? 'bulut' : 'gun';
  return h < 19 ? 'aksam' : 'alaca';
}
const VIEWS = [
  { ad: 'Köprü', a: [[17, 4.6, 11], [15, 5.0, -8]], b: [[0, 2.4, 0], [0, 2.4, 0]], f: 48, su: 'Köprünün tabliyesi', kot: 3.45 },
  { ad: 'Meydan', a: [[-9, 6.0, 51], [21, 6.2, 52]], b: [[6, 11, 74], [8, 11, 74]], f: 60, su: 'Meydan', kot: 4.2 },
  { ad: 'Değirmen', a: [[47, 6.8, -12], [59, 7.0, -8]], b: [[62, 7.2, -32], [62, 7.2, -32]], f: 46, su: 'Değirmenin kapısı', kot: 4.4 },
  { ad: 'Yamaç', a: [[-62, 30, 118], [-30, 33, 126]], b: [[10, 6, 52], [18, 5, 40]], f: 52, su: null },
];
const OVER = { a: [[-32, 23.6, 44], [-16, 23.4, 40]], b: [[6, 21.4, 74], [6, 21.4, 74]], f: 42 };

export function valleyInfo(st, now) {
  const over = !!st?.ended && st.ended.key !== 'engellendin', d = new Date(st ? storyTime(st, now) : now), h = d.getHours() + d.getMinutes() / 60, gun = Math.max(1, st?.meta.gun || 1);
  return { over, h, gun, min: d.getHours() * 60 + d.getMinutes(), lvl: over ? 20.7 : waterLevel(gun, h), sky: skyFor(gun, h, over) };
}

/** Bir görünümü tek planlık film gibi kurar; sonsuza kadar yavaşça gidip gelir. */
function director(th, info, v) {
  const lift = info.over ? 0 : Math.max(0, info.lvl + 1.5 - Math.min(v.a[0][1], v.a[1][1])), up = p => [p[0], p[1] + lift, p[2]], w = info.over ? OVER : v;
  const night = info.sky === 'gece' || info.sky === 'firtina' || info.sky === 'alaca';
  const film = { planlar: [{ d: 1e6, env: info.sky, lvl: info.lvl, cam: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], w.f, w.f], hand: .8, act: (u, t, S) => {
    if (night && !info.over && info.gun !== 5 && info.gun < 7) S.lamp(0, 62.6, info.gun === 6 ? 9.9 : 6.4, -28.2, .7, 1.8);
    if (night && !info.over) S.lamp(1, 86.5, 23.0, 146.5, .5, 1.6);
    if (th.bell) S.ring(t, 1);
  } }] };
  const D = th.F.createDirector(th.W, th.S, film), sh = D.shots[0];
  return t => { const k = .5 - .5 * Math.cos(t * .045), m = (a, b) => a.map((x, i) => x + (b[i] - x) * k); sh.cam = [up(m(w.a[0], w.a[1])), up(m(w.a[0], w.a[1])), up(m(w.b[0], w.b[1])), up(m(w.b[0], w.b[1])), w.f, w.f]; return D.frame(t); };
}

function run(host, th, getInfo, getView, o = {}) {
  const me = { stop: false, t: Math.random() * 40 }, gov = governor(host); let last = 0, key = '', draw = null, chk = 0, info = getInfo();
  const loop = now => {
    if (me.stop) return; me.raf = requestAnimationFrame(loop); const dt = now - last; if (dt < (o.slow ? 30 : 12.5)) return; last = now; me.t += Math.min(.1, dt / 1000);
    if (now - chk > 5000) { chk = now; info = getInfo(); o.tick?.(info); }
    const v = getView(), k = `${v.ad}${info.sky}${info.gun}${info.lvl.toFixed(1)}${info.over}`; if (k !== key) { key = k; draw = director(th, info, v); }
    draw(me.t); if (!o.slow) gov(now);
  };
  me.raf = requestAnimationFrame(loop); return me;
}

export async function openValley(getState) {
  const root = $('valley'); if (!root.hidden) return;
  root.hidden = false; let vi = 0; const me = on = { audio: null }; $('valleyLoad').hidden = false; $('valleyFail').hidden = true;
  const info = () => valleyInfo(getState(), Date.now()); let i0 = info();
  const seg = $('valleySeg'); seg.innerHTML = ''; seg.hidden = i0.over;
  VIEWS.forEach((v, i) => { const b = document.createElement('button'); b.textContent = v.ad; b.className = i ? '' : 'on'; b.addEventListener('click', () => { vi = i; [...seg.children].forEach((x, j) => x.classList.toggle('on', i === j)); note(info()); }); seg.append(b); });
  const note = i => {
    const v = VIEWS[vi], dk = String(i.min % 60).padStart(2, '0'); $('valleyTime').textContent = `${String(i.min / 60 | 0).padStart(2, '0')}.${dk}`;
    const f = v.kot - i.lvl; $('valleyNote').textContent = i.over ? 'Ilgındere gölün altında.' : v.su === null ? `${i.gun}. gün. Baraj doluyor.` : f > .15 ? `${v.su} suyun ${f.toFixed(1).replace('.', ',')} metre üstünde.` : f > -.15 ? `${v.su} su hizasında.` : `${v.su} ${(-f).toFixed(1).replace('.', ',')} metre suyun altında.`;
    const src = `sinema/vadi_${i.sky === 'firtina' ? 'firtina' : i.sky === 'gece' || i.sky === 'alaca' ? 'gece' : 'gun'}.ogg`; if (me.src !== src) { me.audio?.pause(); me.src = src; me.audio = new Audio(src); me.audio.loop = true; me.audio.play().catch(() => {}); }
    // 21.10: çanın çaldığı gecelerde kule gerçekten çalar
    const rings = !i.over && i.min === 21 * 60 + 10 && i.gun !== 5 && (i.gun !== 6 || getState()?.vars.riza_soz) ; if (rings && !me.bell) { me.bell = new Audio('sinema/vadi_can.ogg'); me.bell.play().catch(() => {}); if (me.th) { me.th.bell = true; setTimeout(() => { if (me.th) me.th.bell = false; }, 28_000); } }
  };
  note(i0);
  try {
    if (!webglOk()) throw new Error('webgl2 yok');
    const th = await acquire($('valleyStage'), p => { $('valleyBar').style.width = `${Math.round(p * 100)}%`; }); if (on !== me) return;
    me.th = th; me.fit = () => fit($('valleyStage')); addEventListener('resize', me.fit); me.run = run($('valleyStage'), th, info, () => VIEWS[vi], { tick: note }); $('valleyLoad').hidden = true;
  } catch (e) { console.warn(e); $('valleyLoad').hidden = true; $('valleyFail').hidden = false; }
}
export function closeValley() {
  const me = on; if (!me) return; on = null; $('valley').hidden = true; if (me.run) { me.run.stop = true; cancelAnimationFrame(me.run.raf); } me.audio?.pause(); me.bell?.pause(); removeEventListener('resize', me.fit); release();
}
export const valleyOpen = () => !!on;
document.addEventListener('visibilitychange', () => { if (on) document.hidden ? on.audio?.pause() : on.audio?.play().catch(() => {}); });

/** Giriş ekranının arka planı. Durdurma işlevi döndürür. */
export function introBackdrop(host) {
  let me = null, dead = false;
  (async () => { try { if (!webglOk() || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const th = await acquire(host); if (dead) return; me = run(host, th, () => ({ over: false, h: 19.6, gun: 1, min: 0, lvl: -.6, sky: 'alaca' }), () => ({ ad: 'giris', a: [[15.5, 3.4, 9.5], [13.5, 3.8, 8.0]], b: [[0, 5.2, 0], [0, 5.4, 0]], f: 58 })); host.classList.add('on'); } catch (e) { console.warn(e); } })();
  return () => { dead = true; if (me) { me.stop = true; cancelAnimationFrame(me.raf); } release(); };
}
