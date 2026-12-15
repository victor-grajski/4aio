"""v1_liquid -- LIQUID COLOUR SURFACE: poured paint on black glass.

A flat field of pigment, no figure, no light source, no depth. A coordinate map is carried through
curl-noise currents (real advection, kept as state on a small fixed grid) and slowly relaxes, so the
pigment folds into marbled ribbons; the pigment layers themselves slide across the frame at different
drifts, so the whole surface always travels. Colour is laid in distinct pools with wet (darkened) edges,
pooled density, tide-line stains, never in smooth gradient mush.

What each curve does (all eased, nothing switches):
  low      WEIGHT. The big body-pigment masses (how much of the frame they flood) and the large slow gyres
           that carry them. When low falls the masses drain away to thin stains and tide lines on the dark.
  top      FINE AND BRIGHT. Hair-thin veins of the light pigment, and the small quick eddies that fold them.
  tex      A DIFFERENT MATERIAL. Clear solvent lenses floating on the paint, drifting on their own
           counter-current; each one magnifies the paint under it and carries a thin meniscus rim.
           tex swells them in from nothing, a few at a time.
  tension  COMPRESSION. The pigment is squeezed into tight thin strata (finer, flatter, more folded),
           the hot ribbons narrow, dark closes in from top and bottom. When tension falls the strata swell
           back into broad pools, and the release leaves a slow 'relief' afterglow (kept as state, decays
           over ~15 s) in which the accent pigment floods wide.

Colour: every colour is a mix of the five palette roles (ground, shadow, body, accent, light).
Cost live: one bilinear-warped lookup of two small noise textures per pixel (a fragment shader) plus ONE
piece of state: a 2-channel displacement texture advected each frame (a ping-pong buffer, ~430x240).
"""
import math
import numpy as np
from PIL import Image

# roles: ground (darkest), shadow, body, accent, light
HOME_PALETTE = [
    [0.012, 0.010, 0.030],   # ground: blue-black
    [0.000, 0.210, 0.210],   # shadow: deep viridian
    [0.110, 0.150, 1.000],   # body:   ultramarine
    [1.000, 0.210, 0.030],   # accent: vermilion
    [1.000, 0.860, 0.520],   # light:  naples yellow
]

F32 = np.float32


