#!/usr/bin/env python3
"""a3_beating : BEATING TONES.  64 s of hypnotic techno where the ear is held by slow interference between pure tones.

Tempo 130 BPM (beat 0.4615 s, kick rate 2.1667 Hz).  Root E: E1 = 41.20 Hz.  The only pitch classes used are E and B.

Voices and the arc curve that drives each (curves from common/arc.py: low, top, tex, tension):
  KICK      soft round sine, pitch falls 120 -> 41.2 Hz (E1), 3 ms attack, no real click.  Four on the floor from sample 0.
            low  -> gain and a highpass that rises to ~105 Hz in the breath (the sub of the kick leaves, a thump stays).
  SUB DRONE two sines at E1 (41.20 and 41.20 + d Hz) and a quieter pair at E2 (82.41 and 82.41 + 0.62 d), mono.
            The pairs beat, so the bass swells and fades by itself, drifting against the kick.
            tension -> d, the beat rate (about 0.4 Hz in the groove, 1.25 Hz at the peak of the breath, 0.34 Hz after).
            low  -> level (the E1 pair leaves first).  Ducked gently (about 5 dB) under every kick.
  PAIR A    two quiet sines at E3 (164.81 Hz and 164.81 + dA).  dA starts next to the kick rate, so its beat slides
            slowly in and out of step with the kick.  tension -> dA (2.2 -> 3.6 Hz -> 2.0 Hz) and its level.
  PAIR B    two quiet sines around B4 (493.88 -/+ g Hz), one leaning left and one right.
            tension -> g (beat 0.9 -> 5.5 Hz), tex/tension -> level.
  SHEPARD   very quiet endlessly rising octave stack (one octave per 64 s), only really present in the breath.
            tension * tex -> level.
  SHAKER    band-passed noise on the off-beats, faint sixteenth ghosts.  top -> level, tension -> filter closes a little.
  AIR       noise above 9 kHz, very quiet, slow independent breathing left and right.  top -> level.
  GLASS     the texture layer ("sauce"): 10 pure partials 2.6 - 5.3 kHz (harmonics 64..128 of E1), each a tight triple of
            sines 0.05 - 0.6 Hz apart so every partial beats on its own; mostly reverb.  tex -> level.
  SPACE     one long reverb on pairs, shaker and glass.  tension -> send (space grows as the filter closes).
Everything below 150 Hz is mono.  Nothing switches: every gain is a smooth function of the arc.
"""
import os, sys
import numpy as np
sys.path.insert(0, '/home/user/map/common')
import dsp
from dsp import SR

NAME = 'a3_beating'
OUT = '/home/user/map/out/%s/sketch.wav' % NAME
DUR = 64.0
N = int(DUR * SR)
t = np.arange(N) / SR
BPM = 130.0
BEAT = 60.0 / BPM
KICK_HZ = BPM / 60.0
E1 = 19 * KICK_HZ          # 41.167 Hz: concert E1 (41.203) lowered 1.5 cents so exactly 19 cycles fit in one beat.
                           # The drone therefore meets every kick at the same phase; all slow motion is the deliberate beating.
TWO_PI = 2 * np.pi
rng = np.random.default_rng(303)

arc = dsp.arc_curves()
low, top, tex, ten = arc['low'], arc['top'], arc['tex'], arc['tension']
lw = np.clip((low - 0.2) / 0.7, 0, 1)                 # 0 in the breath .. 1 at full weight
lw = lw[0] + dsp.onepole(lw - lw[0], 0.28)            # a little extra easing, so the return is never abrupt


def fade_in(seconds, start=0.0):
    u = np.clip((t - start) / seconds, 0, 1)
    return u * u * (3 - 2 * u)


def phase(freq_hz):
    """Running phase of an oscillator whose frequency is an array (Hz)."""
    return TWO_PI * np.cumsum(np.broadcast_to(freq_hz, (N,))) / SR


def pan(x, p):
    """Equal-power pan, p in -1..1."""
    a = (p + 1) * np.pi / 4
    return x * np.cos(a), x * np.sin(a)


