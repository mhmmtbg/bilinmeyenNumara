// Dosya: kişiler, fotoğraflar, ses kayıtları, sahneler ve görülen sonlar. Yalnızca oyuncunun öğrendikleri görünür.
import { ASSETS, photoSrc } from './ui.js';
import { fmtDuration } from './player.js';
import { loadArchive } from './save.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TABS = [['kisi', 'Kişiler'], ['foto', 'Fotoğraflar'], ['sahne', 'Sahneler'], ['son', 'Sonlar']];

const v = (st, k) => st.vars[k] || 0;
const said = (st, re) => st.log.some(e => e.kind === 'msg' && re.test(e.text));
const KISILER = [
  { ad: 'Elif Doğan', gor: st => st.meta.ad || st.meta.gun > 0 && said(st, /ben Elif/i), satir: () => ['Belgesellere ses kaydı yapıyor. Dedesinin köyüne tek başına geldi.'] },
  { ad: 'Kemal Doğan', gor: st => said(st, /Kemal Doğan/), satir: st => ['Elif’in dedesi. 1950–2026. Köyü 1987’de terk etti, bir daha dönmedi.', v(st, 'zarf_okundu') && 'O gece çanı çaldı. Sonra köprüde Orhan’ı itti. Kırk yıl sustu.'] },
  { ad: 'Nazlı Doğan', gor: st => said(st, /Nazlı/), satir: st => ['Kemal’in kız kardeşi. Düğününden bir gece önce, 14 Haziran 1987’de kayboldu.', v(st, 'nazli_acikladi') && 'Dere almamış. Otuz yıl Ankara’da Hatice adıyla yaşadı, on yıl önce değirmene döndü.', v(st, 'nazli_acikladi') && 'Bu numara eskiden onundu.'] },
  { ad: 'Rıza', gor: st => said(st, /adı Rıza/), satir: st => ['Şantiyenin bekçisi. Sol bacağını sürüyor.', v(st, 'tas_gordu') && v(st, 'itiraf') && 'On yıldır her sabah Orhan’ın mezarına iki çay götürüyor.', v(st, 'itiraf') && !v(st, 'zarf_okundu') && '“Orhan’ı ben öldürdüm” dedi.', v(st, 'zarf_okundu') && 'Orhan’ı itmedi. Suya atlayan oydu. Suçu kırk yıl üstünde taşıdı.'] },
  { ad: 'Hatice Nine', gor: st => said(st, /Hatice Nine/), satir: st => ['Değirmende keçileriyle yaşıyor. Sol elinde eski bir yanık izi var.', v(st, 'gel_artik') && 'Her gece 21.10’da postaneden çanın ipini çekiyor.', v(st, 'nazli_acikladi') && 'Gerçek adı Nazlı.'] },
  { ad: 'Orhan Akın', gor: st => v(st, 'orhan_ogrendi'), satir: st => ['Köyün öğretmeni. 1962–1987.', v(st, 'itiraf') && 'O gece valiziyle köprüden geçiyordu.', v(st, 'nazli_acikladi') && 'Değirmene, Nazlı’ya gidiyordu.'] },
  { ad: 'Selim Aydın', gor: st => said(st, /Selim/), satir: () => ['Baraj şirketinin mühendisi. Köyün boşaltılmasından sorumlu.'] },
];
export const SONLAR = [['son_can', 'Son Çan', 'Zarf açılırsa ve son çana kalınırsa.'], ['kuru_toprak', 'Kuru Toprak', 'Herkes sağ çıkar ama bir şey eksik kalır.'], ['sinyal_yok', 'Sinyal Yok', 'Son gün yanlış yoldan çıkılırsa.'], ['engellendin', 'Engellendin', 'Elif yazmayı bırakırsa.']];

export function openFile(st, h) {
  const root = $('file'); root.hidden = false; let tab = 'kisi';
  const seg = $('fileSeg'), body = $('fileBody'); seg.innerHTML = TABS.map(([k, t]) => `<button data-k="${k}">${t}</button>`).join('');
  const uniq = kind => { const m = new Map(); for (const e of st.log) if (e.kind === kind && !m.has(e.key)) m.set(e.key, e); return [...m.values()]; };
  const empty = t => `<p class="muted file-empty">${t}</p>`;
  function draw() {
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === tab)); body.scrollTop = 0;
    if (tab === 'kisi') { const l = KISILER.filter(k => k.gor(st)); body.innerHTML = l.length ? l.map(k => `<div class="file-kisi"><b>${k.ad}</b>${k.satir(st).filter(Boolean).map(s => `<p>${s}</p>`).join('')}</div>`).join('') : empty('Henüz kimseyi tanımıyorsun.'); }
    if (tab === 'foto') { const l = uniq('photo'); body.innerHTML = l.length ? `<div class="file-grid">${l.map((e, i) => `<button data-i="${i}"><img src="${photoSrc(e.key)}" alt="" loading="lazy"><span>${esc(e.caption || '')}</span></button>`).join('')}</div>` : empty('Elif henüz fotoğraf göndermedi.'); body.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => h.photo(l[+b.dataset.i]))); }
    if (tab === 'sahne') { const l = uniq('cinema'); body.innerHTML = l.length ? `<div class="file-grid tall">${l.map((e, i) => { const c = ASSETS.sinema[e.key] || {}; return `<button data-i="${i}"><img src="${c.kapak || ''}" alt="" loading="lazy"><span>${esc(c.baslik || 'Sahne')} · ${fmtDuration(c.sure || 0)}</span></button>`; }).join('')}</div>` : empty('Henüz sahne yok.'); body.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => h.cinema(l[+b.dataset.i].key))); }
    if (tab === 'son') { const s = new Set(loadArchive().sonlar); body.innerHTML = `<p class="muted small file-count">${s.size} / ${SONLAR.length} son görüldü</p>` + SONLAR.map(([k, t, i]) => `<div class="file-son${s.has(k) ? '' : ' kapali'}"><b>${s.has(k) ? t : 'Görülmedi'}</b><p>${i}</p></div>`).join(''); }
  }
  seg.onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.k; draw(); } }; draw();
}