def _sm(a, b, x):
    """smoothstep"""
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _tile(rng, n, k0, k1, beta, channels):
    """Periodic gaussian random field tile, n x n x channels, unit std.
    Power lives between k0 and k1 cycles per tile, amplitude ~ k^-beta."""
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.rfftfreq(n)[None, :] * n
    k = np.sqrt(fx * fx + fy * fy)
    amp = np.where(k > 0, np.maximum(k, 1e-6) ** (-beta), 0.0)
    amp *= np.exp(-(k / k1) ** 4) * (1.0 - np.exp(-(k / k0) ** 4))
    out = np.empty((n, n, channels), F32)
    for c in range(channels):
        ph = rng.normal(size=(n, n // 2 + 1)) + 1j * rng.normal(size=(n, n // 2 + 1))
        f = np.fft.irfft2(ph * amp, s=(n, n))
        out[..., c] = (f - f.mean()) / (f.std() + 1e-9)
    return out


class _Tex:
    """Wrapped bilinear lookup into a periodic tile."""
    def __init__(self, tile):
        self.n = tile.shape[0]
        self.c = tile.shape[2]
        self.flat = np.ascontiguousarray(tile.reshape(-1, self.c))

    def __call__(self, u, v, ch=None):
        n = self.n
        x = u * n; y = v * n
        x0 = np.floor(x); y0 = np.floor(y)
        fx = (x - x0).astype(F32); fy = (y - y0).astype(F32)
        ix = x0.astype(np.int32) & (n - 1); iy = y0.astype(np.int32) & (n - 1)
        ix1 = (ix + 1) & (n - 1); iy1 = ((iy + 1) & (n - 1)) * n
        iy = iy * n
        src = self.flat if ch is None else self.flat[:, ch]
        if ch is None:
            fx = fx[..., None]; fy = fy[..., None]
        a = src[iy + ix]; b = src[iy + ix1]
        top = a + (b - a) * fx
        a = src[iy1 + ix]; b = src[iy1 + ix1]
        bot = a + (b - a) * fx
        return top + (bot - top) * fy


def _resize(a, size, box=None, mode=Image.BICUBIC):
    return np.asarray(Image.fromarray(a, mode='F').resize(size, mode, box=box))


class Direction:
    def __init__(self, W, H, seed=1):
        self.W, self.H = W, H
        self.asp = W / float(H)
        rng = np.random.default_rng(1000 + seed)
        asp = self.asp

        # noise textures
        self.texA = _Tex(_tile(rng, 256, 1.6, 10.0, 2.2, 4))   # coarse: body mass, pooling, shadow wash, wetness
        self.texB = _Tex(_tile(rng, 256, 2.0, 9.0, 2.0, 4))   # medium: accent ribbons, veins, vein mask, grain
        self.texP = _Tex(_tile(rng, 128, 3.0, 5.5, 0.0, 2))    # stream function for the currents (one scale)

        # pixel coordinates in units of picture height
        y, x = np.mgrid[0:H, 0:W].astype(F32)
        self.px = (x + 0.5) / H
        self.py = (y + 0.5) / H

        # simulation grid (fixed size, independent of W,H) with a margin round the picture
        self.m = 0.10
        self.GH = 240
        self.GW = int(round(self.GH * (asp + 2 * self.m) / (1 + 2 * self.m)))
        self.h = (1 + 2 * self.m) / self.GH
        gy, gx = np.mgrid[0:self.GH, 0:self.GW].astype(F32)
        self.gx, self.gy = gx, gy
        self.sx = (gx + 0.5) * self.h - self.m
        self.sy = (gy + 0.5) * self.h - self.m
        self.d = np.zeros((self.GH, self.GW, 2), F32)           # displacement map (the one piece of state)
        # coarse grid for the stream function and the lens field
        self.CH = 90
        self.CW = int(round(self.CH * self.GW / self.GH))
        cy, cx = np.mgrid[0:self.CH, 0:self.CW].astype(F32)
        self.hc = (1 + 2 * self.m) / self.CH
        self.cx = (cx + 0.5) * self.hc - self.m
        self.cy = (cy + 0.5) * self.hc - self.m
        # box (in sim/coarse pixels) of the picture inside the grids
        self.box_s = (self.m / self.h, self.m / self.h, (self.m + asp) / self.h, (self.m + 1) / self.h)
        self.box_c = (self.m / self.hc, self.m / self.hc, (self.m + asp) / self.hc, (self.m + 1) / self.hc)

        # currents: three scales of eddies. (eddy diameter, slide vectors of the two noise copies in H/s)
        self.octs = [
            dict(D=0.62, a=(0.030, 0.012), b=(-0.018, 0.026), rot=0.9),
            dict(D=0.27, a=(-0.045, 0.020), b=(0.030, -0.040), rot=2.1),
            dict(D=0.115, a=(0.050, 0.045), b=(-0.060, 0.015), rot=4.0),
        ]
        for o in self.octs:                                       # measure speed of each scale at unit amplitude
            vx, vy = self._curl(self._psi(o, 0.0))
            o['norm'] = 1.0 / (np.sqrt((vx * vx + vy * vy).mean()) + 1e-9)

        # solvent cells: a periodic field of round bumps of different heights; a falling threshold opens them
        self.cspan = 2.0                                          # tile width in H (wider than the picture)
        K = 96; n = 256
        cc = rng.uniform(0, 1, (K, 2)); us = rng.uniform(0, 1, K)
        cr = (0.020 + 0.100 * us ** 2.2) / self.cspan                 # many small, a few large
        chh = 0.60 + 0.90 * (0.5 * us + 0.5 * rng.uniform(0, 1, K))  # the large ones tend to open first
        ty, tx = np.mgrid[0:n, 0:n] / float(n)
        Fc = np.zeros((n, n)); Vx = np.zeros((n, n)); Vy = np.zeros((n, n))
        for i in range(K):
            ex = cc[i, 0] - tx; ex = ex - np.round(ex)
            ey = cc[i, 1] - ty; ey = ey - np.round(ey)
            bl = chh[i] * np.exp(-(ex * ex + ey * ey) / (cr[i] * cr[i]))
            Fc += bl; Vx += ex * bl; Vy += ey * bl                # V points to the centre of the nearest cell
        self.texC = _Tex(np.stack([Fc, Vx * self.cspan, Vy * self.cspan], -1).astype(F32))

        # eased copies of the curves, and the relief afterglow
        self.e = None
        self.relief_x = 0.0
        self.prev_tension = None
        self.last_t = None
        self.warm = False

    # ---- currents -------------------------------------------------------------------------------------
    def _psi(self, o, t):
        D = o['D']; f = 1.0 / (8.0 * D)
        c, s = np.cos(o['rot']), np.sin(o['rot'])
        u1 = (self.cx - o['a'][0] * t) * f; v1 = (self.cy - o['a'][1] * t) * f
        xr = c * self.cx - s * self.cy; yr = s * self.cx + c * self.cy
        u2 = (xr - o['b'][0] * t) * f * 1.13 + 0.37; v2 = (yr - o['b'][1] * t) * f * 1.13 + 0.61
        return self.texP(u1, v1, 0) + self.texP(u2, v2, 1)

    def _curl(self, psi):
        gy, gx = np.gradient(psi, self.hc)
        return gy, -gx

    # ---- the flow: advect the displacement map one step ------------------------------------------------
    def _step(self, t, dt, low, top, ten):
        amps = (0.085 * (0.30 + 0.70 * low), 0.040 * (0.70 + 0.5 * ten), 0.030 * (0.20 + 0.80 * top))
        psi = None
        for o, a in zip(self.octs, amps):
            p = self._psi(o, t) * (a * o['norm'])
            psi = p if psi is None else psi + p
        vx, vy = self._curl(psi)
        size = (self.GW, self.GH)
        vx = _resize(vx.astype(F32), size, mode=Image.BILINEAR)
        vy = _resize(vy.astype(F32), size, mode=Image.BILINEAR)
        bx = np.clip(self.gx - vx * (dt / self.h), 0.0, self.GW - 1.001)
        by = np.clip(self.gy - vy * (dt / self.h), 0.0, self.GH - 1.001)
        x0 = bx.astype(np.int32); y0 = by.astype(np.int32)
        fx = (bx - x0)[..., None]; fy = (by - y0)[..., None]
        d = self.d
        topr = d[y0, x0] * (1 - fx) + d[y0, x0 + 1] * fx
        botr = d[y0 + 1, x0] * (1 - fx) + d[y0 + 1, x0 + 1] * fx
        dn = topr * (1 - fy) + botr * fy
        dn[..., 0] -= vx * dt
        dn[..., 1] -= vy * dt
        memory = 4.0 + 3.5 * ten                                  # seconds the paint remembers its folds
        dn *= (1.0 - dt / memory)
        self.d = dn.astype(F32)

    # ---- one frame ------------------------------------------------------------------------------------
    def frame(self, t, s):
        W, H, asp = self.W, self.H, self.asp
        dt = 1.0 / 24.0 if self.last_t is None else float(np.clip(t - self.last_t, 0.0, 0.2))
        self.last_t = t

        # ease the four curves a little more (a live curve may be steppier than the arc)
        raw = np.array([s['low'], s['top'], s['tex'], s['tension']], np.float64)
        if self.e is None:
            self.e = raw.copy(); self.prev_tension = raw[3]
        else:
            self.e += (raw - self.e) * (1.0 - np.exp(-dt / 0.35))
        low, top, tex, ten = [float(v) for v in self.e]
        # relief: grows while tension is falling, decays slowly
        self.relief_x += max(0.0, self.prev_tension - ten) * 2.6
        self.relief_x *= np.exp(-dt / 15.0)
        self.prev_tension = ten
        relief = float(1.0 - np.exp(-self.relief_x))

        pal = np.asarray(s['palette'] if s.get('palette') is not None else HOME_PALETTE, F32)
        g, sh, bo, ac, li = pal[0], pal[1], pal[2], pal[3], pal[4]

        # -- the flow (first call: run it in for a few seconds so the very first frame is already folded)
        if not self.warm:
            self.warm = True
            for i in range(168, 0, -1):
                self._step(t - i / 24.0, 1.0 / 24.0, low, top, ten)
        self._step(t, dt, low, top, ten)
        dx = _resize(np.ascontiguousarray(self.d[..., 0]), (W, H), box=self.box_s)
        dy = _resize(np.ascontiguousarray(self.d[..., 1]), (W, H), box=self.box_s)
        px, py = self.px, self.py

        # -- solvent cells (tex): their own layer, half carried by the paint, drifting against it
        cells = tex > 0.003
        if cells:
            cu = (px + 0.12 * dx + 0.036 * t) * (1.0 / self.cspan) + 0.21
            cv = (py + 0.12 * dy - 0.017 * t) * (1.0 / self.cspan) + 0.63
            C = self.texC(cu, cv)
            Fc = C[..., 0]
            L = 0.36 + 1.9 * (1.0 - tex) ** 1.5                   # falling threshold: cells open and swell
            cin = _sm(L - 0.010, L + 0.010, Fc)                   # inside a cell
            mg = (0.42 * cin) / np.maximum(Fc, 0.3)               # a cell is a lens: it magnifies the paint under it
            px = px + C[..., 1] * mg
            py = py + C[..., 2] * mg
        else:
            cin = 0.0

        # -- tension squeezes the pigment into flat tight strata (about the centre)
        sxs = 1.0 + 0.30 * ten - 0.10 * relief
        sys_ = 1.0 + 1.10 * ten - 0.15 * relief
        qx = (px - 0.5 * asp) * sxs
        qy = (py - 0.5) * sys_

        # -- pigment fields: two lookups, each layer on its own drift
        ang = 0.5 + 0.45 * math.sin(t * 0.045)
        ubx, uby = 0.060 * math.cos(ang), 0.060 * math.sin(ang)   # body layer drift, H/s
        uax, uay = -0.070 * math.cos(ang * 0.6 - 0.4), 0.050 + 0.025 * math.sin(t * 0.06)
        A = self.texA((qx + dx * sxs - ubx * t) * (1 / 2.3) + 0.13, (qy + dy * sys_ - uby * t) * (1 / 2.3) + 0.71)
        B = self.texB((qx + 1.3 * dx * sxs - uax * t) * (1 / 1.25) + 0.57, (qy + 1.3 * dy * sys_ - uay * t) * (1 / 1.25) + 0.29)
        n_body, n_pool, n_wash, n_wet = A[..., 0], A[..., 1], A[..., 2], A[..., 3]
        n_acc, n_vein, n_vm, n_gr = B[..., 0], B[..., 1], B[..., 2], B[..., 3]

        # shadow wash over the ground: dark is never one flat black
        a_s = _sm(-0.7, 0.9, n_wash + 0.35 * n_gr)
        col = g + (sh - g) * (0.92 * a_s)[..., None]

        # body masses (low): pools with wet edges, pooled density, tide-line stain where they have drained
        thr_full = -0.30
        thr = float(1.25 + (thr_full - 1.25) * _sm(0.0, 1.0, low) - 0.25 * relief)
        wet = _sm(-1.2, 1.2, n_wet)
        w = 0.030 + 0.22 * wet * wet
        f = n_body - thr
        a_b = _sm(-w, w, f)
        rim = np.exp(-((f - 0.6 * w) / (0.5 * w + 0.03)) ** 2)   # pigment gathers just inside the edge
        pool = _sm(-1.1, 1.3, n_pool + 0.5 * n_gr)
        deep = sh * 0.30 + bo * 0.50
        tone = deep + (bo - deep) * pool[..., None]
        glaze = _sm(0.15, 0.75, np.abs(n_gr)) * _sm(-0.2, 0.8, n_vm)   # a second, thinner glaze sliding across the pools
        tone = tone * (1.0 - 0.33 * glaze)[..., None] + (sh * (0.33 * 0.8)) * glaze[..., None]
        tone = tone + (li - tone) * (0.10 * pool * pool * pool)[..., None]
        tone = tone * (1.0 - 0.40 * rim)[..., None]
        a_full = _sm(-w, w, n_body - thr_full)
        stain = np.clip(a_full - a_b, 0.0, 1.0)
        tide = np.exp(-((n_body - thr_full) / 0.05) ** 2) * (1.0 - a_b)
        stc = sh * 0.70 + bo * 0.30
        col = col + (stc * 0.50 - col) * (0.40 * stain)[..., None]
        col = col + (bo * 0.8 - col) * (0.45 * tide)[..., None]
        col = col + (tone - col) * (0.96 * a_b)[..., None]

        # accent ribbons: bands along the folds; tension narrows them, relief floods them
        wa = (0.40 - 0.24 * ten) * (1.0 + 1.1 * relief)
        ga = np.abs(n_acc - 0.25 * n_wet)
        amask = _sm(-0.75, 0.25, n_vm + 0.6 * n_pool + 0.5 * relief)
        ea = 0.05 + 0.10 * wet
        a_a = _sm(wa + ea, wa - ea, ga) * amask
        core = np.clip(1.0 - ga / (wa + 1e-3), 0.0, 1.0)
        rim_a = np.exp(-((ga - wa + ea) / (0.6 * ea + 0.02)) ** 2)
        tone_a = ac + (li - ac) * (0.30 * core * core)[..., None]
        tone_a = tone_a * (1.0 - 0.30 * rim_a)[..., None]
        col = col + (tone_a - col) * (0.93 * a_a)[..., None]

        # light veins (top): hair-thin, sparse, never a field of stripes
        tv = float(_sm(0.0, 1.0, top))
        vmask = _sm(0.25, 1.0, n_gr * 0.6 + n_wash * 0.5 + 1.7 * tv - 0.7)
        vein = np.exp(-(n_vein / 0.040) ** 2) * vmask * tv
        col = col + (li - col) * (0.85 * vein)[..., None]

        # cells: the paint under a cell looks wetter and richer; pigment piles up dark just outside the edge;
        # just inside, a dark ring, a hair of bright meniscus, and a soft glow that fades toward the middle
        if cells:
            dF = (Fc - L) / L                                     # 0 at the edge, grows toward the middle
            r_out = np.exp(-((dF + 0.07) / 0.06) ** 2) * (1.0 - cin)
            r_dark = np.exp(-((dF - 0.03) / 0.035) ** 2) * cin
            r_line = np.exp(-((dF - 0.085) / 0.028) ** 2) * cin
            glow = cin * np.exp(-np.clip(dF - 0.085, 0.0, None) / 0.30)
            col = col * (1.0 + 0.25 * cin - 0.50 * r_out - 0.75 * r_dark)[..., None]
            col = col + (0.40 * glow)[..., None] * ac * (1.0 - col)
            lift = ac * 0.45 + li * 0.55
            col = col + (lift - col) * (0.55 * r_line)[..., None]

        # tension: dark closes in from top and bottom (and a little from the sides)
        ey = np.abs(self.py - 0.5) * 2.0
        ex = np.abs(self.px / asp - 0.5) * 2.0
        vg = 1.0 - (0.15 + 0.50 * ten) * _sm(0.15, 1.05, np.sqrt(ey * ey + 0.35 * ex * ex))
        col = g * 0.6 + (col - g * 0.6) * vg[..., None]

        # soft shoulder: never a pure white field
        col = np.clip(col, 0.0, None)
        col = col / (1.0 + 0.06 * col * col)
        return np.clip(col, 0.0, 0.97).astype(F32)
