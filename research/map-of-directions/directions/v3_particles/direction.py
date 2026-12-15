"""v3_particles : a flight through deep dust.

About 300,000 persistent points live in a periodic box.  They are carried by a smooth divergence-free flow
(curl of a sine potential), then the whole even dust is FOLDED by slow travelling compression waves, the way
a murmuration or the cosmic web shows its density waves: where the fold gathers points the picture gets its
sheets and threads.  The camera flies forward through the box for ever.  Nothing is drawn but points, splatted
additively with bilinear weights and a soft depth-of-field (far = fine haze, near = soft motes passing the lens).

What each curve does (all eased, nothing switches):
  low      the WEIGHT: amplitude of the big slow swell (long waves that gather the dust into heavy sheets),
           the brightness and warmth of the body (role 'body').  When low lifts, the mass thins to a cold haze.
  top      the FINE element: a population of small, sharp, pale points that is folded by short fast waves into
           a filigree.  Its brightness and the sharpness of its threads follow top.
  tex      a different material laid over it: lens bokeh, large glassy rimmed discs drifting in screen space.
  tension  CLOSING IN: the mid-scale waves fold the dust past the caustic into razor threads, the flight slows,
           the dark closes in from the edges.  On release the threads bloom back into cloud and the flight surges.

Colour: every colour is a mix of the five roles (ground, shadow, body, accent, light).
State: particle positions and the camera are integrated frame by frame (24 fps).
"""
import numpy as np
from PIL import Image

HOME_PALETTE = [[0.012, 0.010, 0.030],   # ground : blue-black
                [0.170, 0.060, 0.400],   # shadow : deep violet (distance)
                [0.960, 0.400, 0.100],   # body   : ember copper
                [0.080, 0.820, 0.700],   # accent : verdigris turquoise
                [1.000, 0.920, 0.760]]   # light  : warm pale

F32 = np.float32
TAU = 2.0 * np.pi


def _ss(x, a, b):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _blur(img, sigma):
    """Separable gaussian, zero padded.  img is (h, w, c)."""
    if sigma < 0.25:
        return img
    r = max(1, int(np.ceil(2.6 * sigma)))
    x = np.arange(-r, r + 1, dtype=F32)
    k = np.exp(-x * x / (2.0 * sigma * sigma)).astype(F32)
    k /= k.sum()
    h, w = img.shape[:2]
    p = np.zeros((h + 2 * r, w, img.shape[2]), F32)
    p[r:r + h] = img
    out = np.zeros_like(img)
    for i in range(2 * r + 1):
        out += k[i] * p[i:i + h]
    p = np.zeros((h, w + 2 * r, img.shape[2]), F32)
    p[:, r:r + w] = out
    out = np.zeros_like(img)
    for i in range(2 * r + 1):
        out += k[i] * p[:, i:i + w]
    return out


def _resize(img, w, h):
    """Bilinear resize of a float (h, w, c) array."""
    return np.stack([np.asarray(Image.fromarray(img[:, :, c], 'F').resize((w, h), Image.BILINEAR))
                     for c in range(img.shape[2])], axis=2)


class _Modes:
    """A sum of travelling sine waves on the periodic box: value(q, t) = sum_j sin(k_j.q + phi_j - w_j t) * vec_j."""

    def __init__(self, rng, box, n_list, kind, speed):
        ns = np.array(n_list, F32)
        K = TAU * ns / np.array(box, F32)[None, :]
        kn = np.linalg.norm(K, axis=1, keepdims=True)
        khat = K / kn
        m = len(ns)
        if kind == 'long':                       # compression waves: displacement along k, unit "collapse" each
            V = khat / kn / np.sqrt(m)
        else:                                    # transverse: displacement / velocity across k (divergence-free)
            a = rng.normal(size=(m, 3)).astype(F32)
            V = np.cross(khat, a)
            V /= np.linalg.norm(V, axis=1, keepdims=True)
            if kind == 'shear':
                V = V / kn / np.sqrt(m)
            else:                                # 'flow': unit speed each, scaled outside
                V = V / np.sqrt(m)
        self.K = np.ascontiguousarray(K.T.astype(F32))          # (3, m)
        self.V = np.ascontiguousarray(V.astype(F32))            # (m, 3)
        self.phi = (rng.random(m) * TAU).astype(F32)
        self.w = (speed * (0.6 + 0.8 * rng.random(m)) * rng.choice([-1.0, 1.0], m)).astype(F32)

    def phase(self, q, t):
        ph = q @ self.K
        ph += (self.phi - self.w * F32(t))[None, :]
        return ph

    def disp(self, q, t, cos=False):
        ph = self.phase(q, t)
        s = np.cos(ph) if cos else np.sin(ph)
        return s @ self.V, ph


