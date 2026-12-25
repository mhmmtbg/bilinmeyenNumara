// Filmler: her film plan listesidir. Plan = süre, hava, su seviyesi, kamera yolu, oyunculuk, altyazı.
import { THREE, clamp, lerp, smooth, vnoise } from './core.js';
import { ENV, mixEnv } from './env.js';
import { P, groundY, deckY, riverY, riverZ } from './world.js';
import { CAST, makePerson, POSE, makeLantern, makeSuitcase, makePhone, crackPhone, makeBoat, makeTruck, makeTractor, makeLetter } from './people.js';

const PI = Math.PI, H = PI / 2;
const v3 = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
const onDeck = (x, z) => Math.abs(x) < 1.9 && Math.abs(z) < 17;
export const footY = (x, z) => onDeck(x, z) ? deckY(clamp(z, -16, 16)) : groundY(x, z);
const NARR = 'anlatı', TITLE = 'baslik';

// ---------- sahne: oyuncular ve eşyalar, her karede baştan dizilir
export function createStage(W) {
  const cast = {}, used = new Set(), props = {}, lanterns = []; const v = new THREE.Vector3();
  const S = {
    W, t: 0, footY,
    warm(list) { for (const k of list) S.get(k); },
    get(k) { if (!cast[k]) { cast[k] = makePerson(CAST[k]); W.scene.add(cast[k].root); cast[k].root.rotation.order = 'YXZ'; } return cast[k]; },
    prop(k) { if (!props[k]) { const mk = { phone: makePhone, phone2: () => { const p = makePhone(); crackPhone(p); return p; }, suitcase: makeSuitcase, suitcase2: makeSuitcase, boat: () => makeBoat(W.M), truck: () => makeTruck(W.M), tractor: () => makeTractor(W.M), letter: makeLetter, tea: teaSet }[k]; props[k] = mk(); W.scene.add(props[k]); } used.add(props[k]); props[k].visible = true; return props[k]; },
    begin() { for (const k in cast) cast[k].root.visible = false; for (const k in props) props[k].visible = false; lanterns.forEach(l => l.visible = false); W.clearLamps(); W.setBell(0); W.splashU.uT.value = -1; W.rail.position.set(1.62, deckY(0), 0); W.rail.rotation.set(0, 0, 0); W.stoneG.rotation.set(0, 0, 0); W.stoneG.position.y = groundY(P.grave[0] + 2, P.grave[1] + 1) - .1; W.gU.uUnder.value = 0; S.shake = 0; S.flash = 0; },
    at(k, x, z, ry, y) { const p = S.get(k); p.root.visible = true; p.root.position.set(x, y ?? footY(x, z), z); p.root.rotation.set(0, ry, 0); return p; },
    stand(k, x, z, ry, t = S.t, y) { const p = S.at(k, x, z, ry, y); POSE.stand(p, t); return p; },
    walk(k, a, b, dist, run = 0, y) { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), u = dist / L, x = a[0] + dx * u, z = a[1] + dz * u; const p = S.at(k, x, z, Math.atan2(dx, dz), y); POSE.walk(p, dist, run); return p; },
    hand(p, side, off = [0, -.09, .02]) { p.root.updateMatrixWorld(true); return (side > 0 ? p.L.e : p.R.e).localToWorld(v.set(...off)).clone(); },
    lantern(i, p, side = 1, I = 1) { if (!lanterns[i]) { lanterns[i] = makeLantern(); W.scene.add(lanterns[i]); } const l = lanterns[i]; l.visible = true; if (p.isVector3) l.position.copy(p); else { POSE.hold(p, side, -.32, -.45, .12); l.position.copy(S.hand(p, side)); } l.rotation.z = Math.sin(S.t * 2.3) * .08; const f = 1 + .10 * Math.sin(S.t * 13) + .07 * Math.sin(S.t * 23.7), q = l.position; W.lampSet(i, q.x, q.y - .2, q.z, I * f); W.glowSet(i, q.x, q.y - .2, q.z, 1.1 + I * .5, .55 * f * I); return l; },
    lamp(i, x, y, z, I, s = 0, c) { W.lampSet(i, x, y, z, I, c); if (s) W.glowSet(i, x, y, z, s, .7 * I, c); },
    glow(i, x, y, z, s, k, c) { W.glowSet(i, x, y, z, s, k, c); },
    carry(k, p, side = 1) { const o = S.prop(k); POSE.hold(p, side, -.05, -.10, .10); const h = S.hand(p, side); o.position.copy(h); o.rotation.set(0, p.root.rotation.y, 0); return o; },
    ring(t, k = 1) { W.setBell(Math.sin(t * 2.6) * .62 * k); },
    splash(x, z, t, s = 1) { W.splashU.uT.value = t; W.splashU.uP.value.set(x, Math.max(W.state.level, riverY(x)), z); W.splashU.uS.value = s; },
    lookPhone(p, side, up = .0) { POSE.hold(p, side, -.75 - up, -1.15, -.10); p.neck.rotation.x = .30; const o = S.prop('phone'); const h = S.hand(p, side, [0, -.10, .05]); o.position.copy(h); o.rotation.set(0, p.root.rotation.y + PI, 0); o.rotateX(-.95); o.position.y += .06; return o; },
    dispose() { for (const o of [...Object.values(cast).map(c => c.root), ...Object.values(props), ...lanterns]) { o.traverse(m => { m.geometry?.dispose?.(); m.material?.map?.dispose?.(); m.material?.dispose?.(); }); W.scene.remove(o); } },
  };
  return S;
}
function teaSet() { const g = new THREE.Group(), gl = new THREE.MeshLambertMaterial({ fog: false, color: 0xb9c4c2, transparent: true, opacity: .55 }), te = new THREE.MeshLambertMaterial({ fog: false, color: 0x7a2408 }); for (const [x, f] of [[0, 1], [.22, 0]]) { const a = new THREE.Mesh(new THREE.LatheGeometry([[.026, 0], [.034, .02], [.026, .055], [.036, .10]].map(p => new THREE.Vector2(...p)), 14), gl); a.material.side = THREE.DoubleSide; a.position.x = x; g.add(a); const d = new THREE.Mesh(new THREE.CylinderGeometry(.055, .045, .008, 16), new THREE.MeshLambertMaterial({ fog: false, color: 0xcfcac0 })); d.position.x = x; g.add(d); if (f) { const t = new THREE.Mesh(new THREE.CylinderGeometry(.030, .029, .07, 12), te); t.position.set(x, .045, 0); g.add(t); } } return g; }

// ---------- ortak plan parçaları
const card = (txt, sub, d = 4.2) => ({ d, black: 1, caps: [[txt, .3, d - .2, TITLE, sub]] });
const smoothPath = (pts, u) => { const n = pts.length - 1, f = clamp(u) * n, i = Math.min(n - 1, f | 0), t = f - i, p = k => pts[clamp(k, 0, n) | 0]; return pts[0].map((_, q) => { const a = p(i - 1)[q], b = p(i)[q], c = p(i + 1)[q], d = p(i + 2)[q]; return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); }); };
const T = P.tower, TY = 4.1, BELL = TY + 15.5, MY = 4.3;
const cx = P.mill[0], cz = P.mill[1];

