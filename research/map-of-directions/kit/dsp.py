"""Small DSP kit for the sound sketches (numpy + a few C loops in dsp.so). Nothing here is a sample or a preset:
it is filters, delays and helpers only. SR is 44100. All signals are float64 numpy arrays, mono unless said.
    lowpass(x, hz, q=0.707) highpass(x, hz, q=0.707) bandpass(x, hz, q)   fixed filters (biquad)
    svf(x, hz, q, mode='lp'|'bp'|'hp'|'notch')     hz and q may be arrays the length of x (filter sweeps)
    onepole(x, hz)                                  gentle 6 dB lowpass, hz may be an array (also good for smoothing control curves)
    fbdelay(x, seconds, feedback, damp=0.5)         echo / comb with damping
    vardelay(x, seconds_array, feedback=0)          moving delay (chorus, wobble)
    follower(x, attack_s, release_s)                envelope follower (for sidechain ducking)
    modal(x, freqs, t60s, gains)                    bank of ringing resonators excited by x (metal, glass, drums)
    reverb(x, seconds, bright=0.5, predelay=0.0, seed=1, width=1.0) -> (L, R)   noise-tail convolution reverb, stereo
    fftconv(x, ir)                                  FFT convolution
    env_exp(n, t60_s)                               exponential decay envelope of n samples
    softclip(x, drive=1.0)                          tanh saturation
    place(track, sound, at_sample, gain=1.0)        add a short sound into a long track (clips at the end)
    step_times(bpm, steps_per_beat=4, seconds=64)   start sample of every sixteenth
    write_wav(path, L, R)                           16-bit stereo, refuses non-finite, reports peak
    arc_curves()                                    the shared arc sampled at SR: dict low, top, tex, tension
"""
import os, ctypes, wave
import numpy as np
SR = 44100
_here = os.path.dirname(os.path.abspath(__file__))
_lib = ctypes.CDLL(os.path.join(_here, 'libdsp.so'))
_dp = np.ctypeslib.ndpointer(np.float64, flags='C_CONTIGUOUS'); _d = ctypes.c_double; _l = ctypes.c_long
_lib.biquad.argtypes = [_dp, _l, _d, _d, _d, _d, _d]
_lib.svf.argtypes = [_dp, _dp, _l, _dp, _dp, _d, ctypes.c_int]
_lib.onepole.argtypes = [_dp, _dp, _l, _dp, _d]
_lib.fbdelay.argtypes = [_dp, _dp, _l, _l, _d, _d]
_lib.vardelay.argtypes = [_dp, _dp, _l, _dp, _d, _d]
_lib.follower.argtypes = [_dp, _dp, _l, _d, _d, _d]
_lib.modal.argtypes = [_dp, _dp, _l, _dp, _dp, _dp, ctypes.c_int, _d]
def _c(x): return np.ascontiguousarray(x, np.float64)
def _arr(v, n): return _c(np.broadcast_to(np.asarray(v, np.float64), (n,)))
def _bq(x, b0, b1, b2, a0, a1, a2):
    y = _c(x).copy(); _lib.biquad(y, len(y), b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0); return y
def lowpass(x, hz, q=0.7071):
    w = 2 * np.pi * hz / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    return _bq(x, (1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al)
def highpass(x, hz, q=0.7071):
    w = 2 * np.pi * hz / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    return _bq(x, (1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al)
def bandpass(x, hz, q=1.0):
    w = 2 * np.pi * hz / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    return _bq(x, al, 0, -al, 1 + al, -2 * c, 1 - al)
def svf(x, hz, q=0.7071, mode='lp'):
    x = _c(x); n = len(x); out = np.empty(n)
    _lib.svf(x, out, n, _arr(hz, n), _arr(q, n), float(SR), {'lp': 0, 'bp': 1, 'hp': 2, 'notch': 3}[mode]); return out
def onepole(x, hz):
    x = _c(x); n = len(x); out = np.empty(n); _lib.onepole(x, out, n, _arr(hz, n), float(SR)); return out
def fbdelay(x, seconds, feedback, damp=0.5):
    x = _c(x); out = np.empty(len(x)); _lib.fbdelay(x, out, len(x), max(1, int(seconds * SR)), float(feedback), float(damp)); return out
def vardelay(x, seconds, feedback=0.0):
    x = _c(x); n = len(x); d = _arr(np.asarray(seconds) * SR, n); out = np.empty(n); _lib.vardelay(x, out, n, d, float(d.max() + 2), float(feedback)); return out
def follower(x, attack_s=0.005, release_s=0.15):
    x = _c(x); out = np.empty(len(x)); _lib.follower(x, out, len(x), float(attack_s), float(release_s), float(SR)); return out
def modal(x, freqs, t60s, gains):
    x = _c(x); out = np.empty(len(x)); f = _c(freqs); _lib.modal(x, out, len(x), f, _c(t60s), _c(gains), len(f), float(SR)); return out
def fftconv(x, ir):
    n = len(x) + len(ir) - 1; m = 1 << (n - 1).bit_length()
    return np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[:len(x)]
def reverb(x, seconds=2.0, bright=0.5, predelay=0.0, seed=1, width=1.0):
    rng = np.random.default_rng(seed); n = int(seconds * SR); t = np.arange(n) / SR; outs = []
    for ch in range(2):
        ir = rng.standard_normal(n) * 10 ** (-3 * t / seconds)
        ir = lowpass(ir, 800 + bright * 9000); ir = highpass(ir, 120); ir[:64] *= np.linspace(0, 1, 64)
        ir /= np.sqrt((ir ** 2).sum()) + 1e-12
        if predelay > 0: ir = np.concatenate([np.zeros(int(predelay * SR)), ir])
        outs.append(fftconv(x, ir))
    L, R = outs; M = (L + R) / 2; S = (L - R) / 2 * width; return M + S, M - S
def env_exp(n, t60_s): return 10 ** (-3 * np.arange(n) / SR / t60_s)
def softclip(x, drive=1.0): return np.tanh(np.asarray(x) * drive) / np.tanh(drive) if drive > 0 else x
def place(track, sound, at, gain=1.0):
    at = int(at)
    if at >= len(track) or at < 0: return
    m = min(len(sound), len(track) - at); track[at:at + m] += sound[:m] * gain
def step_times(bpm, steps_per_beat=4, seconds=64.0):
    step = 60.0 / bpm / steps_per_beat; return (np.arange(int(seconds / step)) * step * SR).astype(np.int64)
def arc_curves():
    import sys; sys.path.insert(0, _here); import arc as A; return A.arc_array(SR)
def write_wav(path, L, R):
    L = np.asarray(L, np.float64); R = np.asarray(R, np.float64)
    if not (np.isfinite(L).all() and np.isfinite(R).all()): raise SystemExit('write_wav: non-finite samples, refusing to write')
    peak = max(np.abs(L).max(), np.abs(R).max())
    if peak > 1.0: raise SystemExit('write_wav: peak %.2f is over full scale; scale it down yourself (do not hard clip)' % peak)
    d = np.empty(len(L) * 2, np.int16); d[0::2] = np.round(L * 32767); d[1::2] = np.round(R * 32767)
    with wave.open(path, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(d.tobytes())
    print('wrote %s  %.1f s  peak %.1f dBFS' % (path, len(L) / SR, 20 * np.log10(peak + 1e-12)))
