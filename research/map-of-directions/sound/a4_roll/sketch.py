#!/usr/bin/env python3
"""a4_roll : ROLLING POLYMETER.  64 s of hypnotic techno, every sound synthesised here.

Tempo 134 BPM (one sixteenth = 0.11194 s).  Root F: F1 = 43.65 Hz.
The hypnosis is cycles of different lengths turning against the bar:
    4  kick (the bar)      3  sub bass      5  ghost tick      7  hats      16  knock
All five line up again only every 1680 sixteenths (188 s), so nothing repeats inside the sketch
while every single part stays the same.

Voices and what drives them (curves from common/arc.py: low, top, tex, tension)
  KICK     four on the floor from sample 0. Sine whose pitch falls fast to F1, short tail, a soft tick on top.
           low     -> level and a highpass on the whole low bus (the breath thins it, never cuts it)
           tension -> a lowpass closes on the kick's upper body
  SUB      sine on F1 (plus a little F2 and saturation), one soft pulse every 3 sixteenths (dotted eighth),
           ducked by the kick. Steady: no accents, no notes. Fades in over the first 6 s.
           low     -> the same low-bus level and highpass      tension -> lowpass on its harmonics
  HATS     closed hat, pattern 7 sixteenths long (x . x . . x .), noise through a high tin-like resonator bank,
           nothing below 6 kHz.  top -> level.   tension -> closes its lowpass a little
  TICK     a shorter, higher, quieter hat, pattern 5 sixteenths long.  top -> level
  KNOCK    dull wood/metal knock, modal bank on F3 = 174.6 Hz with bar-like partials, euclidean 5 over 16
           (steps 2 5 8 11 14), into a damped dotted-eighth ping-pong delay.
           enters over 4-12 s; low -> dry level dips a little in the breath
           tension -> delay feedback and delay/reverb send grow (space opens while the groove thins)
  SHEET    the texture layer: 22 inharmonic plate partials around F4 excited by very quiet, slowly moving noise,
           like a distant sheet of metal being bowed.  tex -> level.  tension -> a little more reverb
  ROOM     one reverb shared by knock, hats and the thinned kick.  tension -> send (dry groove, wet breath)
Low end is mono: everything under about 220 Hz is centred; only hats, delay returns, sheet and reverb are wide.
"""
import os, sys
import numpy as np
sys.path.insert(0, '/home/user/map/common')
import dsp
from dsp import SR

NAME = 'a4_roll'
OUT = '/home/user/map/out/%s/sketch.wav' % NAME
BPM = 134.0
F1 = 43.65
DUR = 64.0
N = int(DUR * SR)
t = np.arange(N) / SR
rng = np.random.default_rng(134)

A = dsp.arc_curves()
low, top, tex, ten = A['low'], A['top'], A['tex'], A['tension']
steps = dsp.step_times(BPM, 4, DUR)            # start sample of every sixteenth
STEP = 60.0 / BPM / 4                          # seconds


def ease(t0, t1):
    """0 before t0, 1 after t1, smoothstep between."""
    u = np.clip((t - t0) / (t1 - t0), 0, 1)
    return u * u * (3 - 2 * u)


def db(x):
    return 10 ** (np.asarray(x) / 20.0)


# ---------------------------------------------------------------- KICK
def make_kick():
    n = int(0.36 * SR); tt = np.arange(n) / SR
    f = F1 + 118 * np.exp(-tt / 0.011) + 34 * np.exp(-tt / 0.045)      # fast fall, then settles on F1
    ph = 2 * np.pi * np.cumsum(f) / SR
    amp = np.minimum(tt / 0.0012, 1) * np.where(tt < 0.035, 1.0, 10 ** (-3 * (tt - 0.035) / 0.24))
    amp *= np.clip((tt[-1] - tt) / 0.03, 0, 1)                          # reach zero before the end
    body = dsp.softclip(np.sin(ph) * amp, 1.6)
    tick = rng.standard_normal(n) * np.exp(-tt / 0.004)
    tick = dsp.lowpass(dsp.highpass(tick, 900), 2600) * 0.10            # soft tick, kept under the 2-5 kHz zone
    return body, tick


kick_body, kick_tick = make_kick()
kick = np.zeros(N); ktick = np.zeros(N)
for s in steps[::4]:
    dsp.place(kick, kick_body, s); dsp.place(ktick, kick_tick, s)

