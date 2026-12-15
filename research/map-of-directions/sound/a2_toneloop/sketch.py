#!/usr/bin/env python3
"""a2_toneloop : TONE LOOP dialect of the hypnotic techno sketch. 64.0 s, 44.1 kHz, stereo. Renders in about 10 s.

Tempo 128 BPM (one sixteenth = 117.19 ms). Root G: G1 = 49.0 Hz (kick body and sub). The tone is G as well (partials of G2 = 98 Hz).
Everything is synthesised here from sines, noise and the filters in common/dsp.py. No samples.

Voices and the arc curve that drives each (curves low, top, tex, tension come from common/arc.py):
  KICK     four on the floor from sample 0. A sine whose pitch falls 165 Hz -> 49 Hz (G1) in about 50 ms, 3.5 ms soft attack,
           body rings for about 0.25 s (60 dB in 0.62 s), a very quiet dull thud of low-passed noise on the front (no click).
  SUB      rolling G1 note on the three sixteenths between kicks (sine plus small 2nd, 3rd, 4th harmonics so it is heard on
           small speakers), ducked by a follower on the kick so the three notes of each beat go soft / mid / full: an engine.
  LOW BUS  kick + sub together, split at 85 Hz without phase shift. `low` -> the part under 85 Hz (the weight) fades by up to
           14 dB, the part above it (knock, harmonics) by up to 4 dB. So in the breath the low end thins to a knock and a
           murmur and eases back; nothing is cut.
  TONE     the signature voice. ONE pitch: partials 2,3,4,6,7,8,12,14,16,24,28,32 of G2 (octaves, fifths, natural sevenths;
           no major third; the 98 Hz fundamental is left to the sub) through a resonant low-pass. It pulses in a loop of
           5 sixteenths (hits on steps 0 and 3), so it drifts against the 16-step bar and lines up again every 5 bars.
           `tension` -> cutoff closes (about 1000 Hz down to 330 Hz), resonance rises, more of it goes to a longer room and
           an echo, and it comes forward a little while the low end is away. A slow drift (47 s period) also moves the cutoff
           by about a third of an octave, so the filter is never still. Fades in over the first 8 s.
  HAT      a tick of noise above 5.5 kHz on every sixteenth, gentle accent on the offbeat, tiny level wander (11-step cycle).
           `top` -> level.
  DUST     the texture layer ("sauce"): sparse soft clicks plus a fine crackle (worn record, rain on a tent). Random impulses
           in free time, independent left and right, through six short band-pass resonators 0.9 .. 6 kHz.
           `tex` -> how many grains fall and how loud they are. A small share goes to the long room as tension rises.
  ROOM     short dry room (0.7 s) on tone, hat and dust; a longer darker one (2.2 s) that only opens as `tension` rises.
Master: side signal high-passed at 220 Hz (mono low end), soft saturation, fixed gain (set by measurement, not by ear).
"""
import os, sys
import numpy as np
sys.path.insert(0, '/home/user/map/common')
import dsp
from dsp import SR

NAME = 'a2_toneloop'
OUT = '/home/user/map/out/%s/sketch.wav' % NAME
DUR = 64.0
N = int(DUR * SR)
BPM = 128.0
G1 = 49.0
BEAT = 60.0 / BPM * SR                     # samples per beat (float; positions are rounded per hit, so no drift)
SIX = BEAT / 4.0
t = np.arange(N) / SR
rng = np.random.default_rng(20261213)

arc = dsp.arc_curves()
low, top, tex, ten = (arc[k][:N] for k in ('low', 'top', 'tex', 'tension'))
ten_n = np.clip((ten - 0.2) / 0.8, 0, 1)   # tension rescaled 0..1 (0.2 = released, 1.0 = peak of the breath)


def smooth(x, hz=3.0):
    """Ease a control curve (one-pole), starting from its own first value so nothing fades in by accident."""
    x = np.asarray(x, np.float64)
    return x[0] + dsp.onepole(x - x[0], hz)


# ---------------------------------------------------------------- KICK
def make_kick():
    n = int(0.46 * SR); tt = np.arange(n) / SR
    f = G1 + (165.0 - G1) * np.exp(-tt / 0.020)                 # pitch settles on G1
    ph = 2 * np.pi * np.cumsum(f) / SR
    amp = (1 - np.exp(-tt / 0.0035)) * 10 ** (-3 * tt / 0.62)   # soft edge in, long tuned body (60 dB in 0.62 s)
    amp *= np.clip((0.46 - tt) / 0.06, 0, 1)                    # make sure it is gone before the next one
    body = np.sin(ph) * amp
    thud = dsp.lowpass(rng.standard_normal(n), 1200) * np.exp(-tt / 0.006) * (1 - np.exp(-tt / 0.001))
    return body + 0.10 * thud

