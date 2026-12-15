"""v4_lightfog : LIGHT AND FOG.

A huge dark room full of haze. Deep in it, on the far wall, one glowing aperture (Turrell); under it a heavy
floor of coloured light with a fog bank rolling in it. The haze is six drifting slabs between the wall and the
viewer, each lit by the aperture (the further a slab is from the wall, the wider and dimmer the light has
spread), so the glow has real depth and the near haze slides across it faster than the far haze. A few soft
blades of "solid light" (McCall) turn slowly out of the aperture and are only visible where haze is in them.

What each curve does (all eased, nothing switches):
  low      WEIGHT  = the floor of light and its fog bank at the bottom of the room, and how low the aperture
                     sits. When low falls in the breath the floor light goes out, the bank thins and the
                     aperture rises: the weight lifts.
  top      FINE    = thin bright blades of pale light turning out of the aperture, and a thin hot seam of the
                     'light' colour inside the aperture.
  tex      SAUCE   = exhaled smoke: thin curling threads (a sharp, filament material, unlike the even haze)
                     crossing near the viewer at their own speed, visible only where light catches them.
  tension  CLOSING = the aperture is squeezed from a wide window to a tall thin slit, its light is choked to
                     a tight halo and the room goes dark around it. On the release it is thrown wide open and
                     the room floods with colour for some seconds (an afterglow that decays slowly).

Colour: every colour is a mix of the five palette roles (ground, shadow, body, accent, light).
State kept between frames: only four one-pole followers of the curves (smoothing and the afterglow).
Everything else is a pure function of (x, y, t): it could be one fragment shader with two noise textures.
"""
import numpy as np
from PIL import Image

HOME_PALETTE = [
    [0.004, 0.010, 0.030],   # ground : blue-black
    [0.030, 0.100, 0.620],   # shadow : deep cobalt (the haze of the room, the veil)
    [0.300, 1.000, 0.100],   # body   : acid green (floor light, lower part of the aperture)
    [0.000, 0.850, 0.750],   # accent : turquoise (upper part of the aperture)
    [0.920, 1.000, 0.800],   # light  : pale lemon-white (blades, seam, the slit's core)
]

TAU = 6.2831853


def _fbm_texture(n, beta, rng):
    """Tileable noise with a 1/f^beta spectrum, zero mean, unit deviation."""
    f = np.fft.fft2(rng.standard_normal((n, n)))
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.fftfreq(n)[None, :] * n
    r = np.sqrt(fx * fx + fy * fy)
    r[0, 0] = 1.0
    amp = r ** (-beta)
    amp[0, 0] = 0.0
    g = np.real(np.fft.ifft2(f * amp))
    g = (g - g.mean()) / g.std()
    return g.astype(np.float32)


def _samp(tex, u, v):
    """Bilinear lookup in a tileable texture; u, v in tile units."""
    n = tex.shape[0]
    x = u * n
    y = v * n
    x0 = np.floor(x)
    y0 = np.floor(y)
    fx = x - x0
    fy = y - y0
    xi = x0.astype(np.int32) & (n - 1)
    yi = y0.astype(np.int32) & (n - 1)
    xj = (xi + 1) & (n - 1)
    yj = (yi + 1) & (n - 1)
    flat = tex.ravel()
    a = flat[yi * n + xi]
    b = flat[yi * n + xj]
    c = flat[yj * n + xi]
    d = flat[yj * n + xj]
    top = a + (b - a) * fx
    bot = c + (d - c) * fx
    return top + (bot - top) * fy


