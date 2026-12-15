// Sand plate (protocol 0.3). A painter with no surfaces: the whole picture is separate grains of light on black.
// Every part owns its own population of grains and its own standing-wave figure; a grain has a fixed home and is
// pulled from there onto the nearest line of its figure, so when a figure changes the grains stream to the new one.
// Stateless: a grain's place is a closed function of the time asked for.
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var P = NODE ? require('../../src/protocol.js') : root.SW;   // the protocol: P.PART_NAMES, P.ease, P.glidesFromScore, P.SPEC

  // ---- tables shared by every painter instance -------------------------------------------------------------
  var PI = Math.PI, PI2 = PI * 2, TN = 8192, TM = TN - 1, TQ = TN >> 2, PS = TN / PI2;
  var SIN = new Float32Array(TN), SAW = new Float32Array(TN);
  (function () {
    for (var i = 0; i < TN; i++) {
      var p = i / TN * PI2; SIN[i] = Math.sin(p);
      // SAW: the phase a grain has to move to reach the nearest crest (phase 0), fading to nothing half way
      // between two crests, so that a grain handed from one line to the next crosses smoothly and never jumps
      var w = p <= PI ? p : p - PI2, u = Math.abs(w) / PI, u2 = u * u, u4 = u2 * u2; SAW[i] = -w * (1 - u4 * u4);
    }
  })();
  function rng(seed) { var s = seed % 2147483647; if (s <= 0) s += 2147483646; return function () { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function sm(x) { return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); }
  function mix3(a, b, e, o) { o[0] = a[0] + (b[0] - a[0]) * e; o[1] = a[1] + (b[1] - a[1]) * e; o[2] = a[2] + (b[2] - a[2]) * e; return o; }

  // pad voicings: two plate modes each (wave numbers along the plate's two axes, in quarter turns per unit),
  // and three pigments. A voicing is a figure and a palette.
  var VOI = [
    [2, 5, 5, 2], [3, 6, 6, 3], [4, 7, 7, 4], [3, 8, 6.5, 4.5], [2, 7, 6, 3]
  ];
  var PAL = [
    [[1.00, 0.92, 0.78], [0.20, 0.86, 0.68], [0.22, 0.36, 1.00]],   // 0 open fifths: bone, verdigris, ultramarine
    [[1.00, 0.64, 0.16], [1.00, 0.30, 0.46], [0.56, 0.36, 1.00]],   // 1 minor: saffron, rose madder, violet
    [[0.18, 0.84, 1.00], [1.00, 0.24, 0.74], [0.98, 0.94, 0.42]],   // 2 minor seventh: cyan, magenta, lemon
    [[0.78, 0.96, 0.18], [0.98, 0.18, 0.14], [0.46, 0.62, 0.90]],   // 3 flat-second cluster: sulphur, cinnabar, slate blue
    [[1.00, 0.48, 0.20], [0.14, 0.90, 0.84], [1.00, 0.74, 0.80]]    // 4 minor add nine: copper, turquoise, shell pink
  ];
  var BASSCOL = [[0.95, 0.30, 0.10], [0.78, 0.16, 0.58], [0.20, 0.32, 0.95], [0.95, 0.58, 0.10]];   // ember, plum, indigo, ochre
  var BASSMODE = [[1.0, 2.0, 2.0, 1.0], [1.5, 2.0, 2.5, 0.5], [0.5, 1.5, 1.5, 0.5], [2.0, 2.5, 1.0, 1.5]];
  // perc timbres: lobes of the crater, how deep the lobes, rings across it, size, pigment
  var PERC = [
    { L: 2, amp: 0.10, rings: 2.0, size: 1.25, col: [1.00, 0.42, 0.12] },
    { L: 3, amp: 0.08, rings: 2.6, size: 1.08, col: [1.00, 0.48, 0.42] },
    { L: 4, amp: 0.05, rings: 3.2, size: 0.90, col: [1.00, 0.95, 0.70] },
    { L: 7, amp: 0.05, rings: 4.0, size: 0.80, col: [0.40, 0.80, 1.00] },
    { L: 5, amp: 0.03, rings: 4.8, size: 0.62, col: [0.60, 1.00, 0.30] }
  ];
  var NSITE = 9;

  function Painter(W, H, data) {
    this.W = W; this.H = H; this.d = data; this.calm = false;   // calm: the viewer asked for reduced motion; move at about a third of the speed
    this.prep();
    this.build();
    if (!WARM) { WARM = true; this.warm(); }
  }
  // The first few frames of a long drawing function are slow while the engine compiles it. Paint a handful of frames
  // into a scratch buffer once, when the first painter is built, so that the first frame shown is already fast.
  var WARM = false;
  Painter.prototype.warm = function () {
    var out = new Uint8ClampedArray(this.W * this.H * 4), total = this.d.phrases * this.d.phraseSec, i;
    for (i = 0; i < 8; i++) this.draw(out, (i + 0.5) / 8 * total, 1);
  };

  // What the page hands the painter. Keep this function as it is.
  Painter.dataFrom = function (score, baked) {
    var c = score.clock, stepSec = 60 / c.bpm / c.stepsPerBeat, spp = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
    return { glides: P.glidesFromScore(score), phraseSec: stepSec * spp, phrases: c.phrases, fps: baked.fps, nm: baked.nm, scale: baked.scale, m: baked.meters };
  };

  // raw meter value of channel ch at meter frame f (30 frames a second)
  Painter.prototype.meter = function (ch, f) { var d = this.d, n = d.m.length / d.nm; if (f < 0) f = 0; if (f >= n) f = n - 1; return d.m[f * d.nm + ch] / 255 * d.scale[ch]; };

  Painter.prototype.prep = function () {
    var d = this.d, n = Math.floor(d.m.length / d.nm), self = this, f;
    // follow(ch): an envelope relative to its own four second average (hovers around 1), then smoothed again both
    // ways over about two seconds: the picture answers the swell of a voice, never a hit
    function follow(ch, up, down) {
      var out = new Float32Array(n), slow = new Float32Array(n), e = 0, s = 0, ku = 1 - Math.exp(-1 / (up * d.fps)), kd = 1 - Math.exp(-1 / (down * d.fps)), ks = 1 - Math.exp(-1 / (4 * d.fps));
      for (f = 0; f < n; f++) { var x = self.meter(ch, f); e += (x - e) * (x > e ? ku : kd); s += (e - s) * ks; out[f] = e; slow[f] = s; }
      for (f = 0; f < n; f++) { var rel = out[f] / (slow[f] + 1e-5); out[f] = rel > 2 ? 2 : rel; }
      var k2 = 1 - Math.exp(-1 / (1.6 * d.fps)), a = out[0];
      for (f = 0; f < n; f++) { a += (out[f] - a) * k2; out[f] = a; }
      for (f = n - 1; f >= 0; f--) { a += (out[f] - a) * k2; out[f] = a; }
      return out;
    }
    this.eBass = follow(1, 0.7, 1.4); this.eHat = follow(2, 0.6, 1.2); this.ePerc = follow(3, 0.6, 1.2);
    this.eLine = follow(4, 0.6, 1.2); this.eAll = follow(6, 1.0, 2.0); this.eTex = follow(8, 0.8, 1.6);
    // the pitch of the line in octaves, smoothed over three seconds both ways
    var pit = new Float32Array(n), k3 = 1 - Math.exp(-1 / (3 * d.fps)), b = 0;
    if (d.scale[5] > 1e-4) {
      b = this.meter(5, 0);
      for (f = 0; f < n; f++) { b += (this.meter(5, f) - b) * k3; pit[f] = b; }
      for (f = n - 1; f >= 0; f--) { b += (pit[f] - b) * k3; pit[f] = b; }
    }
    this.ePitch = pit;
    // distances travelled, integrated once every half second, so any second of the piece can be opened directly
    var total = d.phrases * d.phraseSec + 12, N = Math.ceil(total / 0.5) + 2;
    function integ(fn) { var a = new Float32Array(N), acc = 0, i; for (i = 0; i < N; i++) { a[i] = acc; acc += 0.5 * fn(i * 0.5); } return a; }
    this.tPad = integ(function (t) { return 0.45 + 0.4 * self.val(t, 'pad', 'motion'); });
    this.tKick = integ(function (t) { return 0.3 + 0.7 * self.val(t, 'kick', 'on'); });
    this.tBass = integ(function (t) { return 0.35 + 0.3 * self.val(t, 'bass', 'motion'); });
    this.tHat = integ(function (t) { return 0.5 + 0.2 * self.val(t, 'hats', 'density'); });
    this.tTex = integ(function (t) { return 0.25 + 0.5 * self.val(t, 'texture', 'motion'); });
    this.tLine = integ(function (t) { return 0.5 + 0.5 * self.val(t, 'line', 'on'); });
  };
  // read a smoothed envelope at time t (seconds)
  Painter.prototype.env = function (arr, t) { var x = t * this.d.fps, i = Math.floor(x), fr = x - i, n = arr.length; if (i < 0) return arr[0]; if (i >= n - 1) return arr[n - 1]; return arr[i] + (arr[i + 1] - arr[i]) * fr; };
  // read a travelled distance at time t
  Painter.prototype.dist = function (a, t) { var x = t / 0.5, i = Math.floor(x); if (i < 0) return 0; if (i >= a.length - 1) return a[a.length - 1]; return a[i] + (a[i + 1] - a[i]) * (x - i); };

  // The glide one part is in at time t: { from, to, e }.
  Painter.prototype.glide = function (t, part) {
    var d = this.d, ph = Math.floor(t / d.phraseSec), fr = t / d.phraseSec - ph;
    if (ph < 0) { ph = 0; fr = 0; } if (ph >= d.phrases) { ph = d.phrases - 1; fr = 1; }
    var g = d.glides[ph][part];
    return { from: g.from, to: g.to, e: g.g0 >= 1 ? 1 : P.ease(g.g0 + (g.g1 - g.g0) * fr) };
  };
  // one numeric setting, eased
  Painter.prototype.val = function (t, part, param) { var g = this.glide(t, part); return g.from[param] + (g.to[param] - g.from[param]) * g.e; };

  // ---- the grains ------------------------------------------------------------------------------------------
  // Units: the picture is 2 high (y from -1 at the top to 1 at the bottom) and 2 * W / H wide, centred.
  Painter.prototype.build = function () {
    var W = this.W, H = this.H, asp = W / H, share = W * H / (640 * 360), r = rng(90210), i;
    function fam(n, margin) {
      n = Math.max(64, Math.round(n * share));
      var g = { n: n, hx: new Float32Array(n), hy: new Float32Array(n), ut: new Float32Array(n), b: new Float32Array(n), s: new Uint8Array(n), p1: new Float32Array(n), p2: new Float32Array(n), w: new Float32Array(n) };
      for (var k = 0; k < n; k++) {
        g.hx[k] = (r() * 2 - 1) * asp * margin; g.hy[k] = (r() * 2 - 1) * margin;
        var u = r(); g.ut[k] = u * u * Math.sqrt(u);                 // how loosely this grain follows its line (most follow closely)
        u = r(); g.b[k] = 0.32 + 1.5 * u * u * u * u;                // a few bright grains among many dim ones
        g.p1[k] = r(); g.p2[k] = r(); g.w[k] = 0.3 + 0.8 * r();      // its own small tremble
      }
      return g;
    }
    var g;
    // pad: the plate figure. Three pigments, mixed grain by grain; the mixture changes across the plate.
    g = this.gPad = fam(44000, 1.1); g.ec = new Float32Array(g.n);
    for (i = 0; i < g.n; i++) {
      var x = g.hx[i], y = g.hy[i];
      var z1 = 0.5 + 0.5 * Math.sin(1.25 * x + 0.8 * y + 0.9) * Math.cos(0.9 * y - 0.5 * x + 0.3), z2 = 0.5 + 0.5 * Math.sin(0.7 * x - 1.3 * y + 2.2);
      z1 = sm(sm(z1)); z2 = sm(sm(z2)); var t1 = 0.06 + 0.86 * z1, t2 = t1 + (1 - t1) * (0.08 + 0.84 * z2), u = r();
      g.s[i] = u < t1 ? 0 : u < t2 ? 1 : 2;
      u = r(); g.ec[i] = u < 0.6 ? 0 : u < 0.73 ? 1 : u < 0.86 ? -1 : u < 0.93 ? 2 : -2;   // echo lines beside the main line
    }
    this.gBass = fam(11000, 1.12);
    this.gKick = fam(15000, 1.1);
    this.gHat = fam(17000, 1.06);
    // perc: nine craters; each grain belongs to one and has a place inside it (radius 0..1, angle)
    g = this.gPerc = fam(9900, 1); g.rr = new Float32Array(g.n); g.an = new Float32Array(g.n); g.ca = new Float32Array(g.n); g.sa = new Float32Array(g.n);
    for (i = 0; i < g.n; i++) { g.s[i] = i % NSITE; g.rr[i] = Math.sqrt(r()); g.an[i] = r(); g.ca[i] = Math.cos(g.an[i] * PI2); g.sa[i] = Math.sin(g.an[i] * PI2); }
    this.siteA = new Float32Array(NSITE); this.siteR = new Float32Array(NSITE);
    for (i = 0; i < NSITE; i++) { this.siteA[i] = (i * 0.61803 + 0.13) % 1; this.siteR[i] = 0.42 + 0.55 * ((i * 0.7548 + 0.31) % 1); }
    // line: grains on one closed track; some belong to its echoes
    g = this.gLine = fam(9500, 1); g.an = new Float32Array(g.n); g.rho = new Float32Array(g.n);
    for (i = 0; i < g.n; i++) { g.an[i] = r(); g.rho[i] = r() * 2 - 1; var u2 = r(); g.s[i] = u2 < 0.52 ? 0 : u2 < 0.74 ? 1 : u2 < 0.89 ? 2 : 3; }
    this.prof = new Float32Array(257); this.prof2 = new Float32Array(257);
    // texture: the finest dust; kind 1 gathers it into fixed small clumps
    g = this.gTex = fam(21000, 1.08); g.cx = new Float32Array(g.n); g.cy = new Float32Array(g.n); g.lit = new Float32Array(g.n);
    var cs = 0.2;
    for (i = 0; i < g.n; i++) {
      var ix = Math.floor(g.hx[i] / cs), iy = Math.floor(g.hy[i] / cs), h1 = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453, h2 = Math.sin(ix * 269.5 + iy * 183.3) * 43758.5453, h3 = Math.sin(ix * 419.2 + iy * 371.9) * 43758.5453;
      h1 -= Math.floor(h1); h2 -= Math.floor(h2); h3 -= Math.floor(h3);
      g.cx[i] = (ix + 0.2 + 0.6 * h1) * cs + (g.hx[i] - (ix + 0.5) * cs) * 0.16; g.cy[i] = (iy + 0.2 + 0.6 * h2) * cs + (g.hy[i] - (iy + 0.5) * cs) * 0.16; g.lit[i] = h3;
    }
    this.tx = new Float32Array(g.n); this.ty = new Float32Array(g.n); this.tb = new Float32Array(g.n);
    this.tx2 = new Float32Array(g.n); this.ty2 = new Float32Array(g.n); this.tb2 = new Float32Array(g.n);
    this.gAir = fam(12000, 1.1);
    // light is gathered here, then a soft quarter size copy (the dust hanging over the lines), then tone mapped
    this.acc = new Float32Array(W * H * 3);
    var bw = this.bw = Math.ceil(W / 4) + 1, bh = this.bh = Math.ceil(H / 4) + 1;
    this.b0 = new Float32Array(bw * bh * 3); this.b1 = new Float32Array(bw * bh * 3); this.b2 = new Float32Array(bw * bh * 3);
    this.bx = new Int32Array(W); this.bf = new Float32Array(W);
    for (i = 0; i < W; i++) { var q = (i + 0.5) / 4 - 0.5; if (q < 0) q = 0; var q0 = Math.floor(q); if (q0 > bw - 2) q0 = bw - 2; this.bx[i] = q0 * 3; this.bf[i] = q - q0; }
    this.lut = new Uint8Array(2048); this.curve = new Float32Array(2048);
    for (i = 0; i < 2048; i++) { var v = i / 256; this.curve[i] = 255 * Math.pow(1 - Math.exp(-1.15 * v), 0.88); }
    this.sh = new Float64Array(18); this.tA = new Float32Array(6); this.tB = new Float32Array(6); this.tPa = new Float32Array(6); this.tPb = new Float32Array(6); this.tW = new Float32Array(6);
  };

  // add one grain of light at pixel position (X, Y), shared between the four pixels around it
  function splat(acc, W, H, X, Y, r, g, b) {
    if (!(X >= 0 && Y >= 0)) return;
    var x0 = X | 0, y0 = Y | 0; if (x0 >= W - 1 || y0 >= H - 1) return;
    var fx = X - x0, fy = Y - y0, i = (y0 * W + x0) * 3, w = (1 - fx) * (1 - fy);
    acc[i] += r * w; acc[i + 1] += g * w; acc[i + 2] += b * w;
    w = fx * (1 - fy); acc[i + 3] += r * w; acc[i + 4] += g * w; acc[i + 5] += b * w;
    i += W * 3; w = (1 - fx) * fy; acc[i] += r * w; acc[i + 1] += g * w; acc[i + 2] += b * w;
    w = fx * fy; acc[i + 3] += r * w; acc[i + 4] += g * w; acc[i + 5] += b * w;
  }
  // a coarse grain: three pixels across
  function splat3(acc, W, H, X, Y, r, g, b) {
    if (!(X >= 1 && Y >= 1)) return;
    var x0 = (X + 0.5) | 0, y0 = (Y + 0.5) | 0; if (x0 >= W - 1 || y0 >= H - 1) return;
    var fx = X - x0, fy = Y - y0, wx0 = 0.34 - 0.5 * fx, wx1 = 0.32, wx2 = 0.34 + 0.5 * fx, wy, i, a, j;
    for (j = -1; j <= 1; j++) {
      wy = j < 0 ? 0.34 - 0.5 * fy : j > 0 ? 0.34 + 0.5 * fy : 0.32; i = ((y0 + j) * W + x0 - 1) * 3;
      a = wy * wx0; acc[i] += r * a; acc[i + 1] += g * a; acc[i + 2] += b * a;
      a = wy * wx1; acc[i + 3] += r * a; acc[i + 4] += g * a; acc[i + 5] += b * a;
      a = wy * wx2; acc[i + 6] += r * a; acc[i + 7] += g * a; acc[i + 8] += b * a;
    }
  }

  // the radius profile of the line's track for one state of the line: one bump per sounding step, higher for higher notes
  function profile(st, out, w) {
    var L = P.LINE_LENGTHS[Math.round(st.length)] || 16, steps = st.steps || [], j, k;
    for (j = 0; j < L; j++) {
      var deg = steps[j]; if (deg == null || deg < 0) continue;
      var amp = (0.035 + 0.018 * deg) * w, c = j / L * 256, hw = 256 / L * 0.85, a = Math.ceil(c - hw), b = Math.floor(c + hw);
      for (k = a; k <= b; k++) { var u = (k - c) / hw; out[((k % 256) + 256) % 256] += amp * (0.5 + 0.5 * Math.cos(PI * u)); }
    }
  }

  // texture: where each grain of the fine dust sits for one kind, and how bright
  Painter.prototype.texKind = function (kind, T, ox, oy, ob) {
    var g = this.gTex, n = g.n, hx = g.hx, hy = g.hy, ut = g.ut, i, x, y, k, d, idx;
    if (kind === 1) {              // dust: sparse small clumps that glow and fade in turn
      var cx = g.cx, cy = g.cy, lit = g.lit;
      for (i = 0; i < n; i++) { d = lit[i]; ox[i] = cx[i]; oy[i] = cy[i]; ob[i] = d > 0.5 ? 2.2 * (d - 0.5) * (1.2 + SIN[((d * 37 + T * (0.03 + 0.05 * d)) * TN) & TM]) * 1.6 : 0; }
    } else if (kind === 2) {       // metal: two combs of straight lines at slightly different angles, beating against each other
      var c1 = Math.cos(0.42), s1 = Math.sin(0.42), c2 = Math.cos(0.54), s2 = Math.sin(0.54), q = PI2 / 0.105;
      for (i = 0; i < n; i++) {
        x = hx[i]; y = hy[i];
        if (i & 1) { d = x * c1 + y * s1; idx = ((q * d - 0.5 * T) * PS) & TM; k = (1 - 0.5 * ut[i]) * SAW[idx] / q; ox[i] = x + c1 * k; oy[i] = y + s1 * k; }
        else { d = x * c2 + y * s2; idx = ((q * d + 0.4 * T) * PS) & TM; k = (1 - 0.5 * ut[i]) * SAW[idx] / q; ox[i] = x + c2 * k; oy[i] = y + s2 * k; }
        ob[i] = 0.8;
      }
    } else if (kind === 3) {       // tide: one wide belt of dust that climbs and falls
      var yc = 0.6 * Math.sin(T * 0.11);
      for (i = 0; i < n; i++) { x = hx[i]; y = hy[i]; ox[i] = x; oy[i] = yc + y * (0.1 + 0.3 * ut[i]) + 0.1 * SIN[((1.5 * x + 0.25 * T) * PS) & TM]; ob[i] = 0.9; }
    } else if (kind === 4) {       // choir: soft ovals around the middle, slowly breathing
      var qq = PI2 / 0.21, br = 1.2 * Math.sin(T * 0.13);
      for (i = 0; i < n; i++) {
        x = hx[i] * 0.62; y = hy[i]; d = Math.sqrt(x * x + y * y) + 1e-4; idx = ((qq * d - br) * PS) & TM; k = 1 + (1 - 0.75 * ut[i]) * SAW[idx] / (qq * d);
        ox[i] = hx[i] * k; oy[i] = y * k; ob[i] = 0.85;
      }
    } else if (kind === 5) {       // swell: slanted fronts of dust that pile up and travel across
      for (i = 0; i < n; i++) { x = hx[i]; y = hy[i]; ox[i] = x + (0.36 - 0.2 * ut[i]) * SIN[((2.3 * x + 0.7 * y - 0.32 * T) * PS) & TM]; oy[i] = y; ob[i] = 0.9; }
    } else {                       // air: dust lying where it fell, lit in slow wide breaths
      for (i = 0; i < n; i++) { x = hx[i]; y = hy[i]; d = 0.5 + 0.5 * SIN[((0.9 * x + 0.6 * y + 0.17 * T) * PS) & TM] * SIN[((0.8 * y - 0.5 * x - 0.11 * T + 1) * PS) & TM]; ox[i] = x; oy[i] = y; ob[i] = 0.35 + 1.1 * d * d; }
    }
  };

  // Draw the frame for time t (seconds from the start of the track) into out, an RGBA byte array of W * H * 4.
  Painter.prototype.draw = function (out, t, fade) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, asp = W / H;
    var speed = this.calm ? 0.33 : 1, ts = t * speed, i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a;
    var tmp = [0, 0, 0], tmp2 = [0, 0, 0];
    acc.fill(0);
    if (fade == null) fade = 1;

    // ---- the room everything passes through
    var rev = this.val(t, 'space', 'reverb'), sdel = this.val(t, 'space', 'delay'), filt = this.val(t, 'space', 'filter'), duck = this.val(t, 'space', 'duck'), noise = this.val(t, 'space', 'noise');
    var veil = clamp01((3 - filt) / 3), thin = clamp01((filt - 3) / 3);      // a closing low-pass darkens and warms; a rising high-pass thins and bleaches
    var fine = 1 - 0.75 * veil, heavy = 1 - 0.7 * thin;                       // what the veil takes from the fine grains, what the bleach takes from the heavy ones
    var kOn = this.val(t, 'kick', 'on'), kLev = this.val(t, 'kick', 'level'), kWei = this.val(t, 'kick', 'weight'), kTone = this.val(t, 'kick', 'tone'), kDrv = this.val(t, 'kick', 'drive');
    // the kick is what shakes the plate: without it the sand lies loose, with it every figure draws tight.
    // duck: a slow breath, once every four bars, in which all figures loosen a little and gather again
    var shake = kOn * (0.62 + 0.06 * kLev + 0.035 * kDrv), breath = 0.035 * duck * kOn * (0.5 + 0.5 * Math.sin(ts * PI2 / (this.d.phraseSec / 2) - 1));
    var GA = 0.9;   // light of one grain
    var ja = 0.0045, jx, jy;
    // the shared numbers of this frame, handed to the part painters below
    var sh = this.sh;
    sh[0] = ts; sh[1] = speed; sh[2] = rev; sh[3] = sdel; sh[4] = noise; sh[5] = veil; sh[6] = thin; sh[7] = fine; sh[8] = heavy; sh[9] = kOn; sh[10] = kLev; sh[11] = kWei; sh[12] = kTone; sh[13] = kDrv; sh[14] = shake; sh[15] = breath; sh[16] = GA; sh[17] = ja;
    this.dPad(t); this.dBass(t); this.dKick(t); this.dHats(t); this.dPerc(t); this.dLine(t); this.dTex(t); this.dAir(t); this.finish(out, t, fade);
  };

  // Each part paints its own grains in its own function: the engine then compiles each loop separately, and a late
  // surprise in one of them (a branch taken for the first time in the middle of a track) cannot slow the others.
  Painter.prototype.dPad = function (t) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- pad: the plate figure
    var pg = this.glide(t, 'pad'), pOn = pg.from.on + (pg.to.on - pg.from.on) * pg.e, pLev = pg.from.level + (pg.to.level - pg.from.level) * pg.e, pBri = pg.from.bright + (pg.to.bright - pg.from.bright) * pg.e, pMot = pg.from.motion + (pg.to.motion - pg.from.motion) * pg.e;
    if (pOn > 0.003) {
      g = this.gPad; n = g.n;
      var hx = g.hx, hy = g.hy, ut = g.ut, gb = g.b, gs = g.s, p1 = g.p1, p2 = g.p2, gw = g.w, ec = g.ec;
      var tA = this.tA, tB = this.tB, tPa = this.tPa, tPb = this.tPb, tW = this.tW, nT = 0, Tp = this.dist(this.tPad, t) * speed, KQ = PI / 2 * 0.74;
      var th = 0.6 + 0.115 * Tp, vf = VOI[pg.from.voicing] || VOI[0], vt = VOI[pg.to.voicing] || VOI[0], e = pg.from.voicing === pg.to.voicing ? 0 : pg.e;
      var cth = Math.cos(th), sth = Math.sin(th), ph1 = 0.031 * Tp, ph2 = 0.023 * Tp + 1.3;
      if (e < 1) { tA[nT] = vf[0] * KQ; tB[nT] = vf[1] * KQ; tPa[nT] = ph1; tPb[nT] = 0.4; tW[nT] = cth * (1 - e); nT++; tA[nT] = vf[2] * KQ; tB[nT] = vf[3] * KQ; tPa[nT] = 0.7; tPb[nT] = ph2; tW[nT] = sth * (1 - e); nT++; }
      if (e > 0) { tA[nT] = vt[0] * KQ; tB[nT] = vt[1] * KQ; tPa[nT] = ph1; tPb[nT] = 0.4; tW[nT] = cth * e; nT++; tA[nT] = vt[2] * KQ; tB[nT] = vt[3] * KQ; tPa[nT] = 0.7; tPb[nT] = ph2; tW[nT] = sth * e; nT++; }
      tA[nT] = 1.3 * KQ; tB[nT] = 0.8 * KQ; tPa[nT] = 0.11 * Tp; tPb[nT] = 0.074 * Tp + 1; tW[nT] = 0.3; nT++;   // a slow bend that keeps the figure from ever being symmetric
      var G0 = 0; for (j = 0; j < nT; j++) G0 += tW[j] * tW[j] * (tA[j] * tA[j] + tB[j] * tB[j]);
      var eps1 = 0.11 * G0, eps2 = 0.03 * G0, cap = 0.34, cap2 = cap * cap;
      var rho = 0.2 + 0.13 * Math.sin(0.021 * Tp), cr = Math.cos(rho), sr = Math.sin(rho), pcx = -0.3 + 0.25 * Math.sin(0.027 * Tp + 1), pcy = 0.12 + 0.16 * Math.sin(0.019 * Tp);
      var loose = clamp01(0.92 - 0.72 * shake + breath + 0.45 * (1 - pOn)), echo = 0.2 * sdel / 4;
      var pa = GA * pOn * (0.4 + 0.15 * pLev) * (0.72 + 0.13 * pBri) * (1 - 0.35 * veil), wh = 0.07 * pBri + 0.25 * thin;
      var pf = PAL[pg.from.voicing] || PAL[0], pt = PAL[pg.to.voicing] || PAL[0], cR = [0, 0, 0], cG = [0, 0, 0], cB = [0, 0, 0], fR = [0, 0, 0], fG = [0, 0, 0], fB = [0, 0, 0], wc = 0.12 + wh, fa = pa * 0.78, m;
      for (j = 0; j < 3; j++) {
        mix3(pf[j], pt[j], e, tmp);
        cR[j] = (tmp[0] + (1 - tmp[0]) * wc) * pa; cG[j] = (tmp[1] + (1 - tmp[1]) * wc) * pa; cB[j] = (tmp[2] + (1 - tmp[2]) * wc) * pa;       // the crest: pale
        fR[j] = (tmp[0] * tmp[0] + (1 - tmp[0]) * wh * 0.4) * fa - cR[j]; fG[j] = (tmp[1] * tmp[1] + (1 - tmp[1]) * wh * 0.4) * fa - cG[j]; fB[j] = (tmp[2] * tmp[2] + (1 - tmp[2]) * wh * 0.4) * fa - cB[j];   // the fan: deep pigment (as a difference from the crest)
      }
      var fanL = clamp01(0.72 + 0.03 * pLev + 0.25 * (1 - pOn) + breath);
      var pja = ja * (0.7 + 0.3 * pMot), F, GX, GY, dX, dY, X1, Y1, ia, ib, sa, ca, sb, cb, w, c, d2, eb = 0.45 + 0.2 * sdel / 4;
      for (i = 0; i < n; i++) {
        x = hx[i] - pcx; y = hy[i] - pcy; X = x * cr + y * sr; Y = y * cr - x * sr;
        c = ec[i] * echo; F = -c; GX = 0; GY = 0;
        for (j = 0; j < nT; j++) {
          ia = ((tA[j] * X + tPa[j]) * PS) & TM; ib = ((tB[j] * Y + tPb[j]) * PS) & TM; w = tW[j];
          sa = SIN[ia]; ca = SIN[(ia + TQ) & TM]; sb = SIN[ib]; cb = SIN[(ib + TQ) & TM];
          F += w * ca * cb; GX -= w * tA[j] * sa * cb; GY -= w * tB[j] * ca * sb;
        }
        m = 0.5 - F * 4; m = m < 0 ? 0 : m > 1 ? 1 : m;     // which side of the line the grain's home is on: 0 the bare side, 1 the fan side
        s = F / (GX * GX + GY * GY + eps1); dX = -s * GX; dY = -s * GY; d2 = dX * dX + dY * dY;
        if (d2 > cap2) { s = cap / Math.sqrt(d2); dX *= s; dY *= s; }
        X1 = X + dX; Y1 = Y + dY; F = -c; GX = 0; GY = 0;
        for (j = 0; j < nT; j++) {
          ia = ((tA[j] * X1 + tPa[j]) * PS) & TM; ib = ((tB[j] * Y1 + tPb[j]) * PS) & TM; w = tW[j];
          sa = SIN[ia]; ca = SIN[(ia + TQ) & TM]; sb = SIN[ib]; cb = SIN[(ib + TQ) & TM];
          F += w * ca * cb; GX -= w * tA[j] * sa * cb; GY -= w * tB[j] * ca * sb;
        }
        s = F / (GX * GX + GY * GY + eps2); d = -s * GX; a = -s * GY; d2 = d * d + a * a;
        if (d2 > cap2 * 0.25) { s = cap * 0.5 / Math.sqrt(d2); d *= s; a *= s; }
        k = 1 - loose * ut[i]; k += (1 - fanL * p2[i] - k) * m; X1 = X + k * (dX + d); Y1 = Y + k * (dY + a);
        x = pcx + X1 * cr - Y1 * sr; y = pcy + X1 * sr + Y1 * cr;
        idx = ((p1[i] + ts * gw[i]) * TN) & TM; x += pja * SIN[idx]; idx = ((p2[i] + ts * gw[i] * 1.37) * TN) & TM; y += pja * SIN[idx];
        bri = gb[i]; if (ec[i] !== 0) bri *= eb; j = gs[i];
        splat(acc, W, H, cxp + x * U, cyp + y * U, (cR[j] + fR[j] * m) * bri, (cG[j] + fG[j] * m) * bri, (cB[j] + fB[j] * m) * bri);
      }
    }
  };

  Painter.prototype.dBass = function (t) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- bass: heavy coarse sand in broad banks, a slow low figure under everything
    var bg = this.glide(t, 'bass'), bOn = bg.from.on + (bg.to.on - bg.from.on) * bg.e;
    if (bOn > 0.003) {
      g = this.gBass; n = g.n; hx = g.hx; hy = g.hy; ut = g.ut; gb = g.b; p1 = g.p1; p2 = g.p2; gw = g.w;
      var bLev = this.val(t, 'bass', 'level'), bDep = this.val(t, 'bass', 'depth'), bDri = this.val(t, 'bass', 'drift'), bGri = this.val(t, 'bass', 'grit'), bTail = this.val(t, 'bass', 'tail');
      var Tb = this.dist(this.tBass, t) * speed, be = bg.from.note === bg.to.note ? 0 : bg.e, mf = BASSMODE[bg.from.note] || BASSMODE[0], mt = BASSMODE[bg.to.note] || BASSMODE[0];
      var thb = 0.9 + 0.085 * Tb, cb1 = Math.cos(thb), sb1 = Math.sin(thb), KB = PI / 2;
      var a1 = (mf[0] + (mt[0] - mf[0]) * be) * KB, b1 = (mf[1] + (mt[1] - mf[1]) * be) * KB, a2 = (mf[2] + (mt[2] - mf[2]) * be) * KB, b2 = (mf[3] + (mt[3] - mf[3]) * be) * KB;
      var q1 = 0.05 * Tb, q2 = 0.037 * Tb + 2, Gb = cb1 * cb1 * (a1 * a1 + b1 * b1) + sb1 * sb1 * (a2 * a2 + b2 * b2), epsb = (0.3 - 0.045 * bDep) * Gb;
      var looseB = clamp01(0.75 - 0.1 * bDep + 0.06 * bTail - 0.25 * shake + breath + 0.3 * (1 - bOn)), wob = 0.05 * bDri, bja = ja * (0.8 + 0.9 * bGri);
      mix3(BASSCOL[bg.from.note] || BASSCOL[0], BASSCOL[bg.to.note] || BASSCOL[0], be, tmp);
      var ba = GA * 1.7 * bOn * (0.35 + 0.16 * bLev) * heavy * (0.8 + 0.3 * (this.env(this.eBass, t) - 1 > 0.6 ? 0.6 : this.env(this.eBass, t) - 1)), bR = tmp[0] * ba, bG = tmp[1] * ba, bB = tmp[2] * ba;
      for (i = 0; i < n; i++) {
        x = hx[i]; y = hy[i];
        X = x + wob * SIN[((1.9 * y + 0.21 * Tb) * PS) & TM]; Y = y + wob * SIN[((1.4 * x - 0.17 * Tb + 1) * PS) & TM];
        ia = ((a1 * X + q1) * PS) & TM; ib = ((b1 * Y + 0.5) * PS) & TM; sa = SIN[ia]; ca = SIN[(ia + TQ) & TM]; sb = SIN[ib]; cb = SIN[(ib + TQ) & TM];
        F = cb1 * ca * cb; GX = -cb1 * a1 * sa * cb; GY = -cb1 * b1 * ca * sb;
        ia = ((a2 * X + 1.1) * PS) & TM; ib = ((b2 * Y + q2) * PS) & TM; sa = SIN[ia]; ca = SIN[(ia + TQ) & TM]; sb = SIN[ib]; cb = SIN[(ib + TQ) & TM];
        F += sb1 * ca * cb; GX -= sb1 * a2 * sa * cb; GY -= sb1 * b2 * ca * sb;
        s = F / (GX * GX + GY * GY + epsb) * (1 - looseB * ut[i]); dX = -s * GX; dY = -s * GY; d2 = dX * dX + dY * dY;
        if (d2 > 0.25) { s = 0.5 / Math.sqrt(d2); dX *= s; dY *= s; }
        x += dX; y += dY;
        idx = ((p1[i] + ts * gw[i] * 0.6) * TN) & TM; x += bja * SIN[idx]; idx = ((p2[i] + ts * gw[i] * 0.8) * TN) & TM; y += bja * SIN[idx];
        bri = gb[i]; splat3(acc, W, H, cxp + x * U, cyp + y * U, bR * bri, bG * bri, bB * bri);
      }
    }
  };

  Painter.prototype.dKick = function (t) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- kick: wide arcs of pale sand rising from a point under the picture, like rings on a drum skin
    if (kOn > 0.003) {
      g = this.gKick; n = g.n; hx = g.hx; hy = g.hy; ut = g.ut; gb = g.b; p1 = g.p1; p2 = g.p2; gw = g.w;
      var spacing = 0.36 + 0.085 * kWei, kq = PI2 / spacing, kph = kq * 0.14 * this.dist(this.tKick, t) * speed, kcx = 0.22, kcy = 2.3 - 0.24 * kTone;
      var looseK = clamp01(0.34 + 0.07 * kWei - 0.07 * kDrv + breath + 0.4 * (1 - kOn)), tailK = clamp01(0.5 + 0.09 * kWei + 0.3 * (1 - kOn)), far = kcy + 1.15, r0 = far * (0.42 + 0.06 * kWei), ir = 1 / (far - r0);
      var ka = GA * 1.2 * kOn * (0.3 + 0.13 * kLev + 0.05 * kDrv) * heavy, kR = (0.80 + 0.05 * kDrv) * ka, kG = (0.84 - 0.01 * kDrv) * ka, kB = (0.92 - 0.07 * kDrv) * ka;
      for (i = 0; i < n; i++) {
        x = hx[i] - kcx; y = hy[i] - kcy; d = Math.sqrt(x * x + y * y);
        a = 1 - (d - r0) * ir; if (a <= 0) continue; if (a > 1) a = 1;
        idx = ((kq * d - kph) * PS) & TM; k = SAW[idx]; s = 1 + (k < 0 ? 1 - looseK * ut[i] : 1 - tailK * p2[i]) * k / (kq * d);
        x = kcx + x * s; y = kcy + y * s;
        idx = ((p1[i] + ts * gw[i]) * TN) & TM; x += ja * SIN[idx]; idx = ((p2[i] + ts * gw[i] * 1.37) * TN) & TM; y += ja * SIN[idx];
        bri = gb[i] * a * (2 - a);
        splat(acc, W, H, cxp + x * U, cyp + y * U, kR * bri, kG * bri, kB * bri);
      }
    }
  };

  Painter.prototype.dHats = function (t) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- hats: the finest sand, combed into close ripples that show in drifting patches
    var hOn = this.val(t, 'hats', 'on');
    if (hOn > 0.003) {
      g = this.gHat; n = g.n; hx = g.hx; hy = g.hy; ut = g.ut; gb = g.b; p1 = g.p1; p2 = g.p2; gw = g.w;
      var hLev = this.val(t, 'hats', 'level'), hDen = this.val(t, 'hats', 'density'), hOpen = this.val(t, 'hats', 'open'), hTone = this.val(t, 'hats', 'tone'), hShu = this.val(t, 'hats', 'shuffle');
      var Th = this.dist(this.tHat, t) * speed, hq = PI2 / (0.118 - 0.014 * hDen), cu = Math.cos(-0.62), su = Math.sin(-0.62), hph = 0.9 * Th, wav = 7 + 3 * hShu;
      var thr = 0.42 - 0.36 * hOpen, gain = 2.6, m1 = 0.06 * Th, m2 = 0.045 * Th + 2, m3 = 0.052 * Th + 4;
      var ha = GA * 0.85 * hOn * (0.3 + 0.16 * hLev) * fine * (0.75 + 0.25 * this.env(this.eHat, t)), tn = hTone / 4;
      var hR = (0.86 - 0.12 * tn) * ha, hG = (0.74 + 0.18 * tn) * ha, hB = (0.60 + 0.40 * tn) * ha, looseH = clamp01(0.42 + breath + 0.4 * (1 - hOn)), hja = ja * 0.8;
      for (i = 0; i < n; i++) {
        x = hx[i]; y = hy[i];
        a = SIN[((1.3 * x + m1) * PS) & TM] * SIN[((1.7 * y + m2) * PS) & TM] + 0.55 * SIN[((0.9 * x - 1.2 * y + m3) * PS) & TM];
        a = (a - thr) * gain; if (a <= 0) continue; if (a > 1) a = 1;
        d = x * cu + y * su; s = y * cu - x * su;
        idx = ((hq * d + wav * (SIN[((3.4 * s + 0.2 * Th) * PS) & TM] + 0.45 * SIN[((1.9 * d - 4.3 * s + 0.13 * Th) * PS) & TM]) - hph) * PS) & TM; k = (1 - looseH * ut[i]) * SAW[idx] / hq;
        x += cu * k; y += su * k;
        idx = ((p1[i] + ts * gw[i] * 1.2) * TN) & TM; x += hja * SIN[idx]; idx = ((p2[i] + ts * gw[i] * 1.5) * TN) & TM; y += hja * SIN[idx];
        bri = gb[i] * a;
        splat(acc, W, H, cxp + x * U, cyp + y * U, hR * bri, hG * bri, hB * bri);
      }
    }
  };

  Painter.prototype.dPerc = function (t) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- perc: small craters, each sending a few rings outward; one crater per hit
    var qg = this.glide(t, 'perc'), qOn = qg.from.on + (qg.to.on - qg.from.on) * qg.e;
    if (qOn > 0.003) {
      g = this.gPerc; n = g.n; ut = g.ut; gb = g.b; gs = g.s; p1 = g.p1; p2 = g.p2; gw = g.w;
      var rr = g.rr, an = g.an, gca = g.ca, gsa = g.sa, qe = qg.e, qLev = this.val(t, 'perc', 'level'), qHits = this.val(t, 'perc', 'hits'), qLen = this.val(t, 'perc', 'length'), qDec = this.val(t, 'perc', 'decay');
      var rd = qg.to.rotate - qg.from.rotate; if (rd > 8) rd -= 16; if (rd < -8) rd += 16; var rot = qg.from.rotate + rd * qe;
      var Pf = PERC[qg.from.timbre] || PERC[2], Pt = PERC[qg.to.timbre] || PERC[2], te = qg.from.timbre === qg.to.timbre ? 0 : qe;
      var rings = Pf.rings + (Pt.rings - Pf.rings) * te, size = (Pf.size + (Pt.size - Pf.size) * te) * (0.4 - 0.05 * qLen), ampF = Pf.amp * (1 - te), ampT = Pt.amp * te, LF = Pf.L, LT = Pt.L;
      mix3(Pf.col, Pt.col, te, tmp);
      var qa = GA * 1.0 * qOn * (0.3 + 0.15 * qLev) * (1 - 0.3 * veil) * (0.75 + 0.25 * this.env(this.ePerc, t)), qR = tmp[0] * qa, qG = tmp[1] * qa, qB = tmp[2] * qa;
      var qq = PI2 * rings, qph = 0.75 * ts, spin = 0.011 * ts, looseQ = clamp01(0.22 + 0.2 * qDec + breath + 0.4 * (1 - qOn));
      var sx = new Float32Array(NSITE), sy = new Float32Array(NSITE), sw = new Float32Array(NSITE);
      for (j = 0; j < NSITE; j++) { a = (this.siteA[j] + rot / 16 + 0.0035 * ts) * PI2; sx[j] = 1.38 * this.siteR[j] * Math.cos(a); sy[j] = 0.8 * this.siteR[j] * Math.sin(a); sw[j] = clamp01(qHits - j); }
      for (i = 0; i < n; i++) {
        j = gs[i]; if (sw[j] <= 0) continue;
        d = rr[i]; idx = ((qq * d - qph) * PS) & TM; d += (1 - looseQ * ut[i]) * SAW[idx] / qq; if (d < 0) d = 0;
        k = 1 + ampF * SIN[((LF * an[i] + spin) * TN) & TM] + ampT * SIN[((LT * an[i] + spin) * TN) & TM];
        d *= size * k; x = sx[j] + d * gca[i]; y = sy[j] + d * gsa[i];
        idx = ((p1[i] + ts * gw[i]) * TN) & TM; x += ja * SIN[idx]; idx = ((p2[i] + ts * gw[i] * 1.37) * TN) & TM; y += ja * SIN[idx];
        a = 1 - rr[i]; bri = gb[i] * sw[j] * a * (2 - a);
        splat(acc, W, H, cxp + x * U, cyp + y * U, qR * bri, qG * bri, qB * bri);
      }
    }
  };

  Painter.prototype.dLine = function (t) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- line: one bright stream of sand running round a closed track; the sequence is the shape of the track
    var lg = this.glide(t, 'line'), lOn = lg.from.on + (lg.to.on - lg.from.on) * lg.e;
    if (lOn > 0.003) {
      g = this.gLine; n = g.n; ut = g.ut; gb = g.b; gs = g.s; p1 = g.p1; p2 = g.p2; gw = g.w; an = g.an;
      var rhoA = g.rho, prof = this.prof, lLev = this.val(t, 'line', 'level'), lCut = this.val(t, 'line', 'cutoff'), lRes = this.val(t, 'line', 'reso'), lDec = this.val(t, 'line', 'decay'), lDel = this.val(t, 'line', 'delay');
      var prof2 = this.prof2, le = lg.e, Lf = P.LINE_LENGTHS[Math.round(lg.from.length)] || 16, Lt = P.LINE_LENGTHS[Math.round(lg.to.length)] || 16, stepW = 0.0125;
      for (j = 0; j < 257; j++) { prof[j] = 0; prof2[j] = 0; }
      profile(lg.from, prof, 1 - le); prof[256] = prof[0]; if (le > 0) { profile(lg.to, prof2, le); prof2[256] = prof2[0]; }
      var Tl = this.dist(this.tLine, t) * speed, turn = Tl * 0.03, prot = -ts * 0.0026, pitch = this.env(this.ePitch, t), a0 = 12 / 360, span = 126 / 360, sF = 256 / (Lf * stepW), sT = 256 / (Lt * stepW);
      var R0 = 2.75 - 0.25 * pitch, ax = 1.08, ay = 1, lcx = -0.7, lcy = -2.5;
      var thick = 0.008 + 0.009 * lDec, core = lRes / 4, gap = 0.05 + 0.022 * sdel, cu7 = lCut / 7;
      var la = GA * 1.25 * lOn * (0.32 + 0.17 * lLev) * (1 - 0.3 * veil) * (0.75 + 0.25 * this.env(this.eLine, t));
      var lR = la, lG = (0.26 + 0.64 * cu7) * la, lB = (0.07 + 0.5 * cu7 * cu7) * la, ew = [1, 0.62 * clamp01(lDel * 0.75), 0.42 * clamp01(lDel * 0.75 - 1), 0.3 * clamp01(lDel * 0.75 - 2)];
      for (i = 0; i < n; i++) {
        j = gs[i]; bri = ew[j]; if (bri <= 0) continue;
        a = an[i] + turn; a -= Math.floor(a); bri *= a < 0.06 ? a / 0.06 : a > 0.94 ? (1 - a) / 0.06 : 1; a = a0 + a * span;
        k = (a - prot) * sF; k -= Math.floor(k / 256) * 256; idx = k | 0; d = prof[idx] + (prof[idx + 1] - prof[idx]) * (k - idx);
        if (le > 0) { k = (a - prot) * sT; k -= Math.floor(k / 256) * 256; idx = k | 0; d += prof2[idx] + (prof2[idx + 1] - prof2[idx]) * (k - idx); }
        s = rhoA[i]; s = s * (1 - core) + s * s * s * core;
        d = R0 - d + gap * 1.6 * j + thick * (1 + 0.8 * j) * s * 2.2;
        idx = (a * TN) & TM; x = lcx + d * ax * SIN[(idx + TQ) & TM]; y = lcy + d * ay * SIN[idx];
        idx = ((p1[i] + ts * gw[i]) * TN) & TM; x += ja * SIN[idx]; idx = ((p2[i] + ts * gw[i] * 1.37) * TN) & TM; y += ja * SIN[idx];
        bri *= gb[i];
        splat(acc, W, H, cxp + x * U, cyp + y * U, lR * bri, lG * bri, lB * bri);
      }
    }
  };

  Painter.prototype.dTex = function (t) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- texture: the finest dust over everything; each kind arranges it differently, and it streams between kinds
    var xg = this.glide(t, 'texture'), xOn = xg.from.on + (xg.to.on - xg.from.on) * xg.e;
    if (xOn > 0.003) {
      g = this.gTex; n = g.n; gb = g.b; p1 = g.p1; p2 = g.p2; gw = g.w; ut = g.ut;
      var xLev = this.val(t, 'texture', 'level'), xTone = this.val(t, 'texture', 'tone') / 4, xDep = this.val(t, 'texture', 'depth'), Tx = this.dist(this.tTex, t) * speed * 2.2;
      var ox = this.tx, oy = this.ty, ob = this.tb, xe = xg.from.kind === xg.to.kind ? 0 : xg.e, xja = ja * (1 + 0.9 * xDep);
      this.texKind(xg.from.kind, Tx, ox, oy, ob);
      if (xe > 0) { var o2x = this.tx2, o2y = this.ty2, o2b = this.tb2; this.texKind(xg.to.kind, Tx, o2x, o2y, o2b); for (i = 0; i < n; i++) { ox[i] += (o2x[i] - ox[i]) * xe; oy[i] += (o2y[i] - oy[i]) * xe; ob[i] += (o2b[i] - ob[i]) * xe; } }
      var xa = GA * 0.5 * xOn * (0.25 + 0.17 * xLev) * (1 - 0.1 * xDep) * fine * (0.75 + 0.25 * this.env(this.eTex, t));
      var xR = (0.20 + 0.72 * xTone) * xa, xG = (0.50 + 0.38 * xTone) * xa, xB = (1.00 - 0.22 * xTone) * xa;
      for (i = 0; i < n; i++) {
        bri = ob[i] * gb[i]; if (bri <= 0.01) continue;
        idx = ((p1[i] + ts * gw[i] * 0.7) * TN) & TM; x = ox[i] + xja * SIN[idx]; idx = ((p2[i] + ts * gw[i] * 0.9) * TN) & TM; y = oy[i] + xja * SIN[idx];
        splat(acc, W, H, cxp + x * U, cyp + y * U, xR * bri, xG * bri, xB * bri);
      }
    }
  };

  Painter.prototype.dAir = function (t) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- space.noise: loose dust in the air, wandering; more noise, more of it
    if (noise > 0.003) {
      g = this.gAir; n = g.n; hx = g.hx; hy = g.hy; gb = g.b; p1 = g.p1; p2 = g.p2; gw = g.w; ut = g.ut;
      var nn = noise / 4 * n, na = GA * 0.42 * fine, aR = 0.62 * na, aG = 0.66 * na, aB = 0.78 * na;
      for (i = 0; i < n; i++) {
        a = nn - i; if (a <= 0) break; if (a > 1) a = 1;
        d = 0.05 + 0.16 * ut[i]; idx = ((p1[i] + ts * gw[i] * 0.045) * TN) & TM; x = hx[i] + d * SIN[idx]; y = hy[i] + d * SIN[(idx + TQ) & TM];
        idx = ((p2[i] + ts * gw[i] * 0.6) * TN) & TM; x += ja * 1.5 * SIN[idx];
        bri = gb[i] * a;
        splat(acc, W, H, cxp + x * U, cyp + y * U, aR * bri, aG * bri, aB * bri);
      }
    }
  };

  Painter.prototype.finish = function (out, t, fade) {
    var W = this.W, H = this.H, acc = this.acc, U = H / 2, cxp = W / 2, cyp = H / 2, sh = this.sh, ts = sh[0], speed = sh[1], rev = sh[2], sdel = sh[3], noise = sh[4], veil = sh[5], thin = sh[6], fine = sh[7], heavy = sh[8], kOn = sh[9], kLev = sh[10], kWei = sh[11], kTone = sh[12], kDrv = sh[13], shake = sh[14], breath = sh[15], GA = sh[16], ja = sh[17];
    var i, j, n, g, x, y, X, Y, k, idx, bri, d, s, a, tmp = [0, 0, 0], hx, hy, ut, gb, gs, p1, p2, gw, F, GX, GY, dX, dY, ia, ib, sa, ca, sb, cb, d2, an;
    // ---- dust hanging over the lines (space.reverb): a soft quarter size copy of the light, added back
    var bw = this.bw, bh = this.bh, b0 = this.b0, b1 = this.b1, b2 = this.b2, bi, row, yy, xx;
    b0.fill(0);
    for (y = 0; y < H; y++) { row = (y >> 2) * bw * 3; i = y * W * 3; for (x = 0; x < W; x++, i += 3) { bi = row + (x >> 2) * 3; b0[bi] += acc[i]; b0[bi + 1] += acc[i + 1]; b0[bi + 2] += acc[i + 2]; } }
    var R1 = 1, R2 = Math.max(2, Math.round(5 * W / 640));
    boxBlur(b0, b1, b2, bw, bh, R1); boxBlur(b1, b2, b0, bw, bh, R2);     // b1: narrow, b2: wide
    var swell = this.env(this.eAll, t), gN = (0.05 + 0.02 * rev) / 16 * (0.9 + 0.1 * swell), gW = (0.05 + 0.06 * rev) / 16 * (0.85 + 0.15 * swell);
    for (i = 0, n = bw * bh * 3; i < n; i++) b1[i] = b1[i] * gN + b2[i] * gW;

    // ---- to bytes: the veil and the bleach of the DJ filter, then a soft shoulder so dense lines glow without glaring
    var lut = this.lut, curve = this.curve, bx = this.bx, bf = this.bf, fy, f1, r, gg, b, l, o = 0, ra, rb, vR = 1 - 0.1 * veil, vG = 1 - 0.3 * veil, vB = 1 - 0.42 * veil, ds = 0.45 * thin, gainAll = (1 - 0.18 * veil) * (1 + 0.12 * thin);
    for (i = 0; i < 2048; i++) lut[i] = curve[i] * fade + 0.5;
    vR *= gainAll * 256; vG *= gainAll * 256; vB *= gainAll * 256; i = 0;
    for (y = 0; y < H; y++) {
      d = (y + 0.5) / 4 - 0.5; if (d < 0) d = 0; yy = d | 0; if (yy > bh - 2) yy = bh - 2; fy = d - yy; ra = yy * bw * 3; rb = ra + bw * 3;
      for (x = 0; x < W; x++, i += 3, o += 4) {
        xx = bx[x]; f1 = bf[x]; a = ra + xx; k = rb + xx;
        r = acc[i] + (b1[a] + (b1[a + 3] - b1[a]) * f1) * (1 - fy) + (b1[k] + (b1[k + 3] - b1[k]) * f1) * fy;
        gg = acc[i + 1] + (b1[a + 1] + (b1[a + 4] - b1[a + 1]) * f1) * (1 - fy) + (b1[k + 1] + (b1[k + 4] - b1[k + 1]) * f1) * fy;
        b = acc[i + 2] + (b1[a + 2] + (b1[a + 5] - b1[a + 2]) * f1) * (1 - fy) + (b1[k + 2] + (b1[k + 5] - b1[k + 2]) * f1) * fy;
        if (ds > 0) { l = (r + gg + b) * 0.3333; r += (l - r) * ds; gg += (l - gg) * ds; b += (l - b) * ds; }
        r = (r * vR) | 0; gg = (gg * vG) | 0; b = (b * vB) | 0;
        out[o] = lut[r > 2047 ? 2047 : r]; out[o + 1] = lut[gg > 2047 ? 2047 : gg]; out[o + 2] = lut[b > 2047 ? 2047 : b]; out[o + 3] = 255;
      }
    }
  };

  // box blur of radius R, twice across and twice down (close to a soft round blur). src -> dst, tmp is scratch.
  function boxBlur(src, dst, tmp, w, h, R) {
    pass(src, tmp, w, h, R, 3, w * 3); pass(tmp, dst, w, h, R, w * 3, 3);
    pass(dst, tmp, w, h, R, 3, w * 3); pass(tmp, dst, h ? w : w, h, R, w * 3, 3);
  }
  // one running-sum pass along lines of the given stride (3: along a row; w * 3: down a column)
  function pass(src, dst, w, h, R, stride, lineStep) {
    var lines = stride === 3 ? h : w, len = stride === 3 ? w : h, inv = 1 / (2 * R + 1), c, l, i, base, s, a, b;
    for (l = 0; l < lines; l++) {
      for (c = 0; c < 3; c++) {
        base = l * lineStep + c; s = 0;
        for (i = -R; i <= R; i++) { a = i < 0 ? 0 : i >= len ? len - 1 : i; s += src[base + a * stride]; }
        for (i = 0; i < len; i++) {
          dst[base + i * stride] = s * inv;
          a = i - R; if (a < 0) a = 0; b = i + R + 1; if (b >= len) b = len - 1;
          s += src[base + b * stride] - src[base + a * stride];
        }
      }
    }
  }

  if (NODE) module.exports = Painter; else root.SWPaint = Painter;
})(typeof self !== 'undefined' ? self : this);
