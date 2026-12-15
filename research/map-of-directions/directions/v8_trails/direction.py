"""v8_trails: TIME AS MATERIAL. One video-feedback loop; the picture is made of its own past.

Four plain seeds are drawn every frame into a buffer:
    bar     a brush of coarse fibres            (low)
    veil    a long plain line                    (low)
    wand    a comb of hairlines                  (top)
    stylus  one point, so one clean bright line  (top)
Before each drawing the whole buffer is fed back on itself: zoomed and turned about a slowly wandering point,
sampled bilinearly, and multiplied by a gain under 1. So each seed drags a long curling ribbon of echoes,
and what you see is mostly echo. Each echo is a little softer than the last, like a dub delay losing its highs.

The buffer does not hold colour. It holds two numbers per pixel: E (how much light) and E*age (how old that
light is). Colour is read from age through the five palette roles:
    newborn = light  ->  accent  ->  body  ->  shadow  ->  sinks into ground.
That is the tint drift along the trail, and it means any five-role palette re-colours the whole picture at once.

What each arc curve does (all continuous, nothing switches):
  low      WEIGHT. The two heavy seeds (bar and veil) and, with tension, the loop gain (how long echoes live).
           When low drops in the breath the broad sheets go and only fine lines are left.
  top      FINE AND BRIGHT. The wand's hairlines, then the stylus's single line; both are born white.
  tex      A DIFFERENT MATERIAL: scan lines. One column of the picture (a slit) is recorded every frame and
           laid out sideways as a strip, x = time, newest at the right, crossing the frame in 6 s. The strip
           is drawn as about forty uneven horizontal threads, lifted into relief by the strip's brightness,
           the way a video scan processor draws a picture. Straight cool wires over the warm curls.
  tension  CLOSING IN. The loop's zoom goes from expanding (echoes bloom outward, off the frame) through
           still (rings) to contracting (echoes wind inward into the eye); it turns faster, the seeds move to
           the outside and grow, the tint drifts faster, the wandering stops. At the release (46-50 s) the
           zoom passes back through still to expanding and everything opens outward again.

State kept between frames: the loop buffer (a square 2.3 frame-heights wide, 576 px per frame-height,
2 floats a pixel; fixed size, so the picture is the same at any W, H) and 6 s of slit columns.
Run live it is two cheap passes on a graphics card: one texture fetch a pixel for the loop, then the seeds.
"""
import math
import numpy as np
from PIL import Image

HOME_PALETTE = [
    [0.014, 0.006, 0.022],   # ground: violet-black
    [0.230, 0.070, 0.760],   # shadow: electric indigo (the old end of every trail)
    [1.000, 0.070, 0.480],   # body:   hot magenta (the mass of a trail)
    [1.000, 0.580, 0.060],   # accent: amber (the young part, just behind the head)
    [0.880, 1.000, 0.920],   # light:  ice white (the head, the newborn light)
]

FPS = 24.0
IH = 576           # the loop always runs at this many pixels per frame-height, whatever size is asked for
OVER = 2.3         # the loop buffer is a square this many frame-heights wide: echoes that turn out of the frame can turn back in
PREROLL = 5.0      # seconds the loop runs before the first frame, so t=0 already has a past
SUB = 4            # seed sub-steps a frame, so thin trails are continuous and not a row of copies
STRIP_SECONDS = 6.0
YOUNG = 5.0        # how much more new light counts than old when their ages are averaged


def _smooth(a, b, x):
    u = min(max((x - a) / (b - a), 0.0), 1.0)
    return u * u * (3 - 2 * u)


def _grain(rng, n, peaks, sharp):
    """A fixed 1-D brightness pattern along a seed line: a few bright fibres with dark between. 0..1."""
    u = np.linspace(0, 1, n)
    g = np.zeros(n)
    pos = (np.arange(peaks) + rng.uniform(0.15, 0.85, peaks)) / peaks
    for p0, h in zip(pos, rng.uniform(0.45, 1.0, peaks)):
        g += h * np.exp(-0.5 * ((u - p0) * peaks * sharp) ** 2)
    return np.clip(g, 0, 1).astype(np.float32)


