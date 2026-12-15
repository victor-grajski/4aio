#!/usr/bin/env python3
"""Blend tests between picture directions, from their rendered clips. Measures, for every pair and three ways of blending,
how much of EACH picture survives in the blend (correlation of the blend's edge map with each source's edge map; the lower
of the two is the score) and how much of the frame is pushed toward white. Also writes blend stills for chosen pairs."""
import sys, os, json, subprocess, itertools
import numpy as np
from PIL import Image
NAMES = ['v1_liquid', 'v2_interference', 'v3_particles', 'v4_lightfog', 'v5_growth', 'v6_lattice', 'v7_body', 'v8_trails']
TIMES = [24.0, 43.0, 56.0]
def grab(name, t, w=640, h=360):
    raw = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-ss', str(t), '-i', 'out/%s/clip.mp4' % name, '-frames:v', '1', '-vf', 'scale=%d:%d' % (w, h), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(np.float32) / 255
def luma(x): return x @ np.array([.2126, .7152, .0722], np.float32)
def blur(a, k=3):
    for ax in (0, 1):
        a = sum(np.roll(a, s, ax) for s in range(-k, k + 1)) / (2 * k + 1)
    return a
def edges(x):
    l = luma(x); gx = np.abs(np.roll(l, -1, 1) - l); gy = np.abs(np.roll(l, -1, 0) - l); return blur(gx + gy, 2)
def corr(a, b):
    a = a - a.mean(); b = b - b.mean(); d = np.sqrt((a * a).sum() * (b * b).sum()); return float((a * b).sum() / d) if d > 0 else 0.0
def smooth(x, a, b):
    u = np.clip((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
def crossfade(A, B): return 0.5 * A + 0.5 * B
def screen(A, B): return 1 - (1 - A) * (1 - B)            # two lights on one wall
def mask(A, B):                                            # B grows through A where B is bright
    m = smooth(blur(luma(B), 4), 0.06, 0.35)[..., None]; return A * (1 - m) + B * m
def inside(A, B):                                          # A's surface shown only inside B's light: B is the shape, A is the skin
    m = smooth(blur(luma(B), 2), 0.04, 0.30)[..., None]; return A * m * 1.25 + B * 0.18
WAYS = {'crossfade': crossfade, 'screen': screen, 'mask': mask}
EXTRA = {'inside': inside}
def main():
    F = {n: {t: grab(n, t) for t in TIMES} for n in NAMES if os.path.exists('out/%s/clip.mp4' % n)}
    names = list(F); res = {}
    for a, b in itertools.combinations(names, 2):
        r = {}
        for wn, fn in WAYS.items():
            sa, sb, wh = [], [], []
            for t in TIMES:
                A, B = F[a][t], F[b][t]; S = fn(A, B); e = edges(S)
                sa.append(corr(e, edges(A))); sb.append(corr(e, edges(B))); wh.append(float((luma(S) > 0.8).mean()))
            r[wn] = {'a_survives': round(float(np.mean(sa)), 2), 'b_survives': round(float(np.mean(sb)), 2), 'both': round(float(min(np.mean(sa), np.mean(sb))), 2), 'white_share': round(float(np.mean(wh)), 3)}
        for wn, pair in (('a_inside_b', (0, 1)), ('b_inside_a', (1, 0))):
            sa, sb = [], []
            for t in TIMES:
                P = (F[a][t], F[b][t]); S = inside(P[pair[0]], P[pair[1]]); e = edges(S)
                sa.append(corr(e, edges(F[a][t]))); sb.append(corr(e, edges(F[b][t])))
            r[wn] = {'a_survives': round(float(np.mean(sa)), 2), 'b_survives': round(float(np.mean(sb)), 2), 'both': round(float(min(np.mean(sa), np.mean(sb))), 2)}
        # do the two pictures put their detail in the same places? (lower = they leave room for each other)
        r['detail_overlap'] = round(float(np.mean([corr(edges(F[a][t]), edges(F[b][t])) for t in TIMES])), 2)
        res[a + '+' + b] = r
    json.dump(res, open('out/blends.json', 'w'), indent=1)
    os.makedirs('out/blends', exist_ok=True)
    for spec in sys.argv[1:]:
        a, b, way, t = spec.split(':'); t = float(t); A, B = grab(a, t), grab(b, t)
        S = WAYS[way](A, B) if way in WAYS else (mask(B, A) if way == 'mask_ba' else inside(A, B))
        Image.fromarray((np.clip(S, 0, 1) * 255).astype(np.uint8)).save('out/blends/%s__%s__%s__%d.jpg' % (a, b, way, int(t)), quality=88)
    rows = sorted(res.items(), key=lambda kv: -max(kv[1][w]['both'] for w in WAYS))
    for k, v in rows: print('in %.2f/%.2f ' % (v['a_inside_b']['both'], v['b_inside_a']['both']) + '%-34s overlap %5.2f | ' % (k, v['detail_overlap']) + ' | '.join('%s both %.2f white %.3f' % (w, v[w]['both'], v[w]['white_share']) for w in WAYS))
if __name__ == '__main__': main()
