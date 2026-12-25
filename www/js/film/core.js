// Sinema motorunun temeli: gürültü, prosedürel dokular, ortak ışık/sis uniformları, geometri toplayıcı.
import * as THREE from '../../lib/three.module.min.js';
export { THREE };

// ---------------------------------------------------------------- gürültü
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// Değer gürültüsü; per>0 ise o periyotla döşenir
export function vnoise(x, y, seed = 0, per = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = per ? (n => ((n % per) + per) % per) : (n => n);
  const a = hash(w(xi), w(yi), seed), b = hash(w(xi + 1), w(yi), seed), c = hash(w(xi), w(yi + 1), seed), d = hash(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4, seed = 0, per = 0) {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y, seed + i * 17, per); t += a; a *= 0.5; x *= 2; y *= 2; per *= 2; }
  return s / t;
}
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- ortak uniformlar
export const U = {
  uTime: { value: 0 }, uFogCol: { value: new THREE.Color() }, uFogSun: { value: new THREE.Color() },
  uFogDen: { value: 0.004 }, uFogK: { value: 0.03 }, uFogBase: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uLevel: { value: -0.6 }, uWind: { value: 1 }, uFlash: { value: 0 }, uTrans: { value: 0.4 }, uDry: { value: 0 },
};
export const FOG_GLSL = `
uniform vec3 uFogCol, uFogSun, uSunDir; uniform float uFogDen, uFogK, uFogBase, uFlash;
vec3 applyFog(vec3 col, vec3 wp, vec3 cp){
  vec3 d = wp - cp; float L = length(d); d /= max(L, 1e-4);
  float dy = d.y * uFogK; if (abs(dy) < 1e-5) dy = 1e-5;
  float f = uFogDen * exp(-max(cp.y - uFogBase, -30.0) * uFogK) * (1.0 - exp(-L * dy)) / dy;
  float a = 1.0 - exp(-max(f, 0.0));
  float s = pow(max(dot(d, uSunDir), 0.0), 6.0);
  return mix(col, uFogCol + uFogSun * s + vec3(0.5,0.55,0.7) * uFlash * 0.25, clamp(a, 0.0, 1.0));
}`;
const NOISE_GLSL = `
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }`;

