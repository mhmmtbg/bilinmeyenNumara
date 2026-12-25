"""Sinematiklerin ses bandı: ortam + efekt + müzik, film planlarının sürelerine göre dizilir.

Zamanlar doğrudan www/js/film/films.js'ten okunur (tools/film-info.mjs); bir planın süresi değişirse
bu dosyayı yeniden çalıştırmak yeter. Çıktı: www/sinema/<film>.ogg ve www/sinema/sinema.json

Kullanım: python3 tools/assets/score.py [film ...]
"""
import json
import subprocess
import sys
import tempfile
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

sys.path.insert(0, str(Path(__file__).parent))
import audio as A
from audio import SR, ROOT, USSAK, bp, crickets, hp, lp, pink, place, rain_noise, river, secs, splash, underwater, white, wind

U = dict(USSAK)
INFO = json.loads(subprocess.run(['node', str(ROOT / 'tools/film-info.mjs')], capture_output=True, text=True, check=True).stdout)
rng = np.random.default_rng(2026)
st = lambda x, p=0.0: np.stack([x * np.cos((p + 1) * np.pi / 4), x * np.sin((p + 1) * np.pi / 4)], 1) * 1.2


def put(dst, src, at, g=1.0, p=0.0):
    if src.ndim == 1:
        src = st(src, p)
    i = secs(max(0, at)); j = min(len(dst), i + len(src))
    if j > i:
        dst[i:j] += src[: j - i] * g


@lru_cache(8)
def ir(t60, bright):
    n = secs(t60); t = np.arange(n) / SR
    x = np.stack([lp(white(n), bright) for _ in range(2)], 1) * np.exp(-6.9 * t / t60)[:, None]
    x[: secs(.018)] = 0
    return x / np.sqrt((x ** 2).sum(0))


def hall(x, t60=3.2, mix=.35, bright=5200):
    h = ir(t60, bright)
    w = np.stack([signal.fftconvolve(x[:, c], h[:, c])[: len(x)] for c in (0, 1)], 1)
    return x * (1 - mix * .4) + w * mix


def fade(n, a, r):
    e = np.ones(n); na, nr = min(secs(a), n), min(secs(r), n)
    e[:na] *= np.sin(np.linspace(0, np.pi / 2, na)) ** 2
    e[n - nr:] *= np.cos(np.linspace(0, np.pi / 2, nr)) ** 2
    return e


# ------------------------------------------------------------ çalgılar
def strings(freqs, d, a=1.6, r=2.0, bright=1500, g=1.0):
    """Yaylı topluluğu: her nota için hafif akordu bozuk altı ses, stereo dağılım."""
    n = secs(d); t = np.arange(n) / SR; out = np.zeros((n, 2))
    for f in freqs:
        for k in range(6):
            det = 2 ** (rng.normal(0, 5) / 1200)
            vib = 1 + .0028 * np.sin(2 * np.pi * rng.uniform(4.6, 5.8) * t + rng.uniform(0, 6)) * np.clip(t / 1.2, 0, 1)
            ph = np.cumsum(f * det * vib) / SR + rng.random()
            s = 2 * (ph % 1) - 1
            put(out, s / 6, 0, 1, rng.uniform(-.85, .85))
    out = np.stack([lp(lp(out[:, c], bright), bright * 1.5) for c in (0, 1)], 1)
    swell = .8 + .2 * np.sin(np.linspace(0, np.pi, n))
    return out * (fade(n, a, r) * swell)[:, None] * .30 * g / max(1, len(freqs) ** .6)


def cello(notes, g=1.0):
    """Tek yaylı ezgi: notalar arası kayma, titreşim. notes: [(frekans, süre)]"""
    f = []; e = []
    for q, d in notes:
        n = secs(d); f.append(np.full(n, q if q else (f[-1][-1] if f else 220.0))); e.append((fade(n, .16, .22) * .55 + .45) if q else np.zeros(n))
    f = np.concatenate(f); e = np.concatenate(e); n = len(f); t = np.arange(n) / SR
    k = secs(.09); f = np.convolve(np.pad(f, (k, k), 'edge'), np.hanning(2 * k + 1) / np.hanning(2 * k + 1).sum(), 'valid')[:n]
    e = lp(e, 7, 1); vib = 1 + .0065 * np.sin(2 * np.pi * 5.4 * t + .8 * np.sin(2 * np.pi * .3 * t)) * e
    ph = np.cumsum(f * vib) / SR; s = 2 * (ph % 1) - 1
    x = bp(s, 90, 1900) + bp(s, 220, 380) * .8 + bp(s, 900, 1300) * .35 + bp(white(n), 1500, 4500) * .012
    return lp(x, 2600) * e * fade(n, .1, .6) * .34 * g


