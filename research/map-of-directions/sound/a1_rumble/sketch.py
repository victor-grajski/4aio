#!/usr/bin/env python3
"""a1_rumble : RUMBLE HALL  (home-base dialect, nearest to Swarm proof 02)

Tempo 132 BPM, four on the floor, kick on sample 0.  Root F: F1 = 43.65 Hz (kick settles there), F2 = 87.31, C3 = 130.81.
64.0 s, 44.1 kHz, stereo.  Everything is synthesised here: numpy + the shared kit (common/dsp.py).  No samples.

Voices and the arc curve that drives each (curves from dsp.arc_curves(): low, top, tex, tension)
  LOW BUS (mono)
    kick        sine with a fast pitch drop onto F1, short body, soft click.            level + thinning high-pass: low
    rumble      kick -> 3/16 echo -> own long dark noise-tail convolution (two tails,   level + thinning high-pass: low
                slowly cross-faded) -> low-pass -> saturate -> ducked by the kick.       low-pass 150 -> 80 Hz: tension
    sub pulse   quiet F1 sine on every off-beat, soft attack.                           level: low (eased in 4-12 s)
  TOP
    hats        off-beat band-passed noise, soft, part-independent left/right.          level: top; filter closes with tension
    hat space   hats into a dark 2.5 s reverb.                                          send: top * tension
  SPACE
    kick hall   kick body+click into a 2.8 s dark reverb, ducked, wide.                 send grows with tension
    drone       F2 + C3, detuned, low-passed ~300 Hz, barely audible, wide above 200.   steady (eased in 0-8 s), filter: tension
  TEXTURE ("sauce", a different material from the groove)
    hall air    slow band-passed noise breathing over 7-11 s, through a 4.5 s reverb.   level: tex
    knocks      modal bar hits (F3 / C3 based, inharmonic) lost in a 5 s reverb,        level: tex
                one on a 3-bar cycle, one on a 5-bar cycle.
  MASTER        side channel high-passed at 220 Hz (mono bottom), gentle tanh, peak set to -2 dBFS.
"""
import os, sys
import numpy as np
sys.path.insert(0, '/home/user/map/common')
import dsp
from dsp import SR

NAME = 'a1_rumble'
OUT = '/home/user/map/out/%s/sketch.wav' % NAME
BPM = 132.0
F1 = 43.65
DUR = 64.0
N = int(DUR * SR)
BEAT = 60.0 / BPM
BAR = 4 * BEAT
t = np.arange(N) / SR
rng = np.random.default_rng(132)
A = dsp.arc_curves()
low, top, tex, ten = (A[k][:N] for k in ('low', 'top', 'tex', 'tension'))


def ease(t0, t1):
    """0 -> 1 smoothstep between t0 and t1 seconds (every entry glides over at least two bars)."""
    u = np.clip((t - t0) / (t1 - t0), 0, 1)
    return u * u * (3 - 2 * u)


def db(x):
    return 10 ** (x / 20.0)


def lp4(x, hz):
    return dsp.lowpass(dsp.lowpass(x, hz), hz)


def hp4(x, hz):
    return dsp.highpass(dsp.highpass(x, hz), hz)


beats = np.round(np.arange(int(DUR / BEAT) + 1) * BEAT * SR).astype(np.int64)
beats = beats[beats < N]
offs = np.round((np.arange(int(DUR / BEAT)) + 0.5) * BEAT * SR).astype(np.int64)
offs = offs[offs < N]