# ---------------------------------------------------------------- KICK
def make_kick():
    n = int(0.44 * SR)
    tk = np.arange(n) / SR
    f = E1 + (118 - E1) * np.exp(-tk / 0.030) + 60 * np.exp(-tk / 0.006)
    ph = TWO_PI * np.cumsum(f) / SR
    amp = (1 - np.exp(-tk / 0.0025)) * np.exp(-tk / 0.105)
    amp *= np.clip((0.44 - tk) / 0.05, 0, 1)             # make sure the tail is closed before the next kick
    body = np.sin(ph) * amp
    body = dsp.softclip(body * 1.0, 1.7)                 # a little roundness -> odd harmonics in the low mids
    knock = dsp.lowpass(rng.standard_normal(n) * np.exp(-tk / 0.004), 1800) * 0.15
    return body + knock


kick1 = make_kick()
kick = np.zeros(N)
kick_times = np.round(np.arange(int(DUR / BEAT) + 1) * BEAT * SR).astype(np.int64)
for kt in kick_times:
    dsp.place(kick, kick1, kt)
kick_hp = 24.0 * (90.0 / 24.0) ** ((1 - lw) ** 1.3)    # 24 Hz when heavy, 90 Hz in the breath
kick = dsp.svf(kick, kick_hp, 0.707, 'hp')
kick *= 10 ** (-4.0 * (1 - lw) / 20)                 # -4 dB in the breath, on top of the highpass

# ---------------------------------------------------------------- duck envelope (shared sidechain shape)
duck1 = np.exp(-np.arange(int(0.40 * SR)) / SR / 0.085)
duck1[:int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))
duck = np.zeros(N)
for kt in kick_times:
    dsp.place(duck, duck1, kt)
duck = np.clip(duck, 0, 1)

# ---------------------------------------------------------------- SUB DRONE (beating pairs, mono)
ten_late = np.concatenate([np.full(int(2.5 * SR), ten[0]), ten[:-int(2.5 * SR)]])   # tension, 2.5 s late
ten_late = ten_late[0] + dsp.onepole(ten_late - ten_late[0], 0.5)
d = 0.25 + 1.0 * ten_late ** 1.5                         # beat rate of the E1 pair, Hz. It follows tension a little late,
                                                         # so the swell only slows down after the weight has returned
# phase of the kick tail (measured on one heavy kick), so the steady E1 sine continues the kick instead of fighting it
i0 = kick_times[50] + int(0.18 * SR)
i1 = kick_times[50] + int(0.42 * SR)
theta = np.arctan2((kick[i0:i1] * np.cos(TWO_PI * E1 * t[i0:i1])).sum(), (kick[i0:i1] * np.sin(TWO_PI * E1 * t[i0:i1])).sum())
beat_ph = phase(d)                                       # phase of the swell; 0 = loudest, pi = quietest
beat_ph += np.pi - beat_ph[int(float(os.environ.get('A3Q', 50.4)) * SR)]               # the swell is at its quietest as the weight returns (50.4 s), then leans in
e1a = np.sin(TWO_PI * E1 * t + theta)
e1b = np.sin(TWO_PI * E1 * t + theta + beat_ph)
e2a = np.sin(TWO_PI * 2 * E1 * t + 0.4)
e2b = np.sin(TWO_PI * 2 * E1 * t + 0.4 + 0.62 * beat_ph + 1.0)
R1 = 0.42                                                # weaker partner: swell depth about 8 dB, never a full null
sub1 = (e1a + R1 * e1b) * 10 ** (-22.0 * (1 - lw) / 20)   # the bottom octave leaves in the breath (in dB, so it eases)
sub2 = (e2a + 0.5 * e2b) * 10 ** (+1.0 * (1 - lw) / 20) * 0.50   # the upper octave stays: the bass moves up, it does not vanish
drone = dsp.softclip((sub1 + sub2) * 0.28, 1.0) * 2.0    # nearly clean: these are meant to be pure tones
drone *= 1 - 0.45 * duck * (0.4 + 0.6 * lw)
drone *= fade_in(6.0)