// Köprü gecesi, iki kez anlatılır: aynı açılar, farklı eller. who = iten, jump = Rıza atlar mı
function bridgeNight(who, jump) {
  const L = [];
  // Çan çalar
  L.push({ d: 4.2, env: 'gece87', lvl: -.6, then: 1, cam: [[4.6, 14.8, 60.5], [4.9, 15.6, 61.5], [6, 19.0, 74], [6, 19.5, 74], 36, 28], foc: 13, dof: .5, act: (u, t, S) => S.ring(t + .3), snd: 'can' });
  // Köprü, geniş: Orhan valiziyle gelir
  L.push({ d: 4.8, env: 'gece87', lvl: -.6, then: 1, cam: [[13.5, 5.9, 8.2], [12.0, 5.7, 7.0], [0, 4.0, 1.6], [0, 4.2, .6], 40, 37], foc: 13, dof: .3, sr: 34, act: (u, t, S) => { const o = S.walk('orhan', [0, 16], [0, -16], 11.4 + t * .95); S.carry('suitcase', o, -1); } });
  // Koşan gölge, alçak açı
  L.push({ d: 2.6, env: 'gece87', lvl: -.6, then: 1, cam: [[-.9, 3.55, 2.2], [-.7, 3.6, 1.6], [0, 4.2, 14], [0, 4.4, 10], 50, 46], foc: 9, dof: .6, sr: 30, hand: 2, act: (u, t, S) => { const p = S.walk(who, [.1, 21], [.1, 0], 4.5 + t * 4.3, 1); p.c = p.c; } });
  // Yüz yüze
  L.push({ d: 4.4, env: 'gece87', lvl: -.6, then: 1, cam: [[-4.2, 5.0, 1.2], [-3.7, 4.95, .8], [.5, 4.62, .16], [.5, 4.66, .10], 43, 40], foc: 4, dof: .8, sr: 20, hand: 1.2, act: (u, t, S) => { const o = S.stand('orhan', .75, -.72, -.25); o.neck.rotation.y = .2 * smooth(.1, .4, u); const c = S.prop('suitcase'); c.position.set(.95, deckY(0) + .40, -1.05); c.rotation.set(0, .4, 0); const p = S.stand(who, .25, .95 - .3 * u, PI - .3); POSE.hold(p, 1, -1.05 * smooth(.35, .55, u), -.25, .0); POSE.hold(p, -1, -.3 - .5 * smooth(.2, .4, u), -.8, .2); p.torso.rotation.x = .12 * smooth(.3, .6, u); } });
  // İtiş
  L.push({ d: 2.5, env: 'gece87', lvl: -.6, then: 1, cam: [[6.4, 5.1, 4.8], [6.0, 4.7, 4.4], [1.1, 4.2, 0], [2.3, 3.5, 0], 42, 44], foc: 6.6, dof: .7, sr: 20, hand: 2.4, act: (u, t, S) => { const k = smooth(.12, .42, u), f = Math.max(0, t - 1.05), p = S.stand(who, .25 + .45 * k, .02, H); POSE.push(p, k * (1 - .4 * smooth(.6, 1, u))); const o = S.at('orhan', lerp(.95, 1.45, k) + f * 1.0, -.02, -H, deckY(0) + f * .4 - f * f * 1.5); if (f > 0) POSE.fall(o, f); else { POSE.stand(o, t); POSE.hold(o, 1, -.9 * k, -.6, .4); POSE.hold(o, -1, -.8 * k, -.7, .5); } o.root.rotation.x = -.16 * k - f * .9; const r = S.W.rail; r.rotation.z = -clamp((t - .95) * 1.6, 0, 2.2); r.position.y -= Math.max(0, t - 1.25) ** 2 * 1.6; r.position.x += Math.max(0, t - 1.0) * .5; const c = S.prop('suitcase'); c.position.set(.4, deckY(0) + .40, -.9); c.rotation.set(0, .4, 0); } });
  // Düşüş, sudan yukarı
  L.push({ d: 2.9, env: 'gece87', lvl: -.6, then: 1, cam: [[8.6, -.35, 3.0], [8.3, -.40, 2.8], [2.6, 3.0, 0], [3.0, .4, 0], 46, 44], foc: 6.4, dof: .4, sr: 20, hand: 1, snd: 'sicrama', act: (u, t, S) => { const f = t * .62, y = 3.6 - f * f * 5.6, hit = Math.sqrt(4.5 / 5.6) / .62; if (y > -1.6) { const o = S.at('orhan', 2.0 + f * 1.3, 0, -H, y); POSE.fall(o, f * 1.6); o.root.rotation.x = -.7 - f * 1.5; } S.W.rail.position.y = -9; S.splash(3.3, 0, (t - hit) * .8, 1.25); const p = S.stand(who, .95, .05, H); POSE.push(p, .35); } });
  return L;
}