# ---------------------------------------------------------------- SUB (3 against 4)
pl = int(2.55 * STEP * SR)                       # each pulse lasts about 2.5 of its 3 sixteenths
u = np.arange(pl) / pl
pulse = np.minimum(u / 0.07, 1) * (0.5 + 0.5 * np.cos(np.pi * np.clip((u - 0.45) / 0.55, 0, 1)))
tp = np.arange(pl) / SR
MODE = os.environ.get('PHASE', 'retrig')
sub = np.zeros(N)
for j, s in enumerate(steps[::3]):
    if MODE == 'retrig': psi = 0.0
    elif MODE == 'abs': psi = 2 * np.pi * F1 * s / SR
    elif MODE == 'rand': psi = 2 * np.pi * rng.random()
    elif MODE.startswith('zc'): nz_ = int(MODE[2:]); psi = np.pi * (j * (j + 1) % (2 * nz_)) / (2 * nz_)
    elif MODE == 'kick': psi = 2 * np.pi * (F1 * ((s - steps[::4][np.searchsorted(steps[::4], s, 'right') - 1]) / SR) + 0.83)
    w_ = 2 * np.pi * F1 * tp + psi
    dsp.place(sub, (np.sin(w_) + 0.22 * np.sin(2 * w_ + 0.6)) * pulse, s)
sub = dsp.softclip(sub, 1.3)
sub_lp = 150 + 500 * (1 - ten) ** 2              # tension closes the harmonics
sub = dsp.svf(sub, sub_lp, 0.6, 'lp')
duck_env = dsp.follower(kick, 0.001, 0.07)
duck_env = np.clip(duck_env / duck_env.max() * 1.35, 0, 1)
sub *= (1 - 0.88 * duck_env) * ease(0.0, 6.0)

# ---------------------------------------------------------------- LOW BUS: level and thinning from the low curve
kick_lp = 400 * (9000 / 400.0) ** ((1 - ten) ** 1.5)                    # tension closes the kick's top
kick_f = dsp.svf(kick + ktick, kick_lp, 0.6, 'lp')
lowbus = dsp.softclip(kick_f * 1.0 + sub * 0.62, 1.1)
thin = np.clip((0.62 - low) / 0.42, 0, 1)                               # 0 in the groove, 1 at the bottom of the breath
thin = dsp.onepole(thin, 0.6)
hp_hz = 18.0 * (64.0 / 18.0) ** thin   # was 86 Hz: the return from the breath stepped 6.5 dB in a second
lowbus = dsp.svf(lowbus, hp_hz, 0.6, 'hp')
lowbus *= db(-4.5 * (0.9 - np.clip(low, 0, 0.9)) / 0.7)                 # 0 dB at low .9, -7 dB at low .2

# ---------------------------------------------------------------- HATS (7) and TICK (5)
def burst_track(pattern, length_s, seed):
    r = np.random.default_rng(seed); tr = np.zeros(N); n = int(length_s * 6 * SR)
    e = np.exp(-np.arange(n) / SR / (length_s / 2.2))
    for i, s in enumerate(steps):
        v = pattern[i % len(pattern)]
        if v > 0:
            dsp.place(tr, r.standard_normal(n) * e, s, v)
    return tr


hat_src = burst_track([1.0, 0, 0.5, 0, 0, 0.75, 0], 0.030, 7)
hat_n = dsp.highpass(dsp.highpass(hat_src, 7200), 7200)
hat_m = dsp.modal(hat_src, [6870., 8120., 9340., 10550., 12300.], [0.035] * 5, [1, .9, .8, .7, .6])
hat_m = dsp.highpass(hat_m, 6000)
hat = hat_n * 0.5 + hat_m * 2.0
hat = dsp.svf(hat, 15000 - 6000 * ten, 0.6, 'lp')
tick_src = burst_track([0, 0, 0, 0.8, 0], 0.014, 5)
tick = dsp.highpass(dsp.highpass(tick_src, 9500), 9500)
hat_g = top * 1.05      # raised from 0.60 by the map thread after the agent was cut off: top was 9 dB under the reference
tick_g = top * 0.63     # raised with the hats
hatL = hat * hat_g * 0.80 + tick * tick_g * 1.0
hatR = hat * hat_g * 1.00 + tick * tick_g * 0.65

# ---------------------------------------------------------------- KNOCK (euclid 5/16) and its delay
kn_exc = np.zeros(N)
kn_pat = {2: 1.0, 5: 0.7, 8: 0.85, 11: 0.6, 14: 0.8}
ne = int(0.004 * SR); win = np.hanning(ne * 2)[ne:]
for i, s in enumerate(steps):
    v = kn_pat.get(i % 16, 0)
    if v:
        dsp.place(kn_exc, rng.standard_normal(ne) * win, s, v)