@lru_cache(256)
def key(f, d=5.0, v=.6):
    """Keçeli piyano."""
    n = secs(d); t = np.arange(n) / SR; x = np.zeros(n)
    for k in range(1, 14):
        fk = f * k * np.sqrt(1 + .00035 * k * k)
        if fk > 7000: break
        amp = np.exp(-k * (.62 - .34 * v)) * (1 + .3 * np.sin(k * 1.7))
        for dt in (-.35, .3):
            x += amp * np.sin(2 * np.pi * (fk + dt * k * .22) * t + k) * np.exp(-t * (.55 + .34 * k + f / 900))
    h = secs(.05); x[:h] += lp(white(h), 900) * np.exp(-np.arange(h) / SR / .010) * .35
    return x * fade(n, .003, .4) * .22 * (.4 + v)


@lru_cache(256)
def saz(f, d=3.0, br=.5):
    n = secs(d); p = int(SR / f); r = np.random.default_rng(int(f * 7))
    x = np.zeros(n); x[:p] = r.uniform(-1, 1, p); x[:p] = lp(x[:p], 2500 + 5000 * br, 1)
    a = np.zeros(p + 2); a[0] = 1; q = .4968 + .0024 * br; a[p] = -q; a[p + 1] = -q
    y = signal.lfilter([1], a, x)
    y = bp(y, 170, 5200) + .5 * bp(y, 250, 520)
    return y / np.abs(y).max() * fade(n, .001, .5) * .42


def boom(g=1.0):
    n = secs(4.5); t = np.arange(n) / SR; f = 34 + 38 * np.exp(-t / .16)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 1.1) + lp(white(n), 180) * np.exp(-t / .35) * 1.6) * .6 * g


def riser(d, g=1.0):
    n = secs(d); t = np.linspace(0, 1, n); x = white(n)
    y = lp(x, 500) * (1 - t) + bp(x, 700, 3200) * t
    return y * t ** 3 * fade(n, .1, .04) * .5 * g


def heart(d, bpm=62, g=1.0):
    n = secs(d); out = np.zeros(n); t = .1
    k = secs(.22); tt = np.arange(k) / SR; b = np.sin(2 * np.pi * (58 * tt - 60 * tt * tt)) * np.exp(-tt / .055)
    while t < d - .6: place(out, b, t); place(out, b * .65, t + .27); t += 60 / bpm
    return out * .8 * g


def bell(times, far=.4, base=196.0, g=1.0):
    """Kule çanı. far: 0 yanında, 1 uzakta"""
    D = max(times) + 7; o = np.zeros((secs(D), 2))
    for q in times: put(o, A.bell_strike(base * rng.uniform(.998, 1.002), 6.8, 1 - far * .6), q, .34, rng.uniform(-.1, .1))
    if far > .05: o = np.stack([lp(o[:, c], 5200 - 3600 * far) for c in (0, 1)], 1)
    return hall(o, 4.2, .30 + .4 * far) * g


def melody(seq, beat, inst, g=1.0, oct_=1.0):
    d = sum(b for _, b in seq) * beat + 5; o = np.zeros((secs(d), 2)); t = 0
    for k, b in seq:
        if k:
            f = U[k] * oct_
            put(o, inst(round(f, 3)), t, g * rng.uniform(.86, 1.05), .18 * np.sin(t))
        t += b * beat
    return o


