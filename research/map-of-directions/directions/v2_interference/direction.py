"""v2_interference: optical interference. A flat, exact standing-wave field.

Wide, soft sine wave systems are ADDED like real waves (a wave tank, not a print):
  A, B  rings from two slowly circling centres            -> their beating is a fan of hyperbolas
  D     rings from a third centre (comes in with weight)  -> the fan closes into a lattice of cells
  C     a plane grating that slowly turns, never drawn itself; only its crossings with the crests light up
What you see is the beating: islands of ripple, and between them the calm nodal zones, which glow in the one
accent colour as large stripe-free moire forms. Those forms travel several times faster than the layers.

What each curve does (all eased, nothing switches):
  low      weight. How many sources interfere and how heavy the forms are. Mid: two sources, a fan. High: the third
           source arrives and the fan closes into a lattice; crests are broad, accent bands wide. In the breath
           only ring system A is left, drawn as thin lines, with one faint accent ring.
  top      the fine bright element: a hairline of 'light' on the crest centres and small points where the
           hidden grating C crosses them.
  tex      a sheet of uneven GLASS over the picture (a different, soft, non-periodic material). It bends the
           layers' coordinates (mostly together, a little apart, so the moire swims) and leaves a broad pale sheen.
  tension  closing in: the centres converge (the moire becomes one bulls-eye), wavelengths shorten a little,
           the rings turn and travel INWARD and an aperture closes from the edges. Release: all of it opens outward.

Colour: every colour is a mix of the five palette roles. ground = troughs, shadow = trough glow,
body = the ripples, light = crest peaks, hairlines and points, accent = the nodal moire forms only.

Cost: one formula per pixel plus four phase accumulators kept on the CPU (uniforms). A fragment shader.
"""
import numpy as np

HOME_PALETTE = [
    [0.008, 0.010, 0.020],   # ground: blue-black
    [0.035, 0.075, 0.140],   # shadow: deep ink blue
    [0.360, 0.470, 0.560],   # body: cold steel
    [1.000, 0.200, 0.060],   # accent: vermilion
    [0.960, 0.930, 0.840],   # light: ivory
]

TAU = 2.0 * np.pi


