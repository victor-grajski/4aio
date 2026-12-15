#!/usr/bin/env python3
"""Conservative flash count, after WCAG 2.3.1 (general flash: a pair of opposing luminance changes of 10% of full scale or more;
limit 3 flashes in any second over more than a quarter of the picture). Works per pixel on a 160x90 copy, ignores the rule's
'contiguous area' and 'darker state below 0.8' refinements, so it over-counts if anything.
Prints the largest share of the picture that had 3 or more flashes (6 or more swings) inside any one second, and the largest with 1 or more."""
import sys, subprocess, numpy as np
def check(path, thr=0.10):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-vf', 'scale=160:90', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(-1, 90 * 160).astype(np.float32) / 255
    n = len(f); ext = f[0].copy(); d = np.zeros(f.shape[1], np.int8); sw = np.zeros((n, f.shape[1]), np.uint8)
    for i in range(1, n):
        x = f[i]
        up = (x - ext >= thr) & (d <= 0); dn = (ext - x >= thr) & (d >= 0)
        sw[i] = (up | dn) & (d != 0) | 0          # a swing counts once a direction exists (first move only sets direction)
        first = (up | dn) & (d == 0)
        d = np.where(up, 1, np.where(dn, -1, d)).astype(np.int8)
        ext = np.where(up | dn, x, np.where(d > 0, np.maximum(ext, x), np.where(d < 0, np.minimum(ext, x), ext)))
    c = np.cumsum(sw.astype(np.int32), 0); win = c[24:] - c[:-24]
    return float((win >= 6).mean(1).max()), float((win >= 2).mean(1).max())
if __name__ == '__main__':
    for p in sys.argv[1:]:
        a, b = check(p); print('%-28s share with 3+ flashes in a second: %.4f   share with 1+ flash in a second: %.3f' % (p.split('/')[-2], a, b))
