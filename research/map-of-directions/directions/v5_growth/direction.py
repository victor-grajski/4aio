"""v5_growth : ORGANIC GROWTH.  A living coral / lichen skin, seen close, like a dark-field micrograph.

What it is
  A Gray-Scott reaction-diffusion simulation (two chemicals U, V) on a fixed coarse torus grid (GW x GH, independent of
  the output size, so the picture is the same at any W, H). It is stepped NS times per frame, carried along by a slow
  swirling flow (semi-Lagrangian advection), upsampled smoothly and shaded as translucent cells with glowing membranes.
  The chemistry (feed f, kill k, diffusion scale) is a drifting MAP over the frame, so in one place the tissue is a
  porous sponge, next to it brain-coral labyrinth, then worms, then single dividing cells, then bare ground where
  nothing can live. Tissue is carried through these zones and the zones drift, so colonies grow at their fronts, split,
  and die back behind. Spores land all the time, so bare ground is re-colonised wherever the chemistry allows.
  Feed is kept above 0.031: below that the cells pulse in step and the whole frame flickers.

What each curve does (all eased, nothing switches)
  low      WEIGHT = mass and thickness of the tissue. High: larger diffusion scale (thick, heavy coral) and vitality
           pushed toward the dense sponge / labyrinth end, with dark old hearts inside the colonies. In the breath
           (low 0.2) the scale falls, bodies thin to a fine lace of small cells and most of the ground is bare.
  top      the fine bright element = YOUNG GROWTH. Tissue that has just appeared takes the accent colour; top sets how
           far back into older tissue the accent reaches (none at top = 0). Wet ridges get small glints in the light colour.
  tex      a different material laid over: HOAR-FROST FERNS. Straight, gently curved pale needles grow out from living
           tissue, put out side barbs alternately left and right, and fade in about three seconds. Their meltwater
           feeds the tissue, so cells survive along the fronds when the rest is starving.
  tension  STARVATION closing in from the edges: the kill rate rises away from an irregular central island, the living
           surface is compressed into it, and the frame edges darken a little. The release (46-50 s) lets the chemistry
           relax and the colonies bloom back outward over several seconds (the new growth shows in the accent colour).

Palette roles: ground = bare ground, shadow = thick / old / shaded flesh and the halo round a colony,
body = thin lit flesh and every cell membrane, accent = young growth, light = glints and the frost.
State: U, V, two slow averages of V (age), the frost layer and its growing tips. Simulated, not a per-pixel formula.
"""
import numpy as np
from PIL import Image

# ground (bare), shadow (old / shaded flesh), body (lit flesh, membranes), accent (young growth), light (glints, frost)
HOME_PALETTE = [
    [0.004, 0.012, 0.024],
    [0.000, 0.210, 0.360],
    [0.500, 0.960, 0.090],
    [1.000, 0.130, 0.400],
    [0.930, 0.980, 0.960],
]

GW, GH = 320, 180          # simulation grid (torus)
TW, TH = 640, 360          # frost grid
NS = 30                    # reaction-diffusion steps per frame
DT = 1.3                   # reaction time step (diffusion number is kept <= 1 separately)
FPS = 24.0
NTIPS = 260