def sstep(a, b, x):
    u = np.clip((x - a) / (b - a), 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


class Direction:
    def __init__(self, W, H, seed=1):
        self.W, self.H = W, H
        rs = np.random.RandomState(seed)
        y, x = np.mgrid[0:H, 0:W].astype(np.float32)
        self.X = (x + 0.5 - W / 2.0) / (H / 2.0)       # -16/9 .. 16/9
        self.Y = (y + 0.5 - H / 2.0) / (H / 2.0)       # -1 .. 1
        self.P = 0.17                                   # base wavelength (half-heights): about 12 across the height
        # glass: four long irregular waves (wavelength 1.3 .. 2.8), fixed directions
        ang = rs.uniform(0, TAU, 4)
        lam = np.array([2.8, 2.1, 1.6, 1.3])
        self.gq = (np.stack([np.cos(ang), np.sin(ang)], 1) * (TAU / lam)[:, None]).astype(np.float32)
        self.gw = np.array([0.23, -0.31, 0.39, -0.27]) * TAU * 0.5   # slow drift of the glass
        self.gp = rs.uniform(0, TAU, 4)
        self.ga = np.array([1.0, 0.8, 0.6, 0.45])
        # phase accumulators (cycles): travel of A, B, D, C; state, because speed depends on tension
        self.tA = self.tB = self.tD = self.tC = 0.0
        self.last_t = None

    def frame(self, t, s):
        X, Y = self.X, self.Y
        pal = np.asarray(s['palette'] if s.get('palette') is not None else HOME_PALETTE, np.float32)
        ground, shadow, body, accent, light = pal
        low, top, tex, ten = float(s['low']), float(s['top']), float(s['tex']), float(s['tension'])
        dt = 0.0 if self.last_t is None else max(0.0, t - self.last_t)
        self.last_t = t

        # ---- tension: travel direction, convergence, compression, aperture
        close = sstep(0.35, 1.0, ten)                       # 0 open .. 1 closed
        self.tA += dt * 0.44 * (1.0 - 1.9 * sstep(0.50, 0.95, ten))    # outward; turns inward under tension
        self.tB += dt * 0.29 * (1.0 - 2.4 * sstep(0.62, 1.00, ten))
        self.tD += dt * 0.36 * (1.0 - 2.0 * sstep(0.56, 0.98, ten))
        self.tC += dt * 0.21
        P = self.P * (1.0 - 0.20 * close)
        wD = sstep(0.70, 0.90, float(s['low']))
        pA, pB, pD, pC = P, P * (1.02 + 0.04 * wD + 0.10 * close), P * (0.94 - 0.05 * close), P

        # ---- low: which sources are present and how heavy
        wB = sstep(0.18, 0.62, low)
        heavy = sstep(0.2, 0.85, low)

        # ---- geometry: the centres circle a slowly wandering midpoint (2 sources opposite, 3 in a triangle)
        mid_x = 0.38 * np.sin(TAU * t / 47.0 + 0.6); mid_y = 0.20 * np.sin(TAU * t / 31.0 + 2.0)
        al = TAU * t / 40.0 + 0.2
        sep = (0.30 + 0.09 * np.sin(TAU * t / 23.0)) * (1.0 - 0.92 * close)
        aB = al + np.pi - (np.pi / 3.0) * wD
        aD = al + np.pi + (np.pi / 3.0) * wD
        ax, ay = mid_x + sep * np.cos(al), mid_y + sep * np.sin(al)
        bx, by = mid_x + sep * np.cos(aB), mid_y + sep * np.sin(aB)
        dx, dy = mid_x + sep * np.cos(aD), mid_y + sep * np.sin(aD)
        th = 0.35 + TAU * t / 90.0                          # grating direction, turns slowly
        nx, ny = np.cos(th), np.sin(th)

        # ---- tex: the glass. A smooth irregular height field h and its slope (the refraction)
        h = np.zeros_like(X); Gx = np.zeros_like(X); Gy = np.zeros_like(X)
        for q, w, p, a in zip(self.gq, self.gw, self.gp, self.ga):
            ph = q[0] * X + q[1] * Y + np.float32(w * t + p)
            h += np.float32(a) * np.sin(ph)
            c = np.float32(a) * np.cos(ph)
            Gx += c * q[0]; Gy += c * q[1]
        Gx *= tex; Gy *= tex
        GC, GD = 0.012, 0.0030                              # common bend, and the small difference between layers

        # ---- the wave systems (soft core so the rings widen at the centre, like Newton's rings)
        core = 0.05
        Xc, Yc = X + GC * Gx, Y + GC * Gy
        rA = np.sqrt((Xc + GD * Gx - ax) ** 2 + (Yc + GD * Gy - ay) ** 2 + core)
        rB = np.sqrt((Xc - GD * Gx - bx) ** 2 + (Yc - GD * Gy - by) ** 2 + core)
        rD = np.sqrt((Xc - GD * Gy - dx) ** 2 + (Yc + GD * Gx - dy) ** 2 + core)
        fA = TAU * (rA / pA - self.tA)
        fB = TAU * (rB / pB - self.tB)
        fD = TAU * (rD / pD - self.tD)
        fC = TAU * ((Xc * nx + Yc * ny) / pC - self.tC)
        cA, sA = np.cos(fA), np.sin(fA)
        cB, sB = np.cos(fB), np.sin(fB)
        cD, sD = np.cos(fD), np.sin(fD)
        cC = np.cos(fC)
        N = 1.0 + wB + wD
        u = (cA + wB * cB + wD * cD) / N                    # the field, -1..1: a wave tank with up to three sources
        # envelope for the accent: same sum, but B never quite leaves (so the breath keeps one faint ring)
        gB = 0.35 + 0.65 * wB; M = 1.0 + gB + wD
        er = (cA + gB * cB + wD * cD) / M; ei = (sA + gB * sB + wD * sD) / M
        calm = 1.0 - (er * er + ei * ei)                    # 0 where the waves agree .. 1 where they cancel: the moire, no carrier
        calm = calm / (1.0 - (max(0.0, 1.0 - gB - wD) / M) ** 2)   # full depth even when B is faint

        # ---- ripples: crests in body, peaks toward light; troughs keep a little shadow
        up = np.clip(u * (1.0 + 0.12 * wD), 0.0, 1.0)
        cr = up ** (4.2 - 1.8 * heavy)                      # heavy = broader crests, lifted = thin lines
        tr = np.clip(-u, 0.0, 1.0) ** 1.5
        rip_gain = 0.72 + 0.10 * heavy

        # ---- accent: the large beat forms. The calm zones between the ripple islands glow, stripe-free.
        acc = calm ** (5.2 - 1.2 * heavy + 3.0 * wD) * (0.40 + 0.22 * heavy + 0.25 * wD)

        # ---- top: hairline on the crest centres, and points where the hidden grating C crosses them
        fine = (up ** 40 * 0.5 + up ** 4 * (0.5 + 0.5 * cC) ** 8 * 1.3) * top

        # ---- compose
        one = np.ones_like(X)[..., None]
        img = ground * one
        img = img + shadow * (0.55 * tr + 0.25 * (1.0 - calm))[..., None]
        img = img + accent * acc[..., None]
        img = img + (body + (light - body) * (0.35 * cr[..., None])) * (rip_gain * cr)[..., None]
        img = img + light * fine[..., None]

        # glass sheen: broad pale bands along the glass's own height, only where there is glass
        sheen = (0.5 + 0.5 * np.sin(1.7 * h + np.float32(0.4 * t))) ** 3
        img = img + (0.6 * body + 0.4 * light) * (0.10 * tex * sheen)[..., None]

        # ---- aperture: closes from the edges under tension, never to black
        rr = np.sqrt(((X - mid_x) / 1.25) ** 2 + (Y - mid_y) ** 2)
        ap = 1.0 - 0.72 * close * sstep(0.35, 1.35, rr)
        img = img * ap[..., None]
        return np.clip(img, 0.0, 1.0).astype(np.float32)