# ------------------------------------------------------------ ezgi: Nazlı'nın türküsü
T1 = [('la', 1.5), ('si', 1), ('do', 2), ('re', 1), ('do', 1), ('si', 1), ('la', 2.5)]
T2 = [('sol_', 1), ('la', 1.5), ('si', 1), ('la', 3)]
T3 = [('mi', 2), ('re', 1), ('do', 1), ('re', 1.5), ('do', .75), ('si', .75), ('la', 3)]
P = {'Am': (110, 164.81, 220, 261.63), 'F': (87.31, 174.61, 220, 261.63), 'Dm': (73.42, 146.83, 220, 293.66), 'G': (98, 146.83, 196, 293.66),
     'C': (130.81, 196, 261.63, 329.63), 'Em': (82.41, 164.81, 246.94, 329.63), 'A5': (55, 110, 164.81), 'E5': (82.41, 123.47, 164.81), 'Am9': (110, 164.81, 246.94, 329.63), 'Fmaj': (87.31, 174.61, 220, 329.63)}


def pads(M, seq, at, br=1400, g=1.0):
    for c, d in seq:
        put(M, strings(P[c], d + 1.8, 1.4, 1.9, br), at, g); at += d
    return at


# ------------------------------------------------------------ ortam: her plana göre
def bed(film):
    S = film['planlar']; D = film['sure']; O = np.zeros((secs(D), 2))
    for s in S:
        if s['black']: continue
        d = s['d'] + 1.2; n = secs(d); e = s['env']; x = np.zeros((n, 2)); lvl = s['lvl'] if isinstance(s['lvl'], (int, float)) else s['lvl'][-1]
        if s['under']: x += np.stack([underwater(n), underwater(n)], 1) * 1.6
        else:
            rv = .55 if lvl < 2 else .30
            x += np.stack([river(n), river(n)], 1) * rv
            if e in ('gece', 'gece87', 'alaca'): x += np.stack([crickets(n), crickets(n)], 1) * (.8 if lvl < 7 else .35)
            if e == 'firtina': x += np.stack([rain_noise(n), rain_noise(n)], 1) * 1.1 + np.stack([wind(n, 3), wind(n, 3)], 1)
            elif e == 'bulut': x += np.stack([wind(n, 1.8), wind(n, 1.8)], 1) + np.stack([river(n, 2), river(n, 2)], 1)
            else: x += np.stack([wind(n, .7), wind(n, .7)], 1)
            if e == 'yaz': x += birds(d) * .9 + cicada(n) * .5
            if e in ('safak', 'gun', 'golsabah'): x += birds(d, .5) * .6
        put(O, x * fade(n, .5, 1.1)[:, None], s['t0'] - .5 if s['t0'] else 0)
        for q in s.get('flash') or []:
            m = secs(4); th = lp(A.brown(m), 260) * np.exp(-np.arange(m) / SR / 1.3); put(O, th, s['t0'] + q + .35, 1.5, rng.uniform(-.5, .5))
    return O


def birds(d, dens=1.0):
    o = np.zeros((secs(d), 2)); t = rng.uniform(.2, .8)
    while t < d - .5:
        f = rng.uniform(2300, 4200); k = rng.integers(2, 6); p = rng.uniform(-.8, .8)
        for i in range(k):
            m = secs(rng.uniform(.05, .11)); tt = np.linspace(0, 1, m); fr = f * (1 + .18 * np.sin(tt * np.pi * rng.uniform(.6, 1.6)))
            put(o, np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.hanning(m) * .045, t + i * .13, rng.uniform(.4, 1), p)
        t += rng.exponential(1.1 / dens) + .3
    return hall(o, 1.6, .4)


def cicada(n):
    t = np.arange(n) / SR
    return np.stack([bp(white(n), 4300 + 300 * c, 5600) * (.55 + .45 * np.sin(2 * np.pi * (31 + c) * t)) * (.7 + .3 * np.sin(2 * np.pi * .23 * t + c)) * .035 for c in (0, 1)], 1)


def steps(d, rate=1.7, g=1.0):
    return A.footsteps_gravel([.1 + i / rate + rng.uniform(-.02, .02) for i in range(int(d * rate))], g)