# ---------------------------------------------------------------- kick
kn = int(0.40 * SR)
kt = np.arange(kn) / SR
kf = F1 + 95.0 * np.exp(-kt / 0.024) + 240.0 * np.exp(-kt / 0.0045)
kph = 2 * np.pi * np.cumsum(kf) / SR
kenv = np.exp(-kt / 0.085) * (1 - np.exp(-kt / 0.0007))
kenv *= 0.5 * (1 + np.cos(np.pi * np.clip((kt - 0.30) / 0.10, 0, 1)))        # fully gone before the next hit
kbody = dsp.softclip(np.sin(kph) * kenv, 1.2)
kclick = dsp.lowpass(dsp.highpass(rng.standard_normal(kn), 1800), 5500) * np.exp(-kt / 0.0035)
kick1 = kbody + 0.13 * kclick / np.abs(kclick).max()
kick1 /= np.abs(kick1).max()

kick = np.zeros(N)
for b in beats:
    dsp.place(kick, kick1, b)

# sidechain: one envelope from the full dry kick, used by everything that ducks
sc = dsp.follower(dsp.lowpass(kick, 300), 0.002, 0.11)
sc = np.clip(sc / np.percentile(sc, 99.5), 0, 1)
duck_hard = (1 - sc) ** 2.0           # rumble: right out of the way
duck_soft = 1 - 0.6 * sc              # halls and air: a slow pump

# ---------------------------------------------------------------- rumble
# kick -> a quiet dotted-eighth echo (gives the tail an inner roll) -> long dark tail -> low-pass -> saturate -> duck
pre = dsp.lowpass(kick, 240)
pre = pre + 0.55 * (dsp.fbdelay(pre, 0.75 * BEAT, 0.42, 0.6) - pre)


def dark_tail(seed, seconds=2.6):
    n = int(seconds * SR)
    r = np.random.default_rng(seed)
    ir = r.standard_normal(n) * 10 ** (-3 * np.arange(n) / SR / seconds)
    ir = lp4(ir, 170)
    ir = dsp.highpass(ir, 34)
    ir[:2205] *= np.linspace(0, 1, 2205) ** 2        # the tail blooms 50 ms after the hit
    return ir / np.sqrt((ir ** 2).sum())


ra = dsp.fftconv(pre, dark_tail(7))[:N]
rb = dsp.fftconv(pre, dark_tail(8))[:N]
morph = 0.5 + 0.5 * np.sin(2 * np.pi * t / (12 * BAR) - np.pi / 2)        # two tails, cross-faded over 12 bars
rum = ra * np.cos(morph * np.pi / 2) + rb * np.sin(morph * np.pi / 2)
rum_fc = dsp.onepole(150.0 - 70.0 * np.clip((ten - 0.25) / 0.75, 0, 1), 2.0)   # tension closes it 150 -> 80 Hz
rum = dsp.svf(rum, rum_fc, 0.9, 'lp')
rum = dsp.svf(rum, rum_fc * 1.15, 0.7, 'lp')
rum /= np.sqrt((rum[20 * SR:34 * SR] ** 2).mean())
rum = dsp.softclip(rum * 0.22, 1.6)
rum = rum * duck_hard * ease(0.0, 5.0)

# ---------------------------------------------------------------- off-beat sub pulse
sn = int(0.19 * SR)
st = np.arange(sn) / SR
senv = np.sin(np.pi * np.clip(st / 0.19, 0, 1)) ** 1.5 * np.exp(-st / 0.12)
sub1 = (np.sin(2 * np.pi * F1 * st) + 0.20 * np.sin(2 * np.pi * 2 * F1 * st)) * senv
sub1 /= np.abs(sub1).max()
sub = np.zeros(N)
for o in offs:
    dsp.place(sub, sub1, o)
sub *= ease(4.0, 12.0)

# ---------------------------------------------------------------- low bus: balance (the arc is applied at the mix)
G_KICK, G_RUM, G_SUB = 1.00, 0.65, 0.20
lowbus = G_KICK * kick + G_RUM * rum + G_SUB * sub
lowbus = dsp.highpass(dsp.softclip(0.7 * lowbus, 1.0), 24.0)
# split with a zero-phase crossover (raised cosine from 80 to 130 Hz in the FFT) so the two parts add back exactly
_X = np.fft.rfft(lowbus)
_f = np.fft.rfftfreq(N, 1 / SR)
_X *= 0.5 * (1 + np.cos(np.pi * np.clip((_f - 80.0) / 50.0, 0, 1)))
low_sub = np.fft.irfft(_X, N)             # the part a DJ's low EQ would take out
low_up = lowbus - low_sub                 # knock and upper body of the kick, top of the rumble

