"""v7_body: ONE BODY.

A single pierced, rounded, stone-like form in a black void, raymarched as a signed-distance field
(all pixels at once in numpy), turning all the time and slowly changing shape, lit by three coloured lights.
The only figure-on-ground of the eight directions.

What each curve does (every response is a smooth function of the curve, nothing switches):
  low      MASS. Scale of the body and how heavily it sits: high = big, wide, resting just above the floor in a
           strong pool of light; when low falls (the breath) it shrinks, lifts off the floor, and its floor shadows
           soften and drift away from it.
  top      FINE SURFACE. Small hammered ripples in the surface normal and sharp, small glints; with top at 0
           the stone is perfectly smooth and satin.
  tex      A SECOND MATERIAL. A polished mirror skin creeps over the matte stone in slow patches and reflects
           long soft strips of the coloured lights (the "sauce": same form, different stuff).
  tension  SQUEEZE AND TWIST. The body is pressed thin and tall, twisted about its axis, its pierced hole closes,
           and (like a skater pulling in) it turns faster. Release: it untwists, widens, the hole reopens.

Colour: the stone is neutral; all colour is in the lights, drawn from the five palette roles:
  ground = the void and floor, shadow = ambient / unlit side / haze, body = key light, accent = fill light from
  the other side, light = rim light and glints.

Cost: one formula per pixel plus a handful of numbers per frame (turn angle is integrated on the CPU);
no simulation, no per-pixel state. It is a fragment shader waiting to happen.
"""
import numpy as np
from PIL import Image

HOME_PALETTE = [
    [0.022, 0.008, 0.014],   # ground: warm black (everyone else's black is blue)
    [0.360, 0.020, 0.170],   # shadow: wine
    [1.000, 0.700, 0.040],   # body:   gold key light
    [0.090, 0.150, 1.000],   # accent: ultramarine fill light from the far side
    [1.000, 0.860, 0.820],   # light:  pale rose rim and glints
]

F = np.float32