# ------------------------------------------------------------ köprü gecesi: ortak efektler (iki anlatı aynı sesi taşır)
def bridge_fx(O, S, i, jump):
    put(O, steps(S[i]['d'], 1.6, .10), S[i]['t0'])                           # Orhan yürür
    put(O, steps(S[i + 1]['d'], 5.2, .22), S[i + 1]['t0'])                     # biri koşar
    a = S[i + 3]['t0']
    k = secs(.5); crack = (bp(white(k), 500, 5200) * np.exp(-np.arange(k) / SR / .03) + bp(white(k), 90, 400) * np.exp(-np.arange(k) / SR / .09)) * .9
    put(O, crack, a + .95, .8); put(O, crack, a + 1.12, .5, .3)
    put(O, hall(st(splash(1.0)), 2.4, .4), S[i + 4]['t0'] + 1.45, .85)


# ------------------------------------------------------------ müzikler
def m_prolog(F, O, M):
    S = F['planlar']; t = [s['t0'] for s in S]
    pads(M, [('Am', 4.2), ('Fmaj', 4.2), ('C', 4.4), ('G', 4.2), ('Dm', 3.6), ('Am', 3.2)], .4, 1300, .75)
    put(M, melody(T1, .62, lambda f: key(f, 5, .55), .85, 2), 2.2); put(M, melody(T2, .62, lambda f: key(f, 5, .5), .8, 2), 10.4); put(M, melody(T3, .60, lambda f: key(f, 5, .5), .75, 1), 16.2)
    put(O, steps(5.4, 1.6, .10), t[2]); put(O, steps(1.2, 1.4, .08), t[3])
    put(M, riser(2.2, .5), t[5] - 1.4); put(M, boom(.8), t[5] + .75)
    k = secs(.35); put(O, bp(white(k), 700, 5000) * np.exp(-np.arange(k) / SR / .08), t[5] + .35, .35)
    n = secs(4.2); put(M, bp(white(n), 250, 900) * np.linspace(0, 1, n) ** 2 * fade(n, .3, .05), t[6], .22); put(M, strings((880, 932.3), 4.4, 2.5, .15, 3200, .30), t[6])
    put(O, hall(st(splash(.8)), 1.6, .3), t[6] + 4.02, .75); put(M, boom(1.0), t[7])
    pads(M, [('A5', 6.6)], t[7], 420, 1.1); put(M, melody([('mi', 2), ('do', 2), ('la', 3)], .9, lambda f: key(f, 6, .3), .8, 2), t[7] + 1.0)
    pads(M, [('Fmaj', 4.6), ('Am', 3.4)], t[8] - .1, 1200, .7); put(M, melody([('la', 1.5), ('si', 1), ('la', 3)], .7, lambda f: key(f, 5, .5), .8, 2), t[8] + .8); put(M, key(110, 6, .7), t[9] + .2, 1.1); put(O, A.phone_buzz(.35), t[9] + 1.5, .5)


def night_theme(F, M, chords, inst_at, br=1100, g=.7, o=1):
    L = F['sure']; d = (L - 1.5) / len(chords); pads(M, [(c, d) for c in chords], .3, br, g)
    for at, s in inst_at: put(M, melody(s, .74, lambda f: key(f, 6, .45), .75, o), at)
    put(M, key(110, 6, .8), F['planlar'][-1]['t0'] + .2, 1.2); put(M, boom(.6), F['planlar'][-1]['t0'] + .1)


def m_gun1_son(F, O, M):
    S = F['planlar']; put(O, bell([.5, 1.75, 3.0, 4.25], .35), 0, 1.0); night_theme(F, M, ['A5', 'Am', 'Fmaj', 'Dm', 'Am'], [(7.2, T1), (15.2, T2)], 900, .75, 2)
    put(O, steps(6, 1.5, .05), S[1]['t0']); put(M, st(A.hum_voice([(U[k], b * .55) for k, b in T1], 1.0)), S[1]['t0'] + .4, .035)


def m_gun2_son(F, O, M):
    S = F['planlar']; n = secs(8.4); r = np.stack([river(n, 2.4), river(n, 2.4)], 1) * np.linspace(.3, 1, n)[:, None] * fade(n, .3, 1.4)[:, None]; put(O, r, 0)
    pads(M, [('Dm', 4.0), ('Am', 4.2)], .2, 1500, .85); put(M, cello([(146.8, 1.6), (164.8, 1.2), (174.6, 2.2), (164.8, 1.0), (146.8, 2.4)]), .8, .8); put(M, boom(.8), 7.7)
    pads(M, [('Fmaj', 6.0), ('Am', 6.0), ('A5', 4.0)], 8.2, 1000, .7); put(M, melody(T2, .8, lambda f: key(f, 6, .4), .8, 1), 9.0); put(M, melody(T1, .6, lambda f: key(f, 6, .4), .7, 2), 14.8); put(M, key(110, 6, .8), S[-1]['t0'] + .2, 1.2)


