# Experiment C analysis. ch0 = click + filtered saw, ch1 = probe (cutoff / 20000 written by the synth itself).
# usage: python3 analyze_C.py file.wav <glide|glideExp>
import sys, numpy as np, wavio
path, kind = sys.argv[1], sys.argv[2]
sr, x = wavio.load(path); a, p = x[:, 0], x[:, 1]
s0 = int(np.flatnonzero(a >= 0.95)[0])           # reference click sample
c = p * 20000.0                                   # cutoff in Hz as the server computed it
want = s0 + 2.0005 * sr
moved = np.flatnonzero((np.arange(len(c)) > s0 + 1000) & (c > 400.0 + 0.01))
st = int(moved[0]) - 1                            # last sample still at 400 (the ramp starts from here)
print(f"{path}: click at sample {s0}; /n_set stamped {2.0005*sr:.0f} samples later (sample {want:.0f})")
print(f"  cutoff starts moving at sample {st} = {st - s0} after the click: {st - want:+.0f} samples ({(st - want)/sr*1000:+.3f} ms) from the stamp; block index offset {(st - s0) % 64}")
seg = c[st: st + 4 * sr + 200]
d = np.diff(c[s0 + 500: st + 5 * sr])
print(f"  before the set: cutoff min {c[s0+500:st].min():.3f} max {c[s0+500:st].max():.3f} Hz")
print(f"  biggest sample-to-sample change of cutoff anywhere: {np.abs(d).max():.5f} Hz (a step would be up to 3600 Hz)")
if kind == 'glide':
    n = np.arange(4 * sr + 1); ideal = 400 + 3600 * n / (4 * sr)
    err = seg[:len(ideal)] - ideal
    reach = np.flatnonzero(c >= 4000 - 0.01); en = int(reach[0])
    print(f"  linear ramp: reaches 4000 Hz at sample {en} = {(en - st)/sr:.5f} s after it started (asked 4 s); max deviation from a straight line {np.abs(err).max():.4f} Hz; slope per sample {3600/(4*sr):.5f} Hz")
else:
    for frac in (0.5, 0.9, 0.99, 0.999):
        i = int(np.flatnonzero(seg >= 400 + 3600 * frac)[0]); print(f"  exponential lag: {frac*100:.1f}% of the way after {i/sr:.3f} s", end=';')
    print()
print(f"  after: cutoff settles at {c[st + 5*sr - 1000: st + 5*sr].mean():.3f} Hz")
# audio side: spectral centroid of ch0 in 4096-sample windows, hop 2400 (50 ms)
def centroid(i):
    w = a[i:i + 4096] * np.hanning(4096); m = np.abs(np.fft.rfft(w)); f = np.fft.rfftfreq(4096, 1 / sr); return (m * f).sum() / max(m.sum(), 1e-12)
t = np.arange(-1.0, 5.0, 0.05); cs = np.array([centroid(int(st + tt * sr)) for tt in t])
pre = cs[t < -0.1]; dur = cs[(t >= 0) & (t <= 3.9)]; post = cs[t > 4.2]
print(f"  audio spectral centroid: before {pre.mean():.0f} Hz (sd {pre.std():.1f}), after {post.mean():.0f} Hz (sd {post.std():.1f}); during the glide it rises in {int((np.diff(dur) > 0).sum())} of {len(dur)-1} 50 ms steps, biggest single step {np.diff(dur).max():.0f} Hz of {post.mean()-pre.mean():.0f} total")
ad = np.abs(np.diff(a)); print(f"  audio: largest sample-to-sample jump in the 1 s before the set {ad[st-sr:st].max():.4f}, in the 50 ms around the set {ad[st-1200:st+1200].max():.4f}, during the glide {ad[st:st+4*sr].max():.4f} (no click at the change if these are alike)")
