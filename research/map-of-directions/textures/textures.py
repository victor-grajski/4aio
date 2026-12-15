#!/usr/bin/env python3
"""tx_textures: a catalogue of the "third deck" layer. Eight texture MATERIALS, 16 s each, all synthesised (numpy + common/dsp.py).

  run:  python3 /home/user/map/a/tx_textures/textures.py [family ...]      (no argument = all eight)
        python3 /home/user/map/a/tx_textures/textures.py --check           (only measure and draw what is already rendered)
  out:  /home/user/map/out/tx_textures/<family>_solo.wav   the texture alone, about -20 LUFS
        /home/user/map/out/tx_textures/<family>_bed.wav    the same texture over the plain bed, texture UNDER[family] dB under the bed
        /home/user/map/out/tx_textures/bed_only.wav        the bed: 132 BPM, kick on F1 (43.65 Hz), dark rumble, soft off-beat hat, about -15 LUFS

Shared rules for every texture (function finish): 3 s fade in, 3 s fade out, fourth-order high-pass near 200 Hz (the low end belongs to the
kick and bass), a broad dip of a few dB centred on 3.2 kHz (nothing harsh at 2-5 kHz), left and right made from different random material (wide).
Anything with a pitch is tuned from ROOT (F1): change ROOT and the tonal families (metal, glass, swell, machine, the ghost voices and the
field's car) follow. air and dust have no pitch at all. Nothing is locked to a tempo (dust's returning cluster is every 1.8 s on purpose).

  air      pink noise through a band-pass that opens on the inhale and closes on the exhale (three 4 s breaths), plus a faint top above 7 kHz
  dust     random clicks (Poisson, free time), fine crackle, soft pops, a small click cluster that returns every 1.8 s (a record turning), surface hiss
  metal    inharmonic modal bank on F3: a few soft strikes plus a noise "bow", left and right banks detuned, mostly a long dark reverb
  glass    pairs of pure sines above 5.5 kHz (F Ab Bb C Eb), each pair 0.7-6 Hz apart so it beats, each pair fading in and out on its own
  ghost    three murmuring voices: pulse train + breath through three gliding vowel formants in syllable rhythm, no words, mostly reverb
  field    a place: rain (dense drops), wind whistling through a gap (a narrow band that rises with each gust), one distant car passing
           left to right (its engine glides through the root), room tone
  swell    F and C notes (F4 C5 F5 C6) with decaying envelopes, reverbed, then the whole thing reversed (they grow and stop), then a forward tail
  machine  electrical: hum comb on F2 (harmonics from 174.6 Hz up), faint buzz, relay double-clacks, three servo glides
"""
import os, sys
import numpy as np
sys.path.insert(0, '/home/user/map/common')
import dsp
from dsp import SR, lowpass, highpass, bandpass, svf, onepole, modal, reverb, softclip, place, follower

OUT = '/home/user/map/out/tx_textures'
DUR = 16.0
N = int(DUR * SR)
T = np.arange(N) / SR
BPM = 132.0
ROOT = 43.654            # F1. F2 87.31, F3 174.61, F4 349.23, C5 523.25. (G1 = 48.999 for a2_toneloop, E1 = 41.203 for a3_beating)
SOLO_LUFS = -20.0
BED_LUFS = -15.0
PEAK_DB = -1.5
# how far under the bed each texture sits (dB, loudness to loudness). Low-mid materials are masked more by the rumble so they sit a little
# higher; high thin materials (glass, dust) stand in an empty part of the spectrum so they sit lower.
HISS = 0.6              # dust: level of the continuous surface hiss against the clicks (rms to rms)
UNDER = {'air': 12.0, 'dust': 13.0, 'metal': 11.0, 'glass': 14.0, 'ghost': 11.0, 'field': 12.0, 'swell': 11.0, 'machine': 12.0}

# ----------------------------------------------------------------------------------------------------------------- helpers
def white(rng, n=N): return rng.standard_normal(n)
def pink(rng, n=N, tilt=1.0):
    X = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR); f[0] = f[1]
    x = np.fft.irfft(X / f ** (tilt / 2), n); return x / (x.std() + 1e-12)
def slow(rng, lo_s, hi_s, k=3, n=N):
    """smooth random curve, about -1..1: k sines with periods between lo_s and hi_s seconds and random phases"""
    t = np.arange(n) / SR; y = np.zeros(n)
    for _ in range(k): y += np.sin(2 * np.pi * t / rng.uniform(lo_s, hi_s) + rng.uniform(0, 2 * np.pi))
    return y / (k ** 0.6)
