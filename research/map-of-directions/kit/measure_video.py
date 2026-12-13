#!/usr/bin/env python3
"""Numbers for one clip. usage: python3 measure_video.py clip.mp4 [--json out.json]
Decodes at 160x90, 24 fps. Everything is measured on what the file holds, not on what a person sees."""
import sys, os, json, subprocess
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arc as A
def decode(path, w=160, h=90):
    raw = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', path, '-vf', 'scale=%d:%d:flags=area' % (w, h), '-r', '24', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3).astype(np.float32) / 255
def measure(path):
    v = decode(path); n = len(v)
    luma = v @ np.array([.2126, .7152, .0722], np.float32)
    rg = v[..., 0] - v[..., 1]; yb = .5 * (v[..., 0] + v[..., 1]) - v[..., 2]
    colourful = np.sqrt(rg.std((1, 2)) ** 2 + yb.std((1, 2)) ** 2) + .3 * np.sqrt(rg.mean((1, 2)) ** 2 + yb.mean((1, 2)) ** 2)   # Hasler-Susstrunk, per frame
    mean_l = luma.mean((1, 2))
    gx = np.abs(np.diff(luma, axis=2)).mean((1, 2)); gy = np.abs(np.diff(luma, axis=1)).mean((1, 2)); detail = gx + gy
    def lagdiff(k):
        if k >= n: return float('nan')
        return float(np.abs(v[k:] - v[:-k]).mean())
    lags = {'1/24 s': 1, '0.25 s': 6, '1 s': 24, '4 s': 96, '16 s': 384}
    nov = {name: lagdiff(k) for name, k in lags.items()}
    motion = np.abs(np.diff(v, axis=0)).mean((1, 2, 3))             # frame to frame change
    # flicker: how much the whole-frame brightness wobbles faster than 2 Hz, as % of mean brightness
    k = 12; sm = np.convolve(mean_l, np.ones(k) / k, 'same'); fl = (mean_l - sm)[k:-k]
    flicker_global = float(fl.std() / (mean_l.mean() + 1e-6) * 100)
    # local flicker: back-and-forth change per pixel (second difference in time), as % of full scale
    flicker_local = float(np.abs(luma[2:] - 2 * luma[1:-1] + luma[:-2]).mean() * 100)
    # spatial spectrum: centroid (cycles per picture width) and peakiness (periodic vs noisy)
    idx = np.linspace(0, n - 1, 24).astype(int); cents = []; peaks = []
    fy = np.fft.fftfreq(90)[:, None] * 90 * (160 / 90); fx = np.fft.rfftfreq(160)[None, :] * 160
    rad = np.sqrt((fy * 90 / 160) ** 2 * (160 / 90) ** 2 + fx ** 2)
    for i in idx:
        f = np.abs(np.fft.rfft2(luma[i] - luma[i].mean())) ** 2; f[0, 0] = 0
        tot = f.sum() + 1e-12; cents.append(float((f * rad).sum() / tot)); peaks.append(float(f.max() / tot))
    # hue spread: circular variance of hue weighted by saturation
    mx = v.max(-1); mn = v.min(-1); sat = (mx - mn)
    hue = np.arctan2(np.sqrt(3) * (v[..., 1] - v[..., 2]), 2 * v[..., 0] - v[..., 1] - v[..., 2])
    wsum = sat.sum() + 1e-9; R = np.hypot((np.cos(hue) * sat).sum(), (np.sin(hue) * sat).sum()) / wsum
    tt = np.arange(n) / 24.0; curves = {k2: np.array([A.arc(t)[k2] for t in tt]) for k2 in ('low', 'top', 'tex', 'tension')}
    def corr(a, b):
        a = a - a.mean(); b = b - b.mean(); d = np.sqrt((a * a).sum() * (b * b).sum()); return float((a * b).sum() / d) if d > 0 else 0.0
    feats = {'brightness': mean_l, 'colour': colourful, 'detail': detail, 'motion': np.concatenate([[motion[0]], motion])}
    follows = {fn: {cn: round(corr(fv[:n], cv), 2) for cn, cv in curves.items()} for fn, fv in feats.items()}
    return {
        'seconds': round(n / 24, 1),
        'brightness_mean': round(float(mean_l.mean()), 3), 'brightness_min_max': [round(float(mean_l.min()), 3), round(float(mean_l.max()), 3)],
        'contrast_p5_p95': [round(float(np.percentile(luma, 5)), 3), round(float(np.percentile(luma, 95)), 3)],
        'colourfulness': round(float(colourful.mean()), 3), 'hue_spread': round(float(1 - R), 3),
        'detail': round(float(detail.mean()), 4),
        'spatial_centroid_cycles_per_width': round(float(np.mean(cents)), 1), 'periodicity_peak_share': round(float(np.mean(peaks)), 4),
        'change_at_lag': {k2: round(x, 4) for k2, x in nov.items()},
        'slow_to_fast_ratio': round(nov['16 s'] / (nov['1/24 s'] + 1e-9), 1),
        'flicker_global_pct': round(flicker_global, 3), 'flicker_local_pct': round(flicker_local, 3),
        'follows': follows,
    }
if __name__ == '__main__':
    r = measure(sys.argv[1])
    if '--json' in sys.argv: json.dump(r, open(sys.argv[sys.argv.index('--json') + 1], 'w'), indent=1)
    print(json.dumps(r, indent=1))
