"""Kara tahta fotoğrafı: 1987'nin son dersinden kalan tebeşir yazısı, fener ışığında. Çıktı: www/img/foto/tahta.jpg"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parents[2]; W, H = 1200, 900; r = np.random.default_rng(12)
F = sorted((Path(__file__).parent / 'fonts').glob('*.ttf')); hand = next((f for f in F if 'aveat' in f.name), F[0])


def noise(s, seed):
    a = np.random.default_rng(seed).random((max(2, H // s), max(2, W // s))).astype(np.float32); return cv2.resize(a, (W, H), interpolation=cv2.INTER_CUBIC)


board = np.ones((H, W, 3), np.float32) * np.array([.105, .150, .125], np.float32)
smear = cv2.GaussianBlur(np.pad(noise(6, 1), 0), (0, 0), sigmaX=46, sigmaY=5); smear = (smear - smear.min()) / np.ptp(smear)
board += (smear[..., None] * .13 + noise(90, 2)[..., None] * .07)
t = Image.new('L', (W, H), 0); d = ImageDraw.Draw(t)
L = [('12 Haziran 1987, Cuma', 78, 175, 150), ('İyi tatiller çocuklar.', 104, 175, 300), ('Kitap okumayı unutmayın.', 90, 175, 430), ('Eylülde görüşürüz.', 104, 175, 548), ('O. A.', 104, 850, 662)]
for s, z, x, y in L:
    f = ImageFont.truetype(str(hand), z)
    for ch in s:
        d.text((x, y + r.normal(0, 2.0)), ch, 255, font=f, stroke_width=1); x += f.getlength(ch)
d.line((175, 262, 800, 256), 220, 5)
m = np.asarray(t, np.float32) / 255; m = cv2.GaussianBlur(m, (0, 0), 1.0); gr = noise(2, 5); m2 = np.clip(m * 1.35 - (gr > .62) * .55 - (noise(3, 7) < .22) * .5, 0, 1); m2 = m2 * (.62 + .38 * noise(60, 8)); dust = cv2.GaussianBlur(m, (0, 0), 16) * .10
c = board + (m2[..., None] * .82 + dust[..., None]) * np.array([1, .985, .94], np.float32)
wood = np.array([.30, .185, .10], np.float32); g = cv2.GaussianBlur(np.random.default_rng(3).random((H, W)).astype(np.float32), (0, 0), sigmaX=60, sigmaY=.8); g = (g - g.min()) / np.ptp(g)
for y0, y1 in ((0, 62), (812, H)): c[y0:y1] = wood * (.55 + g[y0:y1, :, None] * .9)
for x0, x1 in ((0, 70),): c[62:812, x0:x1] = wood * (.55 + g.T.copy()[:1, :1].mean() * .9)
c[812:820] *= .3; c[54:62] *= .4; c[820:846, 300:352] = [.86, .85, .80]; c[822:844, 420:452] = [.82, .80, .74]
P0 = np.float32([[0, 0], [W, 0], [W, H], [0, H]]); P1 = np.float32([[18, 66], [1236, -30], [1214, 936], [-22, 846]]); c = cv2.warpPerspective(c, cv2.getPerspectiveTransform(P0, P1), (W, H), borderValue=(.12, .10, .08))
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); q = np.hypot((xx - 560) / 610, (yy - 420) / 440); light = np.clip(1.32 - q ** 1.7, 0, 2) ** 1.5 * np.clip(1, 0, 1) + .035
c = c * light[..., None] * np.array([1.10, 1.02, .88], np.float32) * 1.25; c = cv2.GaussianBlur(c, (0, 0), .9)
c = c / (1 + c * .22); c += r.normal(0, 1, (H, W, 3)).astype(np.float32) * .022 * (1.1 - np.clip(c, 0, 1)); out = (np.clip(c, 0, 1) ** (1 / 1.18) * 255).astype(np.uint8)
Image.fromarray(out).save(ROOT / 'www/img/foto/tahta.jpg', quality=86)
