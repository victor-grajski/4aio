#!/usr/bin/env python3
"""Render a picture direction along the shared arc.
usage: python3 render_direction.py <folder with direction.py> --out <outdir> [--scale 0.5] [--until 64] [--no-video] [--palette-from <other folder>]
Writes: clip.mp4 (unless --no-video), still_06.png still_24.png still_43.png still_56.png,
        strip_arc.png (8 frames across the whole arc), strip_motion.png (6 frames 0.25 s apart, from t=24 s).
The direction is stepped frame by frame from t=0 at 24 fps, so directions that keep state work."""
import sys, os, time, argparse, subprocess, importlib.util
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arc as A
def load(folder):
    spec = importlib.util.spec_from_file_location('direction_' + os.path.basename(os.path.abspath(folder)), os.path.join(folder, 'direction.py'))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
def to8(f):
    return (np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8)
def main():
    ap = argparse.ArgumentParser(); ap.add_argument('folder'); ap.add_argument('--out', required=True)
    ap.add_argument('--scale', type=float, default=1.0); ap.add_argument('--until', type=float, default=A.DUR)
    ap.add_argument('--no-video', action='store_true'); ap.add_argument('--palette-from'); ap.add_argument('--seed', type=int, default=1)
    a = ap.parse_args()
    W = int(640 * a.scale) // 2 * 2; H = int(360 * a.scale) // 2 * 2
    os.makedirs(a.out, exist_ok=True)
    m = load(a.folder); d = m.Direction(W, H, a.seed)
    pal = None
    if a.palette_from: pal = np.array(load(a.palette_from).HOME_PALETTE, np.float32)
    nfr = int(a.until * A.FPS)
    ff = None
    if not a.no_video:
        ff = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (W, H), '-r', str(A.FPS), '-i', '-',
                               '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', os.path.join(a.out, 'clip.mp4')], stdin=subprocess.PIPE)
    still_fr = {int(t * A.FPS): t for t in A.STILL_TIMES}
    arc_fr = [int(i * (nfr - 1) / 7) for i in range(8)]; mot_fr = [int(24 * A.FPS) + i * 6 for i in range(6)]
    arc_imgs, mot_imgs = [], []
    t0 = time.time(); worst = 0
    for i in range(nfr):
        t = i / A.FPS; s = A.arc(t)
        if pal is not None: s['palette'] = pal
        t1 = time.time(); f = d.frame(t, s); worst = max(worst, time.time() - t1)
        f = np.asarray(f)
        if f.shape != (H, W, 3): raise SystemExit('frame() must return an array of shape (H, W, 3) = (%d, %d, 3), got %r' % (H, W, f.shape))
        if not np.isfinite(f).all(): raise SystemExit('frame() returned non-finite values at t=%.2f' % t)
        u = to8(f)
        if ff: ff.stdin.write(u.tobytes())
        if i in still_fr: Image.fromarray(u).save(os.path.join(a.out, 'still_%02d.png' % int(still_fr[i])))
        if i in arc_fr: arc_imgs.append(u)
        if i in mot_fr: mot_imgs.append(u)
    if ff: ff.stdin.close(); ff.wait()
    def strip(imgs, name, cols):
        if not imgs: return
        th = [np.asarray(Image.fromarray(x).resize((320, 180), Image.LANCZOS)) for x in imgs]
        rows = [np.concatenate(th[r:r + cols], 1) for r in range(0, len(th), cols) if len(th[r:r + cols]) == cols]
        Image.fromarray(np.concatenate(rows, 0)).save(os.path.join(a.out, name))
    strip(arc_imgs, 'strip_arc.png', 4); strip(mot_imgs, 'strip_motion.png', 3)
    dt = time.time() - t0
    print('rendered %d frames at %dx%d in %.1f s (%.3f s a frame, slowest %.3f s)' % (nfr, W, H, dt, dt / max(nfr, 1), worst))
if __name__ == '__main__': main()