# ---------------------------------------------------------------- hats (off-beat, soft)
hn = int(0.16 * SR)
ht = np.arange(hn) / SR
henv1 = (1 - np.exp(-ht / 0.004)) * np.exp(-ht / 0.026)        # slow attack: a soft 'tss', not a tick
htrig = np.zeros(N)
accent = [1.0, 0.72, 0.9, 0.64]                       # a four-beat breath in the hat level, nothing more
for i, o in enumerate(offs):
    dsp.place(htrig, henv1, o, accent[i % 4])
nz_c, nz_l, nz_r = (rng.standard_normal(N) for _ in range(3))
hat_fc = dsp.onepole(9800.0 - 3600.0 * np.clip((ten - 0.3) / 0.7, 0, 1), 2.0)   # tension darkens the hats
hats = []
for nz in (nz_l, nz_r):
    h = (0.6 * nz_c + 0.8 * nz) * htrig
    src = h
    h = dsp.highpass(dsp.svf(src, hat_fc, 0.9, 'bp'), 4200)                 # the tick
    h = h + 0.80 * dsp.svf(src, hat_fc * 0.30, 0.8, 'bp')                   # a soft body under it (about 3 kHz)
    hats.append(h)
hat_gain = dsp.onepole(top, 1.5) ** 1.3
hatL, hatR = hats[0] * hat_gain, hats[1] * hat_gain
# top air: a steady, very quiet hiss above 6 kHz, different left and right, so the top is wide and never empty between hats
tair = []
for i in range(2):
    a_ = dsp.highpass(rng.standard_normal(N), 6500)
    a_ = dsp.onepole(a_, hat_fc * 1.3)
    tair.append(a_ * (0.75 + 0.25 * np.sin(2 * np.pi * t / 9.7 + 2.1 * i)) * hat_gain)
tairL, tairR = tair
hsend = (hatL + hatR) * 0.5 * (0.25 + 0.75 * ten)
hrL, hrR = dsp.reverb(hsend, 2.5, bright=0.55, predelay=0.02, seed=21, width=1.0)

# ---------------------------------------------------------------- kick hall (space grows with tension)
ksend = dsp.highpass(dsp.lowpass(kick, 1400), 250) * (0.35 + 0.65 * ten) * ease(0.0, 6.0)
khL, khR = dsp.reverb(ksend, 2.8, bright=0.06, predelay=0.03, seed=5, width=1.0)
khL, khR = khL[:N] * duck_soft, khR[:N] * duck_soft

# ---------------------------------------------------------------- drone (root and fifth, barely there)
def drone_voice(f, det, seed):
    r = np.random.default_rng(seed)
    out = np.zeros(N)
    for d in (-det, det):
        ph = r.uniform(0, 2 * np.pi)
        for k in range(1, 7):
            out += np.sin(2 * np.pi * f * (1 + d) * k * t + ph * k) / k ** 1.3
    return out


dr = drone_voice(2 * F1, 0.0016, 1) + 0.7 * drone_voice(3 * F1, 0.0021, 2)
dr_fc = dsp.onepole(330.0 - 130.0 * ten + 60.0 * np.sin(2 * np.pi * t / 19.0), 1.0)
dr = dsp.svf(dr, dr_fc, 0.8, 'lp')
dr /= np.sqrt((dr ** 2).mean())
dr *= ease(0.0, 8.0) * (0.85 + 0.15 * np.sin(2 * np.pi * t / 13.0))
drR = dsp.vardelay(dr, 0.011 + 0.003 * np.sin(2 * np.pi * t / 9.0))
drL = dr

