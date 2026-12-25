"""Elif'in telefonundan "çekilmiş" fotoğraflar. Tamamen prosedürel (dışarıdan görüntü yok).
Çıktı: www/img/foto/<anahtar>.jpg (1200×900)
Gerçek bir fotoğrafla değiştirmek için aynı adla dosyayı www/img/foto/ içine koyman yeter
(bkz. docs/GORSELLER.md); bu betik o zaman --zorla verilmedikçe dosyanın üzerine yazmaz."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

from gfx import (comp, crack_lines, fbm, from_pil, glow, light, mask_draw, mask_poly, mask_text,
                 phone_photo, plaster, radial, ridge1d, rng, save_jpg, solid, stone_blocks, tint, to_pil, vgrad,
                 warp_rgba, wood)

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'www/img/foto'
W, H = 1200, 900


# ---------------------------------------------------------------- defter
def paper_base(pw, ph, seed, back_lines):
    """Çizgili defter kâğıdı: lif, sararma, kenar çizgisi, arka sayfadan sızan yazı."""
    fib = fbm(ph, pw, 3, 3, seed)
    tone = fbm(ph, pw, 260, 4, seed + 1)
    paper = tint(0.75 * tone + 0.25 * fib, (0.83, 0.79, 0.68), (0.95, 0.92, 0.84))
    # kenarlarda sararma
    edge = 1 - radial(ph, pw, pw / 2, ph / 2, pw * 0.72, ph * 0.72, 0.6)
    paper = paper * (1 - 0.12 * edge[..., None]) + np.array([0.70, 0.58, 0.36]) * 0.12 * edge[..., None]
    # çizgiler
    lines = np.zeros((ph, pw), np.float32)
    for i in range(24):
        y = 118 + i * 40
        if y < ph - 20:
            lines[y:y + 2, :] = 1
    lines = ndimage.gaussian_filter(lines, 0.6) * (0.75 + 0.25 * fib)
    paper = comp(paper, (0.55, 0.66, 0.80), lines * 0.55)
    margin = np.zeros((ph, pw), np.float32)
    margin[:, 112:114] = 1
    paper = comp(paper, (0.82, 0.46, 0.44), ndimage.gaussian_filter(margin, 0.6) * 0.6)
    # arka sayfadan sızan yazı (ayna)
    back = np.zeros((ph, pw), np.float32)
    for i, t in enumerate(back_lines):
        back = np.maximum(back, mask_text(ph, pw, t, (150, 300 + i * 120), 'Caveat_400Regular.ttf', 46))
    paper = comp(paper, (0.35, 0.40, 0.55), np.fliplr(ndimage.gaussian_filter(back, 1.6)) * 0.07)
    return paper


def finish_page(paper, pw, ph):
    gutter = np.clip(1 - np.arange(pw) / 120, 0, 1) ** 2
    paper = paper * (1 - 0.35 * gutter)[None, :, None]
    rgba = np.dstack([np.clip(paper, 0, 1), np.ones((ph, pw))])
    return Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA')


def letter_page(pw=820, ph=1080, seed=6):
    """Kemal'in mektubu: çizgisiz, katlanmış kâğıt, titrek el yazısı (son satırlar okunur)."""
    fib = fbm(ph, pw, 3, 3, seed)
    tone = fbm(ph, pw, 260, 4, seed + 1)
    paper = tint(0.75 * tone + 0.25 * fib, (0.86, 0.84, 0.78), (0.96, 0.95, 0.91))
    # katlama izleri
    for y in (ph // 3, 2 * ph // 3):
        band = np.exp(-((np.arange(ph) - y) / 3.0) ** 2)[:, None]
        paper = paper * (1 - 0.10 * band[..., None]) + 0.0
        paper[y + 2:y + 5] *= 1.03
    F = 'Kalam_300Light.ttf'
    # İkinci (son) sayfa: okunan mektubun sonu
    lines = ["dedi. Kolundan tuttum. İttim.", "Korkuluk kırıldı.", "", "Orhan'ı ben öldürdüm.", "",
             "Suya atlayan Rıza'ydı. Bacağını", "o gece kayalarda bıraktı.", "", "Sana gelmedi dedim. Gelmişti.",
             "Seni almaya gelmişti.", "", "Ona söylemeliydim. Sana söylemeliydim.", "Beni affetme. Rıza'yı affet.", "",
             "                    Kemal"]
    ink = np.zeros((ph, pw), np.float32)
    r = rng(seed)
    for i, t in enumerate(lines):
        if t:
            ink = np.maximum(ink, mask_text(ph, pw, t, (80 + r.uniform(-4, 4), 70 + i * 62), F, 38, angle=float(r.uniform(-1.2, 1.2))))
    # titrek el: hafif dalgalı bozulma
    yy, xx = np.mgrid[0:ph, 0:pw].astype(np.float32)
    ink = ndimage.map_coordinates(ink, [yy + np.sin(xx / 7.0) * 0.8, xx + np.sin(yy / 5.0) * 0.6], order=1)
    ink = ndimage.gaussian_filter(ink, 0.6) * (0.75 + 0.25 * fbm(ph, pw, 20, 3, seed + 9))
    paper = comp(paper, (0.10, 0.10, 0.12), np.clip(ink * 1.3, 0, 1) * 0.92)
    # bir gözyaşı/su damlası lekesi "öldürdüm"ün yanında
    drop = radial(ph, pw, 560, 260, 34, 30, 0.8)
    paper = paper * (1 - 0.06 * drop[..., None])
    paper = comp(paper, (0.70, 0.66, 0.58), np.clip(ndimage.gaussian_filter(drop, 1) - ndimage.gaussian_filter(drop, 3), 0, 1) * 2)
    rgba = np.dstack([np.clip(paper, 0, 1), np.ones((ph, pw))])
    return Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA')


def photo_mektup():
    """Battaniyenin üstünde, bir elin tuttuğu mektup; konteynerin içinden loş ışık."""
    img = tint(fbm(H, W, 18, 5, 71, aspect=(1.0, 0.3)), (0.22, 0.14, 0.12), (0.42, 0.28, 0.22))
    stripes = (np.sin(np.arange(W) * 0.05)[None, :] > 0.7).astype(np.float32)
    img = img * (1 - stripes[..., None] * 0.25)
    page = letter_page()
    canvas = to_pil(img).convert('RGBA')
    canvas.alpha_composite(warp_rgba(page, (W, H), [(300, 30), (980, 70), (940, 890), (230, 860)]))
    img = from_pil(canvas)
    hand = mask_poly(H, W, [(0, 700), (240, 640), (330, 700), (320, 760), (240, 800), (0, 900)], blur=6)
    img = img * (1 - hand[..., None]) + np.array([0.58, 0.44, 0.36]) * hand[..., None]
    img = light(img, 0.45 + 0.8 * radial(H, W, 650, 380, 1000, 900, 1.3), (1.05, 0.96, 0.86))
    return phone_photo(img, 72, grain=0.035, vignette=0.45, warm=0.03, sharpen=0.4, soft=0.8, noise_dark=1.4)


def notebook_cipher(pw=820, ph=1080, seed=4):
    """Şifre sayfası: "Notu oku. Kelime, harf." ve sayı çiftleri; altta eski, karalanmış bir satır."""
    paper = paper_base(pw, ph, seed, ['Haziran 12', 'Hastane, kontrol', 'Rıza'])
    F = 'Caveat_600SemiBold.ttf'
    ink = np.zeros((ph, pw), np.float32)
    ink = np.maximum(ink, mask_text(ph, pw, "Notu oku. Kelime, harf.", (132, 162), F, 62, angle=0.7))
    rows = [["1-6", "1-7", "1-3", "8-2"], ["1-8", "5-3", "1-9", "5-1"]]
    for ri, row in enumerate(rows):
        for ci, t in enumerate(row):
            ink = np.maximum(ink, mask_text(ph, pw, t, (150 + ci * 150, 316 + ri * 120), F, 72, angle=float(np.sin(ri * 3 + ci) * 2)))
    ink = np.maximum(ink, mask_text(ph, pw, "Unutma.", (136, 600), F, 56, angle=-0.5))
    # karalanmış satır
    old = mask_text(ph, pw, "Ona söylemeliydim", (140, 760), F, 52, angle=0.3)
    scr = mask_draw(ph, pw, lambda d, ss: [d.line([(130 + k * 5) * ss, (800 - (k % 2) * 34) * ss, (560 + k * 5) * ss, (790 - (k % 2) * 30) * ss], fill=255, width=4 * ss) for k in range(5)])
    ink = np.maximum(ink, np.maximum(old, scr))
    ink_var = 0.78 + 0.22 * fbm(ph, pw, 20, 3, seed + 9)
    ink = ndimage.gaussian_filter(ink, 0.7) * ink_var
    paper = comp(paper, (0.05, 0.09, 0.30), np.clip(ink * 1.25, 0, 1) * 0.96)
    return finish_page(paper, pw, ph)


def notebook_page(pw=820, ph=1080, seed=3):
    """Defter sayfası (RGBA): kâğıt lifi, çizgiler, mürekkep el yazısı, su lekesiyle dağılmış numara."""
    paper = paper_base(pw, ph, seed, ['Mart. İlaçlar sabah ikişer.', 'Ayşe aradı, cumaya gelecek.', 'Dere taşmış derler.', 'Nazlı'])

    # mürekkep
    ink = np.zeros((ph, pw), np.float32)
    F = 'Caveat_600SemiBold.ttf'  # tükenmez kalem
    ink = np.maximum(ink, mask_text(ph, pw, "Ilgındere'de başın sıkışırsa", (128, 162), F, 64, angle=0.8))
    ink = np.maximum(ink, mask_text(ph, pw, "bu numaraya yaz. O bilir.", (132, 242), F, 64, angle=0.6))
    num_mask = mask_text(ph, pw, "05", (150, 368), F, 76)
    rest = mask_text(ph, pw, "3 7  4 1 8  2 9  6 0", (252, 370), F, 76)
    rest = np.maximum(rest, mask_text(ph, pw, "/", (735, 362), F, 70))
    ink = np.maximum(ink, num_mask)
    ink = np.maximum(ink, mask_text(ph, pw, "Saat dokuzu geçe.", (134, 562), F, 62, angle=0.5))
    und = mask_draw(ph, pw, lambda d, ss: d.line([(140 * ss, 650 * ss), (300 * ss, 646 * ss), (470 * ss, 652 * ss)], fill=255, width=3 * ss))
    ink = np.maximum(ink, und)
    ink = np.maximum(ink, mask_text(ph, pw, "— K.", (560, 900), 'Caveat_400Regular.ttf', 54, angle=-2))

    # su lekesi: numaranın geri kalanını dağıtır
    stain_n = fbm(ph, pw, 70, 4, seed + 7)
    ell = radial(ph, pw, 540, 405, 380, 120, 0.6)
    stain = np.clip((stain_n * 0.6 + ell * 1.1 - 0.55) * 5, 0, 1)
    tide = np.clip(ndimage.gaussian_filter(stain, 2) - ndimage.gaussian_filter(stain, 7), 0, None)
    tide = tide / (tide.max() + 1e-9)
    # mürekkep suyla dağılmış: geniş yayılma + aşağı doğru akıntı; rakamlar okunmaz
    run = ndimage.gaussian_filter(rest, (22, 9))
    run = ndimage.shift(run, (14, 0), order=1)
    ghost = np.clip(ndimage.gaussian_filter(rest, 5.5) * 1.15, 0, 0.55)
    wash = np.clip(ndimage.gaussian_filter(rest, 30) * 7 * (0.6 + 0.6 * stain_n), 0, 0.42)
    smear = np.clip(ghost * 0.75 + wash + run * 1.2, 0, 0.8)
    smear = smear * stain + rest * (1 - stain) * 0.15
    ink = np.maximum(ink, smear)

    ink_var = 0.78 + 0.22 * fbm(ph, pw, 20, 3, seed + 9)
    ink = ndimage.gaussian_filter(ink, 0.7) * ink_var
    paper = comp(paper, (0.05, 0.09, 0.30), np.clip(ink * 1.25, 0, 1) * 0.96)
    # lekenin kâğıda etkisi: hafif koyulaşma, kenar halkası, kırışık
    paper *= (1 - 0.07 * stain)[..., None]
    paper = comp(paper, (0.55, 0.50, 0.40), tide * 0.35)
    wr = fbm(ph, pw, 14, 3, seed + 11) - 0.5
    gy, gx = np.gradient(ndimage.gaussian_filter(wr * stain, 2))
    paper *= (1 + (gx - gy) * 3)[..., None]
    return finish_page(paper, pw, ph)


def photo_defter(page_fn=None, seed=21, desk=((0.25, 0.15, 0.08), (0.47, 0.31, 0.18))):
    img = wood(H, W, seed, base=desk[0], light=desk[1])
    # tahta birleşim çizgileri
    for y in (180, 560):
        img[y:y + 3] *= 0.45
    # ikinci sayfa (alttaki) ve defter kapağı
    page = (page_fn or notebook_page)()
    cover = Image.new('RGBA', page.size, (34, 48, 58, 255))
    under = Image.new('RGBA', page.size, (226, 218, 196, 255))
    quad = [(250, 40), (1050, 95), (985, 905), (150, 860)]
    canvas = to_pil(img).convert('RGBA')
    sh = Image.new('L', (W, H), 0)
    ImageDraw.Draw(sh).polygon([(x + 10, y + 14) for x, y in [(236, 34), (1064, 92), (1000, 920), (130, 872)]], fill=110)
    sh = sh.filter(ImageFilter.GaussianBlur(14))
    canvas = Image.composite(Image.new('RGBA', (W, H), (12, 8, 5, 255)), canvas, sh)
    for q, layer in (([(236, 34), (1064, 92), (1000, 920), (130, 872)], cover),
                     ([(244, 38), (1056, 96), (992, 910), (142, 864)], under),
                     (quad, page)):
        canvas.alpha_composite(warp_rgba(layer, (W, H), q))
    img = from_pil(canvas)
    # pencereden gelen gün ışığı (sol üst) ve sağ altta telefonun gölgesi
    lmap = 0.42 + 0.85 * radial(H, W, 300, 120, 1250, 1000, 1.3)
    img = light(img, lmap, (1.04, 1.0, 0.94))
    hand = mask_poly(H, W, [(1200, 600), (1060, 760), (1010, 900), (1200, 900)], blur=40)
    img *= (1 - 0.35 * hand)[..., None]
    return phone_photo(img, 5, grain=0.022, vignette=0.32, warm=0.03, sharpen=0.45, soft=0.7)


# ---------------------------------------------------------------- kapı kasası (yakın çekim, flaşlı)
def photo_duvar():
    r = rng(8)
    img = plaster(H, W, 31, base=(0.80, 0.78, 0.71))
    img *= (0.9 + 0.16 * fbm(H, W, 18, 4, 33))[..., None]
    cr = crack_lines(H, W, 4, 4, 300)
    img = comp(img, (0.40, 0.37, 0.32), cr * 0.55)
    # sol: karanlık mutfak (kapı aralığı)
    dw = 300
    dark = np.ones((H, dw, 3), np.float32) * np.array([0.07, 0.065, 0.06])
    dark *= (0.7 + 0.6 * fbm(H, dw, 200, 3, 2))[..., None]
    img[:, :dw] = dark
    img = comp(img, (0.13, 0.11, 0.09), mask_poly(H, W, [(0, 300), (210, 284), (210, 300), (0, 318)], blur=3))
    # kasa
    cw0, cw1 = 330, 800
    cwid = cw1 - cw0
    base_wood = wood(H, cwid, 41, vertical=True, base=(0.33, 0.28, 0.22), light=(0.50, 0.43, 0.34))
    paint = tint(fbm(H, cwid, 140, 6, 42, aspect=(4.0, 0.25)), (0.46, 0.58, 0.62), (0.58, 0.70, 0.73))
    cluster = np.clip((fbm(H, cwid, 220, 3, 45) - 0.45) * 3, 0, 1)
    chip = np.clip((fbm(H, cwid, 26, 5, 43) - 0.58) * 9, 0, 1) * cluster
    edge_zone = np.clip(1 - np.minimum(np.arange(cwid), cwid - 1 - np.arange(cwid)) / 60, 0, 1)[None, :]
    chip = np.maximum(chip, np.clip((fbm(H, cwid, 30, 5, 44) - 0.5) * 6, 0, 1) * edge_zone)
    casing = paint * (1 - chip[..., None]) + base_wood * chip[..., None]
    edge = np.clip(ndimage.gaussian_filter(chip, 1.0) - chip * 0.9, 0, 1)
    casing = comp(casing, (0.28, 0.32, 0.33), edge * 1.3)
    # el değen yerlerde kir
    grime = radial(H, cwid, cwid * 0.25, 520, cwid * 0.7, 260, 1.2) * (0.6 + 0.4 * fbm(H, cwid, 30, 3, 46))
    casing *= (1 - 0.28 * grime)[..., None]
    img[:, cw0:cw1] = casing
    # kasanın kenar profili (pervaz çıkıntısı)
    img[:, cw0 - 30:cw0] = img[:, cw0 - 30:cw0] * 0.35
    img[:, cw0 - 30:cw0, 2] += 0.02
    img[:, cw0:cw0 + 10] *= np.linspace(0.6, 1.0, 10)[None, :, None]
    img[:, cw1 - 8:cw1] *= np.linspace(1.0, 0.75, 8)[None, :, None]
    img[:, cw1:cw1 + 34] *= (np.linspace(0.38, 1.0, 34) ** 0.6)[None, :, None]
    # boy çizgileri ve isimler (kurşun kalem)
    # Kemal 1950 doğumlu (öldüğünde 76), Nazlı 1964 doğumlu (1987'de 23 yaşında)
    marks = [(840, 'Kemal 1955'), (760, 'Nazlı 1969'), (700, 'Kemal 1958'), (640, 'Nazlı 1972'),
             (560, 'Kemal 1961'), (505, 'Nazlı 1975'), (430, 'Nazlı 1978')]
    pen = np.zeros((H, W), np.float32)
    for i, (y, name) in enumerate(marks):
        y2 = y + int(r.integers(-3, 4))
        x0 = cw0 + 26 + int(r.integers(0, 20))
        x1 = cw0 + 200 + int(r.integers(0, 60))
        pen = np.maximum(pen, mask_draw(H, W, lambda d, ss, y2=y2, x0=x0, x1=x1: d.line([x0 * ss, y2 * ss, x1 * ss, (y2 + int(r.integers(-3, 3))) * ss], fill=255, width=int(3 * ss))))
        pen = np.maximum(pen, mask_text(H, W, name, (x1 + 14, y2 - 30), 'Kalam_400Regular.ttf', 38, angle=float(r.uniform(-3, 3))))
    pen = np.maximum(pen, mask_draw(H, W, lambda d, ss: d.arc([(cw0 + 330) * ss, 250 * ss, (cw0 + 380) * ss, 300 * ss], 20, 320, fill=255, width=3 * ss)))
    pen = np.maximum(pen, mask_draw(H, W, lambda d, ss: d.line([(cw0 + 340) * ss, 320 * ss, (cw0 + 372) * ss, 286 * ss], fill=255, width=3 * ss)))
    graphite = ndimage.gaussian_filter(pen, 0.6) * (0.55 + 0.45 * fbm(H, W, 3, 2, 50))
    img = comp(img, (0.16, 0.16, 0.18), np.clip(graphite * 1.1, 0, 0.92))
    # duvar dibi kiri ve çivi
    dirt = np.clip((np.arange(H) - 760) / 140, 0, 1)[:, None] * (0.5 + 0.5 * fbm(H, W, 40, 3, 60))
    img *= (1 - 0.3 * dirt)[..., None]
    img = comp(img, (0.20, 0.17, 0.14), radial(H, W, 1010, 210, 7, 7, 0.5))
    img = comp(img, (0.45, 0.40, 0.33), mask_poly(H, W, [(1010, 210), (1030, 232), (1028, 236), (1008, 214)], blur=1.5) * 0.4)
    # flaş: hafif sıcak, merkezden uzaklaştıkça kararır; düşük ışıkta gürültü
    fl = 0.42 + 0.95 * radial(H, W, 560, 460, 900, 760, 1.6)
    img = light(img, fl, (1.02, 1.0, 0.95))
    return phone_photo(img, 9, grain=0.028, vignette=0.45, warm=0.025, sharpen=0.55, soft=0.7, noise_dark=1.6, contrast=1.1)


# ---------------------------------------------------------------- saat kulesi (alacakaranlık, aşağıdan)


MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def _text_mask(h, w, text, xy, font_path, size, angle=0.0, anchor='la'):
    ss = 2
    im = Image.new('L', (w * ss, h * ss), 0)
    f = ImageFont.truetype(font_path, size * ss)
    ImageDraw.Draw(im).text((xy[0] * ss, xy[1] * ss), text, font=f, fill=255, anchor=anchor)
    if angle:
        im = im.rotate(angle, resample=Image.BICUBIC, center=(xy[0] * ss, xy[1] * ss))
    return np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255


def photo_liste():
    """Kamyonetin torpidosunda daktilo yazısı bir liste (4:3, 2400×1350'de çizilip kırpılır)."""
    img = tint(fbm(H, W, 14, 4, 131), (0.10, 0.10, 0.11), (0.20, 0.20, 0.21))
    paper = np.ones((1000, 820, 3), np.float32) * np.array([0.92, 0.91, 0.88])
    paper *= (0.94 + 0.08 * fbm(1000, 820, 40, 3, 132))[..., None]
    pa = Image.fromarray((paper * 255).astype(np.uint8)).convert('RGBA')
    d = ImageDraw.Draw(pa)
    f = ImageFont.truetype(MONO, 19)
    fb = ImageFont.truetype(MONO, 22)
    d.text((60, 60), 'T.C. ILGIN BARAJI KAMULAŞTIRMA BİRİMİ', font=fb, fill=(30, 30, 34))
    d.text((60, 96), 'ILGINDERE KÖYÜ MEZAR NAKİL LİSTESİ', font=fb, fill=(30, 30, 34))
    rows = [('24', 'Yıldız, Hasan', '1931-2004', 'Ailesi - Kayseri', 'TAŞINDI'),
            ('25', 'Yıldız, Fadime', '1936-2011', 'Ailesi - Kayseri', 'TAŞINDI'),
            ('26', 'Kaya, Mustafa', '1940-1998', 'Ailesi - Ankara', 'TAŞINDI'),
            ('27', 'Doğan, Ahmet', '1922-1993', 'Ailesi - Ankara', 'TAŞINDI'),
            ('28', 'Doğan, Zehra', '1928-1999', 'Ailesi - Ankara', 'TAŞINDI'),
            ('29', 'Sarı, İbrahim', '1919-1990', 'Ailesi - Sivas', 'TAŞINDI'),
            ('30', 'Akın, Orhan', '1962-1987', 'Öğretmen', 'SAHİPSİZ')]
    y = 170
    d.line([(60, y - 10), (760, y - 10)], fill=(60, 60, 64), width=2)
    for row in rows:
        d.text((60, y), f'{row[0]}  {row[1]:<16}{row[2]}  {row[3]}', font=f, fill=(34, 34, 38))
        d.text((640, y), row[4], font=f, fill=(34, 34, 38) if row[4] == 'TAŞINDI' else (150, 20, 20))
        y += 44
    d.text((60, y + 6), '    Ölüm: 14.06.1987 - boğulma (Ilgındere köprüsü)', font=f, fill=(34, 34, 38))
    d.text((60, y + 50), '    Kimsesizler mezarlığına nakli: İl Müd.', font=f, fill=(34, 34, 38))
    d.ellipse([560, y - 60, 790, y + 40], outline=(40, 70, 160), width=4)
    canvas = to_pil(img).convert('RGBA')
    canvas.alpha_composite(warp_rgba(pa, (W, H), [(780, 120), (1660, 170), (1620, 1260), (720, 1200)]))
    img = from_pil(canvas)
    img = light(img, 0.55 + 0.7 * radial(H, W, 1200, 600, 1300, 900, 1.2), (1.0, 0.98, 0.94))
    big = phone_photo(img, 63, grain=0.03, vignette=0.45, sharpen=0.4, soft=0.8, noise_dark=1.3)
    return big


# Kule, köprü, meydan, değirmen, geçit ve mezar fotoğrafları oyunun 3B dünyasından çekilir: tools/render/render.mjs
PHOTOS = {'defter': photo_defter, 'duvar': photo_duvar,
          'defter2': lambda: photo_defter(notebook_cipher, 23, ((0.30, 0.24, 0.18), (0.50, 0.42, 0.32))),
          'mektup': photo_mektup, 'liste': photo_liste}


def main():
    force = '--zorla' in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    for key, fn in PHOTOS.items():
        if only and key not in only:
            continue
        p = OUT / f'{key}.jpg'
        if p.exists() and not force and not only:
            print(f'atlandı (var): {p.name}')
            continue
        save_jpg(fn(), p, 84)
        print(f'img/foto/{key}.jpg  {p.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