def _ss(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def _box(x, a, sig):
    """A slot of half-width a blurred by sig (0..1)."""
    return 0.5 * (np.tanh((x + a) / sig) - np.tanh((x - a) / sig))


def _mix(c0, c1, w):
    return c0 + (c1 - c0) * w[..., None]


class Direction:
    K = 6   # haze slabs between the wall and the viewer

    def __init__(self, W, H, seed=1):
        self.W, self.H = W, H
        rng = np.random.default_rng(seed)
        self.rng = np.random.default_rng(seed + 77)
        ar = W / float(H)
        self.ar = ar
        # haze is soft: it is computed on a fixed grid (so drafts and finals are the same picture) and enlarged
        gw = min(W, 320)
        gh = max(2, int(round(gw / ar)))
        self.gw, self.gh = gw, gh
        self.X = (((np.arange(gw) + 0.5) / gw * 2 - 1) * ar).astype(np.float32)[None, :].repeat(gh, 0)
        self.Y = (1 - (np.arange(gh) + 0.5) / gh * 2).astype(np.float32)[:, None].repeat(gw, 1)
        self.XF = (((np.arange(W) + 0.5) / W * 2 - 1) * ar).astype(np.float32)[None, :].repeat(H, 0)
        self.YF = (1 - (np.arange(H) + 0.5) / H * 2).astype(np.float32)[:, None].repeat(W, 1)
        self.tA = _fbm_texture(512, 2.05, rng)    # billows
        self.tB = _fbm_texture(512, 2.2, rng)     # smooth warp field
        self.tC = _fbm_texture(512, 1.45, rng)    # finer, for smoke threads
        self.off = rng.random((self.K + 4, 4)).astype(np.float32)
        # blades of light: start angle, turning speed (rad/s), angular width, weight
        self.fine = [(0.2, 0.105, 0.050, 1.0), (2.2, -0.082, 0.070, 0.9), (4.4, 0.067, 0.040, 1.0)]
        self.st = None

    # ------------------------------------------------------------------ curves
    def _follow(self, s):
        dt = 1.0 / 24.0
        if self.st is None:
            self.st = {k: float(s[k]) for k in ('low', 'top', 'tex', 'tension')}
            self.st['tslow'] = float(s['tension'])
        for k in ('low', 'top', 'tex', 'tension'):
            self.st[k] += (float(s[k]) - self.st[k]) * float(1 - np.exp(-dt / 0.7))
        self.st['tslow'] += (self.st['tension'] - self.st['tslow']) * float(1 - np.exp(-dt / 8.0))
        return self.st

    # ------------------------------------------------------------------ frame
    def frame(self, t, s):
        st = self._follow(s)
        low, top, tex, ten = st['low'], st['top'], st['tex'], st['tension']
        pal = np.asarray(s['palette'] if 'palette' in s and s['palette'] is not None else HOME_PALETTE, np.float32)
        ground, shadow, body, accent, light = pal
        X, Y, XF, YF, ar = self.X, self.Y, self.XF, self.YF, self.ar

        tn = float(_ss(np.float32((ten - 0.2) / 0.8)))                     # 0 open .. 1 closed
        flood = float(np.clip((st['tslow'] - ten) * 1.6, 0, 1))   # afterglow of a release
        flood = flood * flood * (3 - 2 * flood)

        # ---- the aperture: wide window -> tall slit; rises when the weight lifts; breathes
        br1 = float(np.sin(TAU * t / 9.0))
        br2 = float(np.sin(TAU * t / 13.7 + 1.0))
        a = (1.22 * (1 - tn) ** 1.5 + 0.045) * (1 + 0.04 * br1) + 0.40 * flood
        b = (0.36 + 0.22 * tn) * (1 + 0.05 * br2) + 0.05 * flood
        cx = float(0.12 * np.sin(TAU * t / 41.0))
        cy = 0.24 + 0.24 * (1 - low) + 0.025 * br2
        lum = (0.62 + 0.22 * low + 0.07 * br1) * (1 + 2.0 * tn) + 0.22 * flood
        choke = 1 - 0.60 * tn + 0.45 * flood                   # how far the light reaches
        amb = (0.13 + 0.07 * low) * (1 - 0.65 * tn) + 0.10 * flood

        # slow colour programme inside the aperture (amber over coral, the split drifts)
        ph = float(0.30 * np.sin(TAU * t / 29.0) - 0.10)

        def ap_colour(yy, soft):
            g = 0.5 + 0.5 * np.tanh((yy - cy - ph * b) / (0.75 * b + soft))
            return _mix(body, accent, g)

        # ---- floor of light (the weight)
        fl_h = 0.30 + 0.30 * low
        fl_gain = 0.85 * low * low * (1 - 0.5 * tn) + 0.20 * flood

        # ---- the shaft: light from a lamp behind and above the wall pours through the aperture toward the
        # viewer. On the picture that is the fan of rays from the lamp's point P through the aperture.
        # P swings slowly from side to side, so the shaft and its blades turn.
        px = cx + float(0.95 * np.sin(TAU * t / 17.0) + 0.30 * np.sin(TAU * t / 7.3 + 2.0)) * (1 - 0.75 * tn)
        py = cy + b + 1.15
        th = np.arctan2(X - px, py - Y)                         # angle from straight down, seen from P
        cor = [float(np.arctan2(cx + sx * a - px, py - (cy + sy * b))) for sx in (-1, 1) for sy in (-1, 1)]
        th0, th1 = min(cor), max(cor)
        hw = 0.5 * (th1 - th0)
        wn = (th - th0) / (th1 - th0)                            # 0..1 across the fan
        fan = _box(th - 0.5 * (th0 + th1), hw, 0.035 + 0.25 * hw)
        below = 1.0 / (1.0 + np.exp(-(cy + 0.3 * b - Y) / 0.10))
        dx = X - cx
        dy = Y - cy
        qx = np.maximum(np.abs(dx) - a, 0)
        qy = np.maximum(np.abs(dy) - b, 0)
        q = np.sqrt(qx * qx + qy * qy)                           # distance outside the aperture
        wide = 0.60 + (0.26 * np.sin(TAU * (1.2 * wn + 0.045 * t)) + 0.14 * np.sin(TAU * (2.3 * wn - 0.070 * t) + 1.0)) * (1 - 0.7 * tn)
        fine = np.zeros_like(X)
        if top > 1e-3:
            for i, (p0, om, w, g) in enumerate(self.fine):
                wi = float(0.5 + 0.48 * np.sin(p0 + om * 2.2 * t))      # each blade wanders across the fan
                fine += g * np.exp(-((wn - wi) / w) ** 2)
        shaft_col = _mix(accent, body, _ss(0.15 + 0.7 * wn + float(0.25 * np.sin(TAU * t / 29.0))))
        blade_col = 0.55 * light + 0.45 * accent
        R = 2.1 * choke

        # ---- haze slabs, far to near
        S = np.zeros((self.gh, self.gw, 3), np.float32)        # light scattered toward the viewer
        T = np.ones((self.gh, self.gw), np.float32)            # how much of the wall still shows
        bank = np.exp(-((Y + 1.0) / 0.60) ** 2) * (0.25 + 0.75 * low)
        floor_y = np.exp(-((Y + 1.08) / fl_h) ** 2)
        floor_col = _mix(body, shadow, _ss((Y + 1.0) / (1.6 * fl_h)))
        room = 0.25 + 0.75 * np.exp(-(dx * dx * 0.35 + (Y + 0.2) ** 2 * 0.8))   # the corners of the room stay black
        tt = np.float32(t)
        for k in range(self.K):
            d = (k + 0.5) / self.K                              # distance from the wall, 0..1
            o = self.off[k]
            sc = 0.42 - 0.26 * d                                # near haze is bigger
            vx = 0.070 + 0.200 * d                              # and drifts faster
            vy = 0.015 + 0.035 * d
            wu = _samp(self.tB, X * 0.21 + o[2] + 0.026 * tt, Y * 0.21 + o[3] - 0.042 * tt)
            wv = _samp(self.tB, X * 0.21 + o[3] - 0.034 * tt, Y * 0.21 + o[2] + 0.5 + 0.030 * tt)
            n = _samp(self.tA, (X + vx * tt) * sc + o[0] + 0.050 * wu, (Y * 1.25 - vy * tt) * sc + o[1] + 0.050 * wv)
            n = n + 0.55 * _samp(self.tA, (X + 1.30 * vx * tt) * sc * 2.3 + o[1] + 0.07 * wv, (Y * 1.25 - 1.6 * vy * tt) * sc * 2.3 + o[2] + 0.07 * wu)
            n = n + 0.12 * _samp(self.tC, (X + 1.15 * vx * tt) * sc * 5.0 + o[3] + 0.10 * wv, (Y * 1.25 - vy * tt) * sc * 5.0 + o[0] + 0.10 * wu)
            dens = 1.0 / (1.0 + np.exp(-(n - 0.30 + 1.3 * bank) * 3.0))
            alpha = (0.54 - 0.10 * d) * dens
            # light of the aperture after spreading for this distance
            sig = 0.10 + (0.22 + 1.00 * d) * choke
            ix = _box(dx, a, sig)
            iy = _box(dy, b, sig * 0.85)
            I = ix * iy * lum * (2.9 - 1.0 * d)
            far = 1 - np.exp(-q / (0.9 * choke + 0.2))
            col = _mix(0.6 * ap_colour(Y, sig) + 0.4 * body, shadow * 2.0, far * 0.9)
            L = col * I[..., None]
            # the shaft crosses this slab at one distance from the aperture
            sect = np.exp(-((q - d * R) / (0.30 * R)) ** 2) * fan * below * lum / (1.0 + 0.9 * q)
            L += shaft_col * (sect * wide * 1.9)[..., None]
            if top > 1e-3:
                L += blade_col * (sect * fine * top * (1 - 0.8 * tn) * 2.6)[..., None]
            # floor light and the room's own dim haze
            L += floor_col * (floor_y * fl_gain * (0.55 + 0.6 * d))[..., None]
            L += shadow[None, None, :] * (amb * room)[..., None]
            S = S * (1 - alpha[..., None]) + L * alpha[..., None]
            T = T * (1 - alpha)

        # ---- the far wall, at full size (crisp aperture)
        S, T = self._up(S), self._up(T)
        dxf = XF - cx
        dyf = YF - cy
        soft = 0.016 + 0.03 * flood
        ap = _box(dxf, a, soft) * _box(dyf, b, soft)
        core = _box(dxf, a, 0.6 * a + 0.1) * _box(dyf, b, 0.6 * b + 0.1)     # brighter toward the middle: a lit chamber, not a card
        seam = np.exp(-((dyf - ph * b) / (0.02 + 0.05 * b)) ** 2) * _box(dxf, 0.8 * a, 0.3 * a + 0.02)
        wall_col = ap_colour(YF, 0.0) * (0.55 + 0.75 * core)[..., None] + light[None, None, :] * ((0.35 * seam) * top + 0.5 * tn * core)[..., None]
        wall = ground[None, None, :] * 1.0 + wall_col * (ap * lum * (2.6 + 1.6 * tn))[..., None]
        # a little of the floor light and of the aperture's light falls on the wall itself
        wall += _mix(body, shadow, _ss((YF + 1.0) / (1.6 * fl_h))) * (np.exp(-((YF + 1.08) / fl_h) ** 2) * fl_gain * 0.10)[..., None]
        img = wall * T[..., None] + S

        # ---- smoke threads (the sauce), nearest the viewer
        if tex > 1e-3:
            img = self._smoke(img, t, tex, cx, cy, a, b, lum, choke, fl_gain, fl_h, pal)

        # ---- soft shoulder, then fine grain so the gradients do not band in 8 bits
        img = 1.0 - np.exp(-1.05 * img)
        g = self.rng.random((self.H, self.W, 1), dtype=np.float32) + self.rng.random((self.H, self.W, 1), dtype=np.float32) - 1.0
        img = img + g * (1.6 / 255.0)
        return np.clip(img, 0, 1).astype(np.float32)

    # ------------------------------------------------------------------ helpers
    def _up(self, arr):
        if (self.gw, self.gh) == (self.W, self.H):
            return arr
        arr = np.asarray(arr, np.float32)
        if arr.ndim == 2:
            return np.asarray(Image.fromarray(arr, 'F').resize((self.W, self.H), Image.BICUBIC))
        return np.stack([np.asarray(Image.fromarray(np.ascontiguousarray(arr[..., c]), 'F').resize((self.W, self.H), Image.BICUBIC)) for c in range(3)], -1)

    def _smoke(self, img, t, tex, cx, cy, a, b, lum, choke, fl_gain, fl_h, pal):
        """The sauce: a sheer veil (a scrim of thin cloth) drifting across in front of everything. Its folds
        are where the cloth bunches: brightness = 1 / |d(screen x) / d(cloth x)|, a few big folds only."""
        ground, shadow, body, accent, light = pal
        X, Y = self.XF, self.YF
        tt = np.float32(t)
        o = self.off[self.K]
        w1 = _samp(self.tB, X * 0.05 + o[0] + 0.009 * tt, Y * 0.035 + o[1] - 0.016 * tt)
        w2 = _samp(self.tB, X * 0.04 + o[2] - 0.007 * tt, Y * 0.050 + o[3] - 0.022 * tt)
        xs = X + 0.15 * w1 + Y * float(0.16 * np.sin(0.13 * t + 1.0))
        der = (1.0 + 0.80 * np.cos(2.3 * xs + 0.23 * t + 1.2 * w2 + TAU * o[0])
               + 0.60 * np.cos(5.3 * xs - 0.37 * t - 1.6 * w1 + TAU * o[1])
               + 0.28 * np.cos(9.0 * xs + 0.52 * t + 2.0 * w2 + TAU * o[2]))
        rho = (1.0 / 6.0) / np.sqrt(der * der + 0.028)           # about 0.07 (stretched flat) .. 1 (a crease)
        back = 1.0 / (1.0 + np.exp(der * 7.0))                   # where the cloth has folded back on itself
        hem = _ss((Y + 0.85 + 0.20 * w1 + 0.20 * np.sin(1.7 * xs + 0.21 * t)) / 0.6)      # the veil hangs from above; its hem floats
        dens = (0.10 + 0.62 * rho ** 0.8 + 0.22 * back) * hem * tex
        # lit by the (widely spread) aperture, the floor and a trace of room light
        sig = 0.10 + 0.85 * choke
        I = _box(X - cx, a, sig) * _box(Y - cy, b, sig) * lum * 1.6
        g = 0.5 + 0.5 * np.tanh((Y - cy) / (0.75 * b + sig))
        col = _mix(body, accent, g)
        col = col + (light - col) * 0.22
        L = col * I[..., None]
        L += _mix(body, shadow, _ss((Y + 1.0) / (1.6 * fl_h))) * (np.exp(-((Y + 1.08) / fl_h) ** 2) * fl_gain * 0.8)[..., None]
        L += (0.8 * shadow + 0.2 * light) * (0.15 + 0.70 * tex * tex)
        al = np.clip(dens, 0, 0.85)[..., None]
        return img * (1 - 0.6 * al) + L * al * 1.15