kn_exc = dsp.lowpass(kn_exc, 1800)
F3 = F1 * 4
kn = dsp.modal(kn_exc, np.array([1.0, 2.76, 5.40, 8.93]) * F3, [0.16, 0.09, 0.05, 0.03], [1.0, 0.45, 0.22, 0.08])
kn = dsp.highpass(kn, 120)
kn *= ease(4.0, 12.0)
kn_dry = kn * (0.75 + 0.25 * np.clip(low / 0.85, 0, 1))
d3 = 3 * STEP                                    # dotted eighth
send = kn * (0.45 + 0.55 * ten)


def shift(x, sec):
    k = int(round(sec * SR)); y = np.zeros_like(x); y[k:] = x[:-k]; return y


def pingpong(x, fb):
    l = dsp.fbdelay(shift(x, d3), 2 * d3, fb * fb, 0.22)
    r = dsp.fbdelay(shift(dsp.onepole(x, 1500), 2 * d3), 2 * d3, fb * fb, 0.22) * fb
    return l, r


aL, aR = pingpong(send, 0.52)                    # tight echoes for the groove
bL, bR = pingpong(send, 0.80)                    # long echoes for the breath
mixb = ten ** 2
dlL = dsp.highpass(aL * (1 - mixb) + bL * mixb, 220)
dlR = dsp.highpass(aR * (1 - mixb) + bR * mixb, 220)

# ---------------------------------------------------------------- SHEET (texture layer)
F4 = F1 * 8
ratios = np.array([1.00, 1.59, 2.14, 2.30, 2.65, 2.92, 3.16, 3.50, 3.60, 4.06, 4.60, 5.13,
                   17.3, 19.1, 21.9, 24.6, 27.2, 30.1, 0.5 * 1.59, 0.5 * 2.14, 6.2, 7.1])
sf = ratios * F4
st60 = np.where(sf < 2000, 5.0, 2.5) * (0.8 + 0.4 * rng.random(len(sf)))
sg = np.where(sf < 2000, 1.0, 0.30) / np.sqrt(ratios)
sg[(sf > 1900) & (sf < 5200)] *= 0.25            # keep 2-5 kHz smooth
sheet = [np.zeros(N), np.zeros(N)]
groups = np.arange(len(sf)) % 4
for g in range(4):
    sel = groups == g
    for ch in range(2):
        nz = rng.standard_normal(N)
        # the "bow": pressure wanders slowly and differently for each group of partials and each side
        bow = dsp.onepole(np.abs(dsp.onepole(rng.standard_normal(N), 0.35)), 0.5)
        bow = bow / (bow.mean() + 1e-12)
        sheet[ch] += dsp.modal(nz * bow, sf[sel], st60[sel], sg[sel])
sheetL = dsp.highpass(sheet[0], 300); sheetR = dsp.highpass(sheet[1], 300)
shM = (sheetL + sheetR) / 2; shS = (sheetL - sheetR) / 2
sheetL = shM + 0.8 * shS; sheetR = shM - 0.8 * shS
sh_g = dsp.onepole(tex, 0.5) ** 1.2 * 1.5
sheetL *= sh_g; sheetR *= sh_g

# ---------------------------------------------------------------- ROOM (grows with tension)
room_in = (kn * 0.6 + hat * hat_g * 1.5 + dsp.highpass(kick_f, 250) * 0.10) * (0.05 + 0.95 * ten ** 2) \
          + (sheetL + sheetR) * 0.5 * (0.25 + 0.35 * ten)
rvL, rvR = dsp.reverb(room_in, 3.2, bright=0.25, predelay=0.02, seed=4, width=1.0)
rvL = dsp.highpass(rvL, 250); rvR = dsp.highpass(rvR, 250)

# ---------------------------------------------------------------- MIX
KN = 0.50; DL = 0.42; RV = 0.55
L = lowbus + kn_dry * KN + dlL * DL + hatL + sheetL + rvL * RV
R = lowbus + kn_dry * KN + dlR * DL + hatR + sheetR + rvR * RV
edge = np.minimum(1, (N - 1 - np.arange(N)) / (0.03 * SR))             # 30 ms fade so the file does not end on a click
L *= edge; R *= edge
pk = max(np.abs(L).max(), np.abs(R).max())
g = db(-1.8) / pk                                                       # sample peak to -2.0 dBFS
os.makedirs(os.path.dirname(OUT), exist_ok=True)
dsp.write_wav(OUT, L * g, R * g)