/** Malzemeye yükseklik sisi, ıslaklık, kir ve (isteğe bağlı) rüzgâr/yarı saydamlık ekler. */
export function patch(mat, o = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, o.uniforms || {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uTime, uWind;\n${o.vpars || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.sway ? `{
        #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3]); float sc = length(vec3(instanceMatrix[1]));
        #else
        vec3 ip = vec3(modelMatrix[3]); float sc = 1.0;
        #endif
        float k = ${o.sway.toFixed(3)} * uWind * pow(max(position.y,0.0), 1.4);
        float ph = uTime*1.3 + ip.x*0.21 + ip.z*0.17;
        transformed.x += k*(sin(ph)+0.5*sin(ph*2.3+position.y)); transformed.z += k*0.6*cos(ph*0.8+position.x);
        transformed += normal*0.0 + ${(o.flutter || 0).toFixed(3)}*uWind*sin(uTime*5.0+position.yxz*7.0+ip.x);
      }` : ''}${o.vbegin || ''}`)
      .replace('#include <fog_vertex>', `{ vec4 wq = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        wq = instanceMatrix * wq;
        #endif
        vW = (modelMatrix * wq).xyz; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uLevel, uTrans, uDry;\n${FOG_GLSL}\n${NOISE_GLSL}\n${o.fpars || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.grime ? `{ float g = vn(vW.xz*0.35+vW.y*0.4)*0.6 + vn(vW.xz*1.7+vW.yy*1.3)*0.4; diffuseColor.rgb *= mix(1.0, 0.62+0.6*g, ${o.grime.toFixed(2)}); }` : ''}
        ${o.color || ''}
        ${o.wet === false ? '' : `{ float w = 1.0 - smoothstep(0.0, 0.9, vW.y - uLevel - 0.25*vn(vW.xz*0.8)); diffuseColor.rgb *= mix(1.0, 0.45, w); }`}`)
      .replace('#include <opaque_fragment>', `
        ${o.trans ? `{ vec3 vd = normalize(vW - cameraPosition); float b = pow(max(dot(vd, uSunDir),0.0), 3.0); outgoingLight += diffuseColor.rgb * uFogSun * b * uTrans * 2.0; }` : ''}
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', o.nofog ? '' : `gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vW, cameraPosition);`);
  };
  mat.customProgramCacheKey = () => JSON.stringify([o.sway, o.flutter, o.grime, o.color, o.wet, o.trans, o.nofog, o.vbegin, o.vpars, o.fpars]);
  return mat;
}

// ---------------------------------------------------------------- dokular
function canvasTex(w, h, fn, { srgb = true, repeat = true, mips = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); fn(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = mips; t.anisotropy = 4;
  if (!mips) t.minFilter = THREE.LinearFilter;
  return t;
}
export { canvasTex };
// f(u,v) -> {h, r,g,b}: renk + yükseklikten normal haritası
function surface(n, f, bump = 2) {
  const H = new Float32Array(n * n), C = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const s = f(x / n, y / n); const i = y * n + x;
    H[i] = s[3]; C[i * 4] = s[0] * 255; C[i * 4 + 1] = s[1] * 255; C[i * 4 + 2] = s[2] * 255; C[i * 4 + 3] = 255;
  }
  const map = canvasTex(n, n, g => g.putImageData(new ImageData(C, n, n), 0, 0));
  const N = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    const dx = (H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n]) * bump * n / 256;
    const dy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * bump * n / 256;
    const l = 1 / Math.hypot(dx, dy, 1);
    N[i * 4] = (-dx * l * 0.5 + 0.5) * 255; N[i * 4 + 1] = (dy * l * 0.5 + 0.5) * 255; N[i * 4 + 2] = (l * 0.5 + 0.5) * 255; N[i * 4 + 3] = 255;
  }
  const normalMap = canvasTex(n, n, g => g.putImageData(new ImageData(N, n, n), 0, 0), { srgb: false });
  return { map, normalMap };
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function makeTextures(q = 256) {
  const T = {};
  // Kaba taş örgü: düzensiz bloklar (Voronoi benzeri), derz
  {
    const rows = 7, r = rng(11), cells = [];
    for (let j = 0; j < rows; j++) { const n = 3 + (r() * 4 | 0); let xs = [0]; for (let i = 1; i < n; i++) xs.push((i + (r() - .5) * .75) / n); cells.push({ xs, tone: xs.map(() => r()), off: r() }); }
    T.stone = surface(q, (u, v) => {
      const wob = (fbm(u * 6, v * 6, 4, 3, 6) - .5) * .11;
      let vv = (v + wob + 1) % 1; const j = Math.floor(vv * rows), row = cells[j], fy = vv * rows - j;
      let uu = (u + row.off + wob * .7 + 1) % 1, k = 0; for (let i = 0; i < row.xs.length; i++) if (uu >= row.xs[i]) k = i;
      const x0 = row.xs[k], x1 = k + 1 < row.xs.length ? row.xs[k + 1] : 1;
      const e = Math.min((uu - x0), (x1 - uu)) * rows * 1.0, ey = Math.min(fy, 1 - fy);
      const m = smooth(.03, .16, Math.min(e, ey));
      const n1 = fbm(u * 24, v * 24, 4, 7, 24), tone = row.tone[k];
      const c = mixc([.36, .34, .31], [.68, .62, .53], tone * .75 + n1 * .5 - .1);
      const col = mixc([.33, .31, .27], c, m);
      return [...col, m * (.7 + .3 * tone) + n1 * .25];
    }, 3.2);
  }
  // Kerpiç/sıva: çatlak, dökülme
  T.plaster = surface(q, (u, v) => {
    const n = fbm(u * 5, v * 5, 5, 21, 5), f = fbm(u * 32, v * 32, 3, 22, 32), ch = smooth(.60, .66, fbm(u * 4, v * 4, 5, 25, 4));
    const cr = 1 - smooth(0, .018, Math.abs(fbm(u * 6, v * 6, 4, 29, 6) - .5)) * 1;
    let c = mixc([.80, .76, .68], [.93, .90, .83], n * .7 + f * .3);
    c = mixc(c, mixc([.46, .35, .25], [.60, .47, .33], f), ch);
    c = mixc(c, [.5, .45, .38], cr * .35);
    return [...c, .6 + f * .12 - ch * .4 - cr * .15];
  }, 2.2);
  // Alaturka kiremit
  T.tile = surface(q, (u, v) => {
    const cols = 8, rows = 8, i = Math.floor(u * cols), j = Math.floor(v * rows), fx = u * cols - i, fy = v * rows - j;
    const arch = Math.sin(fx * Math.PI), t = hash(i, j, 5), n = fbm(u * 24, v * 24, 3, 41, 24);
    let c = mixc([.30, .17, .12], [.56, .34, .24], t * .7 + n * .45); c = mixc(c, [.30, .30, .20], smooth(.62, .8, fbm(u * 4, v * 4, 4, 44, 4)) * .7);
    const sh = .45 + .55 * Math.pow(arch, .6); const lip = smooth(0, .14, fy);
    return [c[0] * sh * (.6 + .4 * lip), c[1] * sh * (.6 + .4 * lip), c[2] * sh * (.6 + .4 * lip), arch * .9 + lip * .25];
  }, 3);
  // Ahşap (dikey lif)
  T.wood = surface(q, (u, v) => {
    const b = Math.floor(u * 6), fx = u * 6 - b, gap = smooth(0, .05, Math.min(fx, 1 - fx));
    const g = fbm(u * 60, v * 4 + hash(b, 0, 3) * 9, 4, 51, 0), k = .5 + .5 * Math.sin((u * 40 + g * 5) * 3);
    const c = mixc([.24, .17, .11], [.52, .40, .28], g * .75 + k * .2 + hash(b, 1, 3) * .15);
    return [c[0] * (.4 + .6 * gap), c[1] * (.4 + .6 * gap), c[2] * (.4 + .6 * gap), gap * .5 + g * .4];
  }, 2);
  // Zemin detayları (gri): çimen/toprak/çakıl
  T.ground = surface(q, (u, v) => { const n = fbm(u * 10, v * 10, 5, 61, 10), f = fbm(u * 50, v * 50, 2, 62, 50); const k = .35 + n * .7 + (f - .5) * .5; return [k, k, k, n * .8 + f * .7]; }, 2.4);
  T.concrete = surface(q, (u, v) => { const n = fbm(u * 6, v * 6, 5, 71, 6), l = smooth(0, .012, Math.abs(((v * 4) % 1) - .5) * .5), st = fbm(u * 30, v * 2, 3, 74, 0); const k = .50 + n * .18 - st * .12; return [k * l, k * .985 * l, k * .95 * l, l * .5 + n * .2]; }, 1.4);
  // Su dalgacık normali
  { const hgt = (u, v) => [0, 0, 0, fbm(u * 6, v * 6, 5, 81, 6) + .5 * fbm(u * 14, v * 14, 3, 83, 14)]; T.waterN = surface(q, hgt, 5).normalMap; }
  // Yumuşak duman/sis
  T.puff = canvasTex(128, 128, (g, w) => {
    const im = g.createImageData(w, w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x / w - .5, y / w - .5) * 2; const a = Math.pow(clamp(1 - d), 1.4) * clamp(fbm(x / 20, y / 20, 4, 91) * 1.9 - .35); const i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = a * 255; }
    g.putImageData(im, 0, 0);
  }, { repeat: false });
  T.glow = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.18, 'rgba(255,255,255,.45)'); r.addColorStop(.5, 'rgba(255,255,255,.09)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }, { repeat: false });
  // Yaprak kümesi (alfa)
  const leaves = (seed, n, len, wid, cols, droop) => canvasTex(256, 256, (g, w) => {
    const r = rng(seed); g.clearRect(0, 0, w, w); g.lineCap = 'round';
    for (let b = 0; b < 9; b++) { g.strokeStyle = 'rgba(70,58,42,1)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(128, droop ? 10 : 246); g.quadraticCurveTo(128 + (r() - .5) * 120, 128, 28 + r() * 200, droop ? 246 : 12 + r() * 60); g.stroke(); }
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, rad = Math.sqrt(r()) * 112, x = 128 + Math.cos(a) * rad, y = 128 + Math.sin(a) * rad;
      const c = cols[r() * cols.length | 0], k = .6 + r() * .55; g.fillStyle = `rgb(${c[0] * k | 0},${c[1] * k | 0},${c[2] * k | 0})`;
      g.save(); g.translate(x, y); g.rotate(droop ? (r() - .5) * .7 + 1.57 : r() * 6.28); g.beginPath(); g.ellipse(0, 0, len * (.6 + r() * .6), wid * (.7 + r() * .5), 0, 0, 6.3); g.fill(); g.restore();
    }
  }, { repeat: false });
  T.leafPoplar = leaves(5, 620, 7.5, 4.8, [[96, 116, 52], [122, 134, 60], [78, 98, 46]]);
  T.leafWillow = leaves(6, 700, 13, 2.8, [[108, 128, 66], [132, 146, 82], [86, 108, 58]], true);
  T.leafTam = leaves(7, 900, 5, 2.6, [[214, 138, 160], [232, 168, 186], [128, 140, 92], [196, 112, 140]]);
  T.grass = canvasTex(256, 128, (g, w, h) => {
    const r = rng(8); for (let i = 0; i < 130; i++) { const x = 12 + r() * (w - 24), hh = h * (.35 + r() * .6), b = (r() - .5) * 46, k = .55 + r() * .6; g.fillStyle = `rgb(${132 * k | 0},${126 * k | 0},${70 * k | 0})`; g.beginPath(); g.moveTo(x - 2.4, h); g.quadraticCurveTo(x + b * .3, h - hh * .6, x + b, h - hh); g.quadraticCurveTo(x + b * .3 + 2, h - hh * .55, x + 2.4, h); g.fill(); }
  }, { repeat: false });
  // Saat kadranı 9:10
  T.clock = canvasTex(256, 256, (g, w) => {
    const c = w / 2; g.fillStyle = '#5b4a38'; g.beginPath(); g.arc(c, c, 126, 0, 7); g.fill(); g.fillStyle = '#d9d0b8'; g.beginPath(); g.arc(c, c, 112, 0, 7); g.fill();
    const r = rng(3); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(90,70,45,${r() * .09})`; g.beginPath(); g.arc(c + (r() - .5) * 210, c + (r() - .5) * 210, 3 + r() * 20, 0, 7); g.fill(); }
    g.fillStyle = '#2a241d'; g.font = '700 25px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => { const a = i * Math.PI / 6; g.fillText(t, c + Math.sin(a) * 88, c - Math.cos(a) * 88); });
    const hand = (a, l, wd) => { g.strokeStyle = '#17120d'; g.lineWidth = wd; g.lineCap = 'round'; g.beginPath(); g.moveTo(c - Math.sin(a) * 14, c + Math.cos(a) * 14); g.lineTo(c + Math.sin(a) * l, c - Math.cos(a) * l); g.stroke(); };
    hand((9 + 10 / 60) * Math.PI / 6, 50, 9); hand(Math.PI / 3, 80, 5); g.fillStyle = '#17120d'; g.beginPath(); g.arc(c, c, 7, 0, 7); g.fill();
  }, { repeat: false });
  T.cross = canvasTex(128, 192, (g, w, h) => { g.strokeStyle = 'rgba(176,28,20,.92)'; g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.moveTo(18, 26); g.lineTo(w - 16, h - 30); g.moveTo(w - 20, 22); g.lineTo(16, h - 22); g.stroke(); g.lineWidth = 3; g.beginPath(); g.moveTo(w - 16, h - 30); g.lineTo(w - 16, h - 6); g.moveTo(16, h - 22); g.lineTo(17, h - 2); g.stroke(); }, { repeat: false });
  T.ptt = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#c9a53a'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(80,60,20,.35)'; const r = rng(4); for (let i = 0; i < 60; i++) g.fillRect(r() * w, r() * h, r() * 30, r() * 3); g.fillStyle = '#1d2a52'; g.font = '800 48px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P T T', w / 2, h / 2 + 3); }, { repeat: false });
  return T;
}

// ---------------------------------------------------------------- geometri toplayıcı: malzeme başına tek ağ
export class Batch {
  constructor() { this.m = new Map(); }
  add(mat, geo, matrix, color) {
    let b = this.m.get(mat); if (!b) this.m.set(mat, b = { p: [], n: [], u: [], c: [] });
    const g = geo.index ? geo.toNonIndexed() : geo; const P = g.attributes.position, N = g.attributes.normal, V = g.attributes.uv;
    const nm = matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null, v = new THREE.Vector3(); const c = color || [1, 1, 1];
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); if (matrix) v.applyMatrix4(matrix); b.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i); if (nm) v.applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z);
      if (V) b.u.push(V.getX(i), V.getY(i)); else b.u.push(0, 0); b.c.push(c[0], c[1], c[2]);
    }
    return this;
  }
  build(parent, o = {}) {
    const out = [];
    for (const [mat, b] of this.m) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
      const m = new THREE.Mesh(g, mat); m.castShadow = o.cast !== false && !mat.transparent; m.receiveShadow = true; parent.add(m); out.push(m);
    }
    return out;
  }
}
// Metre ölçekli UV'li kutu. s: 1 metre kaç doku tekrarı
export function box(w, h, d, s = 0.25) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] * s, uv.getY(k) * dims[f][1] * s); }
  return g;
}
const _o = new THREE.Object3D();
export function mat4(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) { _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz, 'YXZ'); _o.scale.set(sx, sy, sz); _o.updateMatrix(); return _o.matrix.clone(); }