export const FILMS = {
  // ------------------------------------------------------------------ PROLOG
  prolog: { baslik: 'Köprü', cast: ['elif'], muzik: 'prolog', planlar: [
    { d: 7.4, env: 'safak', lvl: -.6, cam: [[-112, 27, 46], [-78, 24, 44], [30, 4, 44], [30, 5, 52], 46, 44], fade: [2.2, 0], caps: [['Ilgındere', 2.2, 6.8, TITLE, 'Barajın kapakları kapandıktan bir gün sonra']] },
    { d: 5.4, env: 'safak', lvl: -.6, cam: [[-7.5, 5.3, 50.5], [-3.5, 5.7, 53], [9, 9.5, 74], [8, 12.5, 74], 56, 54], caps: [['Köyü boşalttılar. Kapılara kırmızı çarpılar çizdiler.', .5, 5.1]] },
    { d: 5.6, env: 'safak', lvl: -.6, cam: [[-2.6, 4.4, -33.5], [-2.0, 4.6, -29], [0, 3.6, -8], [1, 4.4, 0], 42, 42], foc: 9, dof: .35, hand: 1, sr: 45, act: (u, t, S) => S.walk('elif', [-1.4, -28], [0, -10], 2.4 + t * 1.15), caps: [['Elif, dedesinin hiç anlatmadığı köye tek başına geldi.', .4, 5.3]] },
    { d: 5.4, env: 'safak', lvl: -.6, cam: [[-1.4, 4.75, 3.4], [-1.1, 4.85, 2.4], [.75, 4.45, -.6], [.8, 4.55, -.6], 34, 30], foc: 3.6, dof: .9, hand: .8, sr: 18, act: (u, t, S) => { const p = S.stand('elif', .85, -.6, .55); S.lookPhone(p, -1); }, caps: [['Dedesinin defterinde bir numara yazıyordu. Adı yoktu.', .4, 5.0]] },
    { d: 3.4, env: 'safak', lvl: -.6, cam: [[.44, 5.02, -.98], [.50, 4.98, -.94], [.74, 4.74, -.32], [.74, 4.74, -.32], 40, 34], foc: .8, dof: .7, hand: .6, sr: 14, act: (u, t, S) => { const p = S.stand('elif', .85, -.6, .15); S.lookPhone(p, -1); S.lamp(0, .74, 4.85, -.3, .02, 0, [.6, .8, .9]); } },
    { d: 2.2, env: 'safak', lvl: -.6, cam: [[-1.25, 3.72, 2.3], [-1.2, 3.75, 2.1], [1.0, 4.45, -.3], [1.3, 4.3, -.3], 46, 46], foc: 3.4, dof: .5, hand: 2.4, sr: 16, snd: 'kayma', act: (u, t, S) => { const k = smooth(.12, .62, u), p = S.stand('elif', .85 + .18 * k, -.6 + .2 * k, .55 + .5 * k); p.root.rotation.x = -.40 * k; p.root.rotation.z = -.22 * k; p.hips.position.y -= .22 * k; p.l.a.rotation.x = -1.1 * k; p.l.b.rotation.x = .5 * k; p.r.a.rotation.x = -.35 * k; p.r.b.rotation.x = .9 * k; POSE.hold(p, 1, -1.9 * k, -.5, .8); POSE.hold(p, -1, -.75 - 1.2 * k, -1.1 + .8 * k, .3); const f = S.prop('phone'), q = Math.max(0, u - .38) * 2.2; if (q <= 0) { const h = S.hand(p, -1); f.position.copy(h); } else f.position.set(1.1 + q * 1.1, 4.95 + q * .9 - q * q * 1.0, -.2 + q * .3); f.rotation.set(q * 3, 1 + q * 2, q * 4); } },
    { d: 4.6, env: 'safak', lvl: -.6, cam: [[6.4, 4.5, 3.0], [6.0, .9, 2.6], [2.5, 4.75, .1], [3.1, -.75, .3], 24, 34], track: t => { const q = t * .30; return [2.3 + q * .75, Math.max(-.6, 5.0 + q * .9 - q * q * 4.75), .1 + q * .2]; }, foc: 4.2, dof: .8, sr: 16, ease: 1, snd: 'yavas_dusus', act: (u, t, S) => { const s = t * .30, y = 5.0 + s * .9 - s * s * 4.75, hit = 4.05; const f = S.prop('phone'); if (y > -1.2) f.position.set(2.3 + s * .75, y, .1 + s * .2); else f.visible = false; f.rotation.set(t * 1.3 + .3, t * .8 + .7, t * .55); S.splash(3.25, .38, (t - hit) * .5, .30); }, caps: [] },
    { d: 6.4, env: 'sualti', lvl: 30, still: 1, under: 1, cam: [[2.2, 8.4, -.6], [2.5, 7.7, -.4], [3, 8.4, 1.0], [3, 7.7, 1.0], 44, 40], foc: 1.7, dof: .4, snd: 'sualti', act: (u, t, S) => { const f = S.prop('phone'); f.position.set(3 + Math.sin(t * .9) * .10, 8.75 - t * .19, 1.0); f.rotation.set(-.35 + Math.sin(t * .8) * .35, PI + .5 + Math.sin(t * .55) * .4, .35 + Math.sin(t * .7) * .3); S.lamp(0, f.position.x - .1, f.position.y, f.position.z - .3, .10, 0, [.5, .9, 1]); S.glow(0, f.position.x, f.position.y, f.position.z + .02, 1.5, .10, [.4, .85, 1]); }, caps: [['Ekranda gönderilmemiş tek bir mesaj vardı.', 1.2, 6.0]] },
    { d: 4.8, env: 'safak', lvl: -.6, cam: [[14.3, .15, 5.6], [13.9, .10, 5.9], [11.9, .15, 9.0], [11.9, .12, 9.0], 42, 36], foc: 3.9, dof: .6, sr: 16, hand: .8, fade: [.3, .8], act: (u, t, S) => { const p = S.at('elif', 11.8, 9.2, 2.55); POSE.kneel(p, 1); p.torso.rotation.x = .38; const o = S.prop('phone2'); POSE.hold(p, 1, -1.0, -.75, -.15); POSE.hold(p, -1, -1.0, -.75, -.15); const h = S.hand(p, -1, [.0, -.1, .05]); o.position.copy(h); o.position.y += .05; o.rotation.set(-.8, p.root.rotation.y + PI, 0, 'YXZ'); }, caps: [['Telefonu çıkardı. Ekranın yarısı ölmüştü. Yalnızca o konuşma açıktı.', .3, 4.5]] },
    card('1. gün', 'Bilinmeyen Numara', 3.6),
  ] },

  // ------------------------------------------------------------------ 1. GÜN SONU
  gun1_son: { baslik: 'Birinci gece', cast: ['nazli'], muzik: 'gece', planlar: [
    { d: 6.4, env: 'gece', lvl: -.6, fade: [1.5, 0], cam: [[-9, 7, 55], [-6, 7.6, 57], [6, 16, 74], [6, 19, 74], 48, 42], foc: 24, act: (u, t, S) => S.ring(t, 1 - .25 * u), snd: 'can', caps: [['Dokuzu on geçe, kilitli kulenin çanı çaldı.', 1.4, 6.0]] },
    { d: 6.4, env: 'gece', lvl: -.5, cam: [[-80, 6.6, -6.5], [-81.4, 6.4, -7], [-92, 5.6, -1], [-92, 5.5, -7], 42, 40], foc: 17, sr: 32, act: (u, t, S) => { const p = S.walk('nazli', [-92, 8], [-91.5, -28], 8.5 + t * 1.0); S.lantern(0, p, 1, 1.1); }, caps: [['Sonra bir fener, suyun içinden karşı yakaya geçti.', .5, 6.0]] },
    { d: 5.6, env: 'gece', lvl: -.4, cam: [[42, 5.3, -17], [44, 5.4, -18.5], [62, 7.5, -33], [62, 7.8, -33], 48, 46], foc: 22, act: (u, t, S) => { S.lamp(0, 60, 6.6, -28.2, .7 * smooth(.25, .4, u), 2.2); }, caps: [['Eski değirmende bir ışık yandı.', .8, 5.2]] },
    { d: 5.2, env: 'safak', lvl: [-.6, .5], cam: [[24, 1.9, -8], [22, 1.7, -7], [0, 2.2, 1], [0, 2.4, 0], 44, 42], sr: 50, caps: [['Sabaha karşı su bir metre yükselmişti.', .5, 4.9]] },
    card('2. gün', 'Bekçi'),
  ] },

  // ------------------------------------------------------------------ 2. GÜN SONU
  gun2_son: { baslik: 'Köprü gidiyor', cast: ['riza', 'nazli'], muzik: 'su', planlar: [
    { d: 8.0, env: 'aksam', lvl: [.8, 3.75], fade: [1.2, 0], cam: [[19, 5.2, 10], [16, 5.6, 9], [0, 2.6, 0], [0, 3.0, 0], 46, 44], sr: 45, env2: 'alaca', caps: [['Köprü yüz kırk yıl dayanmıştı.', .8, 3.8], ['Su onu bir akşamda yuttu.', 4.2, 7.7]] },
    { d: 6.2, env: 'alaca', lvl: 2.9, cam: [[5.9, 5.9, 54.2], [5.3, 5.7, 52.6], [2.2, 4.4, 40], [1.6, 4.2, 36], 42, 40], foc: 5, dof: .5, sr: 40, act: (u, t, S) => { const p = S.stand('riza', 3.6, 47.6, PI + .12); setHandsBack(p); }, caps: [['Bekçi bütün akşam oraya baktı.', .5, 3.0], ['Cenazede duran biri gibi.', 3.3, 5.9]] },
    { d: 5.8, env: 'gece', lvl: 2.9, cam: [[44, 5.4, -13], [46.5, 5.6, -15], [51.5, 4.8, -22.5], [58, 6.0, -27.5], 44, 42], foc: 11, sr: 30, act: (u, t, S) => { const p = S.walk('nazli', [46, -19], [59.5, -27.4], 5 + t * .95); S.lantern(0, p, 1, 1); }, caps: [['Değirmende yaşayan her kimse, yolu ezbere biliyordu.', .5, 5.4]] },
    card('3. gün', 'Değirmen'),
  ] },

  // ------------------------------------------------------------------ 3. GÜN SONU
  gun3_son: { baslik: 'Geçit', cast: ['nazli', 'riza'], muzik: 'gece', planlar: [
    { d: 6.6, env: 'alaca', lvl: 2.9, fade: [1.2, 0], cam: [[48.5, 6.4, -20.5], [50, 6.3, -21.5], [59.8, 5.7, -28.6], [59.9, 5.7, -28.4], 38, 34], foc: 12, dof: .5, sr: 26, act: (u, t, S) => { const p = S.stand('nazli', 59.9, -28.0, -.55); S.lantern(0, p, -1, 1); S.lamp(1, 62.6, 6.2, -28.4, .5, 1.4); }, caps: [['Hatice Nine her akşam aynı saatte kapıya çıkıyordu.', .8, 6.2]] },
    { d: 6.8, env: 'gece', lvl: .4, cam: [[-103.5, 5.9, -8.5], [-102, 5.8, -8], [-92, 5.5, -14.5], [-92, 5.5, -10.5], 44, 42], foc: 13, dof: .4, sr: 28, act: (u, t, S) => { const p = S.walk('nazli', [-91, -28], [-92, 8], 12.5 + t * .85); S.lantern(0, p, 1, 1.15); }, caps: [['Dizine kadar suyun içinden. Acele etmeden.', .7, 6.3]] },
    { d: 5.8, env: 'gece', lvl: 3.0, cam: [[95.4, 24.2, 149.8], [94.6, 24.0, 149.2], [84, 22.0, 140], [78, 20.5, 134], 42, 42], foc: 9, dof: .4, sr: 26, act: (u, t, S) => { const p = S.stand('riza', 88.6, 144.4, PI + .75); const k = Math.max(0, Math.sin(u * PI * 3.1 + .4)); const l = S.lantern(1, p, 1, k > .28 ? 1.1 : .001); l.userData.flame.visible = k > .28; }, caps: [['Yamaçta bekçinin feneri iki kez söndü, iki kez yandı.', .5, 5.4]] },
    card('4. gün', 'Kamulaştırma'),
  ] },

  // ------------------------------------------------------------------ 4. GÜN SONU + 1987
  gun4_son: { baslik: 'Haziran 1987', cast: ['riza', 'orhan', 'nazli87', 'kemal', 'riza87', 'cocuk1', 'cocuk2', 'cocuk3'], muzik: 'yaz87', planlar: [
    { d: 7.0, env: 'gece', lvl: 3.9, fade: [1.2, 0], cam: [[-80.2, 13.0, 117.4], [-79.4, 12.8, 116.8], [-75.5, 12.05, 113.8], [-75.5, 12.05, 113.8], 38, 34], foc: 5.4, dof: .6, sr: 18, act: (u, t, S) => { S.W.stoneG.rotation.x = H - .05; S.W.stoneG.position.y += .22; const p = S.at('riza', -74.7, 113.8, -H + .1); POSE.kneel(p, 1); p.neck.rotation.x = .45; const q = new THREE.Vector3(-76.0, groundY(-76, 115.1) + .36, 115.1); S.lantern(0, q, 0, .95); const te = S.prop('tea'); te.position.set(-76.75, groundY(-76.7, 114.2) + .03, 114.25); te.scale.setScalar(1.25); }, caps: [['O gece sahipsiz mezarın başında biri oturdu.', .9, 3.9], ['İki bardak çay koydu. Birini içti.', 4.1, 6.7]] },
    { d: 6.6, env: 'yaz', lvl: -.6, then: 1, fade: [1.4, 0], white: 1, cam: [[-34, 15, 34], [-24, 14.5, 38], [8, 10, 74], [8, 10.5, 74], 46, 44], act: (u, t, S) => { S.walk('kemal', [-4, 50], [6, 66], 2 + t); kids(S, 3, 58, t); }, caps: [['1987, haziran', .8, 3.4, TITLE, ''], ['Köyde kırk üç hane vardı. Saat doğru çalışıyordu.', 3.7, 6.4]] },
    { d: 6.2, env: 'yaz', lvl: -.6, then: 1, cam: [[-27, 5.5, 47], [-28.0, 5.4, 48.2], [-35.2, 4.9, 56], [-35.2, 4.9, 56], 40, 36], foc: 11, dof: .5, sr: 24, act: (u, t, S) => { const p = S.stand('orhan', -36.4, 56.2, 1.15); POSE.hold(p, 1, -.6 - .5 * smooth(.3, .5, u) + Math.sin(t * 5) * .1 * smooth(.45, .5, u), -.7, .5); kids(S, -33.5, 53.8, t, 1.8); }, caps: [['Orhan Akın, yirmi beş yaşında. Köyün öğretmeni.', .5, 5.8]] },
    { d: 7.2, env: 'yaz', lvl: -.6, then: 1, cam: [[45.5, 4.4, -16.8], [46.6, 4.5, -17.6], [54.0, 4.6, -24.6], [54.0, 4.7, -24.6], 40, 33], foc: 10, dof: .7, sr: 24, act: (u, t, S) => { const k = smooth(.0, .55, u); const n = S.stand('nazli87', 54.6, -24.8, -H - .1), o = S.walk('orhan', [48.0, -23.0], [54.6, -24.8], 3.0 + 2.55 * k); if (k > .98) POSE.stand(o, t); n.head.rotation.x = .12; n.neck.rotation.y = -.1; const h = smooth(.6, .85, u); POSE.hold(o, 1, -.75 * h - .05, -.35, .05); POSE.hold(n, -1, -.75 * h - .05, -.35, .05); }, caps: [['Nazlı, yirmi üç.', .5, 2.6], ['Ayın on beşinde Rıza’yla evlendirilecekti.', 3.0, 6.9]] },
    { d: 5.0, env: 'yaz', lvl: -.6, then: 1, cam: [[8, 5.4, 60], [7.4, 5.5, 61], [2.4, 5.6, 68.2], [2.4, 5.6, 68.2], 40, 36], foc: 9, dof: .6, sr: 22, act: (u, t, S) => { const k = S.stand('kemal', 2.0, 68.4, .5 + H * .9); const r = S.stand('riza87', 3.5, 68.6, -H + .3); POSE.hold(k, 1, -1.15, -.5, .15); r.torso.rotation.x = .04; k.neck.rotation.y = -.3; r.neck.rotation.y = .3; }, caps: [['Ağabeyi Kemal’le Rıza, çocukluktan arkadaştı.', .5, 4.7]] },
    card('5. gün', 'İtiraf'),
  ] },

  // ------------------------------------------------------------------ RIZA'NIN ANLATTIĞI
  itiraf: { baslik: 'Rıza’nın anlattığı', cast: ['orhan', 'riza87'], muzik: 'kopru', planlar: (() => {
    const L = [card('Rıza’nın anlattığı', '14 Haziran 1987, gece', 3.4), ...bridgeNight('riza87', false)];
    L[1].caps = [['“O gece çanı duydum. Rüzgâr değildi.”', .4, 3.9]]; L[2].caps = [['“Orhan köprünün ortasında duruyordu. Elinde valiz.”', .4, 4.5]]; L[4].caps = [['“Gitme dedim. Gidiyorum dedi.”', .4, 4.1]]; L[5].caps = [['“İttim.”', .7, 2.3]];
    L.push({ d: 4.4, env: 'gece87', lvl: -.6, then: 1, cam: [[-1.4, 4.3, -9], [-1.6, 4.2, -9.8], [.2, 4.3, 0], [.2, 4.3, 8], 44, 44], foc: 9, dof: .4, sr: 28, hand: 1.6, act: (u, t, S) => { if (t < 1.4) { const p = S.stand('riza87', .9, .1, H); POSE.push(p, .3 * (1 - t / 1.4)); p.root.rotation.y = H - t * 1.0; } else S.walk('riza87', [.6, .2], [.2, 22], (t - 1.4) * 4.2, 1); }, caps: [['“Atlamadım. Koştum.”', .8, 4.1]] });
    L.push({ d: 4.6, env: 'gece87', lvl: -.6, then: 1, fade: [0, 1.2], cam: [[23, 2.2, 6.5], [23.6, 3.0, 6], [0, 3.2, 0], [0, 3.4, 0], 40, 40], foc: 23, act: (u, t, S) => { S.W.rail.visible && (S.W.rail.position.y = -9); }, caps: [['“Orhan’ı ben öldürdüm.”', .7, 4.0]] });
    return L; })() },

  // ------------------------------------------------------------------ 5. GÜN SONU
  gun5_son: { baslik: 'Çalmayan çan', cast: ['riza', 'nazli'], muzik: 'su', planlar: [
    { d: 6.4, env: 'gece', lvl: 4.75, fade: [1.4, 0], cam: [[-6, 5.6, 53], [-3, 5.8, 55], [7, 10, 74], [6.5, 11, 74], 54, 50], caps: [['Su meydana ulaştı.', .9, 5.9]] },
    { d: 6.2, env: 'gece', lvl: 4.75, cam: [[4.4, 18.6, 63.5], [4.8, 18.9, 64.3], [6, 19.9, 74], [6, 20.0, 74], 32, 28], foc: 11, dof: .4, act: (u, t, S) => S.ring(t * .3, .02), caps: [['Dokuzu on geçti.', .6, 2.8], ['Çan çalmadı.', 3.2, 5.9]] },
    { d: 6.0, env: 'gece', lvl: 4.4, cam: [[50, 6.0, 11], [51, 6.0, 9.5], [61, 6.8, -31], [61, 6.8, -31], 40, 37], sr: 40, foc: 16, act: (u, t, S) => { const b = S.prop('boat'), x = 53 + t * .3, z = 1 - t * 1.1; b.position.set(x, 4.36 + Math.sin(t * 1.4) * .03, z); b.rotation.set(Math.sin(t * 1.2) * .02, PI - .2, Math.sin(t * 1.6) * .03); rower(S, 'riza', x, 4.36, z, PI - .2, t); S.lantern(0, new THREE.Vector3(x + .35, 5.3, z - 1.75), 0, 1.0); }, caps: [['Değirmenin penceresi karanlıktı.', .5, 3.0], ['Rıza kayığı suya indirdi.', 3.3, 5.7]] },
    card('6. gün', 'Nazlı'),
  ] },

  // ------------------------------------------------------------------ NAZLI'NIN ANLATTIĞI
  nazli: { baslik: 'Nazlı’nın anlattığı', cast: ['nazli87', 'kemal'], muzik: 'nazli', planlar: [
    card('Nazlı’nın anlattığı', '14 Haziran 1987, gece', 3.4),
    { d: 5.8, env: 'gece87', lvl: -.6, then: 1, cam: [[66.6, 6.5, -21.4], [65.8, 6.3, -22.2], [60.2, 5.6, -28.0], [60.2, 5.6, -28], 38, 34], foc: 8.5, dof: .5, sr: 22, act: (u, t, S) => { const n = S.stand('nazli87', 60.4, -27.6, .15); S.carry('suitcase2', n, 1); S.lamp(0, 62.8, 6.2, -28.2, .7, 1.2); n.neck.rotation.y = -.25; }, caps: [['“Çan çaldı. Valizimi aldım, kapıya çıktım.”', .5, 5.4]], snd: 'can_uzak' },
    { d: 5.0, env: 'gece87', lvl: -.6, then: 1, cam: [[61.9, 6.25, -29.2], [61.6, 6.2, -29.0], [40, 3.2, -10], [38, 3.4, -8], 42, 40], foc: 2.6, dof: .35, sr: 26, act: (u, t, S) => { const n = S.stand('nazli87', 59.9, -27.5, -.75); S.carry('suitcase2', n, 1); }, caps: [['“Şu yoldan gelecekti.”', .7, 4.4]] },
    { d: 8.0, env: 'gece87', env2: 'safak', lvl: -.6, then: 1, cam: [[55.2, 5.5, -22.0], [54.4, 5.6, -21.4], [60.6, 5.4, -28], [60.6, 5.6, -28], 40, 38], foc: 8, dof: .35, sr: 26, act: (u, t, S) => { const n = S.at('nazli87', 60.6, -27.6, -.6 - .15 * smooth(.3, .6, u)); if (u < .5) POSE.stand(n, t); else { POSE.sit(n); n.neck.rotation.x = .25 * smooth(.6, .9, u); } const c = S.prop('suitcase2'); c.position.set(61.3, groundY(61.3, -27.4) + .43, -27.4); c.rotation.y = .3; S.lamp(0, 62.8, 6.2, -28.2, .7 * (1 - smooth(.3, .7, u)), 1.2); }, caps: [['“Bekledim.”', .8, 3.4], ['“Sabaha kadar bekledim.”', 4.2, 7.6]] },
    { d: 5.6, env: 'safak', lvl: -.6, then: 1, cam: [[55.0, 5.75, -22.6], [55.3, 5.7, -22.9], [58.5, 5.2, -26.7], [58.5, 5.2, -26.7], 52, 49], foc: 6, dof: .5, sr: 22, act: (u, t, S) => { const k = S.stand('kemal', 57.2, -26.4, 1.75); k.neck.rotation.x = .38; k.torso.rotation.x = .10; const n = S.stand('nazli87', 60.1, -27.0, -H - .1); POSE.hold(n, 1, -.7 * smooth(.3, .6, u), -.4, .1); const q = S.prop('tractor'); q.position.set(68.5, groundY(68.5, -24), -24); q.rotation.y = -1.9; }, caps: [['“Kemal geldi. Üstü başı ıslaktı.”', .5, 2.9], ['“‘Gelmedi Nazlı’ dedi. Bıraktı sandım.”', 3.2, 5.4]] },
    { d: 6.0, env: 'safak', lvl: -.6, then: 1, fade: [0, 1.4], cam: [[2, 6.4, -28], [2, 7.4, -27], [-10, 5.2, -52], [-16, 6.5, -64], 40, 38], foc: 25, sr: 50, act: (u, t, S) => { const q = S.prop('tractor'), d = 8 + t * 2.4, x = -4 - d * .573, z = -40 - d * .82; q.position.set(x, groundY(x, z), z); q.rotation.y = PI + .61; for (const [k, a, s] of [['kemal', -.35, 0], ['nazli87', -1.15, .15]]) { const p = S.at(k, x - Math.sin(PI + .61) * -a + s, z - Math.cos(PI + .61) * -a, PI + .61, groundY(x, z) + 1.0); POSE.sit(p); } }, caps: [['“Bir daha köprüden geçmedim.”', .7, 5.0]] },
  ] },

  // ------------------------------------------------------------------ 6. GÜN SONU
  gun6_son: { baslik: 'Fırtına', cast: ['riza'], muzik: 'firtina', planlar: [
    { d: 6.6, env: 'firtina', lvl: [5.2, 5.6], fade: [.8, 0], cam: [[50, 7.8, 10], [51, 7.9, 8], [61, 8.6, -33], [61, 8.8, -33], 44, 42], hand: 1.4, flash: [1.2, 1.45, 4.6], act: (u, t, S) => { S.lamp(0, 60, 9.9, -28.2, .55, 1.8); }, caps: [['Gece fırtına koptu.', .7, 3.1], ['Su saatte bir karış yükseldi.', 3.4, 6.3]] },
    { d: 5.4, env: 'firtina', lvl: 5.4, cam: [[-5, 7.0, 58], [-3, 6.9, 60], [6, 13, 74], [6, 13.5, 74], 56, 54], hand: 1.6, flash: [.9, 1.1, 3.8], act: (u, t, S) => S.ring(t * .55, .12), caps: [['Kulenin kapısı artık suyun altındaydı.', .5, 5.0]] },
    { d: 6.2, env: 'firtina', lvl: 5.6, cam: [[95.4, 23.6, 149.6], [94.8, 23.5, 149.0], [87, 22.2, 142], [87, 22.2, 142], 44, 40], foc: 9, dof: .3, hand: 1.6, sr: 22, flash: [2.2, 2.4], act: (u, t, S) => { const p = S.stand('riza', 88.2, 144.6, PI + .7); S.lantern(0, p, 1, 1.1); p.torso.rotation.x = .14; const b = S.prop('boat'); b.position.set(84.6, groundY(84.6, 141.6) + .1, 141.6); b.rotation.set(0, .9, .10); }, caps: [['Rıza sabaha kadar kayığın yanında bekledi.', .5, 5.8]] },
    card('7. gün', 'Son Çan'),
  ] },

  // ------------------------------------------------------------------ KEMAL'İN MEKTUBU
  mektup: { baslik: 'Kemal’in yazdığı', cast: ['orhan', 'kemal', 'riza87'], muzik: 'mektup', planlar: (() => {
    const B = bridgeNight('kemal', true), L = [card('Kemal’in yazdığı', '14 Haziran 1987, gece', 3.4)];
    L.push({ d: 5.0, env: 'gece87', lvl: -.6, then: 1, cam: [[9, 5.7, 47.5], [8.4, 5.8, 49], [11, 13.0, 73], [10.6, 13.6, 73], 56, 54], foc: 26, act: (u, t, S) => { S.ring(t + .3); S.lamp(0, 14.9, 9.3, 69.0, .8, 2.2); }, snd: 'can', caps: [['“O gece çanı ben çaldım. Sözümü tuttum.”', .5, 4.7]] });
    B[1].caps = [['“Babam öğrendi. ‘İkisini de vururum’ dedi.”', .4, 4.5]]; B[2].caps = []; B[3].caps = [['“Bir hafta bekle, dedim. ‘Bu gece’ dedi.”', .4, 4.1]]; B[4].caps = [['“İttim.”', .7, 2.3]];
    L.push(...B.slice(1));
    // Rıza atlar
    L.push({ d: 3.6, env: 'gece87', lvl: -.6, then: 1, cam: [[9.8, 2.2, 4.8], [9.4, 1.2, 4.4], [1.5, 4.2, .6], [3.6, .8, .6], 44, 44], foc: 8, dof: .3, sr: 22, hand: 1.6, snd: 'sicrama', act: (u, t, S) => { const p = S.stand('kemal', .7, -1.2, H + .3); POSE.hold(p, 1, -.9, -1.5, .1); POSE.hold(p, -1, -.9, -1.5, .1); S.W.rail.position.y = -9; if (t < .9) S.walk('riza87', [-.2, 5.2], [1.6, .5], t * 5.0, 1); else { const f = (t - .9) * .8, y = 3.45 + f * 1.6 - f * f * 5.2; if (y > -1.4) { const r = S.at('riza87', 1.6 + f * 2.6, .5, H, y); POSE.walk(r, .5, 1); setArms(r, -2.6, -.2); r.root.rotation.x = .5 + f * 1.3; } S.splash(4.6, .5, (f - 1.13) * 1.1, 1.3); } }, caps: [['“Suya atlayan Rıza’ydı.”', .5, 3.4]] });
    // Şafak: kıyı
    L.push({ d: 6.2, env: 'safak', lvl: -.6, then: 1, fade: [.8, 0], cam: [[27.4, .9, 7.6], [26.4, .8, 8.0], [22.2, .25, 12], [22.2, .25, 12], 40, 36], foc: 6.2, dof: .6, sr: 18, act: (u, t, S) => { const r = S.at('riza87', 22.7, 12.6, 2.3); POSE.sit(r); r.torso.rotation.x = -.15; r.neck.rotation.x = .25; r.l.a.rotation.x = -1.45; r.l.b.rotation.x = .15; const k = S.at('kemal', 21.6, 11.6, .75); POSE.kneel(k, 1); POSE.hold(k, 1, -1.2, -.3, .0); k.neck.rotation.x = .3; }, caps: [['“Bileğinden tutmuş. Akıntı elinden almış.”', .5, 3.1], ['“‘Nazlı’yı al, git’ dedi. ‘Ben kaza derim.’”', 3.4, 6.0]] });
    // Mektup
    L.push({ d: 7.0, env: 'safak', lvl: -.6, fade: [.8, 1.4], cam: [[.03, 5.12, -.44], [.02, 5.0, -.38], [0, 4.45, 0], [0, 4.42, 0], 62, 58], foc: .75, dof: .3, sr: 12, act: (u, t, S) => { const l = S.prop('letter'); l.position.set(0, 4.45, 0); l.rotation.set(-1.05, PI, .05, 'YXZ'); }, caps: [['“Gelmişti Nazlı. Seni almaya gelmişti.”', 1.0, 6.2]] });
    return L; })() },

  // ------------------------------------------------------------------ SON: SON ÇAN
  son_can: { baslik: 'Son Çan', cast: ['elif', 'nazli', 'riza', 'orhan', 'nazli87'], muzik: 'son_can', planlar: [
    { d: 7.4, env: 'gece', lvl: 7.9, fade: [1.4, 0], cam: [[23.0, 9.5, 50], [21.6, 9.7, 51.5], [12.6, 11.2, 70], [11.4, 12.6, 71], 50, 48], foc: 13, sr: 32, act: (u, t, S) => { boatCrew(S, 15.0, 67.3, H + .15, t, true); S.ring(t, smooth(0, .3, u)); }, snd: 'can', caps: [['Dokuzu on geçe, Ilgındere’de son kez çan çaldı.', 1.4, 7.0]] },
    { d: 5.6, env: 'gece', lvl: 7.9, cam: [[4.6, 17.6, 63.0], [5.2, 18.2, 64.0], [6, 19.8, 74], [6, 20.0, 74], 34, 28], foc: 9, dof: .5, act: (u, t, S) => { S.ring(t + 1); S.glow(2, 13, 9.4, 67, 2.4, .5); }, snd: 'can', caps: [['Bu sefer gelsin diye değil. Gitsin diye.', .5, 5.3]] },
    { d: 6.6, env: 'gece', lvl: 7.9, cam: [[1.0, 9.3, 31], [.6, 9.1, 29.5], [6.2, 10.6, 60], [5.6, 10.0, 52], 50, 46], foc: 20, sr: 44, fade: [0, 1.6], act: (u, t, S) => { boatCrew(S, 8.4 - t * .3, 59 - t * 1.75, PI + .17, t, false); S.ring(t, .35 * (1 - u)); }, caps: [['', 0, 0]] },
    { d: 6.4, env: 'yaz', lvl: -.6, then: 1, fade: [1.6, 0], white: 1, cam: [[-1.2, 4.9, -11.5], [-1.0, 4.7, -13.5], [0, 4.5, 2], [0, 4.4, -2], 40, 40], foc: 9, dof: .5, sr: 26, act: (u, t, S) => { const o = S.walk('orhan', [0, 16], [0, -16], 11 + t * 1.2); S.carry('suitcase', o, 1); }, caps: [['Çan sustuğunda köprü yerindeydi.', 1.4, 6.0]] },
    { d: 8.4, env: 'yaz', lvl: -.6, then: 1, fade: [0, 2.0], white: 1, cam: [[48.2, 5.4, -20.6], [50.2, 5.7, -22.2], [59.0, 5.8, -27.6], [59.4, 5.9, -27.8], 40, 32], foc: 10, dof: .6, sr: 24, act: (u, t, S) => { const k = smooth(0, .62, u); const o = S.walk('orhan', [52.5, -25.6], [60.4, -27.6], .5 + 6.6 * k); if (k > .985) POSE.stand(o, t); const n = S.stand('nazli87', 60.5, -27.6, -H - .2); const c = S.carry('suitcase', o, -1); const h = smooth(.62, .8, u); POSE.hold(n, 1, -1.0 * h, -.5 * h - .18, .0); POSE.hold(n, -1, -1.0 * h, -.5 * h - .18, .0); POSE.hold(o, 1, -.9 * h, -.5 * h - .18, -.1); }, caps: [['Orhan karşıya geçti. Nazlı kapıdaydı.', .8, 6.0]] },
    { d: 7.2, env: 'golsabah', lvl: 20.7, fade: [1.6, 0], cam: [[-32, 24, 44], [-24, 23.4, 48], [6, 21.5, 74], [6, 21.6, 74], 42, 38], caps: [['Sabah göl durgundu.', 1.2, 3.6], ['Saat kulesinin yalnızca çatısı görünüyordu.', 3.9, 6.9]] },
    { d: 7.4, env: 'sualti', env3: { fogDen: .045 }, lvl: 60, still: 1, under: 1, fade: [.8, 1.8], cam: [[-6, 14, 59], [-3, 18, 61.5], [6, 13, 74], [6, 18.5, 74], 52, 48], snd: 'sualti', act: (u, t, S) => S.ring(t * .22, .10), caps: [] },
    card('Son Çan', '', 4.6),
  ] },

  // ------------------------------------------------------------------ SON: KURU TOPRAK
  son_kuru: { baslik: 'Kuru Toprak', cast: [], muzik: 'son_kuru', planlar: [
    { d: 6.8, env: 'aksam', lvl: 12.5, fade: [1.4, 0], cam: [[412, 41, -62], [408, 39, -46], [424, 30, 30], [418, 26, 60], 46, 44], hand: 0, act: (u, t, S) => { const k = S.prop('truck'); k.position.set(430, 32, 4 + t * 4.2); k.rotation.y = 0; }, caps: [['Baraj yolu akşam altıda kapandı.', 1.2, 6.4]] },
    { d: 6.6, env: 'alaca', lvl: 12.4, cam: [[-22, 15.4, 46], [-17, 15.0, 48], [6, 16.5, 74], [6, 17, 74], 44, 40], act: (u, t, S) => S.ring(t * .3, .02), caps: [['Dokuzu on geçe kulede kimse yoktu.', .6, 6.1]] },
    { d: 6.6, env: 'golsabah', lvl: 20.7, cam: [[-34, 22.4, 44], [-30, 22.3, 47], [6, 21.6, 74], [6, 21.6, 74], 40, 38], fade: [1.0, 1.4], caps: [['Son çan hiç çalınmadı.', 1.0, 5.4]] },
    card('Kuru Toprak', '', 4.6),
  ] },
  // Çan çaldı ama gerçek söylenmedi
  son_eksik: { baslik: 'Söylenmeyen', cast: ['elif', 'nazli', 'riza'], muzik: 'son_kuru', planlar: [
    { d: 7.0, env: 'gece', lvl: 7.9, fade: [1.4, 0], cam: [[23.0, 9.5, 50], [21.6, 9.7, 51.5], [12.6, 11.2, 70], [11.4, 12.6, 71], 50, 48], foc: 13, sr: 32, act: (u, t, S) => { boatCrew(S, 15.0, 67.3, H + .15, t, true); S.ring(t, smooth(0, .3, u)); }, snd: 'can', caps: [['Son çan çaldı.', 1.4, 6.4]] },
    { d: 6.6, env: 'gece', lvl: 7.9, cam: [[1.0, 9.3, 31], [.6, 9.1, 29.5], [6.2, 10.6, 60], [5.6, 10.0, 52], 50, 46], foc: 20, sr: 44, act: (u, t, S) => { boatCrew(S, 8.4 - t * .3, 59 - t * 1.75, PI + .17, t, false); S.ring(t, .35 * (1 - u)); }, caps: [['Kayıkta üç kişi vardı, bir de kimsenin söylemediği bir cümle.', .6, 6.1]] },
    { d: 6.4, env: 'golsabah', lvl: 20.7, cam: [[-34, 22.4, 44], [-30, 22.3, 47], [6, 21.6, 74], [6, 21.6, 74], 40, 38], fade: [1.0, 1.4], caps: [['Sabah onu da su aldı.', 1.0, 5.2]] },
    card('Kuru Toprak', '', 4.6),
  ] },

  // ------------------------------------------------------------------ SON: SİNYAL YOK
  son_sinyal: { baslik: 'Sinyal Yok', cast: ['elif', 'nazli'], muzik: 'son_sinyal', planlar: [
    { d: 5.4, env: 'bulut', env3: { flow: 2.2, rough: 1.8, mist: .9 }, lvl: 4.7, fade: [.6, 0], cam: [[-103, 6.3, -13], [-101.5, 6.1, -12.4], [-92, 5.1, -6.8], [-91.8, 5.1, -8.4], 42, 38], foc: 13, dof: .4, hand: 2.2, sr: 26, act: (u, t, S) => { const e = S.walk('elif', [-92.4, 8], [-92.4, -28], 14.5 + t * .55), n = S.walk('nazli', [-91.5, 8], [-91.5, -28], 14.5 + t * .55); POSE.hold(e, 1, -.6, -.9, .5); POSE.hold(n, -1, -.5, -.9, .4); n.root.rotation.z = .10 * Math.sin(t * 2.2); e.root.rotation.z = -.06 * Math.sin(t * 2.2); }, caps: [['Geçit artık geçit değildi.', .5, 4.9]] },
    { d: 6.4, env: 'sualti', lvl: 30, still: 1, under: 1, snd: 'sualti', cam: [[2.2, 8.4, -.6], [2.5, 7.6, -.4], [3, 8.4, 1.0], [3, 7.6, 1.0], 44, 40], foc: 1.7, dof: .4, act: (u, t, S) => { const f = S.prop('phone2'); f.position.set(3 + Math.sin(t * .9) * .1, 8.75 - t * .19, 1); f.rotation.set(-.35 + Math.sin(t * .8) * .35, PI + .4 + Math.sin(t * .55) * .4, -.35 + Math.sin(t * .7) * .3); const k = (1 - smooth(.55, .62, u)) * (u > .4 && Math.sin(t * 31) > .3 ? .25 : 1); f.userData.screen.material.color.setScalar(1.5 * k + .01); S.lamp(0, f.position.x - .1, f.position.y, f.position.z - .3, .10 * k, 0, [.5, .9, 1]); S.glow(0, f.position.x, f.position.y, f.position.z + .02, 1.5, .10 * k, [.4, .85, 1]); }, caps: [['Telefon ikinci kez suya düştü.', .6, 5.6]] },
    { d: 7.0, env: 'sualti', lvl: 30, still: 1, under: 1, cam: [[2.85, 8.3, -.35], [2.9, 8.2, -.25], [3.02, 8.25, 1.0], [3.02, 8.2, 1.0], 34, 32], foc: 1.1, dof: .3, fade: [.4, 1.2], act: (u, t, S) => { const l = S.prop('letter'); l.position.set(3 + Math.sin(t * .6) * .06, 8.3 - t * .02, 1); l.rotation.set(.15 + Math.sin(t * .7) * .2, PI + .1 + Math.sin(t * .5) * .3, Math.sin(t * .45) * .2); l.userData.ink(1 - smooth(.30, 1, u)); }, caps: [['Zarfın içinde ne yazdığını artık kimse bilmeyecek.', 1.0, 6.4]] },
    { d: 6.2, env: 'golsabah', lvl: 20.7, cam: [[-34, 22.4, 44], [-30, 22.3, 47], [6, 21.6, 74], [6, 21.6, 74], 40, 38], fade: [1.0, 1.4], caps: [['Köy o gece göle karıştı.', 1.0, 5.2]] },
    card('Sinyal Yok', '', 4.6),
  ] },
};