def m_gun3_son(F, O, M):
    S = F['planlar']; night_theme(F, M, ['Am', 'Dm', 'Fmaj', 'E5', 'Am'], [(.9, T3)], 950, .7, 1)
    put(M, st(A.hum_voice([(U[k], b * .62) for k, b in T1 + T2], 1.0)), S[1]['t0'] - .2, .05); put(O, steps(6.6, 1.4, .03), S[1]['t0']); put(O, hall(st(lp(river(secs(6.6), 2.0), 2400)), 1.2, .2), S[1]['t0'], .8)
    for q in (.1, 1.9, 3.8): put(M, boom(.35), S[2]['t0'] + q)


def m_yaz87(F, O, M):
    S = F['planlar']; t = [s['t0'] for s in S]
    pads(M, [('A5', 6.6)], .3, 600, .7); put(M, cello([(110, 2.0), (123.5, 1.0), (130.8, 2.8)]), .8, .7); put(O, A.crackle(secs(6.8), 3, .2) if False else np.zeros(10), 0)
    pads(M, [('Am', 3.3), ('F', 3.3), ('C', 3.2), ('G', 3.0), ('Am', 3.6), ('Dm', 3.6), ('F', 2.6), ('E5', 2.6)], t[1], 1700, .55)
    beat = .46; seq = T1 + T2 + [(None, 1)] + T3 + T1 + T2 + [(None, 1)] + T3
    put(M, melody(seq, beat, lambda f: saz(f, 3, .55), 1.0, 1), t[1] + .7)
    for i in range(int(24 / (beat * 2))): put(M, saz(110, 3, .2), t[1] + .7 + i * beat * 2, .35, -.35); put(M, saz(164.81, 3, .2), t[1] + .7 + (i + .5) * beat * 2, .18, .3)
    put(O, bell([1.4], .8, 196), t[1], .5); put(O, kids(5.5), t[2] + .2, .5); put(M, boom(.7), t[-1] + .1); put(M, key(110, 6, .8), t[-1] + .2, 1.2)


def kids(d):
    """Uzaktan çocuk sesleri: kısa, yükselip alçalan ünlemler."""
    o = np.zeros((secs(d), 2)); t = .1
    while t < d - .6:
        m = secs(rng.uniform(.16, .42)); tt = np.linspace(0, 1, m); f0 = rng.uniform(420, 640); fr = f0 * (1 + .25 * np.sin(np.pi * tt)); ph = np.cumsum(fr) / SR
        s = sum(np.sin(2 * np.pi * k * ph) / k for k in range(1, 9)); s = bp(s, 700, 1200) + bp(s, 2200, 3200) * .5
        put(o, s * np.hanning(m) * .16, t, rng.uniform(.4, 1), rng.uniform(-.7, .7)); t += rng.uniform(.12, .6)
    return hall(o, 1.5, .5)


def m_itiraf(F, O, M):
    S = F['planlar']; t = [s['t0'] for s in S]; put(M, boom(.8), .3); put(O, bell([.3, 1.5, 2.7, 3.9], .05), t[1], .85); bridge_fx(O, S, 2, False)
    pads(M, [('A5', t[4] - t[1]), ('E5', S[4]['d'])], t[1], 700, .9); put(M, cello([(110, 2.2), (116.5, 2.0), (110, 2.4), (103.8, 2.6), (110, 2.4)]), t[2], .75)
    put(M, heart(t[5] - t[3] + .9, 92, .9), t[3]); put(M, riser(3.2, .9), t[5] - 2.2); put(M, boom(1.3), t[5] + 1.0)
    put(M, strings((880, 932, 987), 2.6, .6, .3, 3500, .35), t[5]); put(O, steps(3.0, 5.2, .22), t[7] + 1.3); pads(M, [('Dm', 4.2), ('A5', 4.4)], t[7], 900, .85); put(M, cello([(146.8, 1.6), (130.8, 1.4), (123.5, 1.2), (110, 4.0)]), t[7] + .2, .85); put(M, boom(.8), t[8] + .7)