class Direction:
    def __init__(self, W, H, seed=1):
        self.W, self.H = W, H
        self.ih = IH
        self.iw = int(round(IH * W / H / 2)) * 2
        self.N = N = int(OVER * IH / 2) * 2
        iw, ih = self.iw, self.ih
        self.cy0 = (N - ih) // 2; self.cx0 = (N - iw) // 2   # where the visible frame sits in the buffer
        rng = np.random.RandomState(seed)
        self.ph = rng.uniform(0, 2 * math.pi, 40)          # fixed random phases for the slow wanderings
        pp = (np.arange(N, dtype=np.float32) + 0.5 - N / 2) / ih
        self.X = pp[None, :]                                 # normalised: the visible frame is y -0.5..0.5, x -W/2H..W/2H
        self.Y = pp[:, None]
        self.E = np.zeros((N, N), np.float32)                # light
        self.A = np.zeros((N, N), np.float32)                # light * age
        r = np.sqrt(self.X ** 2 + self.Y ** 2)
        m = np.clip((OVER / 2 - r) / 0.12, 0, 1)
        self.mask = (m * m * (3 - 2 * m)).astype(np.float32)  # soft round edge of the buffer, far outside the frame
        self.g_bar = _grain(rng, 512, 13, 6.0)
        self.g_wand = _grain(rng, 512, 13, 5.0)
        self.g_veil = _grain(rng, 512, 7, 2.0)
        # slit-scan history
        self.span = int(STRIP_SECONDS * FPS)
        self.nb = self.span + 4
        self.hist = np.zeros((self.nb, ih), np.float32)
        self.head = 0
        age = (iw - (np.arange(iw) + 0.5)) / iw * self.span  # frames ago shown at each strip column
        self.s_i0 = np.floor(age).astype(np.int64)
        self.s_f = (age - self.s_i0).astype(np.float32)[None, :]
        u = (np.arange(iw) + 0.5) / iw
        env = np.clip(u / 0.22, 0, 1) * np.clip((1 - u) / 0.05, 0, 1)
        self.s_env = (env * env * (3 - 2 * env)).astype(np.float32)[None, :]
        # the scan lines of the strip: an uneven set of thin horizontal threads (index = 8 * row, with a margin)
        n = int(1.5 * ih * 8)
        yv = (np.arange(n) / 8.0 - 0.25 * ih) / ih              # -0.25 .. 1.25 of the frame height
        th = np.zeros(n)
        cnt = 38
        for p0, h in zip((np.arange(-12, cnt + 12) + rng.uniform(0.2, 0.8, cnt + 24)) / cnt, rng.uniform(0.3, 1.0, cnt + 24)):
            th += h * np.exp(-0.5 * ((yv - p0) / 0.0030) ** 2)
        self.threads = np.clip(th, 0, 1).astype(np.float32)
        self.s_rows = np.arange(ih, dtype=np.float32)[:, None] + 0.5
        # give the loop a past before the first frame (the arc's opening state, held)
        s0 = {'low': 0.5, 'top': 0.0, 'tex': 0.0, 'tension': 0.3}
        for k in range(int(PREROLL * FPS), 0, -1):
            self._step(-k / FPS, s0)

    # ---------- feedback ----------
    def _warp(self, arr, co):
        im = Image.fromarray(arr, mode='F').transform((self.N, self.N), Image.AFFINE, co, resample=Image.BILINEAR)
        return np.array(im, dtype=np.float32)

    def _crop(self, arr):
        return np.ascontiguousarray(arr[self.cy0:self.cy0 + self.ih, self.cx0:self.cx0 + self.iw])

    def _out(self, arr):
        if (self.W, self.H) == (self.iw, self.ih):
            return arr
        return np.asarray(Image.fromarray(arr, mode='F').resize((self.W, self.H), Image.BILINEAR), dtype=np.float32)

    @staticmethod
    def _soften(a, w):
        """3-tap blur. Used only while the loop contracts, so lines that shrink do not get thinner than the grid."""
        b = a * (1 - 2 * w)
        b[:, 1:] += w * a[:, :-1]; b[:, :-1] += w * a[:, 1:]
        a = b
        b = a * (1 - 2 * w)
        b[1:, :] += w * a[:-1, :]; b[:-1, :] += w * a[1:, :]
        return b

    # ---------- seeds ----------
    def _window(self, x0, x1, y0, y1, pad):
        N, H = self.N, self.ih
        ix0 = max(0, int((x0 - pad) * H + N / 2)); ix1 = min(N, int((x1 + pad) * H + N / 2) + 2)
        iy0 = max(0, int((y0 - pad) * H + N / 2)); iy1 = min(N, int((y1 + pad) * H + N / 2) + 2)
        return ix0, ix1, iy0, iy1

    def _lay(self, iy0, iy1, ix0, ix1, v, age0):
        """Add new light v. In the age average the new light counts YOUNG times over, so a fresh stroke laid over
        old haze keeps its own young colour instead of being tinted old by what lies under it."""
        E = self.E[iy0:iy1, ix0:ix1]; A = self.A[iy0:iy1, ix0:ix1]
        bv = YOUNG * v
        age = (A + bv * age0) / (E + bv + 1e-6)
        E += v
        A[...] = age * E

    def _segment(self, ax, ay, bx, by, sigma, amp, age0, grain, gmix, gshift):
        """Soft line from a to b. Its brightness along the length follows a fixed fibre pattern, so the sheet it
        sweeps has grain running along the trail."""
        ix0, ix1, iy0, iy1 = self._window(min(ax, bx), max(ax, bx), min(ay, by), max(ay, by), 3.2 * sigma)
        if ix1 <= ix0 or iy1 <= iy0:
            return
        X = self.X[:, ix0:ix1]; Y = self.Y[iy0:iy1, :]
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy + 1e-9
        u = np.clip(((X - ax) * dx + (Y - ay) * dy) / L2, 0.0, 1.0)
        d2 = (X - ax - u * dx) ** 2 + (Y - ay - u * dy) ** 2
        prof = np.exp(d2 * (-0.5 / (sigma * sigma)))
        gi = ((u * 0.8 + 0.1 + gshift) * 511.0).astype(np.int32)
        along = np.maximum(np.sin(u * math.pi), 0.0) ** 0.5 * ((1 - gmix) + gmix * grain[gi])
        v = (amp * prof * along).astype(np.float32)
        self._lay(iy0, iy1, ix0, ix1, v, age0)

    def _dot(self, cx, cy, sigma, amp, age0):
        """A soft point."""
        ix0, ix1, iy0, iy1 = self._window(cx, cx, cy, cy, 3.2 * sigma)
        if ix1 <= ix0 or iy1 <= iy0:
            return
        X = self.X[:, ix0:ix1] - cx; Y = self.Y[iy0:iy1, :] - cy
        v = (amp * np.exp((X * X + Y * Y) * (-0.5 / (sigma * sigma)))).astype(np.float32)
        self._lay(iy0, iy1, ix0, ix1, v, age0)

    # ---------- one frame ----------
    def frame(self, t, s):
        self._step(t, s)
        return self._picture(s)

    def _step(self, t, s):
        """One pass of the loop: feed the buffer back on itself, then draw the seeds into it."""
        H = self.ih; N = self.N
        low, top, tex, ten = float(s['low']), float(s['top']), float(s['tex']), float(s['tension'])
        ph = self.ph

        # --- the loop transform, from the curves ---
        zz_ = min(max((0.66 - ten) / (0.30 if ten < 0.66 else 0.26), -1.0), 1.0)              # +1 blooming out ... 0 still ... -1 winding in
        lam = (0.0125 if zz_ > 0 else 0.0155) * zz_                 # log zoom a frame
        om = 0.006 + 0.016 * ten                                    # rotation a frame (radians)
        hold = 1.0 - (1.0 - 0.8 * low) * (1.0 - 0.90 * ten)         # weight OR tension lengthens the echo
        gain = 0.962 + 0.030 * hold                                 # loop gain: 0.962 .. 0.9905, always under 1
        dage = (1.0 / 280.0) * (1.0 + 1.0 * ten)                    # how fast the tint drifts along a trail
        wander = 1.0 - 0.6 * _smooth(0.5, 1.0, ten)
        cxn = wander * (0.11 * math.sin(0.113 * t + ph[0]) + 0.05 * math.sin(0.271 * t + ph[1]))
        cyn = wander * (0.07 * math.sin(0.157 * t + ph[2]) + 0.03 * math.sin(0.331 * t + ph[3]))
        cxp = cxn * H + N / 2; cyp = cyn * H + N / 2

        z = math.exp(lam)
        a = math.cos(om) / z; b = math.sin(om) / z
        co = (a, b, cxp - a * cxp - b * cyp, -b, a, cyp + b * cxp - a * cyp)
        E = self._warp(self.E, co); A = self._warp(self.A, co)
        if lam < -1e-4:
            w = 3.5 * -lam
            E = self._soften(E, w); A = self._soften(A, w)
        E *= gain; E *= self.mask; A *= gain; A *= self.mask; A += dage * E
        self.E, self.A = E, A

        # --- seeds (drawn in SUB slices of the frame, each slice carried through its share of the loop) ---
        q = 0.5 - 0.5 * zz_                                # 0 = seeds near the middle, 1 = seeds at the outside
        q = q * q * (3 - 2 * q)
        for j in range(SUB):
            fr = j / SUB
            tj = t - fr / FPS
            zz = math.exp(lam * fr); ca = math.cos(om * fr) * zz; sa = math.sin(om * fr) * zz
            gj = gain ** fr / SUB

            def carry(x, y):
                return cxn + ca * x - sa * y, cyn + sa * x + ca * y

            fat = 1.0 + 1.2 * q                               # seeds at the outside are drawn bigger: their echoes shrink

            def across(P, swing):
                """Angle that lays a brush ACROSS the way its echoes leave it, so every fibre draws its own line."""
                (x, y), (xp, yp) = P(tj), P(tj - 1.0 / FPS)
                ux = lam * x - om * y - (x - xp); uy = lam * y + om * x - (y - yp)
                return x, y, math.atan2(uy, ux) + 0.5 * math.pi + swing

            # bar (low): a wide brush of coarse fibres, slow. Turns against the loop so it never sits on its own echo.
            w_low = 1.25 * _smooth(0.10, 0.75, low)
            if w_low > 1e-4:
                def P(tt):
                    pr = 0.18 + 0.05 * math.sin(0.19 * tt + ph[4]); pa = -0.21 * tt + ph[5]
                    return (pr + 0.50 * q) * math.cos(pa) * 1.25, (pr + 0.30 * q) * math.sin(pa)
                bx, by, ba = across(P, 0.40 * math.sin(0.137 * tj + ph[6]) + 0.20 * math.sin(0.071 * tj + ph[7]))
                hl = (0.23 + 0.05 * math.sin(0.13 * tj + ph[8])) * (1 + 0.4 * q)
                x0, y0 = carry(bx - hl * math.cos(ba), by - hl * math.sin(ba))
                x1, y1 = carry(bx + hl * math.cos(ba), by + hl * math.sin(ba))
                self._segment(x0, y0, x1, y1, 0.0055 * fat, 0.42 * w_low * gj,
                              0.21 + 0.06 * math.sin(0.23 * tj + ph[9]), self.g_bar, 0.92,
                              0.08 * math.sin(0.05 * tj + ph[10]))

            # veil (low): a long plain line on the far side of the loop; across the flow it lays a smooth sheet,
            # along the flow a narrow bright ribbon, and it swings slowly between the two
            if w_low > 1e-4:
                def P(tt):
                    pr = 0.15 + 0.05 * math.sin(0.11 * tt + ph[23]); pa = -0.16 * tt + ph[24] + 2.6
                    return (pr + 0.44 * q) * math.cos(pa) * 1.3, (pr + 0.26 * q) * math.sin(pa)
                bx, by, ba = across(P, 1.15 * math.sin(0.093 * tj + ph[25]))
                hl = (0.27 + 0.06 * math.sin(0.09 * tj + ph[26])) * (1 + 0.4 * q)
                x0, y0 = carry(bx - hl * math.cos(ba), by - hl * math.sin(ba))
                x1, y1 = carry(bx + hl * math.cos(ba), by + hl * math.sin(ba))
                self._segment(x0, y0, x1, y1, 0.010 * fat, 0.17 * w_low * gj,
                              0.28 + 0.06 * math.sin(0.17 * tj + ph[27]), self.g_veil, 0.70,
                              0.08 * math.sin(0.037 * tj + ph[28]))

            # wand (top): a brush of hairlines, quicker, born white
            w_wand = _smooth(0.0, 0.30, top)
            if w_wand > 1e-4:
                def P(tt):
                    pr = 0.24 + 0.07 * math.sin(0.29 * tt + ph[11]); pa = -0.37 * tt + ph[12]
                    return (pr + 0.42 * q) * math.cos(pa) * 1.2, (pr + 0.30 * q) * math.sin(pa)
                bx, by, ba = across(P, 0.30 * math.sin(0.19 * tj + ph[13]))
                hl = (0.17 + 0.05 * math.sin(0.21 * tj + ph[14])) * (1 + 0.6 * q)
                x0, y0 = carry(bx - hl * math.cos(ba), by - hl * math.sin(ba))
                x1, y1 = carry(bx + hl * math.cos(ba), by + hl * math.sin(ba))
                self._segment(x0, y0, x1, y1, 0.006 * fat, 0.65 * (1 + 0.5 * q) * w_wand * gj,
                              0.0, self.g_wand, 0.96, 0.06 * math.sin(0.043 * tj + ph[16]))

            # stylus (top, arrives later): one point of light, so one clean bright line
            w_sty = _smooth(0.25, 0.70, top)
            if w_sty > 1e-4:
                pr = 0.33 + 0.08 * math.sin(0.17 * tj + ph[17])
                pa = -0.28 * tj + ph[18] + 2.4
                bx, by = carry((pr + 0.34 * q) * math.cos(pa) * 1.3, (pr + 0.24 * q) * math.sin(pa))
                self._dot(bx, by, 0.0050 * fat, 1.3 * w_sty * gj, 0.0)

        # --- tex: record the slit (one column of the visible frame) ---
        xs = (0.10 * math.sin(0.083 * t + ph[22]) + cxn) * H + N / 2 - 0.5
        i0 = int(xs); f = xs - i0
        r0, r1 = self.cy0, self.cy0 + H
        self.head = (self.head + 1) % self.nb
        col = (1 - f) * self.E[r0 - 6:r1 + 6, i0] + f * self.E[r0 - 6:r1 + 6, i0 + 1]
        c = np.cumsum(np.concatenate([[0.0], col]))
        col = (c[5:] - c[:-5]) / 5.0; c = np.cumsum(np.concatenate([[0.0], col]))
        col = (c[5:] - c[:-5]) / 5.0; c = np.cumsum(np.concatenate([[0.0], col]))
        self.hist[self.head] = (c[5:] - c[:-5]) / 5.0          # the slit column, softened along the slit

    def _picture(self, s):
        """Read the buffer out as colour."""
        tex = float(s['tex'])
        pal = np.asarray(s['palette'] if 'palette' in s else HOME_PALETTE, np.float32)
        ground, shadow, body, accent, light = pal
        E, A = self._crop(self.E), self._crop(self.A)

        # --- tex: build the time strip (at loop resolution) ---
        sb = None
        if tex > 1e-3:
            ia = (self.head - self.s_i0) % self.nb
            ib = (self.head - self.s_i0 - 1) % self.nb
            S = (self.hist[ia].T * (1 - self.s_f) + self.hist[ib].T * self.s_f)      # (ih, iw)
            sv = S / (S + 0.8)
            # scan lines pushed up by the strip's brightness, the way a scan processor draws video as relief
            yy = (self.s_rows - (0.10 * self.ih) * sv + 0.25 * self.ih) * 8.0
            thr = self.threads[np.clip(yy, 0, self.threads.shape[0] - 1).astype(np.int32)]
            lit = np.clip((sv - 0.07) / 0.35, 0.0, 1.0)                                  # no lines where the slit saw only haze
            sb = thr * (lit * lit * (3 - 2 * lit)) * (self.s_env * tex)
            sb = self._out(sb.astype(np.float32))

        # --- colour from age (at the size asked for) ---
        Eo = np.maximum(self._out(E), 0.0); Ao = self._out(A)
        age = np.clip(Ao / (Eo + 1e-5), 0.0, 1.0)
        stops = np.array([0.0, 0.10, 0.40, 0.78, 1.0], np.float32)
        cols = np.stack([light, accent, body, shadow, 0.5 * shadow + 0.5 * ground])
        g = np.linspace(0, 1, 512, dtype=np.float32)
        lut = np.stack([np.interp(g, stops, cols[:, c]) for c in range(3)], 1).astype(np.float32)
        col = lut[(age * 511.0 + 0.5).astype(np.int32)]
        bright3 = (Eo / (Eo + 0.26) * (1.0 - 0.45 * age * age))[:, :, None]   # old light also dims a little faster than it fades
        out = ground[None, None, :] * (1 - bright3) + col * bright3
        if sb is not None:
            tcol = shadow[None, None, :] + (light - shadow)[None, None, :] * (sb ** 1.4)[:, :, None]
            out = out + tcol * sb[:, :, None] * (1.0 - 0.45 * bright3)
        return np.clip(out, 0.0, 1.0).astype(np.float32)