function kids(S, x, z, t, r = 3.4) { for (let i = 0; i < 3; i++) { const a = t * 2.9 / r + i * 1.1, p = S.at('cocuk' + (i + 1), x + Math.cos(a) * r, z + Math.sin(a) * r * .8, -a); POSE.walk(p, t * 2.9 + i, 1); } }
function setHandsBack(p) { p.L.a.rotation.set(.45, 0, .22); p.R.a.rotation.set(.45, 0, -.22); p.L.b.rotation.set(-.2, 0, -.75); p.R.b.rotation.set(-.2, 0, .75); p.neck.rotation.x = .12; }
function setArms(p, a, b) { p.L.a.rotation.set(a, 0, .15); p.R.a.rotation.set(a, 0, -.15); p.L.b.rotation.x = b; p.R.b.rotation.x = b; }
// Kayıkta üç kişi: Rıza kürekte, Nazlı ortada, Elif önde
function rower(S, k, x, y, z, ry, t) { const o = Math.sin(t * 2), [a, c] = S.prop('boat').userData.oars; a.rotation.set(0, -.5 * o, .16 + .14 * Math.cos(t * 2)); c.rotation.set(0, .5 * o, -.16 - .14 * Math.cos(t * 2)); const p = S.at(k, x + Math.sin(ry) * .85, z + Math.cos(ry) * .85, ry + PI, y); POSE.sit(p); p.torso.rotation.x = .1 + .22 * o; setArms(p, -1.05 + .2 * o, -.55 - .3 * o); }
export function boatCrew(S, x, z, ry, t, rope) {
  const W = S.W, y = W.state.level - .06 + Math.sin(t * 1.3) * .035, b = S.prop('boat'); b.position.set(x, y, z); b.rotation.set(Math.sin(t * 1.1) * .018, ry, Math.sin(t * 1.5) * .03);
  const seat = (k, d, f, h = .0) => { const p = S.at(k, x + Math.sin(ry) * d, z + Math.cos(ry) * d, ry + f, y + h); POSE.sit(p); return p; };
  const o = rope ? 0 : Math.sin(t * 2.0), [a, c] = b.userData.oars; a.rotation.set(0, -.5 * o, .16 + .14 * Math.cos(t * 2)); c.rotation.set(0, .5 * o, -.16 - .14 * Math.cos(t * 2)); if (rope) { a.rotation.set(0, 1.2, .1); c.rotation.set(0, -1.2, -.1); }
  const r = seat('riza', .85, PI); r.torso.rotation.x = .1 + .22 * o; setArms(r, -1.05 + .2 * o, -.55 - .3 * o); const e = seat('elif', -1.25, 0); e.neck.rotation.x = -.15;
  if (rope) { const n = S.at('nazli', x, z, ry - H, y + .06); POSE.rope(n, t * 2.6); } else { const n = seat('nazli', -.2, 0); n.neck.rotation.y = .7; }
  S.lantern(0, new THREE.Vector3(x + Math.sin(ry) * -1.95, y + 1.0, z + Math.cos(ry) * -1.95), 0, 1.15);
}