kick_one = make_kick()
kick = np.zeros(N)
n_beats = int(np.ceil(N / BEAT))
for b in range(n_beats):
    dsp.place(kick, kick_one, round(b * BEAT))

# ---------------------------------------------------------------- SUB (rolling sixteenths between kicks)
def make_sub_note():
    n = int(SIX * 1.05); tt = np.arange(n) / SR
    env = (1 - np.exp(-tt / 0.006)) * np.exp(-tt / 0.085) * np.clip((n / SR - tt) / 0.012, 0, 1)
    w = 2 * np.pi * G1 * tt
    return (np.sin(w) + 0.30 * np.sin(2 * w) + 0.28 * np.sin(3 * w) + 0.14 * np.sin(4 * w)) * env / 0.75

sub_one = make_sub_note()
sub = np.zeros(N)
for s in range(int(np.ceil(N / SIX))):
    if s % 4 == 0:
        continue
    dsp.place(sub, sub_one, round(s * SIX), gain=(0.80, 0.92, 1.0)[s % 4 - 1])
duck = dsp.follower(kick, 0.002, 0.07)
duck = np.clip(1.0 - 1.35 * duck / duck.max(), 0.0, 1.0) ** 1.5
sub = sub * duck
sub = dsp.lowpass(dsp.softclip(sub, 1.0), 320)

# low bus: level and thinning follow `low`. The bus is split at 85 Hz: the fundamental (the weight) fades a long way,
# the body above it (knock of the kick, harmonics of the sub) only a little, so the low end thins instead of switching off.
lw = smooth(np.clip((low - 0.2) / 0.7, 0, 1), 2.0)             # 0 in the breath, 1 at full weight
lowbus = kick * 1.0 + sub * 0.42
_F = np.fft.rfftfreq(N, 1 / SR)
weight = np.fft.irfft(np.fft.rfft(lowbus) / (1 + (_F / 85.0) ** 8), N)      # zero-phase split, so the two parts add back exactly
body = lowbus - weight
DB_WEIGHT, DB_BODY = 14.0, 4.0                                  # how far each part falls in the breath, in dB
lowbus = weight * 10 ** (-DB_WEIGHT * (1 - lw) ** 1.3 / 20) + body * 10 ** (-DB_BODY * (1 - lw) / 20)

# ---------------------------------------------------------------- TONE (one note, loop of 5 sixteenths)
# Partials of G2 chosen by hand: only octaves (G), fifths (D) and the natural seventh (a flat F). No 5th harmonic, so no
# major third: when the filter slides over the partials the colour stays hollow and dark. Harmonic 1 (98 Hz) is left to the sub.
PARTIALS = (2, 3, 4, 6, 7, 8, 12, 14, 16, 24, 28, 32)
src = np.zeros(N)
for h in PARTIALS:
    src += np.sin(2 * np.pi * 98.0 * h * t + 0.3 * h) / h ** 0.9
gate = np.zeros(N)
pulse_n = int(0.30 * SR); pt = np.arange(pulse_n) / SR
pulse = (1 - np.exp(-pt / 0.005)) * 10 ** (-3 * pt / 0.26)
LOOP_LEN = 5
LOOP = {0: 1.0, 3: 0.66}
for s in range(int(np.ceil(N / SIX))):
    g = LOOP.get(s % LOOP_LEN)
    if g:
        dsp.place(gate, pulse, round(s * SIX), gain=g)
drift = np.sin(2 * np.pi * t / 47.0 - 0.6)                      # very slow, unrelated to the bar
cut = 1000.0 * 2 ** (-1.6 * ten_n + 0.32 * drift)              # closes with tension: ~1000 Hz -> ~330 Hz
cut = smooth(cut * (1.0 + 0.55 * gate), 40.0)                   # each pulse nudges the filter open a little
res = smooth(3.5 + 3.5 * ten_n, 2.0)
tone = dsp.svf(src * gate, cut, res, 'lp')
tone = dsp.svf(tone, cut * 1.1, 0.8, 'lp')                      # second pole pair: darker, rounder
tone = dsp.highpass(tone, 150)
tone = dsp.softclip(tone * 0.5, 1.0)
tone_in = np.clip(t / 8.0, 0, 1) ** 2 * (3 - 2 * np.clip(t / 8.0, 0, 1))    # glide in over 8 s
tone_gain = tone_in * smooth(0.60 + 0.45 * ten_n, 1.0)
tone = tone * tone_gain