# ---------------------------------------------------------------- PAIR A (E3) and PAIR B (B4)
E3 = 4 * E1
dA = KICK_HZ * (0.75 + 0.90 * ten)
a1 = np.sin(TWO_PI * E3 * t + 0.3)
a2 = np.sin(phase(E3 + dA) + 1.7)
gA = (0.40 + 1.00 * np.maximum(ten, 0.6 * tex) ** 1.5) * fade_in(6.0, 1.0)
a1L, a1R = pan(a1 * gA, -0.35)
a2L, a2R = pan(a2 * gA * 0.8, 0.35)
pairA_L, pairA_R = a1L + a2L, a1R + a2R

B4 = 12 * E1
g = 0.5 * (0.5 + 5.0 * ten ** 2)
b1 = np.sin(phase(B4 - g) + 0.9)
b2 = np.sin(phase(B4 + g) + 2.6)
gB = (0.35 + 0.65 * np.maximum(tex, ten ** 1.5)) * fade_in(10.0, 6.0)
b1L, b1R = pan(b1 * gB, -0.6)
b2L, b2R = pan(b2 * gB, 0.6)
pairB_L, pairB_R = b1L + b2L, b1R + b2R

# ---------------------------------------------------------------- SHEPARD (rising, one octave per 64 s)
shep = np.zeros(N)
K = 7
centre = np.log2(330.0)
for k in range(K):
    octs = (k + t / 64.0) % K                            # position in the stack, octaves above E2
    f = 2 * E1 * 2 ** octs
    w = np.exp(-0.5 * ((np.log2(f) - centre) / 0.9) ** 2)
    # phase by integrating f; the wrap from top to bottom happens where w is ~0
    shep += np.sin(TWO_PI * np.cumsum(f) / SR + k) * w
shep *= (ten ** 2) * (0.3 + 0.7 * tex)
shL, shR = pan(shep, 0.0)

