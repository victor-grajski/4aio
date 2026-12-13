# Find click onsets (the kick's first sample is a full-scale impulse) and report distance from a grid.
# usage: python3 onsets.py file.wav [period_s=60/132] [mode=grid|spacing]
import sys, numpy as np, wavio
path = sys.argv[1]; period = eval(sys.argv[2]) if len(sys.argv) > 2 else 60/132; mode = sys.argv[3] if len(sys.argv) > 3 else 'grid'
sr, x = wavio.load(path); y = x[:, 0]
idx = np.flatnonzero(y >= 0.95)
# keep first sample of each run / ignore re-triggers within 20 ms
on = [];
for i in idx:
    if not on or i - on[-1] > 0.02 * sr: on.append(int(i))
on = np.array(on)
P = period * sr
print(f"{path}: sr {sr}, {len(y)} frames ({len(y)/sr:.3f} s), {len(on)} onsets, grid period {P:.4f} samples")
if len(on) < 2: sys.exit(0)
if mode == 'grid':
    k = np.arange(len(on)); dev = on - k * P
    print(f"  onset[k] - k*period (samples): min {dev.min():+.3f} max {dev.max():+.3f} mean {dev.mean():+.3f}  (first onset at sample {on[0]})")
    ideal = np.floor(k * P + 1e-9).astype(int); ideal_r = np.round(k * P).astype(int)
    print(f"  equals floor(k*P) for {int((on == ideal).sum())}/{len(on)}; equals round(k*P) for {int((on == ideal_r).sum())}/{len(on)}")
d = np.diff(on); e = d - P
print(f"  spacing error vs period (samples): min {e.min():+.2f} max {e.max():+.2f} mean {e.mean():+.3f} sd {e.std():.3f} | in ms: sd {e.std()/sr*1000:.4f} max|e| {np.abs(e).max()/sr*1000:.4f}")
# drift-free residual: fit a line onset = a + b*k
k = np.arange(len(on)); b, a = np.polyfit(k, on, 1); r = on - (a + b * k)
print(f"  line fit: period {b:.4f} samples ({(b/P-1)*1e6:+.1f} ppm vs nominal), residual sd {r.std():.3f} samples ({r.std()/sr*1000:.4f} ms), max|r| {np.abs(r).max():.2f} samples ({np.abs(r).max()/sr*1000:.4f} ms)")
# split spacings into "clean" ones and steps. A one-way negative step with no matching positive one = the (fake) sound card's clock lost time.
clean = np.abs(e) <= 4; neg = e < -4; pos = e > 4
print(f"  spacings within +-4 samples: {int(clean.sum())}/{len(e)} (those: mean {e[clean].mean() if clean.any() else 0:+.2f}, sd {e[clean].std() if clean.any() else 0:.2f} samples); "
      f"negative steps: {int(neg.sum())} (sum {e[neg].sum():.0f} samples, largest {e[neg].min() if neg.any() else 0:.0f}); positive steps: {int(pos.sum())} (sum {e[pos].sum():.0f}, largest {e[pos].max() if pos.any() else 0:.0f})")