def m_mektup(F, O, M):
    S = F['planlar']; t = [s['t0'] for s in S]; put(M, boom(.8), .3); put(O, bell([.3, 1.5, 2.7, 3.9], .35), t[1], .9); bridge_fx(O, S, 2, True)
    pads(M, [('Am', S[1]['d']), ('Fmaj', S[2]['d'] + S[3]['d']), ('E5', S[4]['d'])], t[1], 900, .9); put(M, cello([(220, 2.0), (247, 1.0), (261.6, 2.4), (246.9, 1.2), (220, 2.6), (196, 2.0), (207.7, 3.0)]), t[1] + .6, .85)
    put(M, heart(t[5] - t[3] + .9, 96, .9), t[3]); put(M, riser(3.2, 1.0), t[5] - 2.2); put(M, boom(1.4), t[5] + 1.0); put(M, strings((880, 932, 987), 2.6, .6, .3, 3500, .35), t[5])
    put(O, steps(1.0, 5.4, .25), t[7]); put(O, hall(st(splash(1.0)), 2.4, .4), t[7] + 2.35, .85); pads(M, [('Dm', 3.8)], t[7], 1500, 1.0); put(M, cello([(293.7, .9), (329.6, .9), (349.2, 2.2)]), t[7], .9)
    pads(M, [('Fmaj', 3.2), ('C', 3.2), ('Dm', 2.6), ('Am', 4.6)], t[8], 1500, .85); put(M, melody(T1, .56, lambda f: key(f, 6, .55), .9, 2), t[8] + .4); put(M, melody(T3, .62, lambda f: key(f, 6, .5), .9, 1), t[9] + .4); put(M, cello([(220, 1.8), (246.9, .9), (261.6, 1.8), (220, 2.4)]), t[9] + .4, .6)


def m_nazli(F, O, M):
    S = F['planlar']; t = [s['t0'] for s in S]; put(O, bell([.2, 1.5, 2.8, 4.1], .95), t[1], .7)
    pads(M, [('Am', 5.8), ('Fmaj', 5.0), ('Dm', 4.0), ('A5', 4.0), ('Fmaj', 5.4), ('Am', 5.6)], t[1], 1200, .8)
    put(M, st(A.hum_voice([(U[k], b * .62) for k, b in T1], 1.0)), t[1] + 1.2, .05); put(M, melody(T2 + [(None, 1)] + T1, .74, lambda f: key(f, 6, .4), .85, 1), t[2] + .3); put(M, cello([(220, 2.0), (196, 1.4), (174.6, 2.6), (164.8, 2.6), (146.8, 2.6), (164.8, 3.6)]), t[3] + 1, .75)
    n = secs(5.6); q = np.arange(n) / SR; eng = lp(np.sign(np.sin(2 * np.pi * 11 * q)) * np.sin(2 * np.pi * 47 * q) + .5 * white(n), 240) * fade(n, .6, 2.6); put(O, eng, t[5], .16); put(M, melody(T3, .66, lambda f: key(f, 6, .5), .85, 1), t[5])


def m_gun5_son(F, O, M):
    S = F['planlar']; pads(M, [('A5', 6.4), ('Dm', 6.2), ('Fmaj', 5.8), ('Am', 4.4)], .3, 760, .85); put(M, cello([(110, 2.6), (103.8, 1.6), (110, 3.0)]), 1.0, .7)
    put(O, A.creak(1.0, .5), S[1]['t0'] + 1.2, .5); put(O, A.creak(1.2, .4), S[1]['t0'] + 3.4, .4)
    for i in range(4): k = secs(.5); put(O, lp(river(k, 6), 1400) * np.hanning(k), S[2]['t0'] + .3 + i * 1.5, .9)
    put(M, melody([('la', 2), (None, 2), ('la', 2), (None, 1), ('sol_', 2), ('la', 3)], .9, lambda f: key(f, 6, .35), .9, 1), S[1]['t0'] + .4); put(M, key(110, 6, .8), S[-1]['t0'] + .2, 1.2)


