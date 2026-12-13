#!/usr/bin/env python3
"""Numbers for one sound sketch. usage: python3 measure_audio.py file.wav [--json out.json] [--from 0 --to 64]
Reports loudness (ffmpeg ebur128), peak, five-band balance against the reference (two minutes of Swarm proof 02,
the piece he called "awesome"), tempo guess from the low band, how mono the low end is, and how the bands follow the arc."""
import sys, os, json, subprocess, re
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arc as A
SR = 44100
BANDS = [('sub <110', 0, 110), ('low 110-350', 110, 350), ('mid 350-1.4k', 350, 1400), ('high 1.4-5k', 1400, 5000), ('air >5k', 5000, 22050)]
REF = None
try: REF = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'reference_proof02.json')))
except Exception: pass
def read(path, t0=None, t1=None):
    cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error']
    if t0 is not None: cmd += ['-ss', str(t0)]
    if t1 is not None: cmd += ['-to', str(t1)]
    cmd += ['-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-']
    x = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(np.float64)
    return x[:, 0], x[:, 1]
def stft_bands(m, hop=2048, win=4096):
    n = (len(m) - win) // hop; w = np.hanning(win); fr = np.fft.rfftfreq(win, 1 / SR); out = np.zeros((n, len(BANDS)))
    for i in range(n):
        p = np.abs(np.fft.rfft(m[i * hop:i * hop + win] * w)) ** 2
        for b, (_, lo, hi) in enumerate(BANDS): out[i, b] = p[(fr >= lo) & (fr < hi)].sum()
    return out, hop / SR
def measure(path, t0=None, t1=None):
    L, R = read(path, t0, t1); m = (L + R) / 2; n = len(m)
    r = {'seconds': round(n / SR, 1), 'non_finite': int((~np.isfinite(L)).sum() + (~np.isfinite(R)).sum()), 'sample_peak_dbfs': round(float(20 * np.log10(max(np.abs(L).max(), np.abs(R).max()) + 1e-12)), 2)}
    cmd = ['ffmpeg', '-hide_banner', '-nostats']
    if t0 is not None: cmd += ['-ss', str(t0)]
    if t1 is not None: cmd += ['-to', str(t1)]
    e = subprocess.run(cmd + ['-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    tail = e[e.rfind('Summary:'):]
    for key, pat in (('lufs', r'I:\s+(-?[\d.]+) LUFS'), ('loudness_range', r'LRA:\s+(-?[\d.]+) LU'), ('true_peak_dbfs', r'Peak:\s+(-?[\d.]+) dBFS')):
        mm = re.search(pat, tail); r[key] = float(mm.group(1)) if mm else None
    B, dt = stft_bands(m); tot = B.sum(1) + 1e-20
    share = 10 * np.log10(B.sum(0) / B.sum() + 1e-20)
    r['band_share_db'] = {BANDS[b][0]: round(float(share[b]), 1) for b in range(5)}
    if REF:
        r['band_vs_reference_db'] = {k: round(r['band_share_db'][k] - REF['band_share_db'][k], 1) for k in r['band_share_db']}
        r['distance_from_reference_db'] = round(float(np.sqrt(np.mean([v * v for v in r['band_vs_reference_db'].values()]))), 1)
    spec = np.abs(np.fft.rfft(m[:min(n, SR * 60)] * np.hanning(min(n, SR * 60)))) ** 2; fr = np.fft.rfftfreq(min(n, SR * 60), 1 / SR)
    r['spectral_centroid_hz'] = round(float((spec * fr).sum() / (spec.sum() + 1e-20)))
    r['crest_db'] = round(float(20 * np.log10(np.abs(m).max() / (np.sqrt((m ** 2).mean()) + 1e-12))), 1)
    # low end mono: correlation of L and R below 150 Hz (FFT brick wall)
    def lowp(x):
        X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X[f > 150] = 0; return np.fft.irfft(X, len(x))
    l, rr = lowp(L), lowp(R); r['low_end_lr_correlation'] = round(float((l * rr).sum() / (np.sqrt((l * l).sum() * (rr * rr).sum()) + 1e-20)), 3)
    # tempo: autocorrelation of onset strength in the sub band, 100..150 BPM
    hop = 256; nfr = (n - 1024) // hop; envs = np.zeros(nfr); w = np.hanning(1024); f2 = np.fft.rfftfreq(1024, 1 / SR)
    for i in range(nfr): envs[i] = np.abs(np.fft.rfft(m[i * hop:i * hop + 1024] * w))[f2 < 150].sum()
    on = np.maximum(np.diff(envs), 0); on -= on.mean(); ac = np.correlate(on, on, 'full')[len(on) - 1:]
    bpms = np.arange(100, 150.01, 0.25); lagf = 60.0 / bpms * SR / hop
    sc = [sum(np.interp(k * lf, np.arange(len(ac)), ac) for k in (1, 2, 4)) for lf in lagf]
    r['tempo_guess_bpm'] = float(bpms[int(np.argmax(sc))])
    # how each band follows the arc (correlation of band level in dB, smoothed to 1 s, with each curve)
    tt = np.arange(len(B)) * dt + (t0 or 0); k = max(1, int(1.0 / dt)); foll = {}
    cur = {c: np.array([A.arc(min(t, A.DUR))[c] for t in tt]) for c in ('low', 'top', 'tex', 'tension')}
    for b in range(5):
        lv = 10 * np.log10(np.convolve(B[:, b], np.ones(k) / k, 'same') + 1e-12); lv = np.maximum(lv, lv.max() - 40)
        foll[BANDS[b][0]] = {c: round(float(np.corrcoef(lv, cv)[0, 1]), 2) if lv.std() > 0 else 0.0 for c, cv in cur.items()}
    r['band_follows_arc'] = foll
    # biggest one-second step in whole-mix loudness (a blend check: big steps mean a hard switch)
    lv = 10 * np.log10(np.convolve(tot, np.ones(k) / k, 'same') + 1e-12)[k:-k]; st = np.abs(lv[k:] - lv[:-k])
    r['biggest_1s_loudness_step_db'] = round(float(st.max()), 1) if len(st) else None
    return r
if __name__ == '__main__':
    a = sys.argv; t0 = float(a[a.index('--from') + 1]) if '--from' in a else None; t1 = float(a[a.index('--to') + 1]) if '--to' in a else None
    r = measure(a[1], t0, t1)
    if '--json' in a: json.dump(r, open(a[a.index('--json') + 1], 'w'), indent=1)
    print(json.dumps(r, indent=1))