# ---------------------------------------------------------------- texture 1: hall air
air_n = rng.standard_normal(N)
c1 = 520.0 * 2 ** (0.45 * np.sin(2 * np.pi * t / 23.0))
c2 = 1500.0 * 2 ** (0.35 * np.sin(2 * np.pi * t / 17.0 + 1.0))
breath = 0.5 + 0.5 * (0.6 * np.sin(2 * np.pi * t / 7.3) + 0.4 * np.sin(2 * np.pi * t / 11.1 + 0.7))
breath = 0.25 + 0.75 * breath ** 1.5
air = dsp.svf(air_n, c1, 1.4, 'bp') + 0.30 * dsp.svf(air_n, c2, 1.0, 'bp')
air = dsp.onepole(air, 4500.0)
air *= breath
arL, arR = dsp.reverb(air, 4.5, bright=0.22, predelay=0.0, seed=31, width=1.0)
arL, arR = arL[:N], arR[:N]
norm = np.sqrt(((arL ** 2 + arR ** 2) / 2).mean())
arL, arR = arL / norm, arR / norm

# ---------------------------------------------------------------- texture 2: distant knocks
def knock_track(f0, first_bar, every_bars, step16, seed):
    r = np.random.default_rng(seed)
    exc = np.zeros(N)
    burst_n = int(0.004 * SR)
    bar = first_bar
    while bar * BAR < DUR:
        at = int(round((bar * BAR + step16 * BEAT / 4) * SR))
        b = r.standard_normal(burst_n) * np.hanning(burst_n)
        dsp.place(exc, b, at, r.uniform(0.75, 1.0))
        bar += every_bars
    ratios = np.array([1.0, 1.593, 2.136, 2.653])                # a struck skin or panel: a dull thud, not a ringing bar
    y = dsp.modal(exc, f0 * ratios, np.array([0.20, 0.16, 0.12, 0.10]), np.array([1.0, 0.8, 0.6, 0.45]))
    return dsp.highpass(dsp.lowpass(y, 1800), 160)


k1 = knock_track(4 * F1, 9, 3, 10, 41)        # F3-based, every 3 bars, from bar 9 (16.4 s)
k2 = knock_track(3 * F1, 11, 5, 6, 42)        # C3-based, every 5 bars
k1L, k1R = dsp.reverb(k1, 5.0, bright=0.16, predelay=0.07, seed=51, width=1.0)
k2L, k2R = dsp.reverb(k2, 5.0, bright=0.12, predelay=0.09, seed=52, width=1.0)
knL = 1.0 * k1L[:N] + 0.55 * k2L[:N] + 0.10 * k1
knR = 0.55 * k1R[:N] + 1.0 * k2R[:N] + 0.10 * k2
norm = np.sqrt(((knL ** 2 + knR ** 2) / 2)[20 * SR:].mean())
knL, knR = knL / norm, knR / norm

tex_s = dsp.onepole(tex, 1.5)
tex_gain = tex_s ** 1.2

# ---------------------------------------------------------------- mix
G_HAT, G_HATREV, G_KHALL, G_DRONE, G_AIR, G_KNOCK, G_TAIR = 0.34, 0.50, 0.28, 0.014, 0.022, 0.030, 0.011
restL = G_HAT * hatL + G_TAIR * tairL + G_HATREV * hrL[:N] + G_KHALL * khL + G_DRONE * drL + (G_AIR * arL + G_KNOCK * knL) * tex_gain
restR = G_HAT * hatR + G_TAIR * tairR + G_HATREV * hrR[:N] + G_KHALL * khR + G_DRONE * drR + (G_AIR * arR + G_KNOCK * knR) * tex_gain