def m_gun6_son(F, O, M):
    S = F['planlar']; pads(M, [('A5', 5.6), ('E5', 5.8), ('Dm', 5.6), ('A5', 4.6)], .2, 1100, 1.0); L = S[-1]['t0']
    for i in range(int(L / 1.2)): put(M, boom(.30 + .25 * i / 14), .4 + i * 1.2)
    put(M, cello([(110, 1.2), (130.8, 1.2), (123.5, 1.2), (116.5, 1.2), (110, 2.4), (146.8, 1.2), (138.6, 1.2), (130.8, 2.4), (123.5, 1.2), (110, 3)]), .6, 1.0)
    put(O, bell([1.0, 3.2], .3), S[1]['t0'], .35); put(M, riser(3.4, .8), L - 3.4); put(M, boom(1.2), L + .05); put(M, key(110, 6, .8), L + .2, 1.2)


def m_son_can(F, O, M):
    S = F['planlar']; t = [s['t0'] for s in S]; put(O, bell([.9 + i * 1.3 for i in range(9)], .12), 0, .95)
    pads(M, [('Am', 4.4), ('Fmaj', 4.4), ('C', 4.2), ('G', 4.2), ('Am', 3.0)], .8, 1500, .85); put(M, cello([(220, 2.4), (246.9, 1.4), (261.6, 3.0), (293.7, 1.4), (261.6, 1.4), (246.9, 1.4), (220, 4.0)]), 2.0, .85)
    put(M, melody(T2, .8, lambda f: key(f, 6, .5), .9, 2), t[2] + .4)
    pads(M, [('F', 3.6), ('C', 3.6), ('G', 3.6), ('Am', 4.6)], t[3], 2300, .95); b = .46; put(M, melody(T1 + T2 + T3, b, lambda f: saz(f, 3, .6), 1.0, 1), t[3] + .8); put(M, cello([(261.6, 2.0), (293.7, 1.2), (329.6, 3.2), (293.7, 1.2), (261.6, 1.4), (246.9, 1.2), (220, 4.0)]), t[3] + 1.0, .75); put(O, steps(6.2, 1.7, .08), t[3])
    pads(M, [('Fmaj', 4.0), ('Am9', 4.2), ('A5', 6.6), ('Am', 5.2)], t[5], 1100, .8); put(M, melody(T1, .78, lambda f: key(f, 7, .45), .9, 2), t[5] + 1.0); put(O, bell([1.6, 5.2], 1.0, 131), t[6], .5); put(M, melody(T2, .95, lambda f: key(f, 7, .4), .9, 1), t[6] + 1.4); put(M, key(110, 6, .8), t[7] + .2, 1.2); put(M, key(220, 6, .5), t[7] + 1.2, .8)


def m_son_kuru(F, O, M):
    S = F['planlar']; t = [s['t0'] for s in S]
    if F['baslik'] == 'Söylenmeyen': put(O, bell([.9 + i * 1.3 for i in range(6)], .15), 0, .85)
    pads(M, [('Dm', 5.0), ('Am', 5.0), ('Fmaj', 5.0), ('E5', 5.0), ('Am', 5.6)], .4, 1100, .85); put(M, cello([(146.8, 2.4), (130.8, 1.4), (123.5, 1.4), (110, 3.4), (98, 1.8), (110, 4.0)]), 1.2, .8)
    put(M, melody([('la', 1.5), ('si', 1), ('do', 2), ('si', 1.5), ('sol_', 4)], .85, lambda f: key(f, 6, .4), .9, 1), t[1] + .4); put(M, melody(T2, .85, lambda f: key(f, 6, .4), .9, 2), t[2] + .8); put(M, key(110, 6, .8), t[3] + .2, 1.2)


def m_son_sinyal(F, O, M):
    S = F['planlar']; t = [s['t0'] for s in S]; n = secs(5.6); put(O, np.stack([river(n, 4), river(n, 4)], 1) * fade(n, .2, .2)[:, None], 0); put(M, riser(3.5, .9), t[1] - 3.5); put(M, heart(5.2, 108, .8), .2)
    put(O, hall(st(splash(1)), 2, .4), t[1] - .1, .9); put(M, boom(1.3), t[1]); pads(M, [('A5', 6.4), ('Fmaj', 7.0), ('Dm', 4.0), ('Am', 6.0)], t[1], 620, 1.0)
    put(O, A.phone_buzz(.5), t[1] + 1.0, .35); put(M, melody(T3, .95, lambda f: key(f, 7, .35), .95, 1), t[2] + .4); put(M, cello([(146.8, 2.4), (130.8, 1.6), (110, 4.4)]), t[3] + .4, .7); put(M, key(110, 6, .8), t[4] + .2, 1.2)


