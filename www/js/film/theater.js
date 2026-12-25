// Sahne: tek 3B dünya ve tek tuval. Film oynatıcı, vadi görünümü ve giriş ekranı bunu paylaşır.
// Dünya ilk ihtiyaçta kurulur, bir süre kullanılmazsa bellekten atılır.
const KEY = 'bn_kalite_v1';
let cur = null, building = null, idle = 0;

export function webglOk() {
  try { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); const ok = !!g && !!g.getExtension('EXT_color_buffer_float'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; }
}
function guess() {
  const m = navigator.deviceMemory || 4, c = navigator.hardwareConcurrency || 4;
  return m >= 8 && c >= 8 ? 2 : m >= 4 && c >= 6 ? 1 : 0;
}
export function quality() {
  try { const q = JSON.parse(localStorage.getItem(KEY)); if (q && q.q >= 0) return q; } catch {}
  return { q: guess(), s: 1 };
}
export function setQuality(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} }

/** Dünyayı verir (gerekirse kurar) ve tuvali verilen kutuya yerleştirir. */
export async function acquire(host, onProgress = () => {}) {
  clearTimeout(idle);
  if (!cur) {
    building ||= (async () => {
      const [{ createWorld }, F] = await Promise.all([import('./world.js'), import('./films.js')]);
      const canvas = document.createElement('canvas'); canvas.className = 'film-canvas';
      const q = quality(); const W = await createWorld(canvas, { quality: q.q, onProgress: p => T.progress(p * .8) });
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (cur && cur.canvas === canvas) { cur.lost = true; cur.onLost?.(); cur = null; } });
      cur = { canvas, W, F, S: F.createStage(W), scale: q.s, q: q.q, lost: false };
    })().finally(() => { building = null; });
    T.progress = onProgress;
    await building;
  }
  if (cur.canvas.parentNode !== host) host.append(cur.canvas);
  fit(host);
  return cur;
}
const T = { progress: () => {} };

export function fit(host) {
  if (!cur) return;
  const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight, short = [480, 600, 720][cur.q];
  const dpr = Math.min(devicePixelRatio || 1, short / Math.min(w, h)) * cur.scale;
  cur.W.resize(w, h, dpr);
}
/** Kullanım bitti: 40 sn içinde yeniden istenmezse dünya atılır. */
export function release(now = false) {
  clearTimeout(idle);
  const drop = () => { if (!cur) return; const c = cur; cur = null; c.canvas.remove(); c.S.dispose(); c.W.dispose(); };
  if (now) drop(); else idle = setTimeout(drop, 40_000);
}

/** Kare hızını izler; yetişemezse çözünürlüğü, sonra gölge/yansıma sıklığını düşürür. */
export function governor(host) {
  let last = 0, acc = 0, n = 0, warm = 0, lod = 0;
  return t => {
    const dt = t - last; last = t; if (dt <= 0 || dt > 250) return; if (warm < 20) { warm++; return; }
    acc += dt; if (++n < 45) return; const avg = acc / n; acc = n = 0;
    if (avg > 21 && cur) {
      if (cur.scale > .56) { cur.scale = Math.max(.55, cur.scale * .84); fit(host); warm = 10; }
      else if (lod < 2) cur.W.setLod(++lod);
      setQuality({ q: avg > 40 && cur.scale < .6 && cur.q > 0 ? cur.q - 1 : cur.q, s: cur.scale });
    }
  };
}