# the low curve works like a slow hand on a low EQ: the sub part of the low bus is turned down (to about -20 dB in the
# breath) and the upper part only a little, so the low end thins instead of stopping.  The sub gain is solved bar by bar so
# that the level of the WHOLE mix falls in a straight line with the curve (TOTAL_DB at the bottom): no step anywhere, and
# the return is exactly as eased as the arc.  Where even an empty sub cannot get the mix that low, the sub rests on a floor.
def bar_mean(p):
    w = int(round(BAR * SR))
    c = np.concatenate([[0.0], np.cumsum(p)])
    i = np.arange(N)
    lo_i, hi_i = np.clip(i - w // 2, 0, N), np.clip(i + w // 2, 0, N)
    return (c[hi_i] - c[lo_i]) / (hi_i - lo_i)


a0, a1 = 20 * SR, 34 * SR
x = np.clip((0.90 - dsp.onepole(low, 1.5)) / 0.70, 0, 1)        # 0 at full weight, 1 at the bottom of the breath
# the arc eases with a smoothstep, which is 1.5 times steeper in the middle than a straight fade; half of that is taken back
# here (blend with the inverse smoothstep) so the middle of the 4-second return is gentler while both ends stay rounded
x = 0.5 * x + 0.5 * (0.5 - np.sin(np.arcsin(1 - 2 * x) / 3))
TOTAL_DB, UP_DB, SUB_FLOOR_DB = -7.5, -1.5, -20.0
up = low_up * db(UP_DB * x)
p_rest = bar_mean(((up + restL) ** 2 + (up + restR) ** 2) / 2)
p_sub = bar_mean(low_sub ** 2)
p_full = (p_rest + p_sub)[a0:a1].mean() / 10 ** (TOTAL_DB * x[a0:a1].mean() / 10)
sub_pow = (p_full * 10 ** (TOTAL_DB * x / 10) - p_rest) / np.maximum(p_sub, 1e-12)
sub_gain = np.sqrt(np.clip(sub_pow, 10 ** (SUB_FLOOR_DB / 10), 1.0))
sub_gain = dsp.onepole(dsp.onepole(sub_gain, 1.2), 1.2)
lowmix = low_sub * sub_gain + up
print('sub gain: start %.1f dB, groove %.1f dB, breath min %.1f dB, end %.1f dB' % tuple(
    20 * np.log10(v) for v in (sub_gain[SR], sub_gain[a0:a1].mean(), sub_gain[36 * SR:50 * SR].min(), sub_gain[60 * SR])))
L = lowmix + restL
R = lowmix + restR
if os.environ.get('STEMS'):               # level of every voice in the full groove (20-34 s), dB below the whole mix
    tot = np.sqrt(((L ** 2 + R ** 2) / 2)[a0:a1].mean())
    stems = {'kick': G_KICK * 0.7 * kick, 'rumble': G_RUM * 0.7 * rum, 'sub pulse': G_SUB * 0.7 * sub, 'hats': G_HAT * hatL, 'top air': G_TAIR * tairL,
             'hat space': G_HATREV * hrL[:N], 'kick hall': G_KHALL * khL, 'drone': G_DRONE * drL,
             'hall air': G_AIR * arL * tex_gain, 'knocks': G_KNOCK * knL * tex_gain}
    for k, v in stems.items():
        seg = v[a0:a1]
        print('  %-10s rms %6.1f dB   peak %6.1f dB  (re mix rms)' % (k, 20 * np.log10(np.sqrt((seg ** 2).mean()) / tot + 1e-12), 20 * np.log10(np.abs(seg).max() / tot + 1e-12)))

# master: mono bottom (side high-passed at 220 Hz), a touch of tanh, fixed output gain (set by measurement for about -15 LUFS)
M = (L + R) / 2
S = hp4((L - R) / 2, 220.0)
L, R = M + S, M - S
OUT_GAIN = 0.74
L, R = dsp.softclip(L * OUT_GAIN, 0.6), dsp.softclip(R * OUT_GAIN, 0.6)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
dsp.write_wav(OUT, L, R)