# ---------------------------------------------------------------- HAT
hat_n = int(0.05 * SR); ht = np.arange(hat_n) / SR
hat_env = (1 - np.exp(-ht / 0.0007)) * np.exp(-ht / 0.009)
hat_gate = np.zeros(N)
ACC = (0.60, 0.42, 1.00, 0.48)
wander = 1.0 + 0.10 * np.sin(2 * np.pi * np.arange(int(np.ceil(N / SIX))) / 11.0)
for s in range(int(np.ceil(N / SIX))):
    dsp.place(hat_gate, hat_env, round(s * SIX), gain=ACC[s % 4] * wander[s])
hn = rng.standard_normal(N)
hatL = dsp.highpass(dsp.bandpass(hn, 8500, 0.9), 5500)
hatR = dsp.highpass(dsp.bandpass(0.8 * hn + 0.6 * rng.standard_normal(N), 8500, 0.9), 5500)
hat_lvl = smooth(top * (0.6 + 0.4 * top), 2.0)
hatL = hatL * hat_gate * hat_lvl
hatR = hatR * hat_gate * hat_lvl

# ---------------------------------------------------------------- DUST (texture layer)
def dust_channel(seed):
    r = np.random.default_rng(seed)
    out = np.zeros(N)
    bands = (900, 1400, 2100, 3100, 4400, 6000)
    for i, hz in enumerate(bands):
        # soft clicks: sparse, heavy-tailed sizes; number of grains per second follows tex
        rate = 0.6 + 3.0 * tex ** 1.2
        hits = r.random(N) < rate / SR
        imp = np.zeros(N); imp[hits] = r.lognormal(0.0, 0.8, hits.sum()) * r.choice((-1.0, 1.0), hits.sum())
        click = dsp.bandpass(imp, hz, 2.2) * (1.0 if hz < 4000 else 0.6)
        # fine crackle: many tiny grains, the "rain"
        rate2 = 25.0 + 110.0 * tex
        hits2 = r.random(N) < rate2 / SR
        imp2 = np.zeros(N); imp2[hits2] = r.lognormal(-2.2, 0.9, hits2.sum()) * r.choice((-1.0, 1.0), hits2.sum())
        crack = dsp.bandpass(imp2, hz * 1.15, 1.2)
        out += click + crack
    return dsp.lowpass(dsp.highpass(out, 700), 7000)

dust_lvl = smooth(tex ** 0.6, 2.0)
dustL = dust_channel(11) * dust_lvl
dustR = dust_channel(12) * dust_lvl

# ---------------------------------------------------------------- ROOM
send_small = tone * 0.30 + (hatL + hatR) * 0.10 + (dustL + dustR) * 0.12
sL, sR = dsp.reverb(send_small, 0.7, bright=0.35, predelay=0.008, seed=3, width=1.0)
echo = dsp.fbdelay(tone * smooth(0.10 + 0.35 * ten_n, 1.0), 3 * SIX / SR, 0.45, damp=0.25)
send_big = (echo + tone * 0.4) * smooth(ten_n ** 1.5, 1.0) + (dustL + dustR) * 0.2 * smooth(ten_n ** 2, 1.0)
bL, bR = dsp.reverb(dsp.highpass(send_big, 250), 2.2, bright=0.2, predelay=0.02, seed=5, width=1.0)

# ---------------------------------------------------------------- MIX
G_TONE, G_HAT, G_DUST, G_ROOM, G_BIG = 0.60, 0.30, 1.55, 0.55, 0.45
L = lowbus + G_TONE * tone + G_HAT * hatL + G_DUST * dustL + G_ROOM * G_TONE * sL + G_BIG * G_TONE * bL
R = lowbus + G_TONE * tone + G_HAT * hatR + G_DUST * dustR + G_ROOM * G_TONE * sR + G_BIG * G_TONE * bR

# mono low end: take everything under 220 Hz out of the side signal
M = (L + R) / 2; S = dsp.highpass((L - R) / 2, 220)
L, R = M + S, M - S
# short fades so the file starts and stops clean (the kick is on sample 0; 2 ms is under its soft attack)
fade = np.clip(np.minimum(t / 0.002, (DUR - t) / 0.02), 0, 1)
MASTER = 0.75
L = dsp.softclip(L * MASTER, 1.0) * fade * 0.84
R = dsp.softclip(R * MASTER, 1.0) * fade * 0.84
os.makedirs(os.path.dirname(OUT), exist_ok=True)
dsp.write_wav(OUT, L, R)