export const filmLength = f => f.planlar.reduce((a, p) => a + p.d, 0);

// ---------- yönetmen: t anındaki kareyi kurar
export function createDirector(W, S, film) {
  const shots = []; let t0 = 0; for (const p of film.planlar) { shots.push({ ...p, t0 }); t0 += p.d; } const total = t0; let lastEnv = null, last = null;
  const env = n => typeof n === 'string' ? ENV[n] : n; const drift = (t, s) => (vnoise(t * .55 + s * 17.3, s * 9.1, 5) - .5) * 2;
  function frame(t, o = {}) {
    const sh = shots.find(s => t < s.t0 + s.d) || shots[shots.length - 1], lt = Math.min(t - sh.t0, sh.d), u = clamp(lt / sh.d); const cut = sh !== last; last = sh;
    const [fi, fo] = sh.fade || [0, 0]; let f = 1; if (fi) f = Math.min(f, smooth(0, fi, lt)); if (fo) f = Math.min(f, smooth(0, fo, sh.d - lt)); const cap = (sh.caps || []).find(c => c[0] && lt >= c[1] && lt < c[2]);
    if (sh.black) return { black: true, cap, shot: sh, total };
    S.begin(); S.t = t; let e = env(sh.env); if (sh.env3) e = { ...e, ...sh.env3 }; if (sh.env2) e = mixEnv(e, env(sh.env2), smooth(.05, .95, u)); if (e !== lastEnv) { W.applyEnv(e); lastEnv = e; } W.setEra(!!sh.then); W.state.level = Array.isArray(sh.lvl) ? lerp(sh.lvl[0], sh.lvl[1], smooth(0, 1, u)) : sh.lvl;
    const [a, b, la, lb, f0, f1] = sh.cam, k = sh.ease ? u * u * (3 - 2 * u) : u * .75 + .25 * (u * u * (3 - 2 * u)); const hd = (sh.hand ?? .5) * .016; W.cam.position.set(...v3(a, b, k)); W.cam.position.x += drift(t, 1) * hd; W.cam.position.y += drift(t, 2) * hd; const L = sh.track ? sh.track(lt) : v3(la, lb, k), D = Math.hypot(L[0] - W.cam.position.x, L[1] - W.cam.position.y, L[2] - W.cam.position.z); W.cam.up.set(drift(t, 5) * hd * .4, 1, 0); W.cam.lookAt(L[0] + drift(t, 3) * hd * D * .3, L[1] + drift(t, 4) * hd * D * .3, L[2]); const asp = W.cam.aspect, fv = lerp(f0, f1, k); W.cam.fov = asp > 1 ? fv * .62 : fv; W.cam.updateProjectionMatrix();
    W.state.focus.set(...L); W.state.shadowR = sh.sr || clamp(D * 1.6, 40, 120); W.gU.uFocus.value = sh.foc || 20; W.gU.uDof.value = W.quality ? (sh.dof || 0) : 0; W.gU.uUnder.value = sh.under ? 1 : 0;
    let fl = 0; for (const q of sh.flash || []) { const d = lt - q; if (d > 0) fl = Math.max(fl, Math.exp(-d * 9)); } W.U.uFlash.value = fl; sh.act?.(u, lt, S); W.gU.uFade.value = sh.white ? 1 : f; W.gU.uExp.value = e.exp * (sh.white && f < 1 ? 1 + (1 - f) * 9 : 1);
    if (!o.noRender) W.render(t, { still: o.still || cut }); return { cap, fade: f, shot: sh, total };
  }
  return { frame, total, shots };
}
