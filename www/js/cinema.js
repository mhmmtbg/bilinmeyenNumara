// Sinematik oynatıcı: sahneler telefonda canlı çizilir (film/), altyazı ve ses bandı buradan yürür.
// 3B desteklenmiyorsa kapak görseli, altyazı ve sesle oynar.
import { acquire, release, governor, fit, webglOk } from './film/theater.js';

const $ = id => document.getElementById(id);
let DATA = {};
let active = null;
let can3d = null;

export function setCinemaData(d) { DATA = d || {}; }
export const cinemaInfo = key => DATA[key];
export const cinemaPlaying = () => !!active;

function build(sc) {
  const root = $('cinema');
  root.innerHTML = `
    <div class="cine-stage" id="cineStage"><img class="cine-poster" id="cinePoster" src="${sc.kapak}" alt=""></div>
    <div class="cine-shade" id="cineShade"></div>
    <div class="cine-cap" id="cineCap" aria-live="polite"></div>
    <div class="cine-title" id="cineTitle" aria-live="polite"><b></b><span></span></div>
    <div class="cine-bar"><span class="cine-prog"><i id="cineProg"></i></span></div>
    <button class="cine-skip" id="cineSkip">Geç</button>
    <div class="cine-load" id="cineLoad" hidden><span>Sahne hazırlanıyor</span><span class="cine-prog"><i id="cineLoadBar"></i></span></div>
    <div class="cine-ready" id="cineReady" hidden>
      <span class="cine-ready-title" id="cineReadyTitle"></span>
      <button class="cine-play" id="cinePlay" aria-label="Oynat"><svg class="ic"><use href="#i-play"/></svg></button>
      <button class="cine-later" id="cineLater">Şimdi değil</button>
    </div>`;
  root.hidden = false;
  document.body.classList.add('cine-on');
}

/**
 * Sahneyi oynatır. autoplay=false ise önce "Oynat" düğmesi gösterilir (tarayıcı ses için dokunuş ister).
 * Bitince ya da geçilince onDone() çağrılır.
 */
export function playCinema(key, { autoplay = true, onDone = () => {} } = {}) {
  const sc = DATA[key];
  if (!sc) { onDone(); return; }
  stopCinema(false);
  build(sc);
  const audio = new Audio(sc.ses); audio.preload = 'auto';
  const st = active = { key, audio, raf: 0, onDone, total: sc.sure, t: 0, last: 0, cap: null, running: false, dir: null };
  const host = $('cineStage');

  // Sahneyi hemen kurmaya başla; oyuncu "Oynat"a basana kadar çoğu hazır olur
  st.ready = (async () => {
    can3d ??= webglOk();
    if (!can3d) return;
    const th = await acquire(host, p => { const b = $('cineLoadBar'); if (b && active === st) b.style.width = `${Math.round(p * 100)}%`; });
    if (active !== st) return;
    const film = th.F.FILMS[key]; if (!film) return;
    const dir = th.F.createDirector(th.W, th.S, film);
    // Isıtma: her planın bir karesi çizilir; gölgelendiriciler ve oyuncular oynarken takılmasın
    for (const [i, sh] of dir.shots.entries()) { if (active !== st) return; if (!sh.black) dir.frame(sh.t0 + sh.d * .5, { still: true }); const b = $('cineLoadBar'); if (b) b.style.width = `${80 + 20 * (i + 1) / dir.shots.length}%`; await new Promise(r => setTimeout(r, 0)); }
    th.onLost = () => { st.dir = null; $('cinePoster')?.classList.remove('off'); };
    st.dir = dir; st.gov = governor(host);
  })().catch(e => { console.warn('3B sahne açılamadı', e); can3d = false; release(true); });

  function show(cap) {
    const k = cap ? cap[0] : '';
    if (k === st.cap) return;
    st.cap = k;
    const c = $('cineCap'), h = $('cineTitle');
    c.classList.remove('on'); h.classList.remove('on');
    $('cineShade').classList.toggle('on', !!cap && !cap[3]); $('cineShade').classList.toggle('full', !!cap && !!cap[3] && !st.blk);
    if (!cap) return;
    const el = cap[3] ? h : c;
    if (cap[3]) { h.children[0].textContent = cap[0]; h.children[1].textContent = cap[4] || ''; } else c.textContent = cap[0];
    void el.offsetWidth; el.classList.add('on');
  }

  function loop(now) {
    if (active !== st || !st.running) return;
    st.raf = requestAnimationFrame(loop);
    const dt = Math.min(.1, (now - st.last) / 1000);
    if (dt < .0125) return;                       // 90/120 Hz ekranda 60 kareyi aşma
    st.last = now; st.t += dt;
    // Saat kendi akar, sese yavaşça hizalanır: ses saati basamaklı ilerlediği için doğrudan kullanılınca görüntü titrer
    if (audio.readyState >= 2 && !audio.paused && audio.currentTime > 0) { const e = audio.currentTime - st.t; st.t += Math.abs(e) > .3 ? e : e * .04; }
    if (st.t >= st.total) { stopCinema(true); return; }
    st.gov?.(now);
    if (st.dir) st.canvasOn(st.dir.frame(st.t));
    else { const im = $('cinePoster'); im.style.transform = `scale(${1.04 + st.t / st.total * .16})`; }
    show(sc.yazi.find(c => st.t >= c[1] && st.t < c[2]));
    $('cineProg').style.width = `${(st.t / st.total * 100).toFixed(2)}%`;
  }
  st.canvasOn = r => { if (r.black !== st.blk) { st.blk = r.black; host.classList.toggle('black', !!r.black); } };

  async function begin() {
    $('cineReady').hidden = true;
    if (!st.dir && can3d !== false) $('cineLoad').hidden = false;
    // Dokunuşun ses iznini kaçırmamak için sesi şimdi aç, hazır olana kadar beklet
    const p = audio.play(); audio.muted = true; p?.then(() => { if (!st.running) { audio.pause(); } audio.currentTime = st.running ? st.t : 0; audio.muted = false; }).catch(() => { audio.muted = false; });
    await st.ready;
    if (active !== st) return;
    $('cineLoad').hidden = true;
    if (st.dir) $('cinePoster').classList.add('off');
    st.running = true; st.last = performance.now(); st.t = 0;
    audio.muted = false; try { audio.currentTime = 0; } catch {} audio.play().catch(() => {});
    st.raf = requestAnimationFrame(loop);
  }
  st.pause = () => { if (!st.running) return; st.running = false; st.held = true; cancelAnimationFrame(st.raf); audio.pause(); };
  st.resume = () => { if (!st.held) return; st.held = false; st.running = true; st.last = performance.now(); audio.play().catch(() => {}); st.raf = requestAnimationFrame(loop); };

  $('cineSkip').addEventListener('click', () => stopCinema(true));
  $('cinePlay').addEventListener('click', begin);
  $('cineLater').addEventListener('click', () => stopCinema(true));
  st.fit = () => fit(host); addEventListener('resize', st.fit);

  if (autoplay) begin();
  else { $('cineReadyTitle').textContent = sc.baslik; $('cineReady').hidden = false; }
}

document.addEventListener('visibilitychange', () => { if (active) (document.hidden ? active.pause : active.resume)(); });

export function stopCinema(callDone = true) {
  const st = active;
  if (!st) return;
  active = null;
  cancelAnimationFrame(st.raf);
  st.audio.pause(); removeEventListener('resize', st.fit);
  const root = $('cinema');
  root.hidden = true; root.innerHTML = '';
  document.body.classList.remove('cine-on');
  release();
  if (callDone) st.onDone();
}
