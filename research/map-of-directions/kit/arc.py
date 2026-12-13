"""The shared arc: the only thing every direction (picture or sound) reads.
Four slow curves over 64 seconds, each 0..1. Nothing here knows a tempo, so no picture can jump on a beat.
  low      weight of the low end (kick and bass present and heavy)
  top      hats and air
  tex      the texture layer on top ("sauce", the third deck)
  tension  filter and space closing in; peaks in the breath, then releases
The arc squeezes about four minutes of a set into one: groove builds (0-34 s), a breath where the low end
leaves and texture and tension peak (38-48 s), the return (50-64 s)."""
import math
DUR = 64.0
FPS = 24
POINTS = {
    'low':     [(0, .50), (10, .80), (34, .85), (40, .25), (46, .20), (50, .90), (64, .90)],
    'top':     [(0, 0.0), (8, 0.0), (20, .60), (32, .80), (40, .35), (46, .30), (52, .75), (64, .70)],
    'tex':     [(0, 0.0), (16, 0.0), (26, .70), (34, .25), (42, .90), (48, .50), (56, .30), (64, .30)],
    'tension': [(0, .30), (30, .50), (46, 1.0), (50, .20), (64, .25)],
}
def _interp(pts, t):
    if t <= pts[0][0]: return pts[0][1]
    for (t0, v0), (t1, v1) in zip(pts, pts[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0)
            u = u * u * (3 - 2 * u)          # smoothstep: every change eases in and out
            return v0 + (v1 - v0) * u
    return pts[-1][1]
def arc(t):
    """State at time t (seconds). Returns dict with t, dur, low, top, tex, tension."""
    s = {k: _interp(p, t) for k, p in POINTS.items()}
    s['t'] = t; s['dur'] = DUR
    return s
def arc_array(sr):
    """Each curve sampled at rate sr (Hz) as numpy arrays, for sound engines."""
    import numpy as np
    n = int(DUR * sr)
    out = {}
    for k, pts in POINTS.items():
        tt = np.arange(n) / sr
        xs = np.array([p[0] for p in pts], float); ys = np.array([p[1] for p in pts], float)
        idx = np.clip(np.searchsorted(xs, tt, side='right') - 1, 0, len(xs) - 2)
        u = np.clip((tt - xs[idx]) / (xs[idx + 1] - xs[idx]), 0, 1); u = u * u * (3 - 2 * u)
        out[k] = ys[idx] + (ys[idx + 1] - ys[idx]) * u
    return out
STILL_TIMES = [6.0, 24.0, 43.0, 56.0]   # low only / top and texture in / peak of the breath / the return
if __name__ == '__main__':
    for t in range(0, 65, 4):
        s = arc(t); print(t, ' '.join('%s=%.2f' % (k, s[k]) for k in ('low', 'top', 'tex', 'tension')))
