// Ilgındere: 3B vadi. +x akıntı yönü (baraj), -z kuzey yaka (değirmen, ana yol), +z güney yaka (köy).
import { THREE, U, patch, makeTextures, Batch, box, mat4, fbm, vnoise, rng, clamp, lerp, smooth, FOG_GLSL } from './core.js';
import { ENV } from './env.js';

// ---------------------------------------------------------------- arazi
export const riverZ = x => 7 * Math.sin(x * 0.013) + 3.2 * Math.sin(x * 0.031 + 1.1) - 3.2 * Math.sin(1.1) * Math.exp(-x * x / 900);
export const baseY = x => -0.022 * x + (x < -30 ? -(x + 30) * 0.05 : 0) - (x > 120 ? (x - 120) * 0.02 : 0);
export const riverY = x => baseY(x) - 0.9;
const PADS = [ // x, z, yarıçap, yükseklik, yumuşaklık
  [6, 66, 22, 4.2, 14], [62, -31, 13, 4.4, 9], [-42, 58, 14, 3.8, 9], [36, 86, 10, 5.6, 8], [86, 148, 20, 21, 16], [-78, 112, 18, 11.5, 12],
  [0, -19, 5, 2.3, 7], [0, 19, 5, 2.3, 7],
];
export function groundY(x, z) {
  const d = z - riverZ(x), ad = Math.abs(d), b = baseY(x);
  const wide = 1 + 1.4 * Math.exp(-((x + 92) ** 2) / 500);                    // geçitte dere yayılır
  let h = b + lerp(-2.6 + 0.85 * (wide - 1), 0, smooth(3.5 * wide, 9.5 * wide, ad));
  h += 0.022 * Math.min(ad, 34) * smooth(8, 20, ad);
  if (d > 0) h += 3.6 * smooth(26, 58, ad) + 0.075 * Math.max(0, ad - 70) + 22 * smooth(118, 330, ad) + 70 * smooth(220, 620, ad);
  else h += 3.0 * smooth(20, 44, ad) + 0.06 * Math.max(0, ad - 50) + 34 * smooth(90, 300, ad) + 84 * smooth(200, 600, ad);
  const far = smooth(60, 260, ad);
  h += (fbm(x * 0.012 + 7, z * 0.012, 5, 101) - .5) * (1.2 + far * 74) + (fbm(x * 0.09, z * 0.09, 3, 103) - .5) * (.5 * smooth(6, 14, ad) + far * 2.4);
  const r = 1 - Math.abs(fbm(x * 0.006 + 3, z * 0.006 + 9, 5, 107) * 2 - 1); h += r * r * 62 * smooth(150, 520, ad);
  for (const [px, pz, pr, py, ps] of PADS) { const q = Math.hypot(x - px, z - pz); if (q < pr + ps) h = lerp(py, h, smooth(pr, pr + ps, q)); }
  return h;
}
export const deckY = z => 2.45 + 1.0 * (1 - (z / 16) ** 2);
export const P = { // yer adları
  tower: [6, 74], ptt: [16.5, 73], school: [-42, 60], home: [36, 88], mill: [62, -33], site: [86, 148], grave: [-78, 112], ford: -92,
};

const GRID = 210, SPAN = 900;
const warp = t => Math.sign(t) * (0.20 * Math.abs(t) + 0.80 * Math.abs(t) ** 3) * SPAN;