MUSIC = {'prolog': m_prolog, 'gun1_son': m_gun1_son, 'gun2_son': m_gun2_son, 'gun3_son': m_gun3_son, 'gun4_son': m_yaz87, 'itiraf': m_itiraf, 'mektup': m_mektup, 'nazli': m_nazli, 'gun5_son': m_gun5_son,
         'gun6_son': m_gun6_son, 'son_can': m_son_can, 'son_kuru': m_son_kuru, 'son_eksik': m_son_kuru, 'son_sinyal': m_son_sinyal}


def master(x, target=.13):
    x = np.stack([hp(x[:, c], 28) - .38 * lp(x[:, c], 160) + .30 * bp(x[:, c], 700, 5200) for c in (0, 1)], 1)   # telefon hoparlörü için denge
    env = np.sqrt(np.stack([lp(x[:, c] ** 2, 3, 1) for c in (0, 1)], 1).mean(1).clip(1e-9)); thr = .16
    x = x * np.minimum(1, (thr / env) ** .45)[:, None]
    rms = np.sqrt((x ** 2).mean()); x *= target / rms
    return np.tanh(x * 1.05) * .92


def loops(out):
    """Vadi görünümünün ortam döngüleri ve 21:10 çanı."""
    d = 24.0
    for k, env, lvl in (('vadi_gun', 'gun', -.6), ('vadi_gece', 'gece', -.6), ('vadi_firtina', 'firtina', 5.4)):
        x = bed({'planlar': [{'t0': 0, 'd': d + 1, 'env': env, 'lvl': lvl, 'black': False, 'under': False, 'flash': [6, 15] if env == 'firtina' else None}], 'sure': d + 2}); n = secs(d); m = secs(1.5)
        y = x[m - m:n].copy(); w = np.sin(np.linspace(0, np.pi / 2, m))[:, None]; y[:m] = x[secs(.5):secs(.5) + m] * w + x[n:n + m] * w[::-1]
        save(out / f'{k}.ogg', master(y, .07), 56)
    t = [.6 + i * 1.15 for i in range(9)]; t += [t[-1] + 3.2 + i * 1.15 for i in range(10)]; save(out / 'vadi_can.ogg', master(bell(t, .45), .10), 64)


def save(path, x, kb):
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        wavfile.write(f.name, SR, (x * 32767).astype(np.int16)); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f.name, '-c:a', 'libopus', '-b:a', f'{kb}k', str(path)], check=True)


def main():
    out = ROOT / 'www/sinema'
    if sys.argv[1:] in ([], ['vadi']): loops(out)
    if sys.argv[1:] == ['vadi']: return
    pick = sys.argv[1:] or list(INFO)
    for k in pick:
        F = INFO[k]; n = secs(F['sure']); O = bed(F)[:n]; M = np.zeros((n, 2)); MUSIC[k](F, O, M)
        x = O * .95 + hall(M, 3.4, .42); x *= fade(n, .25, 1.3)[:, None]; x = master(x)
        with tempfile.NamedTemporaryFile(suffix='.wav') as f:
            wavfile.write(f.name, SR, (x * 32767).astype(np.int16)); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f.name, '-c:a', 'libopus', '-b:a', '80k', str(out / f'{k}.ogg')], check=True)
        print(k, F['sure'], 'tepe %.2f' % np.abs(x).max(), 'rms %.3f' % np.sqrt((x ** 2).mean()), flush=True)
    meta = {k: {'baslik': F['baslik'], 'ses': f'sinema/{k}.ogg', 'kapak': f'sinema/k_{k}.jpg', 'sure': F['sure'], 'yazi': [c for s in F['planlar'] for c in s['caps']]} for k, F in INFO.items()}
    (out / 'sinema.json').write_text(json.dumps(meta, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    main()