class Direction:
    def __init__(self, W, H, seed=1):
        self.W, self.H = W, H
        rng = np.random.default_rng(seed)
        self.sc = H / 360.0                                   # pixel scale against the 640x360 master
        self.box = np.array([1.0, H / W, 1.0], F32)           # the frustum exactly fits the box at the far plane
        N = 300000
        self.N = N
        self.nf = int(N * 0.22)                               # the first nf points are the fine pale population
        self.q = (rng.random((N, 3)) * self.box[None, :]).astype(F32)
        # persistent per-point character
        mag = np.exp(rng.normal(0.0, 0.55, N)).astype(F32)    # brightness spread: a few bright, many faint
        self.mag = np.clip(mag, 0.2, 5.0)
        self.tint = rng.random(N).astype(F32)                 # small personal offset in the colour zone

        # the flow that carries the points (curl of a sine potential: divergence-free)
        self.flow = _Modes(rng, self.box, [(1, 0, 1), (0, 1, 1), (1, 1, 0), (2, 0, -1), (1, -1, 1), (-1, 1, 2), (2, 1, 1)], 'flow', 0.20)
        # a slow shear that bends everything (no density change)
        self.shear = _Modes(rng, self.box, [(1, 0, 0), (0, 0, 1), (1, 0, -1), (0, 1, 1)], 'shear', 0.13)
        # the big slow swell  (low)
        self.big = _Modes(rng, self.box, [(1, 0, 0), (0, 0, 1), (1, 0, 1), (1, 1, 0), (-1, 0, 1), (0, 1, -1)], 'long', 0.22)
        # mid-scale waves that fold to threads  (tension)
        self.mid = _Modes(rng, self.box, [(2, 0, 1), (1, 1, 2), (2, 1, 0), (-2, 0, 2), (1, -1, 2), (3, 0, 1), (0, 1, 3), (2, 1, -2)], 'long', 0.45)
        # short fast waves for the fine population  (top)
        self.fine = _Modes(rng, self.box, [(4, 1, 2), (3, 2, -3), (5, 0, 1), (2, 2, 4), (-4, 1, 3), (1, 3, 4)], 'long', 1.1)

        self.cam = np.zeros(3, np.float64)
        self.cam[2] = 0.37
        self.last_t = None
        self.sm = None                                        # eased copies of the curves
        self.prev = None                                      # last frame's linear light (two-frame shutter)

        # buffers
        self.pad = int(round(0.07 * W / 4.0)) * 4
        self.wb, self.hb = W + 2 * self.pad, H + 2 * self.pad
        # depth of field: blur radius (pixels at 640x360) for the four splat layers; layers 2, 3 are drawn small
        self.sig = np.array([0.62, 1.5, 3.6, 8.6], F32)
        self.div = [1, 1, 2, 4]

        # ---- texture layer: lens bokeh (screen space) ----
        nb = 70
        self.nb = nb
        self.bpos = rng.random((nb, 2)) * 1.4 - 0.2          # in units of (W, H), torus [-0.2, 1.2)
        self.bph = rng.random((nb, 3)) * TAU
        self.bfr = 0.35 + 0.5 * rng.random(nb)                # slow personal breathing
        self.bamp = 0.55 + 0.45 * rng.random(nb)
        self.bcls = (np.arange(nb) % 2)                       # two sizes
        self.bw, self.bh = self.wb // 2, self.hb // 2
        self.bker = []
        yy, xx = np.mgrid[0:self.bh, 0:self.bw].astype(F32)
        yy = np.minimum(yy, self.bh - yy)
        xx = np.minimum(xx, self.bw - xx)
        rr = np.sqrt(xx * xx + yy * yy)
        for R in (0.090 * H / 2.0, 0.052 * H / 2.0):
            edge = 1.0 - _ss(rr, R - 1.2, R + 1.2)
            fill = edge * (0.55 + 0.45 * (rr / R) ** 3)
            rim = edge * _ss(rr, R * 0.80, R * 0.97)
            self.bker.append((np.fft.rfft2(fill.astype(F32)), np.fft.rfft2(rim.astype(F32))))

    # ------------------------------------------------------------------ splatting
    def _splat(self, px, py, col, div):
        """Additive bilinear splat of points (padded-buffer pixel coords) into a buffer drawn at 1/div size."""
        wb, hb = self.wb // div, self.hb // div
        if div != 1:
            px = px / div
            py = py / div
        px = px - 0.5
        py = py - 0.5
        x0 = np.floor(px)
        y0 = np.floor(py)
        fx = px - x0
        fy = py - y0
        x0 = np.clip(x0.astype(np.int64), 0, wb - 2)
        y0 = np.clip(y0.astype(np.int64), 0, hb - 2)
        i00 = y0 * wb + x0
        idx = np.concatenate([i00, i00 + 1, i00 + wb, i00 + wb + 1])
        gx = 1.0 - fx
        gy = 1.0 - fy
        wts = np.concatenate([gx * gy, fx * gy, gx * fy, fx * fy])
        out = np.empty((hb * wb, 3), F32)
        for c in range(3):
            out[:, c] = np.bincount(idx, weights=wts * np.tile(col[:, c], 4), minlength=hb * wb)
        return out.reshape(hb, wb, 3) * F32(1.0 / (div * div))

    # ------------------------------------------------------------------ one frame
    def frame(self, t, s):
        W, H, sc = self.W, self.H, self.sc
        pal = np.asarray(s['palette'] if ('palette' in s and s['palette'] is not None) else HOME_PALETTE, F32)
        ground, shadow, body, accent, light = pal

        dt = 0.0 if self.last_t is None else float(np.clip(t - self.last_t, 0.0, 0.1))
        self.last_t = t
        raw = np.array([s['low'], s['top'], s['tex'], s['tension']], np.float64)
        if self.sm is None:
            self.sm = raw.copy()
        else:
            self.sm += (raw - self.sm) * (1.0 - np.exp(-dt / 0.7))   # a little extra easing on every curve
        low, top, tex, ten = [float(v) for v in self.sm]

        # ---- carry the points along the divergence-free flow
        q = self.q
        if dt > 0:
            v, _ = self.flow.disp(q, t, cos=True)
            q += v * F32(dt * (0.030 + 0.012 * top))
            np.mod(q, self.box[None, :], out=q)

        # ---- fold the dust: shear, big swell (low), mid waves (tension), fine waves on the pale population (top)
        d0, _ = self.shear.disp(q, t)
        x = q + d0 * F32(1.1)
        k_big = 0.30 + 1.25 * low
        k_mid = 0.25 + 1.20 * ten ** 1.4
        d1, ph_big = self.big.disp(x, t)
        d2, _ = self.mid.disp(x, t)
        xd = x + d1 * F32(k_big) + d2 * F32(k_mid)
        nf = self.nf
        d3, _ = self.fine.disp(x[:nf], t)
        xd[:nf] += d3 * F32(0.35 + 0.95 * top)

        # ---- camera: flies forward for ever, slower under tension, with a slow drift of the line of sight
        speed = 0.105 * (1.0 - 0.62 * ten ** 2) * (0.80 + 0.28 * low)
        self.cam[2] += speed * dt
        self.cam[0] = 0.16 * np.sin(0.083 * t + 0.4)
        self.cam[1] = 0.09 * np.sin(0.061 * t + 2.0)
        yaw = 0.10 * np.sin(0.047 * t + 1.0)
        pitch = 0.05 * np.sin(0.071 * t)
        bx, by, bz = [float(b) for b in self.box]
        z = np.mod(xd[:, 2] - F32(self.cam[2] % bz), F32(bz))
        rx = xd[:, 0] - F32(self.cam[0] % bx) - z * F32(yaw)
        ry = xd[:, 1] - F32(self.cam[1] % by) - z * F32(pitch)
        rx -= F32(bx) * np.round(rx / F32(bx))
        ry -= F32(by) * np.round(ry / F32(by))
        tanx = 0.5
        zc = np.maximum(z, 1e-3)
        sx = rx / (zc * F32(tanx))                    # -1..1 across the frame
        sy = ry / (zc * F32(tanx * H / W))
        m = self.pad / (W / 2.0) * 0.9
        vis = (z > 0.028) & (np.abs(sx) < 1.0 + m) & (np.abs(sy) < 1.0 + m)
        iv = np.nonzero(vis)[0]
        z = z[iv]
        px = self.pad + (sx[iv] * 0.5 + 0.5) * W
        py = self.pad + (sy[iv] * 0.5 + 0.5) * H
        isfine = iv < nf

        # ---- light per point: fades at both ends of the depth range, brighter when near
        fade = _ss(z, 0.03, 0.10) * (1.0 - _ss(z, 0.70, 0.99))
        e = self.mag[iv] * fade * (0.30 / (z + 0.05)) ** 1.6
        # ---- colour per point: distance goes to shadow; the body is warm with weight; travelling zones of accent
        far = _ss(z, 0.22, 0.80)
        zone = 0.5 + 0.5 * np.sin(ph_big[iv, 0] + 1.4 * np.sin(ph_big[iv, 2]) + 0.9 * self.tint[iv])
        az = _ss(zone, 0.60, 0.95) * (0.35 + 0.45 * (1.0 - low))
        warm = 0.25 + 0.75 * low
        c_body = (body * warm + shadow * (1.0 - warm) * 1.6)[None, :]
        col = c_body * (1.0 - az)[:, None] + accent[None, :] * az[:, None]
        col = col * (1.0 - 0.80 * far)[:, None] + (shadow * 1.9)[None, :] * (0.80 * far)[:, None]
        col *= (0.50 + 0.62 * low)
        # the fine pale population
        cf = (light * 0.75 + accent * 0.25)[None, :] * (0.15 + 1.9 * top)
        cf = cf * (1.0 - 0.45 * far)[:, None] + (shadow * 1.6)[None, :] * (0.45 * far)[:, None] * (0.3 + top)
        col = np.where(isfine[:, None], cf, col)
        # exposure x28: set after the agent was cut off, the draft came out near black at full size
        col = (col * (e * F32(0.115 * 28.0 * (300000.0 / self.N)))[:, None]).astype(F32)

        # ---- depth of field: each point is shared between two neighbouring blur layers
        sig = 0.40 * np.abs(1.0 / z - 1.0 / 0.42) + 0.62
        sig = np.where(isfine, 0.62 + 0.45 * (sig - 0.62), sig)          # the fine population stays crisper
        ls = np.log(self.sig)
        u = np.clip((np.log(sig) - ls[0]) / (ls[1] - ls[0]), 0.0, 3.0)   # layers are evenly spaced in log sigma
        lay = np.minimum(u.astype(np.int64), 2)
        fr = (u - lay).astype(F32)
        acc = np.zeros((self.hb, self.wb, 3), F32)
        for j in range(4):
            sel_a = lay == j            # lower layer of the pair, weight 1-fr
            sel_b = lay == j - 1        # upper layer of the pair, weight fr
            if not (sel_a.any() or sel_b.any()):
                continue
            pxj = np.concatenate([px[sel_a], px[sel_b]])
            pyj = np.concatenate([py[sel_a], py[sel_b]])
            cj = np.concatenate([col[sel_a] * (1.0 - fr[sel_a])[:, None], col[sel_b] * fr[sel_b][:, None]])
            d = self.div[j]
            buf = self._splat(pxj, pyj, cj, d)
            buf = _blur(buf, float(self.sig[j]) * sc / d)
            if d != 1:
                buf = _resize(buf, self.wb, self.hb)
            acc += buf
        # the splat energies were tuned at 640x360: keep the same picture at any size
        acc *= F32(sc * sc)

        # ---- two-frame shutter: softens the passage of near points, kills single-pixel twinkle
        if self.prev is None:
            self.prev = acc
        lin = 0.5 * (acc + self.prev)
        self.prev = acc
        p = self.pad
        C = lin[p:p + H, p:p + W]

        # ---- a faint breath of unresolved dust around the dense places
        small = _resize(C, max(W // 8, 8), max(H // 8, 8))
        C = C + 0.22 * _resize(_blur(small, 0.030 * H / 8.0 * 2.0), W, H)

        # ---- texture: lens bokeh (large glassy discs in screen space)
        if tex > 0.004:
            C = C + self._bokeh(t, dt, tex, accent, light)[p:p + H, p:p + W]
        else:
            self._bokeh_move(t, dt)

        # ---- tone: keep the hue while it saturates, let the densest cores go to the light role
        L = C.max(axis=2)
        Lm = 1.0 - np.exp(-L)
        rgb = C * (Lm / np.maximum(L, 1e-5))[:, :, None]
        core = (_ss(L, 0.9, 3.2) * 0.75)[:, :, None]
        rgb = rgb * (1.0 - core) + light[None, None, :] * (Lm[:, :, None] * core) * 0.96

        # ---- the dark closes in from the edges with tension
        yy, xx = np.mgrid[0:H, 0:W].astype(F32)
        r2 = ((xx + 0.5) / W - 0.5) ** 2 * (W / H) ** 2 * 0.55 + ((yy + 0.5) / H - 0.5) ** 2
        vig = 1.0 - (0.30 + 0.62 * ten ** 1.5) * _ss(np.sqrt(r2), 0.18 + 0.20 * (1.0 - ten), 0.80)
        out = ground[None, None, :] * (0.6 + 0.4 * vig[:, :, None]) + rgb * vig[:, :, None]
        return np.clip(out, 0.0, 1.0).astype(F32)

    # ------------------------------------------------------------------ texture layer
    def _bokeh_move(self, t, dt):
        b = self.bpos
        ang = 0.9 + 0.5 * np.sin(0.05 * t)
        b[:, 0] += dt * (0.020 * np.cos(ang) + 0.010 * np.sin(self.bph[:, 0] + 0.23 * t))
        b[:, 1] += dt * (-0.026 * np.sin(ang) + 0.010 * np.cos(self.bph[:, 1] + 0.19 * t))
        np.mod(b + 0.2, 1.4, out=b)
        b -= 0.2

    def _bokeh(self, t, dt, tex, accent, light):
        self._bokeh_move(t, dt)
        b = self.bpos
        bw, bh = self.bw, self.bh
        # each disc breathes slowly; it is dark near the seam of its torus so wrapping is never seen
        seam = _ss(b[:, 0], -0.2, -0.08) * (1 - _ss(b[:, 0], 1.08, 1.2)) * _ss(b[:, 1], -0.2, -0.08) * (1 - _ss(b[:, 1], 1.08, 1.2))
        a = self.bamp * seam * (0.45 + 0.55 * np.sin(self.bfr * 0.5 * t + self.bph[:, 2]) ** 2)
        px = (self.pad + b[:, 0] * self.W) / 2.0 - 0.5
        py = (self.pad + b[:, 1] * self.H) / 2.0 - 0.5
        x0 = np.floor(px); y0 = np.floor(py)
        fx = px - x0; fy = py - y0
        x0 = np.clip(x0.astype(np.int64), 0, bw - 2); y0 = np.clip(y0.astype(np.int64), 0, bh - 2)
        out = np.zeros((bh, bw, 3), F32)
        for c in (0, 1):
            sel = self.bcls == c
            buf = np.zeros(bh * bw, np.float64)
            i00 = y0[sel] * bw + x0[sel]
            ax, ay, aa = fx[sel], fy[sel], a[sel]
            np.add.at(buf, i00, aa * (1 - ax) * (1 - ay))
            np.add.at(buf, i00 + 1, aa * ax * (1 - ay))
            np.add.at(buf, i00 + bw, aa * (1 - ax) * ay)
            np.add.at(buf, i00 + bw + 1, aa * ax * ay)
            Fb = np.fft.rfft2(buf.reshape(bh, bw))
            fill = np.fft.irfft2(Fb * self.bker[c][0], s=(bh, bw)).astype(F32)
            rim = np.fft.irfft2(Fb * self.bker[c][1], s=(bh, bw)).astype(F32)
            cfill = accent * (0.75 - 0.25 * c) + light * (0.10 + 0.25 * c)
            crim = light * 0.6 + accent * 0.4
            out += fill[:, :, None] * (cfill * 0.20)[None, None, :] + rim[:, :, None] * (crim * 0.10)[None, None, :]
        out *= F32(tex)
        return _resize(out, self.wb, self.hb)