export async function createWorld(canvas, opt = {}) {
  const Q = opt.quality ?? 2; // 0 düşük, 1 orta, 2 yüksek
  const breathe = () => new Promise(r => setTimeout(r, 0));
  const step = async p => { opt.onProgress?.(p); await breathe(); };
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!opt.still });
  gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.toneMapping = THREE.NoToneMapping; gl.autoClear = true;
  gl.shadowMap.enabled = true; gl.shadowMap.type = Q > 0 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0, 1, 2);
  const cam = new THREE.PerspectiveCamera(50, 1, 0.12, 2600);
  await step(.05);
  const T = makeTextures(Q > 0 ? 256 : 128);
  await step(.25);

  // ---------- malzemeler
  const L = (o, p) => patch(new THREE.MeshLambertMaterial({ vertexColors: true, ...o }), p);
  const ns = v => new THREE.Vector2(v, v);
  const M = {
    stone: L({ ...T.stone, normalScale: ns(1.1) }, { grime: .7 }), plaster: L({ ...T.plaster, normalScale: ns(.8) }, { grime: .8 }),
    tile: L({ ...T.tile, normalScale: ns(1) }, { grime: .5 }), wood: L({ ...T.wood, normalScale: ns(.8) }, { grime: .5 }),
    concrete: L({ ...T.concrete, normalScale: ns(.6) }, { grime: .5 }), plain: L({}, { grime: .25 }), cloth: L({ side: THREE.DoubleSide }, { grime: .15, wet: false }),
    glass: L({ color: 0x11151a, emissive: 0xffffff }, { wet: false, color: '', fpars: 'uniform float uWin;' }),
    cross: L({ map: T.cross, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }, {}), clock: L({ map: T.clock }, { wet: false }), ptt: L({ map: T.ptt }, {}),
    metal: L({ color: 0x8d8a84 }, { grime: .6 }),
  };
  const uWin = { value: 0 }, uClock = { value: 0 };
  M.glass = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { wet: false, uniforms: { uWin }, fpars: 'uniform float uWin;', color: 'vec3 lit = vec3(1.0,.52,.17) * uWin * step(0.35, vColor.r) * 1.5; diffuseColor.rgb = vec3(.035,.045,.055);' });
  { const f = M.glass.onBeforeCompile; M.glass.onBeforeCompile = s => { f(s); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += lit;\n#include <opaque_fragment>'); }; }

  // ---------- zemin
  {
    const n = GRID, pos = new Float32Array((n + 1) ** 2 * 3), uv = new Float32Array((n + 1) ** 2 * 2), col = new Float32Array((n + 1) ** 2 * 3), idx = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i, x = warp(i / n * 2 - 1), z = warp(j / n * 2 - 1) + 30, y = groundY(x, z);
      pos.set([x, y, z], k * 3); uv.set([x * .23, z * .23], k * 2);
      if (i < n && j < n) { const a = k, b = k + 1, c = k + n + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const N = g.attributes.normal;
    const grass = [.165, .175, .075], dry = [.30, .262, .150], dirt = [.235, .185, .13], rock = [.36, .33, .29], mud = [.17, .135, .095], path = [.40, .325, .235];
    const mx = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    const road = (x, z) => { // toprak yollar
      let d = 99; const seg = (ax, az, bx, bz) => { const vx = bx - ax, vz = bz - az, t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)); d = Math.min(d, Math.hypot(x - ax - vx * t, z - az - vz * t)); };
      const w = (vnoise(x * .06, z * .06, 9) - .5) * 5; x += w; z += w * .7;
      seg(0, 17, 4, 46); seg(4, 46, 8, 62); seg(8, 62, -40, 50); seg(8, 62, 34, 82); seg(34, 82, 60, 120); seg(60, 120, 86, 140); seg(-10, 66, -60, 104); seg(0, -17, -4, -40); seg(-4, -40, -60, -120); seg(-4, -40, 40, -40); seg(40, -40, 60, -36); seg(-40, 50, -80, 24);
      return d;
    };
    for (let k = 0; k < N.count; k++) {
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], sl = N.getY(k), ad = Math.abs(z - riverZ(x));
      const v = fbm(x * .03, z * .03, 4, 121), v2 = fbm(x * .2, z * .2, 3, 123);
      let c = mx(grass, dry, clamp(v * 1.7 - .35 + smooth(70, 220, ad) * .4)); c = mx(c, dirt, smooth(.55, .75, v2) * .6);
      c = mx(c, rock, smooth(.90, .72, sl)); c = mx(c, mud, smooth(13, 7, ad)); const rd = road(x, z); c = mx(c, path, smooth(3.4, 1.4, rd) * .9);
      const pl = smooth(24, 14, Math.hypot(x - 6, z - 66)); c = mx(c, [.36, .31, .24], pl * .8);
      if (ad > 34 && ad < 74 && x < -70 || (ad > 14 && ad < 40 && x > 20 && z > 0)) { const cx = Math.floor((x + z * .2) / 26), cz = Math.floor((z - x * .1) / 20), t = vnoise(cx * 3.7, cz * 5.1, 9); c = mx(c, t > .6 ? [.42, .34, .17] : t > .3 ? [.22, .23, .09] : [.27, .20, .13], .75); }
      const s = 1.0; col.set([c[0] * s, c[1] * s, c[2] * s], k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = L({ map: T.ground.map, normalMap: T.ground.normalMap, normalScale: ns(.55) }, { color: `{ float n1 = vn(vW.xz*0.55); float n2 = vn(vW.xz*3.1); float n3 = vn(vW.xz*0.07+4.0); vec3 tx0 = texture2D(map, vMapUv).rgb, av0 = texture2D(map, vMapUv, 9.0).rgb; float gd0 = distance(vW, cameraPosition); diffuseColor.rgb *= pow(av0/max(tx0, .05), vec3(mix(.6, 1.0, smoothstep(60.0, 200.0, gd0)))); vec3 gd = texture2D(map, vMapUv*4.7).rgb * .55 + texture2D(map, vMapUv*11.3).rgb * .45; float gk = smoothstep(45.0, 6.0, distance(vW, cameraPosition)); diffuseColor.rgb *= mix(vec3(1.0), 0.30 + gd*1.65, gk); diffuseColor.rgb *= 1.42*(0.76+0.30*n1+0.18*n2); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.72,.86,.60), smoothstep(.35,.75,n3)*.6); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(1.25,1.02,.72), uDry); }` });
    const t = new THREE.Mesh(g, m); t.receiveShadow = true; scene.add(t);
  }
  await step(.42);

  // ---------- yapılar
  const B = new Batch(), Bnow = new Batch(), Bthen = new Batch(), gNow = new THREE.Group(), gThen = new THREE.Group(); scene.add(gNow, gThen);
  const R = rng(77), J = (c, j = .12) => { const k = 1 - j + R() * j * 2; return [c[0] * k, c[1] * k, c[2] * k]; };
  const gable = (w, d, h, ov = .5) => { // uv: kiremit
    const W = w / 2 + ov, D = d / 2 + ov, sl = Math.hypot(W, h * W / (w / 2)), y0 = -h * ov / (w / 2), v = [], u = [], t = .5;
    const q = (a, b, c, e, uw, uh) => { v.push(...a, ...b, ...c, ...a, ...c, ...e); u.push(0, 0, uw, 0, uw, uh, 0, 0, uw, uh, 0, uh); };
    q([W, y0, D], [W, y0, -D], [0, h, -D], [0, h, D], 2 * D * t, sl * t); q([-W, y0, -D], [-W, y0, D], [0, h, D], [0, h, -D], 2 * D * t, sl * t);
    q([W, y0 - .14, -D], [W, y0 - .14, D], [0, h - .14, D], [0, h - .14, -D], 1, 1); q([-W, y0 - .14, D], [-W, y0 - .14, -D], [0, h - .14, -D], [0, h - .14, D], 1, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); return g;
  };
  const tri = (w, h, dz) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, dz, w / 2, 0, dz, 0, h, dz, w / 2, 0, -dz, -w / 2, 0, -dz, 0, h, -dz], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, w * .25, 0, w * .125, h * .25, 0, 0, w * .25, 0, w * .125, h * .25], 2)); g.computeVertexNormals(); return g; };
  const at = (m, ...a) => m.clone().multiply(mat4(...a));
  function windowAt(m, x, y, z, w, h, ry = 0, lit = R()) {
    const k = at(m, x, y, z, ry); const fr = [.42, .33, .25];
    B.add(M.glass, box(w, h, .06), at(k, 0, 0, .0), [lit, lit, lit]);
    for (const [a, b, c, d] of [[0, h / 2 + .05, w + .24, .12], [0, -h / 2 - .06, w + .36, .13], [-w / 2 - .06, 0, .12, h], [w / 2 + .06, 0, .12, h], [0, 0, .06, h], [0, h * .12, w, .05]]) B.add(M.wood, box(c, d, .15), at(k, a, b, .04), J(fr));
  }
  function house({ x, z, ry = 0, w = 7, d = 6, h = 3, roof = 'gable', tint = [1, .95, .86], door = [.24, .40, .47], base = 1, cross = true, floors = 1, chim = false }) {
    const y = Math.min(groundY(x, z), groundY(x + w * .4, z), groundY(x - w * .4, z)) - .1, m = mat4(x, y, z, ry), H = h * floors;
    B.add(M.stone, box(w + .16, base + 1.2, d + .16, .42), at(m, 0, base / 2 - .6, 0), J([.95, .9, .82])); B.add(M.plaster, box(w, H - base, d), at(m, 0, base + (H - base) / 2, 0), J(tint, .06));
    if (roof === 'gable') { B.add(M.tile, gable(w, d, w * .27), at(m, 0, H, 0), J([1, .95, .9])); B.add(M.plaster, tri(w, w * .27, d / 2 - .02), at(m, 0, H, 0), J(tint, .06)); }
    else { B.add(M.plaster, box(w + .7, .34, d + .7), at(m, 0, H + .12, 0), [.62, .52, .40]); for (let i = 0; i < w / .8; i++) B.add(M.wood, box(.13, .13, d + 1.5), at(m, -w / 2 + .4 + i * .8, H - .14, 0), J([.7, .6, .5])); }
    B.add(M.wood, box(1.05, 2.1, .1), at(m, -w * .22, 1.05, d / 2 + .06), J([door[0] * 2.3, door[1] * 2.3, door[2] * 2.3], .05)); B.add(M.stone, box(1.7, .22, .7), at(m, -w * .22, .08, d / 2 + .4), J([.9, .85, .78]));
    if (cross) Bnow.add(M.cross, new THREE.PlaneGeometry(1.0, 1.9), at(m, -w * .22, 1.1, d / 2 + .13));
    for (let f = 0; f < floors; f++) { const yy = 1.7 + f * h; windowAt(m, w * .22, yy, d / 2, .95, 1.1); if (f) windowAt(m, -w * .22, yy, d / 2, .95, 1.1); windowAt(m, w / 2, yy, -d * .1, .9, 1.05, Math.PI / 2); windowAt(m, -w / 2, yy, d * .1, .9, 1.05, -Math.PI / 2); windowAt(m, 0, yy, -d / 2, .9, 1.05, Math.PI); }
    if (chim) B.add(M.stone, box(.7, 1.9, .7), at(m, w * .2, H + w * .22, -d * .2), J([.8, .75, .7]));
    return { y, m };
  }
  // Köy evleri
  const HS = [[-14, 60, 1.3], [-20, 74, 1.7], [-8, 88, 3.0], [8, 92, 3.2], [23, 90, 3.0], [30, 70, -1.4], [28, 56, -1.8], [44, 74, -1.2], [50, 94, 3.3], [-32, 82, 2.2], [-46, 78, 2.7], [-26, 98, 2.9], [-6, 106, 3.1], [14, 110, 3.2], [32, 106, 3.4], [58, 110, 3.7], [-58, 66, 1.5], [-16, 44, 1.2], [22, 42, -1.5], [40, 52, -1.7], [-44, 98, 2.8], [2, 124, 3.1], [28, 126, 3.3]];
  HS.forEach(([x, z, ry], i) => house({ x, z, ry: ry, w: 6 + R() * 2.6, d: 5.2 + R() * 1.8, h: 2.9, floors: i % 5 === 2 ? 2 : 1, roof: i % 3 === 1 ? 'flat' : 'gable', tint: [[1, .95, .86], [.95, .88, .76], [.90, .92, .90], [.98, .86, .72]][i % 4], door: [[.24, .40, .47], [.30, .20, .13], [.22, .34, .24]][i % 3], cross: i % 4 !== 3, chim: i % 2 === 0 }));
  house({ x: P.home[0], z: P.home[1], ry: -2.6, w: 8, d: 6.4, h: 3, roof: 'gable', tint: [1, .97, .9], door: [.20, .42, .60], chim: true, floors: 2 });
  // Okul
  { const [x, z] = P.school, m = house({ x, z, ry: .9, w: 7.4, d: 15, h: 3.7, tint: [.96, .90, .70], door: [.24, .34, .28], base: .8, cross: true }).m; for (let i = -2; i <= 2; i++) { windowAt(m, 3.7, 2.1, i * 2.7, 1.3, 1.6, Math.PI / 2, i === 1 ? 1 : 0); windowAt(m, -3.7, 2.1, i * 2.7, 1.3, 1.6, -Math.PI / 2, 0); } B.add(M.metal, new THREE.CylinderGeometry(.05, .06, 7, 6), at(m, 6.6, 3.5, 5), [.9, .9, .9]); }
  await step(.52);
  // Saat kulesi
  let bell;
  {
    const [x, z] = P.tower, y = groundY(x, z) - .1, m = mat4(x, y, z);
    B.add(M.stone, box(5.4, 1.2, 5.4), at(m, 0, .4, 0), [.86, .82, .76]);
    for (let i = 0; i < 6; i++) { const w = 4.4 - i * .09; B.add(M.stone, box(w, 2.02, w, .4), at(m, 0, 1.9 + i * 2, 0), J([1, .96, .9], .05)); }
    B.add(M.stone, box(4.6, .35, 4.6), at(m, 0, 7.4, 0), [.8, .77, .72]); B.add(M.stone, box(4.8, .42, 4.8), at(m, 0, 13.05, 0), [.82, .78, .72]);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.add(M.stone, box(.85, 2.7, .85), at(m, a * 1.55, 14.6, b * 1.55), J([1, .96, .9], .05));
    const arch = new THREE.Shape(); arch.moveTo(-1.98, 0); arch.lineTo(1.98, 0); arch.lineTo(1.98, 1.5); arch.lineTo(-1.98, 1.5); arch.closePath(); const hole = new THREE.Path(); hole.moveTo(-1.13, 0); hole.lineTo(1.13, 0); hole.absarc(0, 0, 1.13, 0, Math.PI, false); arch.holes.push(hole);
    const ag = new THREE.ExtrudeGeometry(arch, { depth: .7, bevelEnabled: false, curveSegments: 12 }); const auv = ag.attributes.uv; for (let i = 0; i < auv.count; i++) auv.setXY(i, auv.getX(i) * .25, auv.getY(i) * .25);
    for (let k = 0; k < 4; k++) B.add(M.stone, ag, at(m, Math.sin(k * Math.PI / 2) * 1.28, 15.3, Math.cos(k * Math.PI / 2) * 1.28, k * Math.PI / 2), [.96, .92, .86]);
    B.add(M.stone, box(4.9, .36, 4.9), at(m, 0, 16.95, 0), [.8, .76, .7]);
    const cone = new THREE.ConeGeometry(3.7, 2.9, 4, 1); const cu = cone.attributes.uv; for (let i = 0; i < cu.count; i++) cu.setXY(i, cu.getX(i) * 8, cu.getY(i) * 1.6); B.add(M.tile, cone, at(m, 0, 18.55, 0, Math.PI / 4), [1, .92, .86]);
    B.add(M.metal, new THREE.CylinderGeometry(.03, .05, 1.4, 5), at(m, 0, 20.5, 0), [.5, .45, .4]);
    for (let k = 0; k < 4; k++) { const s = Math.sin(k * Math.PI / 2), c = Math.cos(k * Math.PI / 2); B.add(M.stone, new THREE.CylinderGeometry(1.24, 1.24, .16, 28), at(m, s * 1.99, 10.6, c * 1.99, k * Math.PI / 2, Math.PI / 2), [.7, .66, .6]); B.add(M.clock, new THREE.CircleGeometry(1.12, 28), at(m, s * 2.10, 10.6, c * 2.10, k * Math.PI / 2)); }
    B.add(M.wood, box(1.3, 2.5, .16), at(m, 0, 1.5, -2.26), [.62, .5, .4]); windowAt(m, 0, 5.6, -2.16, .6, 1.2, Math.PI, 0);
    for (let i = 0; i < 9; i++) Bnow.add(M.metal, new THREE.TorusGeometry(.09, .025, 5, 8), at(m, -.6 + i * .15, 1.6 - Math.sin(i / 8 * 3.14) * .16, -2.4, i % 2 ? 1.2 : 0), [.55, .38, .28]);
    bell = new THREE.Group(); bell.position.set(x, y + 16.5, z);
    const prof = [[.02, -.02], [.16, 0], [.24, -.1], [.30, -.4], [.38, -.75], [.52, -1.02], [.60, -1.14], [.56, -1.16], [.44, -.98], [.30, -.6], [.2, -.15]].map(p => new THREE.Vector2(p[0], p[1]));
    const bm = new THREE.Mesh(new THREE.LatheGeometry(prof, 24), patch(new THREE.MeshLambertMaterial({ color: 0x9a6a30, side: THREE.DoubleSide }), { grime: .5, wet: false })); bm.scale.setScalar(1.35); bm.castShadow = true; bell.add(bm);
    const cl = new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), new THREE.MeshLambertMaterial({ fog: false, color: 0x33291f })); cl.position.y = -1.5; bell.add(cl); bell.userData.clap = cl; scene.add(bell);
    B.add(M.wood, box(3.6, .22, .24), at(m, 0, 16.6, 0), [.6, .5, .4]);
  }
  // Postane: iki katlı, kuleye bitişik; ip üst kat penceresinden girer
  {
    const [x, z] = P.ptt, H = house({ x, z, ry: Math.PI, w: 7.4, d: 6.4, h: 3.5, floors: 2, tint: [.93, .86, .66], door: [.30, .22, .15], cross: false, base: .7 }); const m = H.m;
    B.add(M.ptt, new THREE.PlaneGeometry(2.6, .65), at(m, -1.6, 2.75, 3.26)); B.add(M.wood, box(2.8, .8, .06), at(m, -1.6, 2.75, 3.2), [.5, .4, .3]);
  }
  await step(.6);
  // Köprü: üç kemer, sırtlı tabliye; ortada bir gözü sonradan tahtayla yamalı korkuluk
  {
    const sh = new THREE.Shape(), n = 24; sh.moveTo(-17, -3.2); for (let i = 0; i <= n; i++) { const z = -17 + 34 * i / n; sh.lineTo(z, deckY(clamp(z, -16, 16))); } sh.lineTo(17, -3.2); sh.closePath();
    for (const [c, r, yy] of [[0, 4.3, -1.55], [-9.4, 2.9, -1.3], [9.4, 2.9, -1.3]]) { const h = new THREE.Path(); h.moveTo(c - r, -3.1); h.lineTo(c + r, -3.1); h.lineTo(c + r, yy); h.absarc(c, yy, r, 0, Math.PI, false); h.closePath(); sh.holes.push(h); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 3.6, bevelEnabled: false, curveSegments: 18 }); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * .38, u.getY(i) * .38);
    B.add(M.stone, g, mat4(1.8, 0, 0, -Math.PI / 2), [.98, .94, .87]);
    const seg = (side, z0, z1) => { for (let z = z0; z < z1 - .05; z += 1.0) { const zz = z + .5; B.add(M.stone, box(.34, .72 + R() * .07, .97), mat4(side * 1.62, deckY(zz) + .3, zz, (R() - .5) * .03, -Math.atan(2 * zz / 256 * 1), (R() - .5) * .03), J([.95, .9, .84], .1)); } };
    seg(-1, -16, 16); seg(1, -16, -1.6); seg(1, 1.6, 16);                                // akıntı tarafında orta göz boş
    for (const z of [-1.6, 1.6]) B.add(M.stone, box(.5, 1.1, .4), mat4(1.62, deckY(z) + .45, z), [.9, .86, .8]);
    for (const y of [.35, .8]) Bnow.add(M.wood, box(.09, .16, 3.4), mat4(1.62, deckY(0) + y, 0, 0, (y - .5) * .1), [1.15, 1.05, .9]);  // 2026: tahta yama
    for (let i = 0; i < 40; i++) { const z = -15 + R() * 30, a = R() * 6; B.add(M.stone, box(.5 + R() * .5, .06, .5 + R() * .4), mat4((R() - .5) * 2.6, deckY(z) + .015, z, a), J([.75, .72, .66], .15)); }
  }
  let rail; { rail = new THREE.Group(); const b = new Batch(); for (const y of [.35, .8]) b.add(M.wood, box(.1, .13, 3.3), mat4(0, y, 0), [.8, .7, .58]); for (const z of [-1.2, 0, 1.2]) b.add(M.wood, box(.1, .95, .1), mat4(0, .45, z), [.7, .6, .5]); b.build(rail); rail.position.set(1.62, deckY(0), 0); scene.add(rail); }
  // Değirmen
  let wheel; const mill = {};
  {
    const [x, z] = P.mill, H = house({ x, z, ry: 0, w: 9, d: 8, h: 3.3, floors: 2, tint: [.8, .75, .68], door: [.28, .19, .12], cross: false, base: 6.3, chim: true }); mill.y = H.y;
    wheel = new THREE.Group(); const b = new Batch();
    for (const s of [-.45, .45]) b.add(M.wood, new THREE.TorusGeometry(2.3, .1, 6, 28), mat4(0, 0, s), [.62, .62, .5]);
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; b.add(M.wood, box(.08, .75, 1.0), mat4(Math.cos(a) * 2.2, Math.sin(a) * 2.2, 0, 0, 0, a + Math.PI / 2), J([.6, .62, .48])); if (i % 2) b.add(M.wood, box(4.5, .1, .1), mat4(0, 0, (i % 4 - 1.5) * .45, 0, 0, a), [.6, .55, .45]); }
    b.add(M.wood, new THREE.CylinderGeometry(.2, .2, 2.4, 10), mat4(0, 0, -.6, 0, Math.PI / 2), [.5, .45, .38]); b.build(wheel); wheel.rotation.y = Math.PI / 2; wheel.position.set(x - 5.6, H.y + 1.7, z + 1); scene.add(wheel);
    B.add(M.stone, box(1.4, 1.6, 12), mat4(x - 5.6, H.y - .9, z + 4), [.7, .68, .62]);
    house({ x: x + 11, z: z - 4, ry: .3, w: 5, d: 4, h: 2.3, roof: 'flat', tint: [.7, .62, .5], cross: false, base: .5 }); // ahır
    for (let i = 0; i < 9; i++) { B.add(M.wood, box(.12, 1.3, .12), mat4(x + 4 + i * 1.5, groundY(x + 4 + i * 1.5, z + 8) + .5, z + 8, 0, 0, (R() - .5) * .2), J([.8, .7, .6])); if (i < 8) for (const y of [.5, .95]) B.add(M.wood, box(1.6, .07, .06), mat4(x + 4.75 + i * 1.5, groundY(x + 4.75 + i * 1.5, z + 8) + y, z + 8, 0, 0, (R() - .5) * .07), J([.8, .7, .6])); }
  }
  // Baraj ve şantiye (yalnız bugün)
  {
    const X = 430; for (let i = 0; i < 16; i++) { const z = -330 + i * 44; Bnow.add(M.concrete, box(16, 70, 44.2, .05), mat4(X, -5, z), J([1, 1, 1], .04)); Bnow.add(M.concrete, box(3, 74, 4, .06), mat4(X - 8, -4, z - 22), [.9, .9, .9]); }
    Bnow.add(M.concrete, box(20, 2, 720, .06), mat4(X, 31, 20), [1.1, 1.1, 1.08]); for (let i = 0; i < 6; i++) Bnow.add(M.metal, box(2, 9, 12), mat4(X - 8.6, 22, -50 + i * 18), [.35, .4, .44]);
    const [x, z] = P.site, y = 21, m = mat4(x, y, z, -2.5);
    Bnow.add(M.metal, box(6, 2.6, 2.4), at(m, 0, 1.5, 0), [.95, .52, .22]); for (let i = 0; i < 20; i++) Bnow.add(M.metal, box(.1, 2.4, .06), at(m, -2.85 + i * .3, 1.5, 1.22), [.8, .42, .17]); Bnow.add(M.wood, box(.95, 2, .08), at(m, -1.4, 1.25, 1.27), [.9, .9, .85]); windowAt(at(m, 1.3, 1.75, 1.2), 0, 0, 0, 1.1, .8, 0, 1);
    Bnow.add(M.metal, box(1.7, 1.1, 1), at(m, 4.6, .6, -.5), [.8, .7, .2]); Bnow.add(M.wood, new THREE.CylinderGeometry(.6, .6, .06, 14), at(m, -3.6, .72, 2.6), [.9, .8, .65]); Bnow.add(M.wood, box(.12, .7, .12), at(m, -3.6, .35, 2.6), [.6, .5, .4]);
    Bnow.add(M.metal, box(3.4, 1.4, 2.4), at(m, 10, 1.6, -5, .5), [.95, .68, .12]); Bnow.add(M.metal, box(4.2, .9, .8), at(m, 10, .5, -4, .5), [.2, .2, .2]); Bnow.add(M.metal, box(4.2, .9, .8), at(m, 10, .5, -6.2, .5), [.2, .2, .2]); Bnow.add(M.metal, box(5, .5, .5), at(m, 13.4, 4, -6.8, .5, 0, .7), [.95, .68, .12]); Bnow.add(M.metal, box(4, .4, .4), at(m, 16, 3.6, -8.2, .5, 0, -.9), [.95, .68, .12]);
  }
  // Mezarlık
  {
    const [x, z] = P.grave; for (let i = 0; i < 24; i++) { const a = x - 15 + (i % 6) * 5.4 + R() * 1.2, b = z - 11 + Math.floor(i / 6) * 6 + R() * 1.4; if (Math.hypot(a - x - 2, b - z - 2) < 4.2) continue; Bnow.add(M.plain, box(1.0, .5, 2.1), mat4(a, groundY(a, b) - .08, b, R() * .2), [.20, .15, .10]); Bnow.add(M.plain, new THREE.SphereGeometry(1.0, 9, 6), mat4(a + 1.5, groundY(a, b), b + .3, R() * 3, 0, 0, 1.1, .42 + R() * .15, 1.5), J([.33, .25, .17])); if (i % 3 === 0) B.add(M.stone, box(.55, .9, .12), mat4(a, groundY(a, b) + .3, b - 1.2, R() * .4, .25 * R(), .3 * (R() - .5)), J([1.1, 1.08, 1.02])); }
    for (let i = 0; i < 24; i++) for (const s of [-1, 1]) B.add(M.stone, box(1.5, .7 + R() * .2, .5), mat4(x - 17.5 + i * 1.5, groundY(x - 17.5 + i * 1.5, z + s * 17) + .2, z + s * 17, (R() - .5) * .2), J([.8, .78, .72]));
  }
  const stoneG = new THREE.Group(); { const b = new Batch(); b.add(M.concrete, box(.72, 1.25, .16), mat4(0, .62, 0), [1.15, 1.12, 1.05]); b.add(M.concrete, new THREE.CylinderGeometry(.36, .36, .16, 24), mat4(0, 1.25, 0, 0, Math.PI / 2), [1.15, 1.12, 1.05]); b.build(stoneG); const c = document.createElement('canvas'); c.width = 256; c.height = 320; const q = c.getContext('2d'); q.textAlign = 'center'; for (const [o, k] of [[2, 'rgba(255,250,235,.45)'], [0, 'rgba(28,24,20,.88)']]) { q.fillStyle = k; q.font = '600 40px Georgia,serif'; q.fillText('Orhan', 128 + o, 70 + o); q.fillText('Akın', 128 + o, 116 + o); q.font = '26px Georgia,serif'; q.fillText('1962 – 1987', 128 + o, 172 + o); q.fillText('Öğretmen', 128 + o, 212 + o); q.font = '22px Georgia,serif'; q.fillText('14.06.1987', 128 + o, 268 + o); }
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; const pl = new THREE.Mesh(new THREE.PlaneGeometry(.62, .78), patch(new THREE.MeshLambertMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), {})); pl.position.set(0, .86, .083); stoneG.add(pl); stoneG.position.set(P.grave[0] + 2, groundY(P.grave[0] + 2, P.grave[1] + 1), P.grave[1] + 1); scene.add(stoneG); }
  // Taş bahçe duvarları, direkler, teller
  for (const [ax, az, bx, bz] of [[-10, 52, -34, 48], [14, 50, 18, 36], [-6, 40, -7, 24], [8, 38, 7, 23], [40, 62, 58, 70], [20, 100, 40, 98], [-50, 50, -54, 74]]) { const n = Math.hypot(bx - ax, bz - az) / 1.05 | 0; for (let i = 0; i < n; i++) { const x = lerp(ax, bx, i / n), z = lerp(az, bz, i / n); B.add(M.stone, box(1.1, .8 + R() * .3, .5), mat4(x, groundY(x, z) + .3, z, -Math.atan2(bz - az, bx - ax) + (R() - .5) * .1), J([.85, .82, .75], .15)); } }
  { const po = [[2, 34], [-13, 50], [22, 64], [40, 80], [58, 104], [78, 136]]; const tip = []; for (const [x, z] of po) { const y = groundY(x, z); B.add(M.wood, new THREE.CylinderGeometry(.11, .16, 8, 7), mat4(x + 2.4, y + 3.8, z, 0, 0, (R() - .5) * .05), [.6, .55, .48]); B.add(M.wood, box(1.7, .12, .12), mat4(x + 2.4, y + 7.3, z, .6), [.55, .5, .44]); tip.push([x + 2.4, y + 7.4, z]); }
    const v = []; for (let i = 0; i < tip.length - 1; i++) for (const o of [-.7, 0, .7]) for (let k = 0; k < 12; k++) for (const e of [k, k + 1]) { const t = e / 12, a = tip[i], b = tip[i + 1]; v.push(lerp(a[0], b[0], t) + o, lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * 1.1, lerp(a[2], b[2], t) - o * .6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); scene.add(new THREE.LineSegments(g, patch(new THREE.LineBasicMaterial({ color: 0x15130f }), { wet: false }))); }
  // 1987: çamaşırlar, saman yığınları, tezgâhlar, bayraklar
  for (const [x, z, a] of [[-12, 70, .5], [26, 78, 1.8], [18, 48, -.4], [-30, 66, 1.1]]) { const y = groundY(x, z), m = mat4(x, y, z, a); for (const s of [-3, 3]) Bthen.add(M.wood, box(.1, 2.3, .1), at(m, s, 1.1, 0), [.6, .5, .4]); for (let i = 0; i < 6; i++) Bthen.add(M.cloth, new THREE.PlaneGeometry(.75, 1 + R() * .4), at(m, -2.4 + i * .95, 1.6, 0), [[1.1, 1.08, 1], [.75, .2, .18], [.25, .38, .6], [1, .85, .5]][R() * 4 | 0]); }
  for (let i = 0; i < 12; i++) { const x = -34 + R() * 90, z = 24 + R() * 14, y = groundY(x, z); if (Math.abs(x) < 8) continue; Bthen.add(M.plain, new THREE.SphereGeometry(1.4, 10, 7), mat4(x, y + .7, z, 0, 0, 0, 1, 1.1, 1), J([.62, .47, .22])); }
  for (let i = 0; i < 22; i++) { const t = i / 21, x = lerp(-8, 22, t); Bthen.add(M.cloth, tri(.42, -.55, .005), mat4(x, 9.3 - Math.sin(t * Math.PI) * 1.4, 62, 0), [[1.2, .2, .16], [1.2, 1.1, .95], [.95, .75, .15]][i % 3]); }
  B.build(scene); Bnow.build(gNow); Bthen.build(gThen);
  await step(.72);

  // ---------- bitki örtüsü
  const leafMat = (map, sway, o = {}) => patch(new THREE.MeshLambertMaterial({ map, alphaTest: .42, side: THREE.DoubleSide, vertexColors: true, ...o }), { sway, flutter: .012, trans: true, wet: false, color: 'diffuseColor.rgb /= max(diffuseColor.a, 0.2);' });
  const cards = (n, fn) => { // küresel normalli yaprak kartları
    const p = [], nn = [], u = [], c = [], v = new THREE.Vector3(); const r = rng(n + 5);
    for (let i = 0; i < n; i++) { const { x, y, z, s, ry, rx, cx = 0, cy = 0, cz = 0, k = 1 } = fn(i, r); const m = mat4(x, y, z, ry, rx, 0, s, s, s);
      for (const [a, b] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, -.5], [.5, .5], [-.5, .5]]) { v.set(a, b, 0).applyMatrix4(m); p.push(v.x, v.y, v.z); u.push(a + .5, b + .5); v.set(v.x - cx, (v.y - cy) * .7 + .25, v.z - cz).normalize(); nn.push(v.x, v.y, v.z); c.push(k, k, k); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
  };
  const inst = (geo, mat, list, cast = true) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((a, i) => { m.setMatrixAt(i, a.m); if (a.c) m.setColorAt(i, new THREE.Color(...a.c)); }); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };
  const D = [.55, .8, 1][Q];
  const clear = (x, z) => { if (Math.abs(x + 92) < 4.5) return false; for (const [a, b] of HS) if (Math.hypot(x - a, z - b) < 7) return false; for (const k of ['tower', 'ptt', 'school', 'home', 'mill']) if (Math.hypot(x - P[k][0], z - P[k][1]) < 11) return false; return Math.hypot(x - 73, z + 37) > 6 && Math.abs(x) > 5.5 && Math.hypot(x - 6, z - 62) > 17 && Math.hypot(x - 86, z - 148) > 17 && Math.hypot(x + 78, z - 112) > 15; };
  const trunkG = new THREE.CylinderGeometry(.05, .16, 1, 6); trunkG.translate(0, .5, 0); { const c = new Float32Array(trunkG.attributes.position.count * 3).fill(1); trunkG.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const bark = L({ color: 0x6b5d4c }, { grime: .6, sway: .0006 }), trunks = [];
  // Kavaklar
  { const g = cards(84, (i, r) => { const t = (i + .5) / 84, y = .10 + t * .88, w = .062 * Math.pow(Math.sin(Math.PI * Math.min(1, t * .96 + .10)), .8) + .006, a = r() * 6.28; return { x: Math.cos(a) * w * .9, y, z: Math.sin(a) * w * .9, s: .118 * (1.15 - t * .62), ry: r() * 6.28, rx: (r() - .5) * .8, cy: y, k: .55 + .5 * t + r() * .15 }; });
    const l = []; const r = rng(31); const row = (x0, z0, x1, z1, n) => { for (let i = 0; i < n; i++) { const t = (i + r() * .4) / n, x = lerp(x0, x1, t) + (r() - .5) * 2, z = lerp(z0, z1, t) + (r() - .5) * 2; if (!clear(x, z)) continue; const h = 12 + r() * 9, y = groundY(x, z) - .2; l.push({ m: mat4(x, y, z, r() * 6, 0, 0, h, h, h), c: [.8 + r() * .35, .85 + r() * .25, .7 + r() * .3] }); trunks.push({ m: mat4(x, y, z, 0, 0, 0, 2.0, h * .55, 2.0) }); } };
    row(14, riverZ(20) + 13, 130, riverZ(130) + 15, 22 * D); row(-16, riverZ(-16) + 13, -74, riverZ(-74) + 16, 12 * D); row(10, riverZ(10) - 14, 48, riverZ(48) - 15, 8 * D); row(80, riverZ(80) - 14, 180, riverZ(180) - 16, 17 * D); row(-14, -18, -66, riverZ(-66) - 17, 10 * D); row(-60, 40, -110, 60, 9 * D); row(64, 60, 74, 110, 9 * D); row(140, 60, 240, 80, 14 * D); row(130, -40, 260, -70, 16 * D); row(-120, 10, -230, 20, 16 * D);
    inst(g, leafMat(T.leafPoplar, .018), l); }
  // Söğütler (geçit) ve ılgınlar (dere boyu)
  const blob = (n, rx, ry, s, dr) => cards(n, (i, r) => { const a = r() * 6.28, e = Math.acos(1 - 1.5 * r()), q = .75 + .25 * r(); return { x: Math.cos(a) * Math.sin(e) * rx * q, y: 1 + Math.cos(e) * ry * q - (dr ? r() * dr * Math.sin(e) : 0), z: Math.sin(a) * Math.sin(e) * rx * q, s: s * (.8 + r() * .5), ry: r() * 6.28, rx: dr ? 0 : (r() - .5) * 1.2, cy: .9, k: .55 + .5 * Math.cos(e) * .6 + r() * .25 }; });
  { const l = [], r = rng(33); for (let i = 0; i < 26 * D; i++) { const s = i % 2 ? 1 : -1, x0 = -116 + r() * 50, x = Math.abs(x0 + 92) < 6 ? x0 + 12 : x0, z = riverZ(x) + s * (17 + r() * 9), h = 4.6 + r() * 2.6, y = groundY(x, z) - .2; l.push({ m: mat4(x, y + h * .3, z, r() * 6, 0, 0, h * .8), c: [.9 + r() * .3, .95 + r() * .2, .8] }); trunks.push({ m: mat4(x, y, z, 0, 0, (r() - .5) * .3, 3.4, h * 1.0, 3.4) }); }
    inst(blob(60, .8, .55, .55, .65), leafMat(T.leafWillow, .05), l); }
  { const l = [], r = rng(34); for (let i = 0; i < 130 * D; i++) { const x = -130 + r() * 330, s = r() > .5 ? 1 : -1, z = riverZ(x) + s * (9.5 + r() * 9 * (x < -60 ? 1.8 : 1)); if (Math.abs(x) < 6 || !clear(x, z)) continue; const h = .9 + r() * 1.3; l.push({ m: mat4(x, groundY(x, z) - .25, z, r() * 6, 0, 0, h), c: r() > .4 ? [1.05, .92, .95] : [.62, .78, .5] }); } inst(blob(26, .75, .75, .75, 0), leafMat(T.leafTam, .06), l); }
  // Meyve/dut ağaçları köyde ve yamaçta
  { const l = [], r = rng(35); for (let i = 0; i < 210 * D; i++) { const far = i > 60, x = far ? -300 + r() * 640 : -64 + r() * 140, z = far ? (r() > .5 ? 120 + r() * 170 : -70 - r() * 190) : 32 + r() * 100; if (!clear(x, z)) continue; const h = 2.1 + r() * 2.0, y = groundY(x, z) - .2; l.push({ m: mat4(x, y + h * .35, z, r() * 6, 0, 0, h), c: [.75 + r() * .45, .85 + r() * .25, .6 + r() * .2] }); trunks.push({ m: mat4(x, y, z, 0, 0, (r() - .5) * .2, 2.2, h * .95, 2.2) }); } inst(blob(34, .85, .7, .7, 0), leafMat(T.leafPoplar, .03), l); }
  inst(trunkG, bark, trunks);
  // Çimen
  { const g = new THREE.BufferGeometry(), p = [], n = [], u = [], c = []; for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3, x = Math.cos(a) * .5, z = Math.sin(a) * .5; for (const [s, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { p.push(x * s * .8, y * .42, z * s * .8); n.push(0, 1, 0); u.push(s * .5 + .5, y); const q = .75 + .6 * y; c.push(q, q * .97, q * .85); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const l = [], r = rng(36), sp = (cx, cz, rad, n) => { for (let i = 0; i < n * D; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q, y = groundY(x, z); if (y < riverY(x) + .25 || Math.abs(x) < 2.6 && Math.abs(z) < 22 || !clear(x, z) && r() > .25 || Math.hypot(x - 6, z - 62) < 13) continue; const s = .7 + r() * 1.1, k = .7 + r() * .6; l.push({ m: mat4(x, y - .04, z, r() * 6, 0, 0, s * 1.1, s, s * 1.1), c: [k * (1 + r() * .3), k, k * .8] }); } };
    sp(0, -22, 16, 1300); sp(0, 24, 18, 1500); sp(62, -26, 24, 1700); sp(-92, 22, 26, 1300); sp(-92, -20, 24, 1100); sp(6, 62, 40, 1500); sp(-78, 112, 20, 1300); sp(86, 146, 26, 900); sp(30, 26, 30, 1200); inst(g, patch(new THREE.MeshLambertMaterial({ map: T.grass, alphaTest: .4, side: THREE.DoubleSide, vertexColors: true }), { sway: .14, trans: true, color: 'diffuseColor.rgb /= max(diffuseColor.a, 0.2);' }), l, false).userData.small = true; }
  // Dere taşları
  { const g = new THREE.IcosahedronGeometry(1, 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const k = .78 + .4 * vnoise(a.getX(i) * 2 + 5, a.getY(i) * 2 + a.getZ(i) * 3 + 5, 3); a.setXYZ(i, a.getX(i) * k, a.getY(i) * k * .7, a.getZ(i) * k); } g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(a.count * 3).fill(1), 3));
    const l = [], r = rng(37); for (let i = 0; i < 620 * D; i++) { const x = -135 + r() * 270, near = Math.exp(-((x + 92) ** 2) / 700), z = riverZ(x) + (r() - .5) * (15 + near * 16), s = .12 + r() ** 3 * 1.0; const k = .5 + r() * .5; l.push({ m: mat4(x, groundY(x, z) + s * .1, z, r() * 6, r(), r(), s * (1 + r() * .5), s, s), c: [k, k * .96, k * .88] }); } inst(g, L({ color: 0x9a9184, map: T.ground.map }, { grime: .5 }), l, Q > 1).userData.small = true; }
  await step(.82);

  // ---------- su
  const hN = Q > 0 ? 384 : 256, hS = 300, hd = new Float32Array(hN * hN); for (let j = 0; j < hN; j++) for (let i = 0; i < hN; i++) hd[j * hN + i] = groundY((i + .5) / hN * hS * 2 - hS, (j + .5) / hN * hS * 2 - hS);
  const half = new Uint16Array(hN * hN); for (let i = 0; i < hd.length; i++) half[i] = THREE.DataUtils.toHalfFloat(hd[i]); const hTex = new THREE.DataTexture(half, hN, hN, THREE.RedFormat, THREE.HalfFloatType); hTex.magFilter = hTex.minFilter = THREE.LinearFilter; hTex.needsUpdate = true;
  const refl = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType }); const texM = new THREE.Matrix4();
  const wU = { ...U, tRefl: { value: refl.texture }, tN: { value: T.waterN }, tH: { value: hTex }, uTexM: { value: texM }, uDeep: { value: new THREE.Color(.05, .055, .04) }, uSky: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uRough: { value: 1 }, uFlow: { value: 1 }, uMurk: { value: 1 }, uAmb: { value: new THREE.Color() }, uLamp: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uLampC: { value: [new THREE.Color(), new THREE.Color()] } };
  let waterMesh;
  {
    const n = 170, p = new Float32Array((n + 1) ** 2 * 3), idx = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const k = j * (n + 1) + i; p.set([Math.min(warp(i / n * 2 - 1), 421), 0, warp(j / n * 2 - 1) * .8 + 10], k * 3); if (i < n && j < n) idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({ uniforms: wU, transparent: true, vertexShader: `
      varying vec3 vW; varying vec4 vR; varying float vRiv; uniform float uLevel; uniform mat4 uTexM;
      float baseY(float x){ return -0.022*x + (x < -30.0 ? -(x+30.0)*0.05 : 0.0) - (x > 120.0 ? (x-120.0)*0.02 : 0.0); }
      void main(){ vec3 p = position; float r = baseY(p.x) - 0.9; p.y = max(uLevel, r); vRiv = smoothstep(0.0, 1.0, r - uLevel + .35); vW = p; vR = uTexM * vec4(p,1.0); gl_Position = projectionMatrix * viewMatrix * vec4(p,1.0); }`,
      fragmentShader: `
      varying vec3 vW; varying vec4 vR; varying float vRiv; uniform sampler2D tRefl, tN, tH; uniform float uTime, uRough, uFlow, uMurk, uLevel; uniform vec3 uDeep, uSky, uSunCol, uAmb; uniform vec4 uLamp[2]; uniform vec3 uLampC[2];
      ${FOG_GLSL}
      float rz(float x){ return 7.0*sin(x*0.013)+3.2*sin(x*0.031+1.1)-3.2*sin(1.1)*exp(-x*x/900.0); }
      vec3 nrm(vec2 p, float t){ vec3 a = texture2D(tN, p*0.055 + vec2(-t*0.030, t*0.008)).xyz*2.0-1.0; vec3 b = texture2D(tN, p*0.13 + vec2(-t*0.055, -t*0.013)).xyz*2.0-1.0; vec3 c = texture2D(tN, p*0.017 + vec2(-t*0.008, t*0.004)).xyz*2.0-1.0; return vec3(a.xy+b.xy*0.7+c.xy*0.8, 1.0); }
      void main(){
        float bed = abs(vW.x) < 300.0 && abs(vW.z) < 300.0 ? texture2D(tH, (vW.xz + 300.0) / 600.0).r : vW.y - 6.0; float dep = vW.y - bed; if (dep < -0.6) discard;
        float ch = exp(-pow((vW.z - rz(vW.x)) / 9.0, 2.0)); float fl = uFlow * mix(0.25, 1.0, max(vRiv, ch * 0.5));
        float sp = 1.0 + fl * 2.2; vec3 v = cameraPosition - vW; float dist = length(v); v /= dist;
        vec3 n = nrm(vW.xz, uTime * sp); float rg = uRough * mix(0.35, 1.0, fl) * (1.0 / (1.0 + dist * 0.012)); n = normalize(vec3(n.x * 0.16 * rg, 1.0, n.y * 0.16 * rg));
        vec2 ruv = vR.xy / vR.w + n.xz * vec2(0.55, 0.9) * (0.25 + 0.75 * clamp(dep, 0.0, 1.0)); vec3 rf = texture2D(tRefl, clamp(ruv, 0.002, 0.998)).rgb;
        float fr = 0.025 + 0.975 * pow(1.0 - max(dot(n, v), 0.0), 5.0); fr = mix(fr, 1.0, 0.06);
        vec3 body = uDeep * (uAmb + uSunCol * max(uSunDir.y, 0.05)) * mix(1.0, 1.7, vRiv * uMurk);
        vec3 col = mix(body, rf, fr); vec3 h = normalize(v + uSunDir); col += uSunCol * pow(max(dot(n, h), 0.0), 420.0) * 7.0;
        for (int i = 0; i < 2; i++) { vec3 ld = uLamp[i].xyz - vW; float d2 = dot(ld, ld); vec3 lh = normalize(v + ld / sqrt(d2)); col += uLampC[i] * (0.02 / (1.0 + d2 * 0.12) + pow(max(dot(n, lh), 0.0), 120.0) * 1.6 / (1.0 + d2 * 0.012)); }
        vec2 q = vW.xz; float fa = texture2D(tN, q * 0.21 + vec2(-uTime * 0.075 * sp, 0.0)).r, fb = texture2D(tN, q * 0.47 + vec2(-uTime * 0.13 * sp, uTime * 0.02)).g; float f = 0.5 + (fa + fb - 1.0) * 1.9;
        float rap = fl * vRiv * smoothstep(1.1, 0.25, dep) * 0.42 + fl * ch * vRiv * 0.10; float edge = smoothstep(0.22, 0.0, dep) * 0.5 * (0.3 + 0.7 * fl);
        float br = (1.0 - smoothstep(1.5, 5.5, abs(vW.x))) * (1.0 - smoothstep(12.0, 17.0, abs(vW.z))) * smoothstep(1.2, 2.4, uLevel) * smoothstep(5.2, 3.6, uLevel); 
        float foam = smoothstep(1.02 - rap - edge * 0.55 - br * 0.75, 1.40 - rap - edge * 0.4 - br * 0.7, f) * (0.35 + 0.65 * exp(-dist * 0.018)); col = mix(col, (uAmb * 0.9 + uSunCol * max(uSunDir.y, 0.0) * 0.6) * vec3(0.78, 0.76, 0.70), clamp(foam, 0.0, 1.0) * 0.8);
        float a = smoothstep(-0.02, 0.35, dep); a = mix(a, 1.0, smoothstep(0.4, 1.6, dep)); col = applyFog(col, vW, cameraPosition);
        gl_FragColor = vec4(col, max(a, foam * 0.8 * step(0.0, dep)));
      }` });
    waterMesh = new THREE.Mesh(g, m); waterMesh.frustumCulled = false; waterMesh.renderOrder = 2; scene.add(waterMesh);
  }

  // ---------- gökyüzü
  const sU = { ...U, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uStars: { value: 0 }, uCloud: { value: .5 }, uCloudC: { value: new THREE.Color() }, uDisc: { value: 0 }, tN: { value: T.puff } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: sU, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position,1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 uTop, uHor, uGlow, uCloudC, uSunDir; uniform float uStars, uCloud, uDisc, uTime, uFlash;
    float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
    void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0); vec3 c = mix(uHor, uTop, pow(smoothstep(0.0, 0.62, y), 0.62)); float s = max(dot(d, uSunDir), 0.0); c += uGlow * (pow(s, 5.0)*0.30 + pow(s, 40.0)*0.65); c += uGlow * uDisc * smoothstep(0.99965, 0.9998, s) * 9.0;
      vec2 sp = d.xz / (abs(d.y) + 0.25) * 60.0; vec2 ip = floor(sp); float st = h(ip); vec2 o = fract(sp) - 0.5 - (vec2(h(ip+3.1), h(ip+7.7)) - 0.5) * 0.7; c += vec3(0.85,0.9,1.0) * uStars * step(0.80, st) * smoothstep(0.11, 0.0, length(o)) * (0.25 + 1.8*pow(h(ip+1.7), 6.0)) * (0.8+0.2*sin(uTime*3.0+st*90.0)) * smoothstep(0.02, 0.25, y);
      vec2 cp = d.xz / (y + 0.16) * 0.9 + vec2(uTime * 0.006, uTime * 0.002); float q = fb(cp * 1.6); float k = smoothstep(1.0 - uCloud, 1.35 - uCloud * 0.8, q + 0.18) * smoothstep(0.0, 0.18, y); float li = fb(cp * 1.6 + uSunDir.xz * 0.16); vec3 cc = uCloudC * (0.55 + 0.75 * smoothstep(0.1, -0.12, li - q)) + uGlow * pow(s, 4.0) * 0.55; c = mix(c, cc + vec3(0.6,0.65,0.8) * uFlash * 1.6, k * 0.92);
      gl_FragColor = vec4(c + vec3(0.4,0.45,0.6) * uFlash * 0.35, 1.0); }` })); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  // ---------- ışıklar
  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); sun.castShadow = true; const sm = [1024, 1536, 2048][Q]; sun.shadow.mapSize.set(sm, sm); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06; scene.add(sun, sun.target, hemi);
  const lamps = [0, 1].map(() => { const l = new THREE.PointLight(0xff9a45, 0, 34, 1.7); scene.add(l); return l; });
  const glows = [0, 1, 2, 3].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0xffa050, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.visible = false; s.renderOrder = 5; scene.add(s); return s; });

  // ---------- sis kartları, duman, yağmur, damla/sıçrama
  const billMat = (o, frag) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, tP: { value: T.puff }, uA: { value: 0 }, uC: { value: new THREE.Color(1, 1, 1) } }, vertexShader: `attribute vec4 a; attribute vec4 b; varying vec2 vU; varying float vA; varying vec3 vW; uniform float uTime, uLevel, uWind; ${o}`, fragmentShader: `varying vec2 vU; varying float vA; varying vec3 vW; uniform sampler2D tP; uniform float uA; uniform vec3 uC; ${FOG_GLSL} ${frag || 'void main(){ float k = texture2D(tP, vU).a * vA * uA; gl_FragColor = vec4(applyFog(uC, vW, cameraPosition), k); }'}` });
  const bills = (n, fn, mat, order) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = [], Bb = [], r = rng(n); for (let i = 0; i < n; i++) { const [a, b] = fn(i, r); A.push(...a); Bb.push(...b); } g.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(new Float32Array(Bb), 4)); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
  const FACE = 'vec3 R = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vec3 Up = vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);';
  const mist = bills(Q ? 46 : 26, (i, r) => { const x = -190 + r() * 420; return [[x, .8 + r() * 1.6, riverZ(x) + (r() - .5) * 70, 26 + r() * 30], [r(), r(), .10 + r() * .16, .22 + r() * .12]]; }, billMat(`void main(){ ${FACE} vec3 c = a.xyz; c.x += mod(uTime*0.5*uWind + b.x*60.0, 60.0) - 30.0; c.y += max(uLevel, -0.022*c.x - 0.6); vW = c + R*position.x*a.w + vec3(0.,1.,0.)*position.y*a.w*b.w; vU = position.xy + .5; if (b.y > .5) vU.x = 1.-vU.x; float e = abs(mod(uTime*0.5*uWind + b.x*60.0, 60.0) - 30.0)/30.0; vA = b.z * (1.0-e*e) * smoothstep(3.0, 22.0, distance(c, cameraPosition)); gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }`), 4);
  const smokes = []; const smoke = (x, y, z, s = 1) => { const m = bills(18, (i, r) => [[x, y, z, s], [i / 18, r(), r(), r()]], billMat(`void main(){ ${FACE} float t = fract(b.x + uTime*0.055); vec3 c = a.xyz + vec3((t*t*7.0 + sin(t*9.0+b.y*6.0)*0.5*t)*uWind, t*8.5, (b.z-.5)*2.2*t)*a.w; float sz = (0.5 + t*3.8)*a.w; float cs = cos(b.y*6.3+t), sn = sin(b.y*6.3+t); vec2 q = mat2(cs,sn,-sn,cs)*position.xy; vW = c + (R*q.x + Up*q.y)*sz; vU = position.xy+.5; vA = smoothstep(0.0,.08,t)*(1.0-t)*(1.0-t); gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }`), 4); smokes.push(m); return m; };
  const millSmoke = smoke(P.mill[0] + 1.8, mill.y + 10.2, P.mill[1] - 1.6, 1); const villSmoke = [[-13, 89], [8, 93], [36, 88], [-46, 79], [50, 95]].map(([x, z]) => smoke(x + 1.4, groundY(x, z) + 6, z, .7));
  const rain = bills([500, 900, 1500][Q], (i, r) => [[r(), r(), r(), .6 + r() * .8], [r(), 0, 0, 0]], new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, uA: { value: 0 }, uC: { value: new THREE.Color() } }, vertexShader: `attribute vec4 a; varying float vA; uniform float uTime; void main(){ vec3 box = vec3(26.,18.,26.); vec3 v = vec3(-2.2, -17.0*a.w - 6.0, .7); vec3 p = a.xyz*box + v*uTime; p = mod(p - cameraPosition + box*.5, box) - box*.5 + cameraPosition; vec3 dir = normalize(v); vec3 sd = normalize(cross(dir, p - cameraPosition)); vec3 w = p + dir*position.y*.95 + sd*position.x*.014*(1.+distance(p,cameraPosition)*.12); vA = .5*(1.-abs(position.y*2.)); gl_Position = projectionMatrix*viewMatrix*vec4(w,1.0); }`, fragmentShader: 'varying float vA; uniform float uA, uFlash; uniform vec3 uC; void main(){ gl_FragColor = vec4(uC*(1.+uFlash*5.), vA*uA); }' }), 6);
  // Toz/polen (yaz) ve su sıçraması
  const motes = bills([120, 220, 320][Q], (i, r) => [[r(), r(), r(), r()], [r(), r(), r(), r()]], new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, tP: { value: T.glow }, uA: { value: 0 }, uC: { value: new THREE.Color() } }, vertexShader: `attribute vec4 a,b; varying vec2 vU; varying float vA; uniform float uTime; void main(){ ${FACE} vec3 bx = vec3(22.,9.,22.); vec3 p = a.xyz*bx + vec3(uTime*.35, sin(uTime*.4+a.w*9.)*.6, uTime*.12); p = mod(p-cameraPosition+bx*.5, bx)-bx*.5+cameraPosition; float s = .035+.05*b.x; vU = position.xy+.5; vA = .4+.6*sin(uTime*(1.+b.y*2.)+b.z*6.); gl_Position = projectionMatrix*viewMatrix*vec4(p+(R*position.x+Up*position.y)*s,1.0); }`, fragmentShader: 'varying vec2 vU; varying float vA; uniform sampler2D tP; uniform float uA; uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, texture2D(tP,vU).a*max(vA,0.)*uA); }' }), 6);
  const splashU = { uT: { value: -1 }, uP: { value: new THREE.Vector3() }, uS: { value: 1 } };
  const splash = bills(300, (i, r) => { const a = r() * 6.28, up = 1.8 + r() * 5, o = .3 + r() * 1.9; return [[Math.cos(a) * o, up, Math.sin(a) * o, r()], [r(), r(), r(), r()]]; }, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...splashU, tP: { value: T.puff }, uC: { value: new THREE.Color() } }, vertexShader: `attribute vec4 a,b; varying vec2 vU; varying float vA; uniform float uT, uS; uniform vec3 uP; void main(){ ${FACE} float t = uT - b.x*.22; vec3 p = uP + vec3(a.x, a.y*.9, a.z)*t*uS + vec3(0.,-4.9,0.)*t*t*uS; float s = (.05+.17*b.y*b.y+t*.26)*uS; vU = position.xy+.5; vA = step(0.,t)*smoothstep(1.5,.2,t)*step(uP.y-.3,p.y); gl_Position = projectionMatrix*viewMatrix*vec4(p+(R*position.x+Up*position.y)*s,1.0); }`, fragmentShader: 'varying vec2 vU; varying float vA; uniform sampler2D tP; uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, texture2D(tP,vU).a*vA*.8); }' }), 5);
  await step(.9);

  // ---------- son işleme
  const mk = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  let main, chain = [], W = 1, Hh = 1; const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.Camera(); const QV = 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy,0.,1.); }';
  const mDown = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, uK: { value: 0 } }, vertexShader: QV, fragmentShader: 'varying vec2 vU; uniform sampler2D t; uniform vec2 px; uniform float uK; vec3 s(vec2 o){ return min(texture2D(t, vU+o*px).rgb, vec3(12.)); } void main(){ vec3 c = s(vec2(0.))*.25 + (s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125 + (s(vec2(-1.8,0.))+s(vec2(1.8,0.))+s(vec2(0.,-1.8))+s(vec2(0.,1.8)))*.0625; gl_FragColor = vec4(c,1.); }' });
  const gU = { t: { value: null }, d1: { value: null }, d2: { value: null }, d3: { value: null }, d4: { value: null }, tD: { value: null }, res: { value: new THREE.Vector2() }, near: { value: cam.near }, far: { value: cam.far }, uFocus: { value: 10 }, uDof: { value: 0 }, uExp: { value: 1 }, uBloom: { value: .12 }, uTint: { value: new THREE.Color(1, 1, 1) }, uShadow: { value: new THREE.Color(0, 0, 0) }, uSat: { value: 1 }, uCon: { value: 1 }, uVig: { value: .35 }, uGrain: { value: .03 }, uTime: U.uTime, uFade: { value: 1 }, uUnder: { value: 0 }, uSepia: { value: 0 }, uShake: { value: new THREE.Vector2() } };
  const mComp = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: gU, vertexShader: QV, fragmentShader: `varying vec2 vU; uniform sampler2D t,d1,d2,d3,d4,tD; uniform vec2 res; uniform float near, far, uFocus, uDof, uExp, uBloom, uSat, uCon, uVig, uGrain, uTime, uFade, uUnder, uSepia; uniform vec3 uTint, uShadow;
    float lin(float d){ float z = d*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }
    vec3 tent(sampler2D s, vec2 u, vec2 p){ return texture2D(s,u).rgb*.25 + (texture2D(s,u+vec2(p.x,0.)).rgb+texture2D(s,u-vec2(p.x,0.)).rgb+texture2D(s,u+vec2(0.,p.y)).rgb+texture2D(s,u-vec2(0.,p.y)).rgb)*.125 + (texture2D(s,u+p).rgb+texture2D(s,u-p).rgb+texture2D(s,u+vec2(p.x,-p.y)).rgb+texture2D(s,u+vec2(-p.x,p.y)).rgb)*.0625; }
    vec3 aces(vec3 x){ x *= 0.72; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    float h(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
    void main(){ vec2 u = vU; if (uUnder > 0.) u += uUnder*vec2(sin(u.y*22.+uTime*1.7), cos(u.x*17.+uTime*1.3))*.0045; vec2 px = 1./res;
      vec3 c = texture2D(t,u).rgb;
      if (uDof > 0.) { float z = lin(texture2D(tD,u).r); float k = clamp(abs(z-uFocus)/max(uFocus*.55,1.2) - .35, 0., 3.) * uDof; for (int i=0;i<4;i++){ vec2 o = i==0?vec2(1.,.3):i==1?vec2(-.3,1.):i==2?vec2(-1.,-.3):vec2(.3,-1.); float zz = lin(texture2D(tD,u+o*px*7.).r); k = max(k, (zz < uFocus*.8 ? clamp(abs(zz-uFocus)/max(uFocus*.55,1.2)-.35,0.,3.)*uDof*.75 : 0.)); }
        if (k > .001) { vec3 a = tent(d1,u,px*2.2), b = tent(d2,u,px*4.4), e = tent(d3,u,px*8.); c = k < .5 ? mix(c,a,k*2.) : k < 1.3 ? mix(a,b,(k-.5)/.8) : mix(b,e,min((k-1.3)/1.7,1.)*.8); } }
      vec3 bl = tent(d2,u,px*4.)*.25 + tent(d3,u,px*8.)*.35 + tent(d4,u,px*17.)*.4; c = mix(c, bl, uBloom); c *= uExp;
      float l = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, uSat); c *= uTint; c = aces(c); c = pow(c, vec3(1./2.2)); c = clamp((c-.5)*uCon+.5, 0., 1.); c = mix(c, max(c, uShadow), .85) ; float q = dot(c, vec3(.33)); c += uShadow*(1.-q)*(1.-q)*.55;
      if (uSepia > 0.) { float g = dot(c, vec3(.3,.55,.15)); c = mix(c, vec3(g*1.06+.035, g*.94+.02, g*.76), uSepia); }
      vec2 v = (vU-.5)*vec2(min(res.x/res.y,1.)*1.1+.25,1.0); c *= 1. - uVig*smoothstep(.18,.72,length(v)); c += (h(vU*res*.5+fract(uTime*7.)*91.)-.5)*uGrain*(1.2-q);
      gl_FragColor = vec4(c*uFade,1.); }` });
  function resize(w, h, dpr) {
    W = Math.max(2, Math.round(w * dpr)); Hh = Math.max(2, Math.round(h * dpr)); gl.setPixelRatio(1); gl.setSize(W, Hh, false); main?.dispose(); chain.forEach(c => c.dispose());
    main = mk(W, Hh, { depthBuffer: true, samples: Q > 0 ? 4 : 0 }); main.depthTexture = new THREE.DepthTexture(W, Hh, THREE.UnsignedIntType); chain = [2, 4, 8, 16].map(d => mk(Math.max(1, W / d | 0), Math.max(1, Hh / d | 0))); refl.setSize(Math.max(2, W * [.34, .5, .6][Q] | 0), Math.max(2, Hh * [.34, .5, .6][Q] | 0)); cam.aspect = W / Hh; cam.updateProjectionMatrix(); gU.res.value.set(W, Hh);
  }

  // ---------- düz yansıma
  const rc = new THREE.PerspectiveCamera(), pl = new THREE.Plane(), cp = new THREE.Vector4(), qv = new THREE.Vector4(), tv = new THREE.Vector3(), tl = new THREE.Vector3(); let reflOn = true;
  const small = []; scene.traverse(o => { if (o.userData.small) small.push(o); }); let lod = 0;
  function setLod(n) { lod = n; }
  function renderReflection() {
    const y = Math.max(state.level, riverY(clamp(cam.position.x, -120, 200))); if (cam.position.y < y + .05) return;
    cam.updateMatrixWorld(); tv.setFromMatrixPosition(cam.matrixWorld); rc.position.set(tv.x, 2 * y - tv.y, tv.z); cam.getWorldDirection(tl); tl.y *= -1; tl.add(rc.position); rc.up.set(0, 1, 0); { const u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); rc.up.set(u.x, -u.y, u.z).multiplyScalar(-1); } rc.up.set(0, 1, 0); rc.lookAt(tl); rc.updateMatrixWorld(); rc.projectionMatrix.copy(cam.projectionMatrix);
    texM.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
    pl.setFromNormalAndCoplanarPoint(tv.set(0, 1, 0), tl.set(0, y - .03, 0)).applyMatrix4(rc.matrixWorldInverse); cp.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const pe = rc.projectionMatrix.elements; qv.x = (Math.sign(cp.x) + pe[8]) / pe[0]; qv.y = (Math.sign(cp.y) + pe[9]) / pe[5]; qv.z = -1; qv.w = (1 + pe[10]) / pe[14]; cp.multiplyScalar(2 / cp.dot(qv)); pe[2] = cp.x; pe[6] = cp.y; pe[10] = cp.z + 1; pe[14] = cp.w;
    const hid = [waterMesh, mist, rain, motes, splash, ...small]; const v = hid.map(o => o.visible); hid.forEach(o => o.visible = false); const su = gl.shadowMap.autoUpdate; gl.shadowMap.autoUpdate = false; gl.setRenderTarget(refl); gl.clear(); gl.render(scene, rc); gl.shadowMap.autoUpdate = su; hid.forEach((o, i) => o.visible = v[i]);
  }

  // ---------- durum ve çizim
  const state = { level: -.6, time: 0, env: null, focus: new THREE.Vector3(), shadowR: 60 };
  const C = new THREE.Color();
  const col = (u, c, k = 1) => u.setRGB(c[0] * k, c[1] * k, c[2] * k);
  function applyEnv(e) {
    state.env = e; U.uSunDir.value.set(...e.sun).normalize(); col(U.uFogCol.value, e.fog); col(U.uFogSun.value, e.fogSun); U.uFogDen.value = e.fogDen; U.uFogK.value = e.fogK; U.uWind.value = e.wind; U.uDry.value = e.dry || 0; U.uTrans.value = e.trans ?? .4;
    col(sU.uTop.value, e.top); col(sU.uHor.value, e.hor); col(sU.uGlow.value, e.glow); sU.uStars.value = e.stars; sU.uCloud.value = e.cloud; col(sU.uCloudC.value, e.cloudC); sU.uDisc.value = e.disc;
    col(sun.color, e.sunC); sun.intensity = e.sunI * Math.PI; col(hemi.color, e.hemi); col(hemi.groundColor, e.hemiG); hemi.intensity = e.hemiI * Math.PI;
    col(wU.uSunCol.value, e.sunC, e.sunI); col(wU.uAmb.value, e.hemi, e.hemiI); col(wU.uDeep.value, e.water); wU.uRough.value = e.rough; wU.uFlow.value = e.flow;
    gU.uExp.value = e.exp; col(gU.uTint.value, e.tint); col(gU.uShadow.value, e.lift); gU.uSat.value = e.sat; gU.uCon.value = e.con; gU.uVig.value = e.vig; gU.uGrain.value = e.grain; gU.uBloom.value = e.bloom; gU.uSepia.value = e.sepia || 0;
    mist.material.uniforms.uA.value = e.mist; col(mist.material.uniforms.uC.value, e.mistC); rain.material.uniforms.uA.value = e.rain; col(rain.material.uniforms.uC.value, e.hemi, .9); rain.visible = e.rain > 0; motes.visible = e.motes > 0; motes.material.uniforms.uA.value = e.motes; col(motes.material.uniforms.uC.value, e.motesC || e.sunC, .9); for (const s of [millSmoke, ...villSmoke]) { s.material.uniforms.uA.value = e.smoke; col(s.material.uniforms.uC.value, e.smokeC); } col(splash.material.uniforms.uC.value, e.hemi, e.hemiI * .9 + e.sunI * .12); uWin.value = e.win;
  }
  function setEra(then) { gNow.visible = !then; gThen.visible = then; villSmoke.forEach(s => s.visible = then); rail.visible = then; millSmoke.visible = true; }
  function setBell(a) { bell.rotation.z = a; bell.userData.clap.position.x = -Math.sin(a) * .9; }
  const lampSet = (i, x, y, z, I, c = [1, .55, .2]) => { const l = lamps[i]; l.position.set(x, y, z); l.intensity = I * 14; l.color.setRGB(...c); wU.uLamp.value[i].set(x, y, z, 1); wU.uLampC.value[i].setRGB(c[0] * I, c[1] * I, c[2] * I); };
  const glowSet = (i, x, y, z, s, k = 1, c = [1, .55, .2]) => { const g = glows[i]; g.visible = k > 0; g.position.set(x, y, z); g.scale.setScalar(s); g.material.color.setRGB(c[0] * k, c[1] * k, c[2] * k); };
  function clearLamps() { lamps.forEach((l, i) => { l.intensity = 0; wU.uLampC.value[i].setRGB(0, 0, 0); }); glows.forEach(g => g.visible = false); }
  let fr = 0;
  function pass(mat, target) { quad.material = mat; gl.setRenderTarget(target); gl.render(qs, qc); }
  function render(t, o = {}) {
    U.uTime.value = t; U.uLevel.value = state.level; wheel.rotation.x = -t * .5 * (state.level > 2.6 ? 0 : wU.uFlow.value) * (gThen.visible ? 1 : 0);
    const f = state.focus, s = state.shadowR; const d = U.uSunDir.value; const sx = s * 2 / sm * 1; sun.target.position.set(Math.round(f.x / sx / 4) * sx * 4, f.y, Math.round(f.z / sx / 4) * sx * 4); sun.position.copy(sun.target.position).addScaledVector(d, 260); const sc = sun.shadow.camera; if (sc.right !== s) { sc.left = -s; sc.right = s; sc.top = s; sc.bottom = -s; sc.near = 20; sc.far = 520; sc.updateProjectionMatrix(); }
    const every = lod > 1 ? 3 : Q === 2 && !lod ? 1 : 2; if (reflOn && (o.still || fr % (lod > 0 || Q === 0 ? 2 : 1) === 0)) { if (fr === 0 || o.still) { gl.shadowMap.autoUpdate = true; } renderReflection(); } gl.shadowMap.autoUpdate = o.still || fr % every === 0; fr++;
    gl.setRenderTarget(main); gl.clear(); gl.render(scene, cam);
    let src = main.texture, w = W, h = Hh; for (const c of chain) { mDown.uniforms.t.value = src; mDown.uniforms.px.value.set(1 / w, 1 / h); pass(mDown, c); src = c.texture; w = c.width; h = c.height; }
    gU.t.value = main.texture; gU.d1.value = chain[0].texture; gU.d2.value = chain[1].texture; gU.d3.value = chain[2].texture; gU.d4.value = chain[3].texture; gU.tD.value = main.depthTexture; pass(mComp, null);
  }
  function dispose() { scene.traverse(o => { o.geometry?.dispose?.(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => x.dispose()); }); Object.values(T).forEach(t => { t.dispose?.(); t.map?.dispose?.(); t.normalMap?.dispose?.(); }); main?.dispose(); chain.forEach(c => c.dispose()); refl.dispose(); gl.dispose(); gl.forceContextLoss?.(); }
  applyEnv(ENV.gun); setEra(false); await step(1);
  return { gl, scene, cam, state, M, T, bell, rail, wheel, stoneG, mill, applyEnv, setEra, setBell, lampSet, glowSet, clearLamps, render, resize, dispose, gU, U, splashU, setLod, grp: { gNow, gThen }, quality: Q, get size() { return [W, Hh]; } };
}
