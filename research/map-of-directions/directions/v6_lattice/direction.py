"""v6_lattice : ARCHITECTURE.  An endless hall of concrete portal ribs, walked through at a steady pace.

Everything is closed form per pixel (no simulation, no raymarch): a ray is intersected with a periodic row of
thick wall slabs ("ribs", one every D metres), each pierced by one rectangular opening, plus floor, outer walls
and the ceilings of the bays between ribs.  Two unseen clerestory lights (one from the left, one from the right)
are shadowed analytically by the same ribs, so slanted bars of coloured light fall over faces, reveals and floor.
The only state kept between frames is two scalars (distance walked, light-wave phase): a fragment shader could do it.

What the four curves do (all eased, nothing switches):
  low      WEIGHT.  Mass of the ribs: thick slabs and deep, low beams when heavy.  When low falls (the breath)
           the beams rise, the slabs thin to blades and the hall becomes tall and light; the walk slows a little.
  top      FINE BRIGHT.  A hair-thin luminous line inlaid around the inside of every opening (pale "light" role),
           receding as nested frames; its small pools of light on the floor; fine formwork seams catching light.
  tex      A DIFFERENT MATERIAL: the concrete floor floods into a still black reflecting pool (a mirror with a
           faint slow swell) that doubles ribs, light bars and inlaid lines.
  tension  CLOSING IN.  The opening narrows to a slot, the lens lengthens (ribs stack up, compressed), the fog
           thickens and comes closer.  The release widens the hall and clears the distance over seconds.

Palette roles: ground = unlit concrete, shadow = ambient/fog, body = light from the right, accent = light from the
left, light = inlaid lines and the hottest overlap.  Every colour is a mix of the five roles.
"""
import numpy as np

HOME_PALETTE = [
    [0.012, 0.016, 0.022],   # ground : near-black concrete
    [0.030, 0.110, 0.130],   # shadow : deep petrol
    [0.020, 0.800, 0.420],   # body   : fluorescent emerald (light from the right)
    [1.000, 0.160, 0.060],   # accent : signal red-orange (light from the left)
    [0.960, 0.980, 0.720],   # light  : pale sulphur
]

F = np.float32
D = 3.4            # rib spacing (metres)
EYE = 1.55         # eye height
BIG = F(1e6)
# sub-pixel offsets used only on pixels that lie on a geometric edge (N-rooks: every sample has its own x and y)
SUB = np.array([[-0.375, -0.125], [-0.125, 0.375], [0.125, -0.375], [0.375, 0.125]], dtype=F)


def _ss(x):
    """smoothstep of an array already scaled so that 0..1 is the ramp"""
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def _ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3.0 - 2.0 * x)