# ---------------------------------------------------------------- SHAKER and AIR
sh_env = np.zeros(N)
n_e = int(0.16 * SR)
te = np.arange(n_e) / SR
env_main = (1 - np.exp(-te / 0.007)) * np.exp(-te / 0.032)
env_ghost = (1 - np.exp(-te / 0.014)) * np.exp(-te / 0.022)
step = BEAT / 4
acc = [1.0, 0.82, 0.92, 0.78]
for i in range(int(DUR / step)):
    s = i % 4
    at = int(round(i * step * SR))
    if s == 2:
        dsp.place(sh_env, env_main, at, acc[(i // 4) % 4])
    elif s in (1, 3):
        dsp.place(sh_env, env_ghost, at, 0.16 if s == 1 else 0.22)
noise = rng.standard_normal(N)
sh_fc = 7200 - 1700 * ten
shaker = dsp.svf(noise * sh_env, sh_fc, 1.1, 'bp')
shaker = dsp.highpass(shaker, 3500)
shaker = dsp.onepole(shaker, 11000 - 4500 * ten)
shaker *= top
shkL, shkR = pan(shaker, 0.18)

airL = dsp.highpass(rng.standard_normal(N), 9000) * (0.6 + 0.4 * np.sin(TWO_PI * 0.11 * t))
airR = dsp.highpass(rng.standard_normal(N), 9000) * (0.6 + 0.4 * np.sin(TWO_PI * 0.083 * t + 2))
air_g = top * (1 - 0.5 * ten)
airL *= air_g
airR *= air_g

# ---------------------------------------------------------------- GLASS (texture layer)
harmonics = [64, 72, 80, 88, 96, 104, 112, 120, 128, 68]
glassL = np.zeros(N)
glassR = np.zeros(N)
for i, h in enumerate(harmonics):
    f0 = h * E1 * (1 + rng.uniform(-0.0015, 0.0015))
    offs = [0.0, rng.uniform(0.05, 0.35), -rng.uniform(0.12, 0.6)]
    amps = [1.0, 0.8, 0.6]
    v = np.zeros(N)
    for o, am in zip(offs, amps):
        v += am * np.sin(TWO_PI * (f0 + o) * t + rng.uniform(0, TWO_PI))
    v *= (f0 / 2637.0) ** -1.2                           # darker on top, kinder around 3-5 kHz
    l, r = pan(v, rng.uniform(-0.9, 0.9))
    glassL += l
    glassR += r
glassL *= tex
glassR *= tex

# ---------------------------------------------------------------- SPACE and MIX
G_KICK, G_DRONE = 0.90, 0.52
G_A, G_B, G_SHEP = 0.160, 0.050, 0.022
G_SHK, G_AIR, G_GLASS = 0.72, 0.034, 0.0048

send = 0.25 + 0.75 * ten
revin_L = (pairA_L * G_A * 0.5 + pairB_L * G_B + shL * G_SHEP + shkL * G_SHK * 0.35) * send + glassL * G_GLASS * 1.6
revin_R = (pairA_R * G_A * 0.5 + pairB_R * G_B + shR * G_SHEP + shkR * G_SHK * 0.35) * send + glassR * G_GLASS * 1.6
wL1, wR1 = dsp.reverb(revin_L, 4.5, bright=0.55, predelay=0.03, seed=11)
wL2, wR2 = dsp.reverb(revin_R, 4.5, bright=0.55, predelay=0.03, seed=12)
wetL = dsp.highpass(wL1 * 0.8 + wL2 * 0.2, 160)
wetR = dsp.highpass(wR1 * 0.2 + wR2 * 0.8, 160)

mono_low = kick * G_KICK + drone * G_DRONE
L = (mono_low + pairA_L * G_A + pairB_L * G_B + shL * G_SHEP + shkL * G_SHK + airL * G_AIR
     + glassL * G_GLASS * 0.5 + wetL)
R = (mono_low + pairA_R * G_A + pairB_R * G_B + shR * G_SHEP + shkR * G_SHK + airR * G_AIR
     + glassR * G_GLASS * 0.5 + wetR)

# keep everything under 150 Hz mono: take the side signal and highpass it
M = (L + R) / 2
S = dsp.highpass(dsp.highpass((L - R) / 2, 220), 220)
M = dsp.highpass(M, 22)
L, R = M + S, M - S

# short fades so the file starts and ends clean (the kick at sample 0 is untouched: 2 ms)
edge = np.ones(N)
edge[-int(0.05 * SR):] = np.linspace(1, 0, int(0.05 * SR))
L *= edge
R *= edge


def k_weighted_lufs(L, R):
    """Ungated BS.1770 loudness, K-weighting applied in the frequency domain."""
    f = np.fft.rfftfreq(len(L), 1 / SR)
    s = 1j * f
    hp = (s / 38.135) ** 2 / ((s / 38.135) ** 2 + (s / 38.135) / 0.5003 + 1)
    f0, G, Q = 1681.97, 3.9998, 0.7072
    A = 10 ** (G / 40)
    sh = (A * ((s / f0) ** 2 * A + np.sqrt(A) * (s / f0) / Q + 1)) / ((s / f0) ** 2 + np.sqrt(A) * (s / f0) / Q + A)
    sh = sh / A * 1.0
    # analog prototype of the high shelf: unity at DC, +4 dB on top
    sh = ((s / f0) ** 2 * A + np.sqrt(A) * (s / f0) / Q + 1) / ((s / f0) ** 2 / A + (s / f0) / (np.sqrt(A) * Q) + 1)
    W = np.abs(hp * sh) ** 2
    p = 0.0
    for x in (L, R):
        X = np.abs(np.fft.rfft(x)) ** 2
        p += (X * W).sum() * 2 / len(x) ** 2
    return -0.691 + 10 * np.log10(p + 1e-20)


TARGET_LUFS = -15.0
TRIM_DB = 0.0                                            # set after comparing with ffmpeg's gated reading
lu = k_weighted_lufs(L, R)
gain = 10 ** ((TARGET_LUFS - lu + TRIM_DB) / 20)
L *= gain
R *= gain
peak = max(np.abs(L).max(), np.abs(R).max())
print('estimated loudness before gain %.1f LUFS, gain %.1f dB, sample peak after gain %.2f dBFS' % (lu, 20 * np.log10(gain), 20 * np.log10(peak)))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
dsp.write_wav(OUT, L, R)
