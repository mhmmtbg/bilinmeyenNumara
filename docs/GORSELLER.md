# Görseller, sesler ve sinematikler

Oyundaki bütün görüntüler ve sesler **kodla üretilir**; dışarıdan alınmış görüntü ya da kayıt yoktur (tek dış kütüphane three.js, MIT, `www/lib/`).

## Sinematikler telefonda canlı çizilir

Video dosyası yoktur. Ilgındere vadisi üç boyutlu bir dünyadır; filmler o dünyada saniyede 60 kareye kadar canlı oynar.

| Dosya (`www/js/film/`) | İçeriği |
| --- | --- |
| `core.js` | Ortak malzeme yamaları (sis, ıslaklık, rüzgâr), kodla üretilen dokular |
| `world.js` | Arazi, dere ve göl, köprü, köy, kule, değirmen, baraj, bitkiler, gökyüzü, yağmur, son işleme |
| `env.js` | Işık ve hava ön ayarları: şafak, gün, bulut, akşam, alaca, gece, fırtına, 1987, su altı |
| `people.js` | Karakterler (kıyafet, yüz, saç, yürüyüş ve pozlar) ve eşyalar |
| `films.js` | **Film planları**: süre, ışık, su seviyesi, kamera yolu, oyunculuk, altyazı |
| `theater.js` | Dünyayı kurar ve boşaltır, telefona göre kalite seçer, kare hızı düşerse çözünürlüğü azaltır |

`www/js/cinema.js` oynatıcıdır. WebGL2 olmayan telefonda film kapak görseli, altyazı ve sesle oynar.
`www/js/valley.js` aynı dünyayı "Ilgındere şu an" ekranında ve girişte kullanır.

Bir planı değiştirmek için `films.js` yeter. **Süre ya da altyazı değişirse** `python3 tools/assets/score.py <film>` çalıştırılmalı; ses bandı ve `sinema.json` planlardan yeniden üretilir. `npm test` uyuşmazlığı yakalar.

### Su seviyeleri (metre, dünyanın sıfırına göre)

| An | Kot | Not |
| --- | --- | --- |
| 1. gün | -0,6 | Dere yatağında |
| 2. gün akşam | 2,9 | Köprü tabliyesi 3,45; uçları suda |
| 4. gün | 3,9 | |
| 5. gün öğleden sonra | 4,75 | Meydan 4,2 |
| 6. gün gece | 5,6 | |
| 7. gün akşam | 7,9 | Postanenin üst kat penceresi |
| Sonrası | 20,7 | Kulenin yalnızca çatısı |

## Üreten betikler

| Betik | Ürettiği |
| --- | --- |
| `tools/assets/audio.py` | Elif'in ses kayıtları, `www/ses/` |
| `tools/assets/score.py` | Film müziği ve ses bantları, vadi ortam sesleri, `www/sinema/sinema.json` |
| `tools/assets/photos.py` | Defter, defter2, duvar, liste, mektup fotoğrafları |
| `tools/assets/tahta.py` | Kara tahta fotoğrafı |
| `tools/render/render.mjs` | Aynı 3B dünyadan çekilen fotoğraflar (kule, köprü, geçit, değirmen, mezar, meydan), film kapakları, giriş görseli |

`npm run assets` hepsini üretir. Gerekenler: Python 3 (numpy, scipy, Pillow, OpenCV), ffmpeg, Node, Chrome ve `playwright-core`.

## Gerçek fotoğrafla değiştirmek

Aynı adla `www/img/foto/` içine 4:3, en az 1200×900 JPEG koymak yeter. `defter.jpg` ve `defter2.jpg` üzerindeki yazı ve sayılar değişirse 2. günün şifresi bozulur; `duvar.jpg` üzerindeki yıllar ve `tahta.jpg` üzerindeki "O. A." de hikâyede geçer.