def smoothstep(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
def fades(n=N, a=3.0, b=3.0):
    e = np.ones(n); na = int(a * SR); nb = int(b * SR)
    e[:na] = 0.5 - 0.5 * np.cos(np.pi * np.arange(na) / na); e[-nb:] = 0.5 + 0.5 * np.cos(np.pi * np.arange(nb) / nb); return e
def hp4(x, hz): return highpass(highpass(x, hz), hz)
def lp4(x, hz): return lowpass(lowpass(x, hz), hz)
def dip(x, hz=3200.0, db=-5.0, q=0.8): return x - (1 - 10 ** (db / 20)) * bandpass(x, hz, q)
def pan(x, p):
    """equal power, p -1 (left) .. +1 (right), p may be an array"""
    a = (np.asarray(p) + 1) * np.pi / 4; return x * np.cos(a), x * np.sin(a)
def rms(x): return float(np.sqrt(np.mean(np.square(x))) + 1e-12)
def norm(x): return x / rms(x)
def clicks(rng, rate, sigma=0.6, cap=3.0, n=N):
    """stereo impulse trains: Poisson events at rate (events/s, number or curve), log-normal sizes capped at cap x the median (no freak
    peaks), random sign, each event with its own pan (pans lean to the sides: wide)"""
    hit = rng.random(n) < (np.broadcast_to(rate, (n,)) / SR); idx = np.flatnonzero(hit); m = len(idx)
    a = np.minimum(rng.lognormal(0, sigma, m), cap) * rng.choice([-1.0, 1.0], m); p = rng.beta(0.55, 0.55, m) * np.pi / 2
    L = np.zeros(n); R = np.zeros(n); L[idx] = a * np.cos(p); R[idx] = a * np.sin(p); return L, R
def pulse_train(f, width=0.08):
    """band-limited-ish pulse train (Gaussian pulse once a period); f in Hz, number or curve"""
    ph = np.cumsum(np.broadcast_to(f, (N,)) / SR) % 1.0; return np.exp(-0.5 * ((ph - 0.5) / width) ** 2)

# loudness (BS.1770 K weighting done in the frequency domain, gated) and true peak (4x oversampling), numpy only
def _kweight(x):
    n = len(x); X = np.fft.rfft(x); s = 2j * np.pi * np.fft.rfftfreq(n, 1 / SR)
    w0 = 2 * np.pi * 1681.97; Q = 0.70718; Vh = 10 ** (3.99984 / 20); Vb = Vh ** 0.4996667
    shelf = (Vh * s * s + Vb * s * w0 / Q + w0 * w0) / (s * s + s * w0 / Q + w0 * w0)
    w1 = 2 * np.pi * 38.135; Q1 = 0.50033; hp = s * s / (s * s + s * w1 / Q1 + w1 * w1)
    return np.fft.irfft(X * shelf * hp, n)
def lufs(L, R):
    l = _kweight(L); r = _kweight(R); blk = int(0.4 * SR); hop = blk // 4
    cs = np.concatenate([[0], np.cumsum(l * l + r * r)]); st = np.arange(0, len(l) - blk + 1, hop)
    z = (cs[st + blk] - cs[st]) / blk; lk = -0.691 + 10 * np.log10(z + 1e-20)
    z = z[lk > -70]
    if len(z) == 0: return -100.0
    z2 = z[(-0.691 + 10 * np.log10(z)) > (-0.691 + 10 * np.log10(z.mean()) - 10)]
    return float(-0.691 + 10 * np.log10(z2.mean()))
def true_peak_db(L, R):
    pk = 0.0
    for x in (L, R):
        X = np.fft.rfft(x); y = np.fft.irfft(X, 4 * len(x)) * 4; pk = max(pk, float(np.abs(y).max()))
    return 20 * np.log10(pk + 1e-12)
def to_lufs(L, R, target):
    g = 10 ** ((target - lufs(L, R)) / 20); return L * g, R * g
def finish(L, R, hp=200.0, dip_db=-5.0, lp=None):
    """the shared last stage of every texture"""
    L = hp4(L, hp); R = hp4(R, hp)
    if dip_db: L = dip(L, db=dip_db); R = dip(R, db=dip_db)
    if lp: L = lowpass(L, lp); R = lowpass(R, lp)
    e = fades(); return L * e, R * e

# ----------------------------------------------------------------------------------------------------------------- the eight
def air(rng):
    """slow breathing filtered noise: one soft band that opens and closes, three breaths of 4 s (peaks at 4, 8, 12 s)"""
    out = []
    for ch in range(2):
        tt = T - 0.30 * ch                                         # the right side breathes a third of a second later
        ph = (tt / 4.0) % 1.0
        ph = np.where(ph < 0.58, 0.5 * ph / 0.58, 0.5 + 0.5 * (ph - 0.58) / 0.42)   # slow inhale, quicker exhale
        b = 0.5 + 0.5 * np.cos(2 * np.pi * ph)                    # 1 at 0, 4, 8, 12, 16 s
        b = onepole(b, 3.0); drift = slow(rng, 9, 17, 2) * 0.12
        fc = 460.0 * 2 ** (1.6 * b + drift)                        # 460 Hz closed .. about 1.4 kHz open
        src = pink(rng)
        body = svf(svf(src, fc, 0.9, 'bp'), fc * 1.15, 0.9, 'bp') * (0.14 + 0.86 * b ** 1.3)     # two in a row: a clear band, little spill below it
        throat = svf(pink(rng), fc * 1.9, 0.8, 'bp') * (0.1 + 0.9 * b ** 2) * 0.22
        top = highpass(white(rng), 7500) * (0.15 + 0.85 * b ** 2) * 0.05
        out.append(body + throat + top)
    return finish(out[0], out[1], hp=190.0, dip_db=-5.0)

def dust(rng):
    """granular clicks and crackle: discrete events in free time, nothing continuous except a faint surface hiss"""
    dens = 0.55 + 0.45 * np.sin(np.pi * T / DUR) ** 2 + 0.2 * slow(rng, 4, 9, 2)      # busier in the middle
    dens = np.clip(dens, 0.25, 1.4)
    L = np.zeros(N); R = np.zeros(N)
    # fine crackle: tiny bright grains, few enough to be heard one by one
    cl, cr = clicks(rng, 48 * dens, 0.6, 3.0)
    L += bandpass(cl, 6300, 1.8) + 0.6 * bandpass(cl, 9000, 2.0); R += bandpass(cr, 6300, 1.8) + 0.6 * bandpass(cr, 9000, 2.0)
    # ticks: fewer, bigger, woody (they ring a few milliseconds: resonances near 1.25 kHz and 640 Hz), and a few glassy ones up top
    for hz, q, rate, g in ((1250, 4.5, 9, 2.6), (640, 5.0, 4.5, 3.6), (9800, 2.5, 5, 0.5)):
        cl, cr = clicks(rng, rate * dens, 0.6, 2.8); L += bandpass(cl, hz, q) * g; R += bandpass(cr, hz, q) * g
    # pops: rare soft thuds
    cl, cr = clicks(rng, 0.9, 0.4, 2.0); L += bandpass(cl, 380, 2.2) * 5.0; R += bandpass(cr, 380, 2.2) * 5.0
    # the record turning: one fixed cluster of 7 clicks that returns every 1.8 s (33 1/3 rpm), a little different each turn
    rev = 1.8; offs = np.sort(rng.uniform(0, 0.5, 7)); amp = np.minimum(rng.lognormal(0.2, 0.4, 7), 2.5); pn = rng.uniform(0.15, 1.4, 7)
    gl = np.zeros(N); gr = np.zeros(N)
    for k in range(int(DUR / rev) + 1):
        for o, a, p in zip(offs, amp, pn):
            i = int((k * rev + 0.2 + o) * SR)
            if i < N: j = a * rng.uniform(0.6, 1.2); gl[i] += j * np.cos(p); gr[i] += j * np.sin(p)
    L += (bandpass(gl, 1650, 3.5) + 0.5 * bandpass(gl, 7000, 2.0)) * 1.6; R += (bandpass(gr, 1650, 3.5) + 0.5 * bandpass(gr, 7000, 2.0)) * 1.6
    # surface hiss, swishing once a turn
    sw = 0.75 + 0.25 * np.sin(2 * np.pi * T / rev)
    g = HISS * max(rms(L), rms(R))                                  # the hiss is the floor the grains stand on (and keeps the crest sane)
    L += norm(dip(lowpass(highpass(pink(rng), 1500), 9000), 3300, -9, 0.7)) * g * sw; R += norm(dip(lowpass(highpass(pink(rng), 1500), 9000), 3300, -9, 0.7)) * g * sw
    s = max(np.percentile(np.abs(L), 99.65), np.percentile(np.abs(R), 99.65))
    L = softclip(L / s, 1.6); R = softclip(R / s, 1.6)              # the biggest clicks are rounded off, not clipped
    return finish(L, R, hp=220.0, dip_db=-7.0)

def metal(rng):
    """inharmonic modal resonance: a sheet of metal a long way off, struck softly now and then and bowed with noise"""
    f3 = ROOT * 4
    ratios = np.array([1.0, 1.19, 1.506, 2.0, 2.514, 2.662, 3.011, 3.43, 4.166, 4.93, 5.433, 6.796, 8.21, 9.7, 11.4, 13.9])
    out = []; strikes_t = np.array([1.1, 3.9, 6.2, 8.8, 11.1, 13.3])
    for ch in range(2):
        fr = f3 * ratios * (1 + rng.uniform(-0.0025, 0.0025, len(ratios)))      # left and right banks a hair apart: slow beating, width
        t60 = 1.2 + 9.0 / (1 + (fr / 520.0) ** 1.3)
        g = 2 * np.sin(2 * np.pi * fr / SR) * ratios ** -0.55 * rng.uniform(0.6, 1.2, len(ratios))   # undo the resonator's 1/sin(w) gain
        exc = np.zeros(N)
        for i, st in enumerate(strikes_t):
            if (i + ch) % 3 == 2: continue                                       # some strikes ring one side only
            n = int(0.012 * SR); b = lowpass(rng.standard_normal(n) * np.hanning(n), 1400.0)
            place(exc, b, (st + rng.uniform(0, 0.05)) * SR, rng.uniform(0.5, 1.0))
        struck = modal(exc, fr, t60, g)
        bow_env = smoothstep(0.5 + 0.7 * slow(rng, 5, 11, 2)) ** 1.5
        bow = modal(lowpass(pink(rng), 2500) * bow_env, fr, t60 * 0.35, g * (ratios > 1.4))
        out.append(norm(struck) * 1.0 + norm(bow) * 0.55)
    wl, wr = reverb(out[0] + out[1], 5.0, bright=0.12, predelay=0.045, seed=11, width=1.0)
    k = rms(out[0]) / rms(wl)
    L = 0.30 * out[0] + 0.85 * k * wl; R = 0.30 * out[1] + 0.85 * k * wr
    return finish(L, R, hp=165.0, dip_db=-4.0, lp=4200.0)

def glass(rng):
    """high beating sine partials: pure tones, no noise at all. Each partial is a pair a few Hz apart, one mostly left, one mostly right"""
    f = ROOT
    notes = [(f * 128, 1.0), (f * 128 * 1.18921, 0.9), (f * 128 * 1.33484, 0.7), (f * 192, 0.8), (f * 128 * 1.7818, 0.65), (f * 256, 0.5),   # F8 Ab8 Bb8 C9 Eb9 F9
             (f * 24, 0.22), (f * 32, 0.20)]                                                                        # C6 F6: a little body
    L = np.zeros(N); R = np.zeros(N)
    for i, (hz, g) in enumerate(notes):
        hz *= 1 + rng.uniform(-0.004, 0.004); d = rng.uniform(0.7, 6.0) if hz > 4000 else rng.uniform(0.4, 1.5)
        e = smoothstep(0.42 + 0.75 * slow(rng, 3.5, 8.5, 2)) ** 1.5            # each pair comes and goes on its own
        vib = 1 + 0.0006 * slow(rng, 2, 5, 2)
        a = np.sin(2 * np.pi * np.cumsum(hz * vib) / SR + rng.uniform(0, 6.28)); b = np.sin(2 * np.pi * np.cumsum((hz + d) * vib) / SR + rng.uniform(0, 6.28))
        L += g * e * (a + 0.35 * b); R += g * e * (b + 0.35 * a)
    wl, wr = reverb(L + R, 2.2, bright=1.0, predelay=0.02, seed=5)
    k = rms(L) / rms(wl); L = L + 0.5 * k * wl; R = R + 0.5 * k * wr
    return finish(L, R, hp=600.0, dip_db=-3.0)

def ghost(rng):
    """formant-filtered murmur: three distant voices, syllables and phrases but no words. The voices speak around C3, F3 and G3
    (pitch wanders by a semitone or so, as in speech, so it is not heard as a note, but what pitch there is sits in key)"""
    vowels = np.array([[700, 1150, 2500], [450, 1900, 2550], [300, 2200, 2900], [480, 850, 2500], [330, 800, 2300], [500, 1500, 2500], [260, 1100, 2300]], float)
    L = np.zeros(N); R = np.zeros(N)
    for v, (f0b, pn, t_in, t_out, size) in enumerate(((ROOT * 3, -0.75, 0.5, 11.5, 1.0), (ROOT * 4, 0.7, 3.0, 15.5, 0.92), (ROOT * 4.5, 0.05, 6.0, 14.0, 0.86))):
        F = np.zeros((3, N)); amp = np.zeros(N); f0 = np.full(N, f0b); t = t_in
        while t < t_out:
            nsyl = rng.integers(3, 8); decl = 1.0
            for s in range(nsyl):
                d = rng.uniform(0.13, 0.33); i0 = int(t * SR); i1 = min(N, int((t + d) * SR))
                if i0 >= N: break
                vw = vowels[rng.integers(0, len(vowels))] / size
                F[:, i0:i1] = vw[:, None]; f0[i0:i1] = f0b * decl * rng.uniform(0.94, 1.08)
                amp[i0:i1] = np.sin(np.pi * np.linspace(0, 1, i1 - i0)) ** 0.7 * rng.uniform(0.45, 1.0) * (0.35 if vw[0] < 280 / size else 1.0)
                decl *= 0.975; t += d * rng.uniform(1.0, 1.15)
            t += rng.uniform(0.35, 1.1)                                          # a pause between phrases
        idx = np.maximum.accumulate(np.where(F[0] > 0, np.arange(N), 0)); F = F[:, idx]; F[:, F[0] == 0] = vowels[5][:, None] / size   # hold the last vowel through pauses
        F = np.stack([onepole(onepole(F[k], 14.0), 14.0) for k in range(3)]); amp = onepole(onepole(amp, 22.0), 22.0); f0 = onepole(f0, 9.0)
        f0 = f0 * (1 + 0.012 * np.sin(2 * np.pi * 5.1 * T + v))
        src = (pulse_train(f0, 0.07) - 0.17) * 1.0 + pink(rng) * 0.22          # voiced pulse plus breath
        y = svf(src, F[0], 7.0, 'bp') * 0.8 + svf(src, F[1], 9.0, 'bp') * 1.0 + svf(src, F[2], 10.0, 'bp') * 0.3
        y = y * amp; l, r = pan(norm(y), pn); L += l; R += r
    wl, wr = reverb(L + R, 3.4, bright=0.22, predelay=0.035, seed=23)
    k = rms(L + R) / rms(wl + wr)
    L = 0.22 * L + 1.0 * k * wl; R = 0.22 * R + 1.0 * k * wr                    # mostly room: far away
    return finish(L, R, hp=250.0, dip_db=-5.0, lp=5200.0)

def field(rng):
    """a place rather than a sound: rain, gusting wind, one distant car, room tone. All noise."""
    gust = smoothstep(0.5 + 0.55 * slow(rng, 3.5, 7.5, 3))                      # 0..1
    rain_amt = 0.55 + 0.45 * smoothstep(0.5 + 0.5 * slow(rng, 6, 12, 2))
    L = np.zeros(N); R = np.zeros(N)
    # rain: dense tiny drops in nine overlapping pitch regions (none between 2.4 and 4.8 kHz), different drops left and right
    for hz in (1250, 1700, 2250, 5000, 5900, 6900, 8100, 9500, 11200):
        cl, cr = clicks(rng, 230 * rain_amt, 0.45, 2.2); g = 0.6 if hz < 3000 else (5600.0 / hz) ** 0.5
        L += bandpass(cl, hz * rng.uniform(0.96, 1.04), 2.2) * g; R += bandpass(cr, hz * rng.uniform(0.96, 1.04), 2.2) * g
    # heavier drops on a sill: sparse, lower, each ringing a few milliseconds
    for hz, q in ((640, 14.0), (930, 18.0), (1280, 16.0)):
        cl, cr = clicks(rng, 6.0 * rain_amt, 0.4, 2.0); L += bandpass(cl, hz, q) * 5.0; R += bandpass(cr, hz, q) * 5.0
    L = softclip(norm(L) / 4.0, 1.2) * 4.0 * 0.45; R = softclip(norm(R) / 4.0, 1.2) * 4.0 * 0.45     # rain: crest held to about 4x rms
    # wind through a gap: a narrow whistling band whose pitch and level rise with each gust (a wandering line, not a broad breath)
    for ch in range(2):
        g = np.roll(gust, int(0.4 * SR) * ch); fc = 520.0 * 2 ** (0.95 * g + 0.08 * slow(rng, 1.2, 2.6, 2))
        w = svf(pink(rng), fc, 7.0, 'bp') * (0.12 + 0.88 * g ** 1.5) + svf(pink(rng), fc * 0.5, 1.0, 'bp') * 0.05 * (0.3 + 0.7 * g)
        if ch == 0: L += norm(w) * 0.6
        else: R += norm(w) * 0.6
    # one distant car: low road noise swelling and passing from left to right around 8.5 s, tyre hiss in the middle, engine with a doppler fall
    env = np.exp(-0.5 * ((T - 8.5) / 2.3) ** 2); pos = np.tanh((T - 8.5) / 2.5) * 0.85
    road = lp4(pink(rng, tilt=1.6), 420.0) * env
    tyre = bandpass(white(rng), 1150.0, 0.7) * np.exp(-0.5 * ((T - 8.5) / 1.2) ** 2) * 0.5
    eng = lowpass(pulse_train(2 * ROOT * (1 - 0.03 * np.tanh((T - 8.5) / 1.4)), 0.12) - 0.3, 520.0) * env * 0.5      # doppler glide THROUGH the root: in tune as it passes
    car = norm(road) * 1.0 + norm(tyre) * 0.22 + norm(eng) * 0.2
    cl, cr = pan(car, pos); L += cl * 1.5; R += cr * 1.5
    # room tone
    L += lp4(pink(rng), 520.0) * 0.16; R += lp4(pink(rng), 520.0) * 0.16
    return finish(L, R, hp=200.0, dip_db=-6.0)

def swell(rng):
    """reversed-sounding tonal swells: F and C, decaying notes into a long reverb, reversed, then a forward tail"""
    f4 = ROOT * 8; c5 = ROOT * 12; f5 = ROOT * 16; c6 = ROOT * 24
    plan = [(5.2, (f4, f5), -0.55, 1.0), (9.4, (c5,), 0.6, 0.9), (13.3, (f4, c5, c6), 0.0, 1.0)]        # (time the swell stops, notes, pan, gain)
    L = np.zeros(N); R = np.zeros(N)
    for k, (t_end, notes, pn, g) in enumerate(plan):
        dry = np.zeros(N); n = int(4.5 * SR); t = np.arange(n) / SR
        for hz in notes:
            y = np.zeros(n)
            for det in (-0.0028, 0.0, 0.0031):
                for h in range(1, 9):
                    y += np.sin(2 * np.pi * hz * (1 + det) * h * t + rng.uniform(0, 6.28)) / h ** 1.45 * np.exp(-t * h * 0.3)
            y *= 10 ** (-3 * t / 3.6); y[:int(0.02 * SR)] *= np.linspace(0, 1, int(0.02 * SR))
            place(dry, y, (DUR - t_end) * SR, 1.0 / len(notes))                 # written in reversed time
        wl, wr = reverb(dry, 5.0, bright=0.3, predelay=0.0, seed=31 + k)
        kk = rms(dry) / rms(wl); a = (dry * 0.5 + wl * kk)[::-1]; b = (dry * 0.5 + wr * kk)[::-1]                # now it grows and stops
        al, ar = pan(1.0, pn); L += a * al * g * 1.3 + b * 0.25 * g; R += b * ar * g * 1.3 + a * 0.25 * g
    wl, wr = reverb(L + R, 3.5, bright=0.25, predelay=0.03, seed=41)           # forward tail after each stop
    k = rms(L + R) / rms(wl + wr); L = L + 0.9 * k * wl; R = R + 0.9 * k * wr
    return finish(L, R, hp=240.0, dip_db=-4.0, lp=4200.0)

def machine(rng):
    """electrical: steady hum comb, faint buzz, relay clacks, servo glides. Kept gentle."""
    f2 = ROOT * 2
    L = np.zeros(N); R = np.zeros(N)
    # hum: harmonics 2..16 of F2, the even ones stronger (like the 2x mains note of a transformer), each wobbling a little on its own
    for h in range(2, 17):
        a = h ** -0.95 * (1.0 if h % 2 == 0 else 0.5) * (0.4 if h == 2 else 1.0) * 10 ** (0.15 * slow(rng, 5, 11, 2))
        L += a * np.sin(2 * np.pi * f2 * h * T + rng.uniform(0, 6.28)); R += a * np.sin(2 * np.pi * f2 * h * T + rng.uniform(0, 6.28))
    L = norm(L); R = norm(R)
    # buzz: narrow pulses at 2 x F2, only the part above 1.1 kHz, flickering
    flick = onepole((slow(rng, 0.25, 0.9, 4) > -0.55).astype(float), 18.0) * (0.55 + 0.45 * smoothstep(0.5 + 0.6 * slow(rng, 4, 9, 2)))
    bz = lowpass(highpass(pulse_train(2 * f2, 0.022) - 0.05, 1100.0), 3800.0) * flick
    bl, br = pan(norm(bz) * 0.42, 0.25 * slow(rng, 6, 10, 1)); L += bl; R += br
    # relay: double clacks at irregular times (a small metal body), not a rhythm
    ex_l = np.zeros(N); ex_r = np.zeros(N); t = 2.3
    while t < DUR - 1.0:
        p = rng.uniform(0.2, 1.37); a = rng.uniform(0.6, 1.0)
        for dt, gg in ((0.0, 1.0), (rng.uniform(0.075, 0.11), 0.7)):
            i = int((t + dt) * SR); ex_l[i] += a * gg * np.cos(p); ex_r[i] += a * gg * np.sin(p)
        t += rng.uniform(1.9, 3.6)
    fr = np.array([1130.0, 1870.0, 2790.0, 5200.0]); t6 = np.array([0.05, 0.035, 0.025, 0.012]); gg = 2 * np.sin(2 * np.pi * fr / SR) * np.array([1.0, 0.8, 0.4, 0.3])
    cl = modal(lowpass(ex_l, 6000.0), fr, t6, gg); cr = modal(lowpass(ex_r, 6000.0), fr * 1.01, t6, gg)
    s = max(np.abs(cl).max(), np.abs(cr).max()); L += cl / s * 2.4; R += cr / s * 2.4
    # servo: three moves, each a whine that glides up (or down), holds, and stops; a little motor ripple on it
    sv_l = np.zeros(N); sv_r = np.zeros(N)
    for t0, fa, fb, pa, pb in ((3.4, 720.0, 1320.0, -0.6, 0.2), (7.6, 1480.0, 860.0, 0.6, -0.3), (11.2, 800.0, 1580.0, -0.2, 0.7)):
        d = 1.5; u = np.clip((T - t0) / d, 0, 1); fq = fa + (fb - fa) * smoothstep(u * 1.6)
        e = smoothstep((T - t0) / 0.25) * smoothstep((t0 + d - T) / 0.45)
        ph = 2 * np.pi * np.cumsum(fq) / SR
        w = (np.sin(ph) + 0.3 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)) * e * (1 + 0.3 * np.sin(2 * np.pi * 31.0 * T))
        a, b = pan(w, pa + (pb - pa) * u); sv_l += a; sv_r += b
    L += sv_l * 0.55; R += sv_r * 0.55
    wl, wr = reverb(L + R, 0.9, bright=0.35, predelay=0.01, seed=51)
    k = rms(L + R) / rms(wl + wr); L = L + 0.22 * k * wl; R = R + 0.22 * k * wr
    return finish(L, R, hp=165.0, dip_db=-5.0)