def _ss(a, b, x):
    u = np.clip((x - a) / (b - a), 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def _sss(a, b, x):
    u = min(max((x - a) / (b - a), 0.0), 1.0)
    return u * u * (3.0 - 2.0 * u)


def _rot(ay, ax, az):
    cy, sy = np.cos(ay), np.sin(ay)
    cx, sx = np.cos(ax), np.sin(ax)
    cz, sz = np.cos(az), np.sin(az)
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Ry @ Rx @ Rz


class Direction:
    IH_MAX = 252          # internal render height (rays); the result is upsampled smoothly to H
    STEPS = 44
    FLOOR_Y = -1.18

    def __init__(self, W, H, seed=1):
        self.W, self.H = W, H
        ih = min(H, self.IH_MAX)
        iw = int(round(ih * W / H))
        self.iw, self.ih = iw, ih
        rng = np.random.RandomState(seed)
        # camera: fixed, looking slightly down at the body
        self.ro = np.array([0.0, 0.30, 5.4])
        ta = np.array([0.0, -0.36, 0.0])
        fw = ta - self.ro; fw /= np.linalg.norm(fw)
        rt = np.cross(fw, [0, 1, 0]); rt /= np.linalg.norm(rt)
        up = np.cross(rt, fw)
        yy, xx = np.mgrid[0:ih, 0:iw]
        u = ((xx + 0.5) - iw / 2) / ih          # normalised by height: same picture at any size
        v = (ih / 2 - (yy + 0.5)) / ih
        focal = 2.30
        d = u[..., None] * rt + v[..., None] * up + focal * fw
        d /= np.linalg.norm(d, axis=-1, keepdims=True)
        self.rd = d.reshape(-1, 3).astype(F)
        self.u = u.reshape(-1).astype(F); self.v = v.reshape(-1).astype(F)
        # fine ripple directions (top)
        # mica flecks (top): two rotated grids of cells; each cell holds one small facet with its own tilt
        self.fl = []
        for pitch in (0.074, 0.052):
            q, _ = np.linalg.qr(rng.normal(size=(3, 3)))
            self.fl.append(((q / pitch).astype(F), rng.uniform(0, 50, 3).astype(F)))
        # a fixed, very small dither against banding in the dark gradients (static, so it cannot flicker)
        self.dith = ((rng.rand(H, W, 1) - 0.5) * (1.2 / 255)).astype(F)
        self.ang = None; self.last_t = None

    # ------------------------------------------------------------------ the form
    def _sdf(self, x, y, z):
        P = self.P
        # twist about the vertical axis (tension)
        a = P['tw'] * y
        c = np.cos(a); s = np.sin(a)
        x, z = c * x - s * z, s * x + c * z
        # squeeze: thin and tall (tension)
        x = x * P['iax']; y = y * P['iay']; z = z * P['iaz']
        # bow: the slab leans into a slow curve
        x = x + P['bow'] * (y * y - 0.25)
        z = z + P['lean'] * y
        # taper: one end heavier than the other
        tp = 1.0 + P['taper'] * x
        y = y / tp; z = z / tp
        # waist
        w = 1.0 - P['waist'] * np.exp(-(y * y) * 3.2)
        x = x / w; z = z / w
        # a rounded slab, blended towards an ovoid (the blend drifts: sometimes more block, sometimes more pebble)
        r = P['r']
        qx = np.abs(x) - (P['bx'] - r); qy = np.abs(y) - (P['by'] - r); qz = np.abs(z) - (P['bz'] - r)
        d = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2) \
            + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - r
        ex, ey, ez = P['ell']
        k0 = np.sqrt((x * ex) ** 2 + (y * ey) ** 2 + (z * ez) ** 2)
        k1 = np.sqrt((x * (ex * ex)) ** 2 + (y * (ey * ey)) ** 2 + (z * (ez * ez)) ** 2) + 1e-6
        d = d + P['ov'] * (k0 * (k0 - 1.0) / k1 - d)
        # an inner mass that slides around and bulges the surface
        lx, ly, lz, lr = P['lobe']
        dl = np.sqrt((x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2) - lr
        k = 0.42
        h = np.maximum(k - np.abs(d - dl), 0) * (1.0 / k)
        d = np.minimum(d, dl) - h * h * (k * 0.25)
        # a scoop carved out of one face: a slow concave hollow that wanders
        mx, my, mz, mr = P['scoop']
        dm = mr - np.sqrt((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2)
        k = 0.30
        h = np.maximum(k - np.abs(d - dm), 0) * (1.0 / k)
        d = np.maximum(d, dm) + h * h * (k * 0.25)
        # the pierced hole, straight through the slab (closes under tension)
        hx, hy, hr = P['hole']
        dh = hr - np.sqrt((x - hx) ** 2 + (y - hy) ** 2)
        k = P['hk']
        h = np.maximum(k - np.abs(d - dh), 0) * (1.0 / k)
        d = np.maximum(d, dh) + h * h * (k * 0.25)
        return d * P['lip']

    def _march(self, ox, oy, oz, rdx, rdy, rdz, bq, disc):
        """Sphere-trace the rays that cross the bounding sphere. Finished rays are dropped as it goes.
        Returns distance along the ray, hit flag, and the closest approach for the misses (for the halo)."""
        n = rdx.size
        sq = np.sqrt(disc)
        tt = np.maximum(-bq - sq, 0).astype(F); tmax = (-bq + sq).astype(F)
        o_arr = not np.isscalar(ox) and np.ndim(ox) > 0
        idx = np.arange(n)
        out_t = np.zeros(n, F); out_h = np.zeros(n, bool); out_m = np.full(n, 9.0, F)
        mind = np.full(n, 9.0, F)
        for it in range(self.STEPS):
            d = self._sdf(ox + rdx * tt, oy + rdy * tt, oz + rdz * tt)
            np.minimum(mind, d, out=mind)
            tt = tt + d
            last = it == self.STEPS - 1
            if it % 3 == 2 or last:
                h = d < 0.0025
                fin = h | (tt > tmax)
                if last:
                    h = d < 0.02; fin = np.ones_like(h)
                if fin.any():
                    fi = idx[fin]
                    out_t[fi] = tt[fin]; out_h[fi] = h[fin]
                    out_m[fi] = np.where(h[fin], 0.0, mind[fin])
                    kp = ~fin
                    idx = idx[kp]; tt = tt[kp]; tmax = tmax[kp]; mind = mind[kp]
                    rdx = rdx[kp]; rdy = rdy[kp]; rdz = rdz[kp]
                    if o_arr:
                        ox = ox[kp]; oy = oy[kp]; oz = oz[kp]
                if idx.size == 0:
                    break
        return out_t, out_h, out_m

    def _floor_mirror(self, R, cen, S, Rb, Lk, Lf, Lr, fx, fz, down, dfade, cols, low):
        """A dim, soft reflection of the body in the dark floor: every second ray each way, simple shading."""
        ih, iw = self.ih, self.iw
        sel = np.zeros((ih, iw), bool); sel[::2, ::2] = True
        sub = np.nonzero(sel.reshape(-1) & down)[0]
        res = np.zeros((ih, iw, 3), F)
        if sub.size == 0:
            return res.reshape(-1, 3)
        rd = self.rd[sub]
        q = np.stack([fx[sub] - F(cen[0]), np.full(sub.size, self.FLOOR_Y - cen[1], F), fz[sub] - F(cen[2])], 1)
        o = (q @ R.astype(F)) * F(1.0 / S)
        dr_ = np.stack([rd[:, 0], -rd[:, 1], rd[:, 2]], 1) @ R.astype(F)
        bq = (o * dr_).sum(1); disc = bq * bq - ((o * o).sum(1) - F(Rb * Rb))
        ok = (disc > 0) & (-bq + np.sqrt(np.maximum(disc, 0)) > 0)
        if not ok.any():
            return res.reshape(-1, 3)
        o = o[ok]; dr_ = dr_[ok]; sub = sub[ok]
        tt, h, _ = self._march(o[:, 0].copy(), o[:, 1].copy(), o[:, 2].copy(), dr_[:, 0], dr_[:, 1], dr_[:, 2], bq[ok], disc[ok])
        if not h.any():
            return res.reshape(-1, 3)
        o = o[h]; dr_ = dr_[h]; sub = sub[h]; tt = tt[h]
        px = o[:, 0] + dr_[:, 0] * tt; py = o[:, 1] + dr_[:, 1] * tt; pz = o[:, 2] + dr_[:, 2] * tt
        e = F(0.008)
        d1 = self._sdf(px + e, py - e, pz - e); d2 = self._sdf(px - e, py - e, pz + e)
        d3 = self._sdf(px - e, py + e, pz - e); d4 = self._sdf(px + e, py + e, pz + e)
        nx = d1 - d2 - d3 + d4; ny = -d1 - d2 + d3 + d4; nz = -d1 + d2 - d3 + d4
        il = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-12); nx *= il; ny *= il; nz *= il
        dk = np.clip((nx * F(Lk[0]) + ny * F(Lk[1]) + nz * F(Lk[2]) + 0.15) / 1.15, 0, 1)
        df = np.clip((nx * F(Lf[0]) + ny * F(Lf[1]) + nz * F(Lf[2]) + 0.25) / 1.25, 0, 1) * (1 - dk) ** 2
        fr = (1 - np.clip(-(nx * dr_[:, 0] + ny * dr_[:, 1] + nz * dr_[:, 2]), 0, 1)) ** 3
        shadow, body, accent, light = (c.astype(F) for c in cols)
        c = 0.16 * shadow + dk[:, None] * body + (0.66 * df)[:, None] * accent + (0.3 * fr)[:, None] * light
        fade = np.exp(-tt * F(S * 1.5)) * dfade[sub] * F(0.50 + 0.25 * low)   # fades with height above the floor
        img = res.reshape(-1, 3); img[sub] = c * fade[:, None]
        small = res[::2, ::2]
        # soften (the floor is polished stone, not a mirror) and bring back to full ray density
        sp = np.pad(small, ((1, 1), (1, 1), (0, 0)), mode='edge')
        small = (sp[:-2, 1:-1] + sp[2:, 1:-1] + sp[1:-1, :-2] + sp[1:-1, 2:] + 2 * sp[1:-1, 1:-1]) / 6
        out = np.empty((ih, iw, 3), F)
        for k in range(3):
            out[..., k] = np.asarray(Image.fromarray(np.ascontiguousarray(small[..., k]), 'F').resize((iw, ih), Image.BILINEAR))
        return out.reshape(-1, 3)

    # ------------------------------------------------------------------ one frame
    def frame(self, t, s):
        pal = np.asarray(s.get('palette', HOME_PALETTE), dtype=np.float64)
        ground, shadow, body, accent, light = pal
        low, top, tex, tension = (float(s[k]) for k in ('low', 'top', 'tex', 'tension'))
        tn = _sss(0.22, 1.0, tension)             # 0.03 at rest ... 1 at the peak of the squeeze
        tn = tn * tn * (3 - 2 * tn) * 0.6 + tn * 0.4

        # ---- shape numbers for this frame
        S = 0.70 + 0.50 * low                     # mass
        ax = 1.0 - 0.44 * tn; ay = 1.0 + 0.42 * tn; az = 1.0 - 0.30 * tn
        bx, by, bz = 1.08, 0.70, 0.50
        P = {}
        P['tw'] = 0.26 + 0.14 * np.sin(0.21 * t + 1.0) + 1.50 * tn
        P['iax'], P['iay'], P['iaz'] = 1 / ax, 1 / ay, 1 / az
        P['bow'] = 0.22 * np.sin(0.173 * t + 0.6) * (1 - 0.6 * tn)
        P['lean'] = 0.16 * np.sin(0.127 * t + 2.2) * (1 - 0.6 * tn)
        P['waist'] = 0.10 + 0.20 * tn + 0.06 * np.sin(0.19 * t)
        P['r'] = 0.20 + 0.10 * low + 0.04 * np.sin(0.11 * t)
        P['bx'], P['by'], P['bz'] = bx, by, bz
        P['lobe'] = (0.50 * np.sin(0.137 * t + 0.4), 0.26 * np.sin(0.211 * t + 1.7),
                     0.30 * np.cos(0.163 * t + 0.9), 0.50 + 0.07 * np.sin(0.09 * t))
        P['scoop'] = (0.95 * np.cos(0.113 * t + 0.9), 0.50 * np.sin(0.167 * t + 0.5),
                      0.92 + 0.10 * np.sin(0.101 * t + 2.0) + 0.35 * tn, 0.66)
        P['ell'] = (1 / 1.22, 1 / 0.80, 1 / 0.60)
        P['ov'] = 0.62 + 0.24 * np.sin(0.083 * t + 0.4)
        P['taper'] = 0.24 * np.sin(0.107 * t + 1.9)
        hr = (0.33 + 0.08 * np.sin(0.149 * t + 2.6)) * (1 - tn) ** 1.3
        P['hole'] = (0.34 * np.sin(0.093 * t + 3.4), 0.12 * np.sin(0.131 * t + 0.3), hr)
        P['hk'] = 0.10 + 0.10 * (1 - tn)
        rxy = bx * ax + 0.15
        P['lip'] = 0.74 * min(ax, az) / np.sqrt(1.0 + (P['tw'] * rxy) ** 2) * (1.0 - P['waist'])
        self.P = {k: (F(v) if np.isscalar(v) else tuple(F(q) for q in v)) for k, v in P.items()}
        gap = 0.05 + 0.75 * (1 - low) ** 1.6
        cy = self.FLOOR_Y + gap + S * (by * ay) - 0.03
        cy = min(cy, 0.72 - S * by * ay)          # the tall spindle stays in the frame
        cen = np.array([0.0, cy, 0.0])
        Rb = np.sqrt(((bx + 0.30) * max(ax, az)) ** 2 + ((by + 0.28) * ay) ** 2)   # bounding sphere, body units

        # ---- turning: the angle is integrated so that the squeeze can speed it up (skater)
        rate = (0.36 - 0.07 * low) / (ax ** 1.6)
        if self.ang is None or self.last_t is None or not (0 <= t - self.last_t < 0.5):
            self.ang = 0.33 * t + 0.6
        else:
            self.ang += rate * (t - self.last_t)
        self.last_t = t
        R = _rot(self.ang, 0.20 * np.sin(0.17 * t), 0.14 * np.sin(0.13 * t + 1.0))

        # ---- lights (world directions, swinging slowly so the shading flows over the form)
        def ldir(az_, el):
            return np.array([np.sin(az_) * np.cos(el), np.sin(el), np.cos(az_) * np.cos(el)])
        kaz = -1.22 + 0.55 * np.sin(0.37 * t)
        Lk_w = ldir(kaz, 0.58 + 0.16 * np.sin(0.23 * t + 1))
        Lf_w = ldir(kaz + 2.35 + 0.40 * np.sin(0.29 * t + 1.3), 0.25 + 0.20 * np.sin(0.19 * t + 2))
        Lr_w = ldir(np.pi + 0.75 * np.sin(0.26 * t + 0.5), 0.55)
        Lk, Lf, Lr = (R.T @ L for L in (Lk_w, Lf_w, Lr_w))      # in body space

        # ---- rays into body space
        N = self.iw * self.ih
        ob = (R.T @ (self.ro - cen)) / S
        db = (self.rd @ R).astype(F)             # rows: R^T rd
        dx, dy, dz = db[:, 0], db[:, 1], db[:, 2]
        bq = dx * F(ob[0]) + dy * F(ob[1]) + dz * F(ob[2])
        cq = F(ob @ ob - Rb * Rb)
        disc = bq * bq - cq
        inb = disc > 0
        ii = np.nonzero(inb)[0]
        tt_, hit_, mind_ = self._march(F(ob[0]), F(ob[1]), F(ob[2]), dx[ii], dy[ii], dz[ii], bq[ii], disc[ii])
        hit_t = np.zeros(N, F); hit = np.zeros(N, bool); mind_all = np.full(N, 9.0, F)
        hit_t[ii] = tt_; hit[ii] = hit_; mind_all[ii] = mind_
        ox, oy, oz = F(ob[0]), F(ob[1]), F(ob[2])

        col = np.empty((N, 3), F)

        # ================================================================ the void and the floor
        rd = self.rd
        # body shadow on the floor from each light: the body is treated as an ellipsoid for this
        rh = S * (bx * (ax + az) * 0.5) * 0.86; rv = S * by * ay * 1.0
        ry_ = rd[:, 1]
        down = ry_ < -1e-3
        tf = np.where(down, (self.FLOOR_Y - self.ro[1]) / np.minimum(ry_, -1e-3), 1e3).astype(F)
        fx = F(self.ro[0]) + rd[:, 0] * tf; fz = F(self.ro[2]) + rd[:, 2] * tf
        vx = (F(cen[0]) - fx) / F(rh); vy = F((cen[1] - self.FLOOR_Y) / rv); vz = (F(cen[2]) - fz) / F(rh)
        vv = vx * vx + vy * vy + vz * vz
        soft = 0.30 + 0.9 * gap                       # penumbra grows as the body lifts

        def fsh(L):
            l = np.array([L[0] / rh, L[1] / rv, L[2] / rh]); l /= np.linalg.norm(l)
            sp = vx * F(l[0]) + vy * F(l[1]) + vz * F(l[2])
            dist = np.sqrt(np.maximum(vv - sp * sp, 0))
            return _ss(1.0 - soft, 1.0 + soft, dist)   # 0 in shadow, 1 lit
        r2 = (fx - F(cen[0])) ** 2 + (fz - F(cen[2])) ** 2
        pool = np.exp(-r2 * F(1.0 / (2.6 + 0.8 * low) ** 2))
        dfade = np.exp(-np.maximum(tf - 4.0, 0) * 0.16) * down
        kI = (0.26 + 0.30 * low) * max(Lk_w[1], 0.0) * 1.4
        fI = (0.22 + 0.24 * low) * (0.35 + max(Lf_w[1], 0.0))
        rI = 0.04 + 0.04 * low
        ck = (pool * dfade * fsh(Lk_w) * F(kI))[:, None]
        cf = (pool * dfade * fsh(Lf_w) * F(fI))[:, None]
        cr = (pool * dfade * fsh(Lr_w) * F(rI))[:, None]
        contact = (1.0 - (0.75 * np.exp(-gap * 3.0)) * np.exp(-r2 / F((rh * 0.9) ** 2)))[:, None]
        bg = ground.astype(F) + (ck * body.astype(F) + cf * accent.astype(F) + cr * light.astype(F)) * contact
        bg += (shadow.astype(F) * 0.05) * (pool * dfade)[:, None]
        bg += self._floor_mirror(R, cen, S, Rb, Lk, Lf, Lr, fx, fz, down, dfade, (shadow, body, accent, light), low)
        # the void above the floor: a low haze on the horizon and a faint glow behind the body
        hz = np.exp(-np.abs(ry_ + 0.035) * 9.0)
        su = self.u; sv = self.v - F((cen[1] + 0.36) / 5.4 * 2.30)
        back = np.exp(-(su * su * 1.2 + sv * sv * 2.6) * 2.2)
        bg += (hz * F(0.085 + 0.05 * low) + back * F(0.10))[:, None] * shadow.astype(F)
        bg += (back * F(0.035))[:, None] * (0.5 * body + 0.5 * accent).astype(F)
        # halo: a little haze catches light close to the surface
        edge = np.zeros(N, F)
        edge[inb] = _ss(0.0, 0.55, np.sqrt(disc[inb]) / F(Rb))     # 0 at the rim of the bounding sphere
        halo = np.exp(-np.maximum(mind_all, 0) * F(S / 0.11)) * edge
        halo2 = np.exp(-np.maximum(mind_all, 0) * F(S / 0.40)) * edge
        side = _ss(-0.5, 0.5, su * F(2.0) * F(np.sign(Lk_w[0]) if abs(Lk_w[0]) > 1e-6 else 1.0) * F(min(abs(Lk_w[0]) * 3, 1)))
        hcol = side[:, None] * body.astype(F) + (1 - side)[:, None] * accent.astype(F)
        bg += (halo * F(0.16) + halo2 * F(0.06))[:, None] * (0.6 * hcol + 0.4 * shadow.astype(F))
        col[:] = bg

        # ================================================================ the body
        hi = np.nonzero(hit)[0]
        if hi.size:
            th = hit_t[hi]
            px = ox + dx[hi] * th; py = oy + dy[hi] * th; pz = oz + dz[hi] * th
            e = F(0.006)
            d1 = self._sdf(px + e, py - e, pz - e); d2 = self._sdf(px - e, py - e, pz + e)
            d3 = self._sdf(px - e, py + e, pz - e); d4 = self._sdf(px + e, py + e, pz + e)
            nx = d1 - d2 - d3 + d4; ny = -d1 - d2 + d3 + d4; nz = -d1 + d2 - d3 + d4
            il = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-12)
            nx *= il; ny *= il; nz *= il
            vx_, vy_, vz_ = -dx[hi], -dy[hi], -dz[hi]

            # ambient occlusion (one probe along the normal) and a short soft shadow for the key light
            ao = np.clip(self._sdf(px + nx * 0.22, py + ny * 0.22, pz + nz * 0.22) / (0.22 * float(self.P['lip'])) , 0, 1)
            ao = 0.25 + 0.75 * ao
            sh = np.ones_like(px); ts = np.full_like(px, 0.06)
            lkx, lky, lkz = F(Lk[0]), F(Lk[1]), F(Lk[2])
            for _ in range(6):
                dd = self._sdf(px + lkx * ts, py + lky * ts, pz + lkz * ts)
                np.minimum(sh, 5.0 * dd / ts, out=sh)
                ts = ts + np.clip(dd, 0.06, 0.30)
            sh = _ss(0.0, 1.0, sh)

            # tex: where the polished skin lies (a slow, smooth field crawling through the stone)
            wu = px * 1.5 + 0.9 * np.sin(py * 1.9 + F(0.33 * t))
            wv = py * 1.7 + 0.9 * np.sin(pz * 1.6 - F(0.29 * t - 2.0))
            ww = pz * 1.6 + 0.9 * np.sin(px * 1.4 + F(0.25 * t + 4.0))
            nf = (np.sin(wu + F(0.45 * t)) + np.sin(wv) + np.sin(ww)) * F(1 / 3.0)
            thr = 0.80 - 1.65 * tex
            m = _ss(thr - 0.07, thr + 0.07, nf) * F(_sss(0.0, 0.10, tex))
            seam = 4.0 * m * (1 - m)

            # top: mica flecks. Each cell of two rotated grids holds one small facet with a random tilt. The facets
            # dent the normal a little (a hammered skin) and each one flares softly when it lines up with a light.
            gk = np.zeros_like(px); gf = np.zeros_like(px); gr = np.zeros_like(px)
            if top > 1e-3:
                hkx = vx_ + F(Lk[0]); hky = vy_ + F(Lk[1]); hkz = vz_ + F(Lk[2])
                q_ = 1.0 / np.sqrt(hkx * hkx + hky * hky + hkz * hkz); hkx *= q_; hky *= q_; hkz *= q_
                hfx = vx_ + F(Lf[0]); hfy = vy_ + F(Lf[1]); hfz = vz_ + F(Lf[2])
                q_ = 1.0 / np.sqrt(hfx * hfx + hfy * hfy + hfz * hfz); hfx *= q_; hfy *= q_; hfz *= q_
                hrx = vx_ + F(Lr[0]); hry = vy_ + F(Lr[1]); hrz = vz_ + F(Lr[2])
                q_ = 1.0 / np.sqrt(hrx * hrx + hry * hry + hrz * hrz); hrx *= q_; hry *= q_; hrz *= q_
                bxn = np.zeros_like(px); byn = np.zeros_like(px); bzn = np.zeros_like(px)
                for Q, off in self.fl:
                    ux = px * Q[0, 0] + py * Q[0, 1] + pz * Q[0, 2] + off[0]
                    uy = px * Q[1, 0] + py * Q[1, 1] + pz * Q[1, 2] + off[1]
                    uz = px * Q[2, 0] + py * Q[2, 1] + pz * Q[2, 2] + off[2]
                    cx_ = np.floor(ux); cy_ = np.floor(uy); cz_ = np.floor(uz)
                    hsh = (cx_.astype(np.int64) * 73856093) ^ (cy_.astype(np.int64) * 19349663) ^ (cz_.astype(np.int64) * 83492791)
                    hsh = (hsh ^ (hsh >> 13)) * 1274126177
                    hsh = hsh ^ (hsh >> 16)
                    r1 = ((hsh & 1023).astype(F)) * F(1 / 1023.0) - 0.5
                    r2 = (((hsh >> 10) & 1023).astype(F)) * F(1 / 1023.0) - 0.5
                    r3 = (((hsh >> 20) & 1023).astype(F)) * F(1 / 1023.0) - 0.5
                    r4 = (((hsh >> 30) & 1023).astype(F)) * F(1 / 1023.0)
                    # soft round facet inside the cell (never touches the cell wall, so nothing pops)
                    ddx = ux - cx_ - 0.5 - 0.36 * r3; ddy = uy - cy_ - 0.5 - 0.36 * r1; ddz = uz - cz_ - 0.5 - 0.36 * r2
                    wgt = _ss(0.085, 0.010, ddx * ddx + ddy * ddy + ddz * ddz)
                    wgt = wgt * _ss(r4 * 0.85, r4 * 0.85 + 0.15, F(top))        # facets arrive one by one as top rises
                    tx_ = r1 * 1.5; ty_ = r2 * 1.5; tz_ = r3 * 1.5                # the facet's own tilt
                    fx_ = nx + tx_; fy_ = ny + ty_; fz_ = nz + tz_
                    q_ = 1.0 / np.sqrt(fx_ * fx_ + fy_ * fy_ + fz_ * fz_); fx_ *= q_; fy_ *= q_; fz_ *= q_
                    gk += wgt * np.clip(fx_ * hkx + fy_ * hky + fz_ * hkz, 0, 1) ** 90
                    gf += wgt * np.clip(fx_ * hfx + fy_ * hfy + fz_ * hfz, 0, 1) ** 90
                    gr += wgt * np.clip(fx_ * hrx + fy_ * hry + fz_ * hrz, 0, 1) ** 60
                    bxn += wgt * tx_; byn += wgt * ty_; bzn += wgt * tz_
                amp = F(0.16 * (0.4 + 0.6 * top)) * (1 - 0.8 * m)
                nx = nx + amp * bxn; ny = ny + amp * byn; nz = nz + amp * bzn
                il = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
                nx *= il; ny *= il; nz *= il
                gk *= sh

            nv = np.clip(nx * vx_ + ny * vy_ + nz * vz_, 0, 1)
            fres = (1 - nv) ** 3

            def lit(L, wrap):
                nl = nx * F(L[0]) + ny * F(L[1]) + nz * F(L[2])
                return np.clip((nl + wrap) / (1 + wrap), 0, 1), nl

            def spec(L, pw):
                hx_ = vx_ + F(L[0]); hy_ = vy_ + F(L[1]); hz_ = vz_ + F(L[2])
                nh = (nx * hx_ + ny * hy_ + nz * hz_) / np.sqrt(hx_ * hx_ + hy_ * hy_ + hz_ * hz_)
                return np.clip(nh, 0, 1) ** pw
            dk, _ = lit(Lk, 0.15); dk = dk ** 1.2 * sh
            df, _ = lit(Lf, 0.25)
            df = df * (1.0 - dk) ** 2             # the two colours meet in a dark seam instead of washing out to grey
            dr, _ = lit(Lr, 0.0)
            pw = 14.0 + 30.0 * top
            sk = spec(Lk, pw) * sh; sf = spec(Lf, pw); sr = spec(Lr, pw * 0.7)

            # matte stone
            term = dk * (1.0 - dk) * 4.0                          # the band where the key light dies: tinted wine
            A = (ao * 0.20 + fres * 0.10) + term * 0.34 * ao
            Kd = dk * dk * 0.35 + dk * 0.65 + sk * 0.22 + gk * 0.9
            Fd = df * 0.66 * (0.5 + 0.5 * ao) + sf * 0.20 + gf * 1.0
            Ld = dr * 0.30 + sr * 0.30 + fres * (0.22 + 0.5 * np.clip(dr * 2, 0, 1)) * ao + (gk + gf) * 0.8 + gr * 1.2

            # polished skin: mirror reflection of three soft strip lights and the floor pool
            rdn = 2.0 * (nx * vx_ + ny * vy_ + nz * vz_)
            rx = rdn * nx - vx_; ry = rdn * ny - vy_; rz = rdn * nz - vz_

            def strip(L, wide, tall):
                # a tall soft box around direction L: narrow across, long up and down
                up_b = R.T @ np.array([0.0, 1.0, 0.0])
                sd = np.cross(L, up_b); sd /= np.linalg.norm(sd) + 1e-9
                a_ = rx * F(sd[0]) + ry * F(sd[1]) + rz * F(sd[2])
                f_ = rx * F(L[0]) + ry * F(L[1]) + rz * F(L[2])
                return _ss(wide, wide * 0.45, np.abs(a_)) * _ss(tall, tall + 0.35, f_)
            upb = R.T @ np.array([0.0, 1.0, 0.0])
            rup = rx * F(upb[0]) + ry * F(upb[1]) + rz * F(upb[2])
            Mk = strip(Lk, 0.34, 0.10) * 1.25 * (0.35 + 0.65 * sh)
            Mf = strip(Lf, 0.26, 0.05) * 1.05
            Ml = strip(Lr, 0.42, -0.20) * 0.9 + fres * 0.5 + (gk + gf + gr) * 0.25
            Mfloor = _ss(0.0, -0.6, rup) * F(0.10 + 0.22 * low)      # the lit floor seen in the mirror
            Ms = 0.10 + 0.22 * _ss(-0.4, 0.8, rup)
            wk = np.clip(rx * F(Lk[0]) + ry * F(Lk[1]) + rz * F(Lk[2]), 0, 1); Mk = Mk + 0.30 * wk * wk
            wf = np.clip(rx * F(Lf[0]) + ry * F(Lf[1]) + rz * F(Lf[2]), 0, 1); Mf = Mf + 0.26 * wf * wf
            Mk = Mk + Mfloor * F(max(Lk_w[1], 0)); Mf = Mf + Mfloor * 0.5
            mao = (0.45 + 0.55 * ao)

            mm = m[:, None]
            bc = (1 - mm) * (A[:, None] * shadow.astype(F) + Kd[:, None] * body.astype(F)
                             + Fd[:, None] * accent.astype(F) + Ld[:, None] * light.astype(F))
            bc += mm * mao[:, None] * (Ms[:, None] * shadow.astype(F) + Mk[:, None] * body.astype(F)
                                       + Mf[:, None] * accent.astype(F) + Ml[:, None] * light.astype(F))
            bc += (seam * 0.10 * (0.4 + dk + df))[:, None] * light.astype(F)
            col[hi] = bc

        # ================================================================ finish
        img = col.reshape(self.ih, self.iw, 3)
        img = 1.0 - np.exp(-img * 1.15)                      # soft shoulder, no hard clipping
        # bloom from the bright parts (small, soft)
        b = np.maximum(img - 0.45, 0)
        q = 4
        hh, ww2 = (self.ih // q) * q, (self.iw // q) * q
        bs = b[:hh, :ww2].reshape(hh // q, q, ww2 // q, q, 3).mean((1, 3))
        for _ in range(2):
            bp = np.pad(bs, ((2, 2), (2, 2), (0, 0)), mode='edge')
            bs = (bp[:-4, 2:-2] + 4 * bp[1:-3, 2:-2] + 6 * bp[2:-2, 2:-2] + 4 * bp[3:-1, 2:-2] + bp[4:, 2:-2]) / 16
            bp = np.pad(bs, ((2, 2), (2, 2), (0, 0)), mode='edge')
            bs = (bp[2:-2, :-4] + 4 * bp[2:-2, 1:-3] + 6 * bp[2:-2, 2:-2] + 4 * bp[2:-2, 3:-1] + bp[2:-2, 4:]) / 16
        out = np.empty((self.H, self.W, 3), F)
        for c in range(3):
            ch = Image.fromarray(np.ascontiguousarray(img[..., c]), 'F')
            if (self.iw, self.ih) != (self.W, self.H):
                ch = ch.resize((self.W, self.H), Image.BICUBIC)
            bl = Image.fromarray(np.ascontiguousarray(bs[..., c]), 'F').resize((self.W, self.H), Image.BILINEAR)
            out[..., c] = np.asarray(ch) + 0.55 * np.asarray(bl)
        # gentle vignette
        yy = (np.arange(self.H, dtype=F)[:, None] + 0.5) / self.H - 0.5
        xx = ((np.arange(self.W, dtype=F)[None, :] + 0.5) / self.W - 0.5) * (self.W / self.H)
        out *= (1.0 - 0.30 * _ss(0.35, 1.05, np.sqrt(xx * xx + yy * yy)))[..., None]
        out += self.dith
        return np.clip(out, 0, 1).astype(F)