class Direction:
    def __init__(self, W, H, seed=1):
        self.W, self.H = W, H
        # normalised screen coordinates: u in -1..1 across the width, v scaled by aspect (same picture at any size)
        u = (np.arange(W, dtype=F) + 0.5) / W * 2 - 1
        v = (1 - (np.arange(H, dtype=F) + 0.5) / H * 2) * (H / W)
        self.u = np.broadcast_to(u[None, :], (H, W)).copy()
        self.v = np.broadcast_to(v[:, None], (H, W)).copy()
        self.pix = 2.0 / W                      # one pixel, in units of u
        r2 = self.u ** 2 + (self.v * 1.25) ** 2
        self.vig = (1.0 - 0.45 * _ss(r2 / 1.5)).astype(F)[..., None]
        rng = np.random.RandomState(seed)
        self.ph = rng.uniform(0, 6.283, 8)
        self.z = 0.0                            # distance walked
        self.wave = 0.0                         # phase of the travelling light zones
        self.last_t = None

    # ------------------------------------------------------------------ geometry
    def _trace(self, ox, oy, oz, dx, dy, g, from_floor=False):
        """Ray o + s*(dx, dy, 1).  Returns s and a surface code:
        0 floor, 1 side reveal, 2 beam underside, 3 rib front face, 4 outer wall, 5 hall ceiling."""
        a, b, T, Wo, h1, ac, bh = g
        sgx = np.where(dx >= 0, F(1), F(-1))
        dxs = np.maximum(np.abs(dx), F(1e-6))
        up = dy > 0
        dys = np.where(up, np.maximum(dy, F(1e-6)), np.minimum(dy, F(-1e-6)))
        idy = 1.0 / dys
        oxs = ox * sgx
        sx = (a - oxs) / dxs                                           # leaves the opening sideways
        syt = np.where(up, (b - oy) * idy, BIG)                        # leaves it upward (into a beam or a bay)
        sfl = np.where(up, BIG, -oy * idy)                             # floor
        st = np.minimum(sx, syt)
        if from_floor:                                                 # mirror rays may start in an aisle
            inside = np.abs(ox) < a
            st = np.where(inside, np.maximum(st, 0), F(0))
        nave_floor = sfl <= st
        zt = oz + st
        zc = zt - D * np.round(zt * (1.0 / D))
        in_slab = np.abs(zc) <= 0.5 * T
        if from_floor:
            in_slab &= inside
        sn = D * np.ceil((zt + 0.5 * T) * (1.0 / D)) - 0.5 * T - oz    # next rib front plane
        # the rib is a free-standing frame: beyond its columns and above its beam the ray passes into the big hall
        sn = np.where((np.abs(ox + sn * dx) <= ac) & (oy + sn * dy <= bh), sn, BIG)
        sw = (Wo - oxs) / dxs
        sc = np.where(up, (h1 - oy) * idy, BIG)
        sb = np.minimum(np.minimum(sn, sw), np.minimum(sc, sfl))
        s = np.where(nave_floor, sfl, np.where(in_slab, st, sb))
        code = np.where(sb == sn, 3, np.where(sb == sw, 4, np.where(sb == sc, 5, 0)))
        code = np.where(in_slab, np.where(sx <= syt, 1, 2), code)
        code = np.where(nave_floor, 0, code).astype(np.int32)
        return s.astype(F), code

    @staticmethod
    def _clear(zhi, ln, T):
        """How far (metres) the z-interval [zhi-ln, zhi] is from touching a rib slab (negative = blocked)."""
        w = zhi - D * np.floor(zhi * (1.0 / D))
        return np.minimum(D - 0.5 * T - w, w - 0.5 * T - ln)

    def _shadow(self, px, py, pz, ly, lz, g, ipen, sill):
        """Light arriving from the wall at x = -Wo (toward-light direction (-1, ly, -lz), lz > 0).  Returns 0..1.
        The frames (columns and beam of every rib) are the occluders; the window is a band above sill.
        Along the light ray the frame cross-section is met in at most two stretches (before and after the opening);
        each stretch is a z-interval that must not touch a rib."""
        a, b, T, Wo, h1, ac, bh = g
        ily = 1.0 / ly
        qw = px + Wo
        r0 = np.maximum(px - ac, 0)
        r1 = np.minimum(np.minimum(px + ac, (bh - py) * ily), qw)
        o0 = np.maximum(px - a, 0)
        o1 = np.minimum(np.minimum(px + a, (b - py) * ily), qw)
        tube = o1 > o0 + 1e-4
        e1 = np.where(tube, o0, r1)
        c = np.where(e1 - r0 < 1e-3, BIG, self._clear(pz - lz * r0, lz * (e1 - r0), T))
        c2 = np.where(tube & (r1 - o1 > 1e-3), self._clear(pz - lz * o1, lz * (r1 - o1), T), BIG)
        yw = py + ly * qw
        return _ss(np.minimum(c, c2) * ipen) * _ss((yw - sill) * 2.0) * _ss((h1 - yw) * 3.0)

    # ------------------------------------------------------------------ shading
    def _shade(self, px, py, pz, code, fp, g, L, pal, top, detail=True):
        a, b, T, Wo, h1, ac, bh = g
        gr, shd, body, acc, lig = pal
        floor = code == 0
        side = code == 1
        under = code == 2
        front = code == 3
        wall = code == 4
        right = px > 0
        pzs = np.where(front, pz - 0.12, pz)                 # lift front-face points off their own slab
        ipen = 1.0 / (0.06 + 2.5 * fp)
        # Lambert terms for the two lights (A from the left wall, B from the right wall)
        kA = np.where(floor, L['fA'], np.where(front, L['zA'], np.where((side | wall) & right, L['xA'], F(0))))
        kB = np.where(floor, L['fB'], np.where(front, L['zB'], np.where((side | wall) & ~right, L['xB'], F(0))))
        sA = self._shadow(px, py, pzs, L['lyA'], L['lzA'], g, ipen, L['sill'])
        sB = self._shadow(-px, py, pzs, L['lyB'], L['lzB'], g, ipen, L['sill'])
        # travelling zones: each light swells and fades along the hall, the two out of step
        iA = L['gA'] * (0.62 + 0.38 * np.sin((pz - L['lzA'] * (px + Wo)) * L['kzA'] + L['wA']))
        iB = L['gB'] * (0.62 + 0.38 * np.sin((pz - L['lzB'] * (Wo - px)) * L['kzB'] + L['wB']))
        eA = kA * sA * iA
        eB = kB * sB * iB
        zc = pz - D * np.round(pz * (1.0 / D))
        # ambient with a fake bounce: red gathers on the right where it lands, green on the left, both off the floor
        xr = np.clip(0.5 + px * (0.5 / Wo), 0, 1)
        occ = np.where(under, 0.55, np.where(floor, 0.70, np.where(wall, 0.55 + 0.45 * _ss(py * 0.5), 0.80)))
        bA = iA * (0.25 + 0.75 * xr) * occ
        bB = iB * (0.25 + 0.75 * (1 - xr)) * occ
        if detail:
            # board-marked concrete: big formwork panels, a little different in tone, thin dark seams
            pu = np.where(floor | front, px * (1 / 1.075), zc * (1 / 0.85) + 0.5)
            pv = np.where(floor, pz * (2.0 / D) + 0.5, py * (1 / 0.9))
            iu = np.floor(pu); iv = np.floor(pv)
            tone = 0.90 + 0.20 * np.abs(np.sin(iu * 12.9898 + iv * 78.233 + code * 1.7))
            du = 0.5 - np.abs(pu - iu - 0.5); dv = 0.5 - np.abs(pv - iv - 0.5)        # distance to a seam, in panels
            wln = 0.010 + fp * 1.3
            seam = (1 - _ss(np.minimum(du, dv) / wln)) * (0.010 / wln)
            near = np.exp(-fp * 12.0)
            alb = 1 + near * (tone * (1 - 0.55 * seam) - 1)
        else:
            alb = F(1.0)
        e3 = lambda x: x[..., None]
        col = e3(alb * occ) * (gr * 1.5 + shd * 0.30) \
            + e3(alb * (eA + 0.050 * bA)) * acc + e3(alb * (eB + 0.050 * bB)) * body \
            + e3(alb * eA * eB) * (lig * 0.6)
        # the outer walls: a wash of each side's own light grazing down from its clerestory band, and the band
        # itself (frosted, with thin mullions), seen high up behind the frames
        up = py - L['sill']
        mz = pz * (2.0 / D); mz = np.abs(mz - np.round(mz)) * (0.5 * D)
        mul = 1 - 0.8 * np.clip((0.05 + fp - mz) / (2 * fp + 1e-5), 0, 1) * np.minimum(1.0, 0.05 / (fp + 1e-5))
        band = _ss(up / (0.04 + 2 * fp)) * (0.55 + 0.45 * np.exp(-up * 0.8)) * mul * 0.85
        wash = np.where(up < 0, 0.30 * np.exp(up * 0.55), 0)
        ceil_wash = np.where(code == 5, 0.16 * np.exp((np.abs(px) - Wo) * 0.6), 0)
        own = np.where(right, iB, iA)
        col = col + e3((np.where(wall, band + wash * alb, 0) + ceil_wash) * own) * np.where(e3(right), body, acc)
        # TOP: a thin tube of light inlaid in the inner face of every column, its halo and its pool on the floor
        if top > 0.003:
            wl = 0.022
            az = np.abs(zc)
            cov = np.clip((wl + fp - az) / (2 * fp + 1e-5), 0, 1) * np.minimum(1.0, wl / (fp + 1e-5) + 0.3)
            tube = _ss((py - 0.45) / (0.03 + fp)) * _ss((2.95 - py) / (0.03 + fp))
            halo = 0.10 / (1 + (az * 7.0) ** 2) * _ss((py + 0.3) * 0.8) * _ss((3.9 - py) * 0.8)
            pool = 0.16 / (1 + (zc * 3.0) ** 2) * _ss((np.abs(px) - a + 1.3) * 0.77) * (np.abs(px) < a)
            col = col + e3(np.where(side, cov * tube * 2.4 + halo * alb, np.where(floor, pool * alb, 0)) * top) * lig
        return col

    def _render(self, u, v, cam, g, L, pal, cv, t):
        """Colour for arbitrary screen points (any array shape) plus an integer surface id for edge finding."""
        top, tex = cv
        gr, shd, body, acc, lig = pal
        ox, ozc, fov, cu, su, pitch, pixang, dens, fogA, fogB = cam
        a, b, T, Wo, h1, ac, bh = g
        x0 = u * fov; y0 = v * fov + pitch
        idz = 1.0 / (cu - x0 * su)
        dx = (x0 * cu + su) * idz
        dy = y0 * idz
        rl = np.sqrt(dx * dx + dy * dy + 1)
        sd, code = self._trace(F(ox), F(EYE), ozc, dx, dy, g)
        px = ox + sd * dx; py = EYE + sd * dy; pz = ozc + sd
        dist = sd * rl
        fp = dist * pixang
        col = self._shade(px, py, pz, code, fp, g, L, pal, top)
        # which rib / which bay (so that two ribs behind one another count as different surfaces)
        kk = np.where(code == 0, 0, np.where(code >= 4, np.floor(pz * (1.0 / D)), np.floor((pz + 0.5 * T + 0.5 * D) * (1.0 / D) + 1e-3)))
        sid = code + 8 * (kk.astype(np.int32) & 63)
        # fog colour: deep and coloured, a little brighter toward the far end of the hall
        glow = np.exp(-((dx - su) ** 2 + (dy * 1.3) ** 2) * 1.6)
        fogc = (fogA + glow[..., None] * fogB)
        # TEX: the floor becomes a still black mirror pool
        if tex > 0.004:
            m = code == 0
            if m.any():
                fx = px[m]; fz = pz[m]; fd = dist[m]; ffp = fp[m]
                rdx = dx[m]; rdy = -dy[m]
                # a faint slow swell, fading with distance so it never gets finer than a pixel
                k = (tex * 0.010) * np.exp(-ffp * 40.0)
                rdx = rdx + k * (np.sin(fx * 1.3 + fz * 0.5 + t * 0.7) + 0.6 * np.sin(fx * 2.9 - fz * 1.2 - t * 1.1))
                rdy = np.maximum(rdy + k * 0.6 * (np.sin(fz * 1.7 - fx * 0.7 + t * 0.6) + 0.6 * np.sin(fz * 3.3 + fx * 1.9 + t * 0.9)), F(2e-3))
                s2, c2 = self._trace(fx, F(0), fz, rdx, rdy, g, from_floor=True)
                qx = fx + s2 * rdx; qy = s2 * rdy; qz = fz + s2
                d2 = s2 * np.sqrt(rdx * rdx + rdy * rdy + 1)
                rc = self._shade(qx, qy, qz, c2, (fd + d2) * pixang, g, L, pal, top, detail=False)
                tr2 = np.exp(-dens * d2)[..., None]
                rc = rc * tr2 + fogc[m] * (1 - tr2)
                cosi = -dy[m] / rl[m]
                wet = _ease(tex / 0.8)
                kr = (wet * (0.42 + 0.58 * (1 - np.clip(cosi, 0, 1)) ** 3))[..., None]
                col[m] = col[m] * ((1 - 0.80 * wet) * (1 - kr)) + rc * (kr * 0.95)
                k2 = np.where(c2 == 0, 0, np.where(c2 >= 4, np.floor(qz * (1.0 / D)), np.floor((qz + 0.5 * T + 0.5 * D) * (1.0 / D) + 1e-3)))
                sid[m] += 512 * (c2 + 8 * (k2.astype(np.int32) & 63) + 1)
        tr = np.exp(-dens * dist)[..., None]
        col = col * tr + fogc * (1 - tr)
        return col, sid

    # ------------------------------------------------------------------ frame
    def step(self, t, s):
        """The only state: how far we have walked and the phase of the light zones (two numbers)."""
        dt = 0.0 if self.last_t is None else max(0.0, min(0.2, t - self.last_t))
        self.last_t = t
        # steady walk; a touch slower when the weight lifts.  About one rib every 1.6 s.
        self.z += dt * (1.55 + 0.75 * float(s['low']))
        self.wave += dt * (0.55 + 0.25 * float(s['top']))

    def frame(self, t, s):
        pal = np.asarray(s['palette'] if s.get('palette') is not None else HOME_PALETTE, dtype=F)
        gr, shd, body, acc, lig = pal
        low, top, tex, ten = float(s['low']), float(s['top']), float(s['tex']), float(s['tension'])
        self.step(t, s)
        heavy = _ease((low - 0.15) / 0.75)
        tn = _ease((ten - 0.2) / 0.8)

        # ---- the hall (all continuous in the curves)
        a = 2.10 - 0.95 * tn                         # half width of the opening in each frame
        b = 6.4 - 2.9 * heavy                        # height of the beam underside
        T = 0.40 + 1.20 * heavy                      # thickness of each frame along the walk
        cw = 0.35 + 0.85 * heavy                     # width of the columns
        hb = 0.45 + 1.00 * heavy                     # depth of the beam
        Wo = a + cw + 2.3 - 1.2 * tn                 # outer walls of the big hall (clerestories high on them)
        h1 = b + hb + 2.6
        g = (F(a), F(b), F(T), F(Wo), F(h1), F(a + cw), F(b + hb))

        # ---- camera: on the axis with a slow sway and a slight slow turn of the head (two-point perspective).
        # looking up is a lens shift, not a tilt, so verticals stay vertical (as in architectural photographs)
        ox = 0.34 * a * np.sin(0.110 * t + self.ph[0]) + 0.10 * a * np.sin(0.270 * t + self.ph[1])
        yaw = 0.085 * np.sin(0.083 * t + self.ph[2]) + 0.03 * np.sin(0.21 * t + self.ph[3])
        pitch = 0.06 + 0.12 * (1 - heavy) - 0.03 * tn
        fov = 1.05 - 0.36 * tn                                # tan of half the horizontal angle
        cu, su = F(np.cos(yaw)), F(np.sin(yaw))
        ozc = F(self.z % (D * 9 * 13 * 8))                    # wraps on a common period of every pattern
        pixang = F(self.pix * fov)
        dens = F(0.030 + 0.050 * tn)
        fogA = (gr + shd * (0.45 - 0.10 * tn) + body * 0.02 + acc * 0.012).astype(F)
        fogB = (shd * 0.9 + body * 0.07 + acc * 0.03).astype(F)
        cam = (F(ox), ozc, F(fov), cu, su, F(pitch), pixang, dens, fogA, fogB)

        # ---- lights: beams whose lean along the hall drifts slowly, so the bars glide over the faces
        lyA = 0.70 + 0.12 * np.sin(0.050 * t + self.ph[4]); lzA = 0.30 + 0.14 * np.sin(0.071 * t + self.ph[5])
        lyB = 1.00 + 0.14 * np.sin(0.043 * t + self.ph[6]); lzB = 0.20 + 0.12 * np.sin(0.063 * t + self.ph[7])
        nA = 1.0 / np.sqrt(1 + lyA ** 2 + lzA ** 2); nB = 1.0 / np.sqrt(1 + lyB ** 2 + lzB ** 2)
        L = dict(lyA=F(lyA), lzA=F(lzA), lyB=F(lyB), lzB=F(lzB),
                 fA=F(lyA * nA), zA=F(0.30 + lzA * nA), xA=F(nA), fB=F(lyB * nB), zB=F(0.30 + lzB * nB), xB=F(nB),
                 kzA=F(6.283 / (D * 9.0)), kzB=F(6.283 / (D * 13.0)),
                 wA=F(self.wave % 6.2832), wB=F((-0.62 * self.wave + 2.0) % 6.2832),
                 gA=F(2.3), gB=F(1.9), sill=F(b + hb + 0.7))

        col, sid = self._render(self.u, self.v, cam, g, L, pal, (top, tex), t)

        # ---- anti-aliasing where it is needed: pixels on a boundary between surfaces get four more samples
        e = np.zeros(sid.shape, bool)
        dh = sid[:, 1:] != sid[:, :-1]; dv = sid[1:, :] != sid[:-1, :]
        e[:, 1:] |= dh; e[:, :-1] |= dh; e[1:, :] |= dv; e[:-1, :] |= dv
        self.edge_share = float(e.mean())
        if e.any():
            ue = self.u[e]; ve = self.v[e]
            uu = (ue[None, :] + SUB[:, 0:1] * self.pix).ravel()
            vv = (ve[None, :] + SUB[:, 1:2] * self.pix).ravel()
            ce, _ = self._render(uu, vv, cam, g, L, pal, (top, tex), t)
            col[e] = ce.reshape(len(SUB), -1, 3).mean(0)

        # ---- to the screen: vignette, then a shoulder on the brightest channel only (keeps the hue of the light)
        col = col * self.vig
        m = col.max(-1, keepdims=True)
        col = col * ((1.0 - np.exp(-m * 1.5)) * 0.94 / np.maximum(m, 1e-4))
        return np.clip(col, 0, 1).astype(F)