FAMILIES = {'air': air, 'dust': dust, 'metal': metal, 'glass': glass, 'ghost': ghost, 'field': field, 'swell': swell, 'machine': machine}

# ----------------------------------------------------------------------------------------------------------------- the bed
def bed():
    """plain 132 BPM bed in F: tuned kick (settles on F1), dark low-passed rumble made from the kick's own reverb and ducked by it,
    a soft off-beat hat. Kick and rumble mono; only the hat has any width."""
    rng = np.random.default_rng(132)
    beat = 60.0 / BPM * SR; nb = int(DUR * SR / beat) + 1
    n = int(0.42 * SR); t = np.arange(n) / SR
    f = ROOT + (165.0 - ROOT) * np.exp(-t / 0.028) + 40.0 * np.exp(-t / 0.006)
    k = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.25 * np.exp(-t / 0.02) + 0.75 * np.exp(-t / 0.13))
    k[:int(0.002 * SR)] *= np.linspace(0, 1, int(0.002 * SR)); k[-400:] *= np.linspace(1, 0, 400)
    k = softclip(k, 1.4)
    kick = np.zeros(N)
    for b in range(nb): place(kick, k, round(b * beat))
    wl, wr = reverb(kick, 1.6, bright=0.0, predelay=0.02, seed=7)
    rum = lp4((wl + wr) / 2, 95.0); rum = highpass(rum, 32.0)
    duck = 1 - 0.85 * np.clip(follower(kick, 0.003, 0.11) / 0.6, 0, 1)
    rum = softclip(norm(rum) * 0.5, 1.2) * duck
    hatL = np.zeros(N); hatR = np.zeros(N); hn = int(0.09 * SR); ht = np.arange(hn) / SR
    for b in range(nb):
        h = highpass(rng.standard_normal(hn), 7800.0) * np.exp(-ht / 0.016); h[:40] *= np.linspace(0, 1, 40)
        g = 0.9 + 0.1 * rng.random()
        place(hatL, h, round((b + 0.5) * beat), g * 0.9); place(hatR, np.roll(h, 9), round((b + 0.5) * beat), g * 0.8)
    low = norm(kick) * 1.0 + rum * 0.62
    hs = rms(hatL + hatR)
    L = low + hatL / hs * 0.075
    R = low + hatR / hs * 0.075
    L, R = to_lufs(L, R, BED_LUFS)
    return L, R