def _smooth(a, b, x):
    x = np.clip((x - a) / (b - a), 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


class Direction:
    def __init__(self, W, H, seed=1):
        self.W, self.H = int(W), int(H)
        self.rng = np.random.default_rng(1000 + seed)
        rng = self.rng
        f32 = np.float32
        # padded fields (one cell of wrap halo) and work buffers
        self.Up = np.ones((GH + 2, GW + 2), f32)
        self.Vp = np.zeros((GH + 2, GW + 2), f32)
        self.U = self.Up[1:-1, 1:-1]
        self.V = self.Vp[1:-1, 1:-1]
        self._r = np.empty((GH + 2, GW), f32)
        self._l = np.empty((GH, GW), f32)
        self._t = np.empty((GH, GW), f32)
        self._uvv = np.empty((GH, GW), f32)
        # normalised torus coordinates on the sim grid
        x = (np.arange(GW, dtype=f32) + 0.5) / GW
        y = (np.arange(GH, dtype=f32) + 0.5) / GH
        self.X, self.Y = np.meshgrid(x, y)
        self.ix = np.arange(GW, dtype=f32)[None, :].repeat(GH, 0)
        self.iy = np.arange(GH, dtype=f32)[:, None].repeat(GW, 1)
        # periodic "noise": sums of travelling waves with integer wave numbers (nx, ny), amplitude, speed, phase
        def comps(n, kmax, speed):
            out = []
            for _ in range(n):
                nx = int(rng.integers(-kmax, kmax + 1)); ny = int(rng.integers(0, max(1, kmax // 2) + 1) + (0 if nx else 1))
                if nx == 0 and ny == 0: nx = 1
                out.append((nx, ny, float(rng.uniform(0.6, 1.0)), float(rng.uniform(-1, 1) * speed), float(rng.uniform(0, 6.283))))
            return out
        self.c_vit = comps(5, 3, 0.42)      # vitality map (where life is possible)
        self.c_f = comps(4, 2, 0.11)        # feed map
        self.c_sc = comps(3, 2, 0.08)       # scale map
        self.c_isl = comps(3, 2, 0.10)      # shape of the island that tension leaves alive
        self.c_flow = comps(5, 2, 0.13)     # stream function of the carrying flow
        self.c_warp = comps(2, 2, 0.07)
        # age memories
        self.Vs1 = np.zeros((GH, GW), f32)   # average over about 3.5 s: tissue well above it has just grown
        self.Vs2 = np.zeros((GH, GW), f32)   # slow average (about 6 s): old flesh / what has just died
        # spores (seeds being faded in)
        self.spores = []
        g = np.arange(-3, 4, dtype=f32)
        self.blob = np.exp(-(g[:, None] ** 2 + g[None, :] ** 2) / 3.0).astype(f32)
        # frost ferns: a pool of growing tips (free slots are reused). level 0 = stem, 1 = barb
        self.T = np.zeros((TH, TW), f32)             # the needles
        self.Th = np.zeros((TH, TW), f32)            # glowing heads of the growing tips (fades fast)
        self.tp = np.zeros((NTIPS, 2), f32)
        self.th = np.zeros(NTIPS, f32)
        self.tw = np.zeros(NTIPS, f32)               # curvature (constant for one needle)
        self.tage = np.ones(NTIPS, f32)
        self.tlife = np.zeros(NTIPS, f32)            # age >= life means the slot is free
        self.tgain = np.zeros(NTIPS, f32)
        self.tlev = np.zeros(NTIPS, np.int32)
        self.tnext = np.zeros(NTIPS, f32)            # time to the next side branch
        self.tside = np.ones(NTIPS, f32)
        self.Tsim = np.zeros((GH, GW), f32)
        self.f0, self.f1, self.fmin = 0.038, 0.0055, 0.031
        # eased copies of the curves (extra smoothing, so nothing can step)
        self.e = None
        self._vig = None
        self.spd = 0.42
        # display helpers
        self.light = np.array([-0.50, -0.62, 0.60], f32); self.light /= np.linalg.norm(self.light)
        hv = self.light + np.array([0, 0, 1], f32); self.half = hv / np.linalg.norm(hv)
        # ---- warm-up: seed and grow so frame one is already alive
        s0 = dict(low=0.5, top=0.0, tex=0.0, tension=0.3)
        n0 = 420
        for _ in range(n0):
            cx = int(rng.integers(0, GW)); cy = int(rng.integers(0, GH))
            yy = (cy + np.arange(-3, 4)) % GH; xx = (cx + np.arange(-3, 4)) % GW
            self.V[np.ix_(yy, xx)] += 0.5 * self.blob
            self.U[np.ix_(yy, xx)] -= 0.5 * self.blob
        np.clip(self.U, 0, 1, out=self.U); np.clip(self.V, 0, 1, out=self.V)
        for i in range(110):
            self._advance(-(110 - i) / FPS, s0, warm=True)
        self.Vs1[:] = self.V; self.Vs2[:] = self.V

    # ------------------------------------------------------------------ fields
    def _noise(self, comps, t, warp=None):
        acc = np.zeros((GH, GW), np.float32); tot = 0.0
        for nx, ny, a, w, ph in comps:
            arg = 6.2831853 * (nx * self.X + ny * self.Y) + (w * t + ph)
            if warp is not None: arg = arg + warp
            acc += a * np.sin(arg); tot += a * a
        return acc / np.sqrt(tot * 0.5 + 1e-9) * 0.7   # roughly unit variance * 0.7, range about -1.5..1.5

    def _params(self, t, e):
        warp = 0.9 * self._noise(self.c_warp, t)
        n_vit = self._noise(self.c_vit, t, warp)
        n_f = self._noise(self.c_f, t, -warp)
        n_sc = self._noise(self.c_sc, t)
        low, ten = e['low'], e['tension']
        # vitality: below ~0.15 nothing lives, then single cells, worms, labyrinth, 1 = sponge with pores
        m = 0.02 + 0.46 * low + 1.10 * n_vit
        # tension: starvation from the edges toward an irregular island
        dx = (self.X - 0.5) / 0.5; dy = (self.Y - 0.5) / 0.5
        d = np.sqrt(dx * dx + dy * dy) + 0.30 * self._noise(self.c_isl, t, warp)
        m -= (ten ** 1.5) * 1.5 * _smooth(0.30, 1.05, d)
        # frost meltwater feeds the surface
        m += 0.60 * self.Tsim
        m = np.clip(m, -0.6, 1.0)
        # steepen the frontier: a narrow belt of single cells, a wide belt of worms and labyrinth
        m = np.interp(m, [-0.6, 0.12, 0.40, 1.0], [-0.6, 0.12, 0.62, 1.0])
        f = np.clip(self.f0 + self.f1 * n_f, self.fmin, 0.048)
        k_dead = 0.0668 - 8.3 * (0.0475 - f) ** 2 + 0.0020
        k_full = 0.5 * np.sqrt(f) - f - 0.0008
        k = k_dead + (k_full - k_dead) * m
        sc = (0.25 + 0.55 * low ** 1.3) * (0.82 + 0.28 * n_sc)
        sc = np.clip(sc, 0.24, 1.0).astype(np.float32)
        self.m_field = m
        return (DT * f).astype(np.float32), (DT * (f + k)).astype(np.float32), sc

    # ------------------------------------------------------------------ simulation
    @staticmethod
    def _halo(a):
        a[0, :] = a[-2, :]; a[-1, :] = a[1, :]; a[:, 0] = a[:, -2]; a[:, -1] = a[:, 1]

    def _lap(self, ap, out):
        r = self._r
        np.add(ap[:, :-2], ap[:, 2:], out=r)
        np.add(r[:-2], r[2:], out=out); out *= 0.25
        out += r[1:-1]; out += ap[:-2, 1:-1]; out += ap[2:, 1:-1]
        out *= 0.2; out -= ap[1:-1, 1:-1]
        return out

    def _steps(self, n, dtf, dtfk, sc):
        U, V, Up, Vp = self.U, self.V, self.Up, self.Vp
        l, tmp, uvv = self._l, self._t, self._uvv
        sc2 = sc * 0.5
        for _ in range(n):
            self._halo(Up); self._halo(Vp)
            np.multiply(V, V, out=uvv); uvv *= U; uvv *= DT
            self._lap(Up, l); l *= sc; l -= uvv
            np.subtract(1.0, U, out=tmp); tmp *= dtf; l += tmp
            self._lap(Vp, tmp); tmp *= sc2; tmp += uvv
            np.multiply(V, dtfk, out=uvv); tmp -= uvv
            U += l; V += tmp
        np.clip(U, 0, 1, out=U); np.clip(V, 0, 1, out=V)

    def _flow(self, t):
        """Divergence-free carrying flow from a periodic stream function. Returns (vx, vy) in cells per frame."""
        vx = np.zeros((GH, GW), np.float32); vy = np.zeros((GH, GW), np.float32)
        for nx, ny, a, w, ph in self.c_flow:
            c = a * np.cos(6.2831853 * (nx * self.X + ny * self.Y) + w * t + ph)
            vx += c * ny * (GW / GH); vy -= c * nx          # d(psi)/dy, -d(psi)/dx (y measured in its own period)
        n = 1.0 / (np.sqrt((vx * vx + vy * vy).mean()) + 1e-6)   # unit rms speed
        return vx * n, vy * n

    def _advect(self, fields, vx, vy):
        fx = (self.ix - vx) % GW; fy = (self.iy - vy) % GH
        x0 = np.floor(fx).astype(np.intp); y0 = np.floor(fy).astype(np.intp)
        wx = (fx - x0).astype(np.float32); wy = (fy - y0).astype(np.float32)
        x0 %= GW; y0 %= GH
        x1 = (x0 + 1) % GW; y1 = (y0 + 1) % GH
        i00 = y0 * GW + x0; i01 = y0 * GW + x1; i10 = y1 * GW + x0; i11 = y1 * GW + x1
        w00 = (1 - wx) * (1 - wy); w01 = wx * (1 - wy); w10 = (1 - wx) * wy; w11 = wx * wy
        for a in fields:
            r = a.ravel()
            a[...] = r[i00] * w00 + r[i01] * w01 + r[i10] * w10 + r[i11] * w11

    def _spores(self, rate):
        rng = self.rng
        n = rng.poisson(rate)
        for _ in range(n):
            self.spores.append([int(rng.integers(0, GW)), int(rng.integers(0, GH)), 0])
        keep = []
        for sp in self.spores:
            cx, cy, age = sp
            yy = (cy + np.arange(-3, 4)) % GH; xx = (cx + np.arange(-3, 4)) % GW
            idx = np.ix_(yy, xx)
            self.V[idx] += 0.045 * self.blob; self.U[idx] -= 0.045 * self.blob
            sp[2] += 1
            if sp[2] < 12: keep.append(sp)
        self.spores = keep

    def _frost(self, tex):
        """Hoar-frost ferns: straight, gently curved needles that grow from the edge of living tissue and put out
        side barbs at about 55 degrees, alternately left and right. Everything fades in about 3 s."""
        rng = self.rng
        T, Th = self.T, self.Th
        T *= 0.986
        Th *= 0.78
        V = self.V
        sx = GW / TW; sy = GH / TH
        dt = 1.0 / FPS
        free = list(np.nonzero(self.tage >= self.tlife)[0])
        def spawn(pos, ang, life, curv, gain, lev, side):
            if not free: return
            i = free.pop()
            self.tp[i] = pos; self.th[i] = ang; self.tw[i] = curv
            self.tage[i] = 0.0; self.tlife[i] = life; self.tgain[i] = gain; self.tlev[i] = lev
            self.tnext[i] = (0.10, 0.07, 9.0)[lev] * rng.uniform(0.6, 1.0); self.tside[i] = side
        # a new stem starts where there is living tissue
        if rng.random() < 4.0 * dt and len(free) > 40:
            for _try in range(8):
                cx = int(rng.integers(0, GW)); cy = int(rng.integers(0, GH))
                if V[cy, cx] > 0.12: break
            spawn(((cx + 0.5) / sx, (cy + 0.5) / sy), rng.uniform(0, 6.283), rng.uniform(1.8, 3.6),
                  rng.uniform(-0.0045, 0.0045), 1.0, 0, rng.choice([-1.0, 1.0]))
        # side branches
        alive = self.tage < self.tlife
        self.tnext -= dt
        for i in np.nonzero(alive & (self.tnext <= 0) & (self.tlev < 1))[0]:
            lev = int(self.tlev[i]); rem = 1.0 - self.tage[i] / self.tlife[i]
            if lev == 0:
                life = (0.12 + 0.55 * rem) * rng.uniform(0.7, 1.0); self.tnext[i] = 0.065
            else:
                life = (0.06 + 0.26 * rem) * rng.uniform(0.75, 1.0); self.tnext[i] = 0.085
            if rem > 0.12:
                spawn(self.tp[i].copy(), self.th[i] + self.tside[i] * rng.uniform(0.85, 1.10), life,
                      self.tw[i] - self.tside[i] * rng.uniform(0.004, 0.012), self.tgain[i] * 0.6, lev + 1, self.tside[i])
            self.tside[i] = -self.tside[i]
        on = (self.tage < self.tlife).astype(np.float32)
        lifes = np.maximum(self.tlife, 1e-3)
        for _ in range(2):
            p = self.tp; th = self.th
            th += self.tw
            p[:, 0] = (p[:, 0] + 1.3 * np.cos(th)) % TW
            p[:, 1] = (p[:, 1] + 1.3 * np.sin(th)) % TH
            # deposit (bilinear splat); a needle fades in at its root and tapers to its end
            amp = on * self.tgain * np.clip(self.tage / 0.06, 0, 1) * np.clip((lifes - self.tage) / (0.35 * lifes), 0, 1) * tex
            fx0 = np.floor(p[:, 0]); fy0 = np.floor(p[:, 1])
            x0 = fx0.astype(np.intp) % TW; y0 = fy0.astype(np.intp) % TH
            wx = p[:, 0] - fx0; wy = p[:, 1] - fy0
            x1 = (x0 + 1) % TW; y1 = (y0 + 1) % TH
            w = (amp * (1 - wx) * (1 - wy), amp * wx * (1 - wy), amp * (1 - wx) * wy, amp * wx * wy)
            ii = (y0 * TW + x0, y0 * TW + x1, y1 * TW + x0, y1 * TW + x1)
            for fld, gain in ((T, 0.55), (Th, 0.5)):
                flat = fld.ravel()
                for idx, ww in zip(ii, w):
                    np.add.at(flat, idx, gain * ww)
            self.tage += dt * 0.5 * on
        # frost density, blurred, on the sim grid: its meltwater feeds the tissue
        ts = Image.fromarray(T).resize((GW // 4, GH // 4), Image.BOX).resize((GW, GH), Image.BICUBIC)
        self.Tsim = 1.0 - np.exp(-5.0 * np.clip(np.asarray(ts, np.float32), 0, None))

    def _advance(self, t, e, warm=False):
        dtf, dtfk, sc = self._params(t, e)
        vx, vy = self._flow(t)
        spd = self.spd                                 # cells per frame at unit stream amplitude
        vx *= spd; vy *= spd
        if warm:
            self._steps(NS, dtf, dtfk, sc)
            return
        self._advect([self.U, self.V, self.Vs1, self.Vs2], vx, vy)
        self._spores(0.5)
        self._frost(e['tex'])
        self._steps(NS, dtf, dtfk, sc)
        self.Vs1 += (self.V - self.Vs1) * (1.0 / 84.0)
        self.Vs2 += (self.V - self.Vs2) * (1.0 / 130.0)

    # ------------------------------------------------------------------ picture
    def _up(self, a, filt=Image.BICUBIC):
        return np.asarray(Image.fromarray(np.ascontiguousarray(a, np.float32)).resize((self.W, self.H), filt), np.float32)

    def frame(self, t, s):
        # ease the curves a little more (they are already smooth; this only guards against any step)
        if self.e is None:
            self.e = {k: float(s[k]) for k in ('low', 'top', 'tex', 'tension')}
        for k in self.e:
            self.e[k] += (float(s[k]) - self.e[k]) * 0.12
        e = self.e
        self._advance(t, e)
        pal = np.asarray(s['palette'] if 'palette' in s else HOME_PALETTE, np.float32)
        return self._shade(e, pal)

    def _shade(self, e, pal):
        g, sh, bd, ac, li = pal[0], pal[1], pal[2], pal[3], pal[4]
        W, H = self.W, self.H
        top = e['top']
        v = self._up(self.V); u = self._up(self.U, Image.BILINEAR)
        vs1 = self._up(self.Vs1, Image.BILINEAR); vs2 = self._up(self.Vs2, Image.BILINEAR)
        # relief: slope in normalised units (per picture width), wrap at the edges
        gx = (np.roll(v, -1, 1) - np.roll(v, 1, 1)) * (W * 0.5)
        gy = (np.roll(v, -1, 0) - np.roll(v, 1, 0)) * (W * 0.5)
        # macro relief: the colony as a whole is a soft dome (blurred density), the cells sit on it
        cw, ch = GW // 4, GH // 4
        dc = np.asarray(Image.fromarray(self.V).resize((cw, ch), Image.BOX), np.float32)
        for _ in range(3):
            dc = 0.25 * (np.roll(dc, 1, 1) + np.roll(dc, -1, 1)) + 0.5 * dc
            dc = 0.25 * (np.roll(dc, 1, 0) + np.roll(dc, -1, 0)) + 0.5 * dc
        dens = self._up(dc)
        mgx = self._up((np.roll(dc, -1, 1) - np.roll(dc, 1, 1)) * (cw * 0.5))
        mgy = self._up((np.roll(dc, -1, 0) - np.roll(dc, 1, 0)) * (cw * 0.5))
        S = 0.050; SM = 0.55
        nx = -S * gx - SM * mgx; ny = -S * gy - SM * mgy
        inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
        L = self.light; Hh = self.half
        diff = np.clip((nx * L[0] + ny * L[1] + L[2]) * inv, 0, 1)
        spec = np.clip((nx * Hh[0] + ny * Hh[1] + Hh[2]) * inv, 0, 1) ** 60
        tissue = _smooth(0.07, 0.15, v)
        wall = np.exp(-((v - 0.105) / 0.030) ** 2)       # thin membrane line around every cell and body
        core = _smooth(0.20, 0.34, v)                    # thick middle of a body
        vv = v + 0.02
        young = np.clip(1.0 - vs1 / vv, 0, 1)                 # 1 = brand new, falls to 0 over a few seconds
        old = _smooth(0.55, 0.95, vs2 / vv)
        ghost = np.clip((vs2 - v) / 0.14, 0, 1) * (1 - tissue)
        halo = np.clip((1.0 - u) / 0.60, 0, 1) ** 2
        mass = np.clip(dens / 0.16, 0, 1)                # 0 on bare ground, 1 inside a colony
        heart = _smooth(0.17, 0.27, dens) * old          # the old dense interior of a big colony
        # translucent flesh: lit thin parts show the body colour; old thick cores, the heart of a colony and the
        # shaded side sink to the shadow colour, so the living fringe is what glows
        lit = diff ** 1.5
        edge = tissue * (1.0 - _smooth(0.12, 0.30, v))   # the thin outer part of a body, where light gets through
        # tone 0..1 of the flesh: runs from the shadow colour (thick, old, shaded) to the body colour (thin, lit)
        x = (0.25 + 0.75 * lit) * (0.16 + 0.84 * edge) * (1.0 - 0.75 * heart * (1 - edge))
        thr0 = 1.05 - 0.95 * top                         # top lets the accent reach further back into older tissue
        yg = _smooth(thr0, thr0 + 0.30, young) * tissue  # young growth takes the accent colour, saturated
        wl = wall * (0.35 + 0.65 * lit)                  # the membrane keeps the body colour even on young cells
        w_ac = yg * (0.50 + 0.50 * lit) * (0.62 + 0.38 * edge)
        w_bd = tissue * x * (1 - yg) + 0.55 * wl * (1 - 0.35 * yg)
        w_sh = tissue * (1 - x) * (0.55 + 0.45 * lit) * (1 - 0.80 * yg) + (1 - tissue) * (0.20 * halo + 0.45 * ghost + 0.18 * mass * diff)
        w_li = tissue * spec * (0.15 + 0.85 * top) + 0.10 * wl
        # frost
        th = self._up(self.T, Image.BILINEAR); thh = self._up(self.Th, Image.BILINEAR)
        thr = 1.0 - np.exp(-5.5 * th - 3.5 * thh)
        cover = 1.0 - 0.20 * thr
        w_li = w_li * cover + 0.85 * thr
        w_sh = w_sh * cover
        w_bd = w_bd * cover; w_ac = w_ac * cover
        out = np.empty((H, W, 3), np.float32)
        for c in range(3):
            out[..., c] = g[c] + sh[c] * w_sh + bd[c] * w_bd + ac[c] * w_ac + li[c] * w_li
        # soft glow of the bright parts (it is watched in the dark)
        for c in range(3):
            lo = Image.fromarray(out[..., c]).resize((W // 8, H // 8), Image.BOX).resize((W, H), Image.BICUBIC)
            out[..., c] += 0.10 * np.maximum(np.asarray(lo, np.float32) - g[c], 0)
        # tension also darkens the edges of the frame a little (closing in), released with it
        if self._vig is None or self._vig.shape != (H, W):
            yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
            r = np.sqrt(((xx + 0.5) / W - 0.5) ** 2 + (((yy + 0.5) / H - 0.5) * 0.75) ** 2) / 0.5
            self._vig = _smooth(0.35, 1.15, r)
        out *= (1.0 - 0.55 * e['tension'] ** 2 * self._vig)[..., None]
        return np.clip(out, 0, 1)