def write(name, L, R):
    tp = true_peak_db(L, R)
    if tp > PEAK_DB:                                               # should not happen at these levels; scale down (never clip) and say so
        g = 10 ** ((PEAK_DB - 0.05 - tp) / 20); L = L * g; R = R * g
        print('  note: %s true peak was %.2f dBTP, scaled by %.2f dB' % (name, tp, 20 * np.log10(g)))
    dsp.write_wav(os.path.join(OUT, name), L, R)
    return lufs(L, R), true_peak_db(L, R)

def main(which):
    os.makedirs(OUT, exist_ok=True)
    bl, br = bed(); lb, pb = write('bed_only.wav', bl, br); print('  bed  %.1f LUFS  %.1f dBTP' % (lb, pb))
    for i, name in enumerate(FAMILIES):
        if which and name not in which: continue
        L, R = FAMILIES[name](np.random.default_rng(1000 + 17 * i))
        L, R = to_lufs(L, R, SOLO_LUFS)
        ls, ps = write(name + '_solo.wav', L, R)
        g = 10 ** ((BED_LUFS - UNDER[name] - SOLO_LUFS) / 20)
        lm, pm = write(name + '_bed.wav', bl + L * g, br + R * g)
        lo = np.fft.rfft((L + R) / 2); fr = np.fft.rfftfreq(N, 1 / SR); p = np.abs(lo) ** 2
        corr = float((L * R).sum() / np.sqrt((L * L).sum() * (R * R).sum()))
        print('  %-8s solo %.1f LUFS %.1f dBTP | under the bed by %.0f dB -> mix %.1f LUFS %.1f dBTP | of its energy: below 150 Hz %.1f dB, 2-5 kHz %.1f dB | L/R corr %.2f'
              % (name, ls, ps, UNDER[name], lm, pm, 10 * np.log10(p[fr < 150].sum() / p.sum() + 1e-20), 10 * np.log10(p[(fr >= 2000) & (fr < 5000)].sum() / p.sum() + 1e-20), corr))

def check():
    """not synthesis: runs the swarm's two tools on every file (spec_<file>.png, measure_<file>.json) and prints one line each"""
    import subprocess, json
    files = ['bed_only'] + [n + k for n in FAMILIES for k in ('_solo', '_bed')]
    for f in files:
        w = os.path.join(OUT, f + '.wav'); j = os.path.join(OUT, 'measure_%s.json' % f)
        subprocess.run([sys.executable, '/home/user/map/common/spectrogram.py', w, os.path.join(OUT, 'spec_%s.png' % f)], capture_output=True, check=True)
        subprocess.run([sys.executable, '/home/user/map/common/measure_audio.py', w, '--json', j], capture_output=True, check=True)
        r = json.load(open(j))
        print('%-13s lufs %6.1f  true peak %6.1f  centroid %5d Hz  crest %4.1f  bands %s  low L/R corr %.2f  tempo %s'
              % (f, r['lufs'], r['true_peak_dbfs'], r['spectral_centroid_hz'], r['crest_db'], list(r['band_share_db'].values()), r['low_end_lr_correlation'], r['tempo_guess_bpm']))

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '--check']
    if a or '--check' not in sys.argv: main(a)
    if '--check' in sys.argv: check()
