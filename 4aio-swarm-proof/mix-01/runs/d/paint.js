// Painter "night window" (protocol 0.3).
// The picture: a dark window with lamps far behind it, all out of focus. Every lamp is a separate disc of
// light. The lamps stand at several depths and slide past sideways, the near ones faster than the far ones.
// Under them lies wet ground that mirrors them as long broken streaks. On the glass itself sit fine beads of
// water and patches of mist that catch the light passing behind them.
// Every frame is a pure function of the time and the score. Nothing moves on the beat: the lamps travel at a
// speed integrated once in prep, and the voices are heard only as swells several seconds long.
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var P = NODE ? require('../../src/protocol.js') : root.SW;
  var PARTS = P.PART_NAMES;
  var TAU = 6.283185307179586;
  var QMAX = 1.69, LQ = 255 / QMAX;          // disc profiles are tables over (d/r)^2 from 0 to 1.69 (d/r up to 1.3)
  var BASE = 0.092;                           // travel of the unit depth, in picture heights a second, with the kick on

  function hash(a, b) {
    var n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }
  function sm(a, b, x) { var t = (x - a) / (b - a); if (t <= 0) return 0; if (t >= 1) return 1; return t * t * (3 - 2 * t); }
  function hex(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  // tileable value noise, a few octaves, 0..1
  function makeTex(size, baseCells, octaves, seed, fall) {
    var t = new Float32Array(size * size), amp = 1, sum = 0, cells = baseCells, o, x, y;
    for (o = 0; o < octaves; o++) {
      var lat = new Float32Array(cells * cells);
      for (y = 0; y < cells; y++) for (x = 0; x < cells; x++) lat[y * cells + x] = hash(x + y * 131, seed + o * 17);
      var sc = cells / size;
      for (y = 0; y < size; y++) {
        var fy = y * sc, y0 = Math.floor(fy), ty = fy - y0, y1 = (y0 + 1) % cells; ty = ty * ty * (3 - 2 * ty);
        for (x = 0; x < size; x++) {
          var fx = x * sc, x0 = Math.floor(fx), tx = fx - x0, x1 = (x0 + 1) % cells; tx = tx * tx * (3 - 2 * tx);
          var a = lat[y0 * cells + x0], b = lat[y0 * cells + x1], c = lat[y1 * cells + x0], d = lat[y1 * cells + x1];
          t[y * size + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
        }
      }
      sum += amp; amp *= fall; cells *= 2;
    }
    for (x = 0; x < t.length; x++) t[x] /= sum;
    return t;
  }
  function tex(t, S, u, v) {
    var x = u * S, y = v * S, ix = Math.floor(x), iy = Math.floor(y), ax = x - ix, ay = y - iy, M = S - 1;
    var a = t[(iy & M) * S + (ix & M)], b = t[(iy & M) * S + ((ix + 1) & M)], c = t[((iy + 1) & M) * S + (ix & M)], d = t[((iy + 1) & M) * S + ((ix + 1) & M)];
    return a + (b - a) * ax + (c - a) * ay + (a - b - c + d) * ax * ay;
  }

  // One set of lamp colours per pad voicing (the hue families the protocol names for each voicing, as light).
  // Six lamp colours (a lamp keeps its place in the list, so each lamp melts from its old colour to its new one),
  // then the colour of the air above the ground.
  var PAL = [
    { lamps: ['#12c4b2', '#4a5cf2', '#2fd896', '#ff6a48', '#f4dcae', '#8fe6f0'], air: '#0a3040' },   // deep sea: teal, indigo, coral
    { lamps: ['#2e4cff', '#8040f4', '#ff8a1e', '#b89cff', '#ffd4a4', '#4f86ff'], air: '#141450' },   // ultramarine, violet, cadmium orange
    { lamps: ['#e6268e', '#10b488', '#f2e24e', '#ff70b4', '#f6dfe8', '#20d0a0'], air: '#3a1040' },   // magenta, viridian, lemon
    { lamps: ['#c81a30', '#dc9c1e', '#b4f000', '#1ecadc', '#f2dca4', '#ff4a3a'], air: '#3c0c12' },   // oxblood, ochre, acid green, cyan
    { lamps: ['#a2b22e', '#2a5cf0', '#f24c1e', '#ece6cc', '#74a4ff', '#d0d85a'], air: '#101c44' }    // olive, cobalt, vermilion
  ];
  var CUM = [0.27, 0.5, 0.66, 0.8, 0.9, 1.01];   // how often each of the six colours is used
  var GROUND = [hex('#12384a'), hex('#4a1226'), hex('#12402c'), hex('#30184e')];   // tint of the wet ground per bass note
  var SIDES = [8, 7, 6, 5, 4];                    // perc timbre: how many sides its discs have
  var PSLOT = [3, 1, 4, 5, 2];                    // perc timbre: which colour of the set it takes
  // mist on the glass, one row per texture kind:
  // [scale across, scale down, drift across, drift down, low edge, high edge, speckle, streaks, band, sweep, glow, r, g, b]
  var MIST = [
    [0.55, 0.8, 0.010, 0.004, 0.40, 0.74, 0.10, 0.15, 0, 0, 1.0, 120, 170, 200],   // air: wide breathing patches
    [2.2, 2.2, 0.004, 0.008, 0.46, 0.66, 1.00, 0.00, 0, 0, 0.7, 230, 215, 190],    // dust: small patches full of speckle
    [0.45, 3.4, 0.016, 0.001, 0.42, 0.66, 0.10, 1.00, 0, 0, 0.8, 170, 190, 215],   // metal: long streaks down the pane
    [0.9, 0.5, 0.012, 0.000, 0.30, 0.70, 0.15, 0.30, 1, 0, 1.0, 100, 190, 180],    // tide: a band of mist that climbs and falls
    [0.28, 0.34, 0.006, 0.002, 0.36, 0.80, 0.00, 0.05, 0, 0, 1.5, 215, 160, 195],  // choir: a few very large soft clouds
    [0.8, 1.3, 0.020, 0.003, 0.34, 0.70, 0.30, 0.45, 0, 1, 1.1, 220, 222, 230]     // swell: mist that sweeps in from one side
  ];

  // what each part's settings mean for the picture, as numbers that can be eased
  function vis(part, s, v) {
    var i;
    if (part === 'kick') { v.kA = s.on; v.kL = 0.5 + 0.5 * s.level / 8; v.kW = s.weight / 4; v.kT = s.tone / 4; v.kD = s.drive / 4; }
    else if (part === 'bass') {
      v.bA = s.on; v.bL = 0.4 + 0.6 * s.level / 8; v.bDepth = s.depth / 4; v.bDrift = s.drift / 3; v.bGrit = s.grit / 4; v.bTail = s.tail / 4; v.bMot = s.motion / 4;
      var g = GROUND[s.note]; v.bR = g[0]; v.bG = g[1]; v.bB = g[2];
    }
    else if (part === 'hats') { v.hA = s.on; v.hL = 0.4 + 0.6 * s.level / 8; v.hDens = s.density / 4; v.hOpen = s.open / 4; v.hTone = s.tone / 4; v.hShuf = s.shuffle / 3; }
    else if (part === 'perc') {
      v.pA = s.on; v.pL = 0.45 + 0.55 * s.level / 8; v.pHits = s.hits / 9; v.pRot = s.rotate; v.pLen = s.length / 4; v.pDec = s.decay / 3;
      for (i = 0; i < 5; i++) v['pt' + i] = s.timbre === i ? 1 : 0;
    }
    else if (part === 'line') { v.lA = s.on; v.lL = 0.45 + 0.55 * s.level / 8; v.lCut = s.cutoff / 7; v.lReso = s.reso / 4; v.lDec = s.decay / 4; v.lLen = s.length / 6; v.lDelay = s.delay / 4; }
    else if (part === 'pad') {
      v.dA = s.on; v.dL = s.level / 8; v.dBright = s.bright / 5; v.dMot = s.motion / 3;
      for (i = 0; i < 5; i++) v['w' + i] = s.voicing === i ? 1 : 0;
    }
    else if (part === 'space') { v.rev = s.reverb / 4; v.sDelay = s.delay / 4; v.veil = s.filter < 3 ? (3 - s.filter) / 3 : 0; v.bleach = s.filter > 3 ? (s.filter - 3) / 3 : 0; v.duck = s.duck / 4; v.grain = s.noise / 4; }
    else if (part === 'texture') {
      v.tA = s.on; v.tL = 0.4 + 0.6 * s.level / 8; v.tTone = s.tone / 4; v.tMot = s.motion / 3; v.tDepth = s.depth / 4;
      for (i = 0; i < 6; i++) v['k' + i] = s.kind === i ? 1 : 0;
    }
    return v;
  }

  function Painter(W, H, data) {
    this.W = W; this.H = H; this.d = data; this.calm = false;
    var i, x, y, n = W * H;
    this.acc = new Float32Array(n * 3);                       // the sharp light of the lamps
    this.CS = Math.max(4, Math.round(W / 80));                // the soft light (halos, air, mist) lives on a coarse grid
    this.gw = Math.ceil(W / this.CS) + 2; this.gh = Math.ceil(H / this.CS) + 2;
    this.glow = new Float32Array(this.gw * this.gh * 3); this.mist = new Float32Array(this.gw * this.gh);
    this.tex = makeTex(256, 4, 4, 23, 0.5);
    // profile tables, rebuilt each frame from the settings
    this.lCity = [new Float32Array(258), new Float32Array(258), new Float32Array(258)];
    this.lKick = new Float32Array(258); this.lPerc = new Float32Array(258); this.lLine = new Float32Array(258); this.lCore = new Float32Array(258);
    this.lRefl = new Float32Array(258); this.lBlob = new Float32Array(258); this.lGhost = new Float32Array(258); this.lDrop = new Float32Array(258);
    for (i = 0; i < 256; i++) this.lBlob[i] = Math.exp(-2.6 * i / LQ) - Math.exp(-2.6 * QMAX);
    this.gauss = new Float32Array(258); for (i = 0; i < 256; i++) this.gauss[i] = Math.exp(-3.2 * i / 255) - Math.exp(-3.2);
    // the pane: fine speckle and long streaks that stay where they are while the light passes behind them
    this.speck = new Int8Array(n); this.strk = new Int8Array(n);
    var t2 = makeTex(256, 32, 2, 71, 0.6), t3 = makeTex(256, 8, 3, 5, 0.55);
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var u = x / H, w = y / H;
      var sp = tex(t2, 256, u * 2.3, w * 2.3) - 0.5, st = tex(t2, 256, (u + 0.18 * w) * 2.9, w * 0.11) - 0.5, lo = tex(t3, 256, u * 0.6, w * 0.6);
      sp = sp * 2.4 * (0.4 + 1.2 * lo); st = st * 2.6 * (0.5 + lo);
      this.speck[y * W + x] = Math.max(-127, Math.min(127, Math.round(sp * 127)));
      this.strk[y * W + x] = Math.max(-127, Math.min(127, Math.round(st * 127)));
    }
    this.vig = new Float32Array(n);
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) { var dx = (x / W - 0.5) * 1.05, dy = (y / H - 0.5) * 1.12, q = dx * dx + dy * dy; this.vig[y * W + x] = 1 - 0.5 * q * q * 4 - 0.28 * q; }
    this.grain = new Int8Array(n + 4099); for (i = 0; i < this.grain.length; i++) this.grain[i] = Math.round((hash(i, 7) + hash(i, 13) - 1) * 127);
    // light to bytes: a soft shoulder, so that lamps that overlap go pale instead of clipping
    this.tone = new Uint8ClampedArray(2052);
    for (i = 0; i < 2052; i++) { var e = i / 4; this.tone[i] = 255 * (1 - Math.exp(-Math.pow(e / 150, 1.12))); }
    this.pc = new Float32Array(8); this.ps = new Float32Array(8);
    this.palR = new Float32Array(6); this.palG = new Float32Array(6); this.palB = new Float32Array(6);
    this.vA = {}; this.vB = {}; this.v = {};
    this.prep();
  }

  // What the page hands the painter.
  Painter.dataFrom = function (score, baked) {
    var c = score.clock, stepSec = 60 / c.bpm / c.stepsPerBeat, spp = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
    return { glides: P.glidesFromScore(score), phraseSec: stepSec * spp, phrases: c.phrases, fps: baked.fps, nm: baked.nm, scale: baked.scale, m: baked.meters };
  };

  Painter.prototype.meter = function (ch, f) { var d = this.d, n = d.m.length / d.nm; if (f < 0) f = 0; if (f >= n) f = n - 1; return d.m[f * d.nm + ch] / 255 * d.scale[ch]; };

  Painter.prototype.prep = function () {
    var d = this.d, n = d.m.length / d.nm, self = this, f;
    // A voice as a slow swell around 1: its level over a few seconds against its level over twenty. Smoothed forwards
    // and backwards, so nothing of the single hits is left and the swell does not lag behind the sound.
    function swell(ch, sec) {
      var a = new Float32Array(n), b = new Float32Array(n), e, k;
      function pass(src, dst, s) { k = 1 - Math.exp(-1 / (s * d.fps)); e = src[0]; for (f = 0; f < n; f++) { e += (src[f] - e) * k; dst[f] = e; } e = dst[n - 1]; for (f = n - 1; f >= 0; f--) { e += (dst[f] - e) * k; dst[f] = e; } }
      for (f = 0; f < n; f++) a[f] = self.meter(ch, f);
      pass(a, b, 20); pass(a, a, sec);
      for (f = 0; f < n; f++) { var r = a[f] / (b[f] + 0.02 * (d.scale[ch] || 1) + 1e-6); a[f] = r > 1.8 ? 1.8 : r; }
      return a;
    }
    this.sKick = swell(0, 2.5); this.sBass = swell(1, 2.5); this.sHat = swell(2, 2.0); this.sPerc = swell(3, 2.0); this.sLine = swell(4, 2.0);
    this.sAll = swell(6, 3.0); this.sTex = d.nm > 8 ? swell(8, 2.5) : null;
    // travel: how far the window has moved, and the clock of the mist. Integrated once, so any second can be opened.
    var total = d.phrases * d.phraseSec + 12, N = Math.ceil(total / 0.5) + 2, acc = 0, acc2 = 0;
    this.travel = new Float32Array(N); this.tclock = new Float32Array(N);
    for (f = 0; f < N; f++) {
      this.travel[f] = acc; this.tclock[f] = acc2;
      var v = this.visAt(f * 0.5);
      acc += 0.5 * BASE * (0.42 + 0.58 * v.kA + 0.10 * v.hA * v.hDens + 0.08 * v.dA * v.dMot);
      acc2 += 0.5 * (0.35 + 1.0 * v.tMot);
    }
  };
  Painter.prototype.env = function (arr, t) { var x = t * this.d.fps, i = Math.floor(x), fr = x - i, n = arr.length; if (i < 0) return arr[0]; if (i >= n - 1) return arr[n - 1]; return arr[i] + (arr[i + 1] - arr[i]) * fr; };
  Painter.prototype.at = function (a, t) { var x = t / 0.5, i = Math.floor(x); if (i < 0) return 0; if (i >= a.length - 1) return a[a.length - 1]; return a[i] + (a[i + 1] - a[i]) * (x - i); };

  // the glide one part is in at time t: { from, to, e } (the line needs the sequences themselves, not only numbers)
  Painter.prototype.glide = function (t, part) {
    var d = this.d, ph = Math.floor(t / d.phraseSec), fr = t / d.phraseSec - ph;
    if (ph < 0) { ph = 0; fr = 0; } if (ph >= d.phrases) { ph = d.phrases - 1; fr = 1; }
    var g = d.glides[ph][part];
    return { from: g.from, to: g.to, e: g.g0 >= 1 ? 1 : P.ease(g.g0 + (g.g1 - g.g0) * fr) };
  };

  // every setting of every part at time t, eased along its glide
  Painter.prototype.visAt = function (t) {
    var d = this.d, ph = Math.floor(t / d.phraseSec), fr = t / d.phraseSec - ph, v = this.v, a = this.vA, b = this.vB, i, k;
    if (ph < 0) { ph = 0; fr = 0; } if (ph >= d.phrases) { ph = d.phrases - 1; fr = 1; }
    var G = d.glides[ph];
    for (i = 0; i < PARTS.length; i++) {
      var g = G[PARTS[i]], e = g.g0 >= 1 ? 1 : P.ease(g.g0 + (g.g1 - g.g0) * fr);
      for (k in a) delete a[k]; for (k in b) delete b[k];
      vis(PARTS[i], g.from, a); vis(PARTS[i], g.to, b);
      if (PARTS[i] === 'perc') { if (b.pRot - a.pRot > 8) a.pRot += 16; else if (a.pRot - b.pRot > 8) b.pRot += 16; }   // rotate wraps: turn the short way
      for (k in a) v[k] = a[k] + (b[k] - a[k]) * e;
    }
    return v;
  };

  // a disc profile over (d/r)^2: a filled body that is a little brighter toward the edge, a ring just inside the edge
  function profile(lut, soft, body, rim) {
    var i, rw = 0.035 + 0.3 * soft, rc = 1 - 0.55 * soft - rw;
    for (i = 0; i < 256; i++) {
      var q = i / LQ, dd = Math.sqrt(q), edge = 1 - sm(1 - soft, 1 + 0.5 * soft, dd), z = (dd - rc) / rw;
      lut[i] = (body * (0.78 + 0.22 * q) + rim * Math.exp(-z * z)) * edge;
    }
    lut[255] = 0; lut[256] = 0; lut[257] = 0;
  }

  // add one round or oval disc of light
  Painter.prototype.disc = function (cx, cy, rx, ry, cr, cg, cb, lut) {
    var W = this.W, H = this.H, acc = this.acc, ey = ry * 1.3, x, y;
    if (cx + rx * 1.3 < 0 || cx - rx * 1.3 > W - 1) return;
    var y0 = Math.ceil(cy - ey), y1 = Math.floor(cy + ey);
    if (y0 < 0) y0 = 0; if (y1 > H - 1) y1 = H - 1;
    var ix2 = LQ / (rx * rx), iy2 = LQ / (ry * ry);
    for (y = y0; y <= y1; y++) {
      var dy = y - cy, qy = dy * dy * iy2, rem = 255 - qy;
      if (rem <= 0) continue;
      var hw = Math.sqrt(rem / ix2), xa = Math.ceil(cx - hw), xb = Math.floor(cx + hw);
      if (xa < 0) xa = 0; if (xb > W - 1) xb = W - 1;
      var o = (y * W + xa) * 3, dx = xa - cx;
      for (x = xa; x <= xb; x++, o += 3, dx += 1) {
        var a = lut[(dx * dx * ix2 + qy) | 0];
        acc[o] += cr * a; acc[o + 1] += cg * a; acc[o + 2] += cb * a;
      }
    }
  };
  // a many-sided disc (the shape a lens with a few blades gives a lamp); round 0..1 rounds the corners off
  Painter.prototype.poly = function (cx, cy, r, n, ang, round, cr, cg, cb, lut) {
    var W = this.W, H = this.H, acc = this.acc, pc = this.pc, ps = this.ps, k, x, y;
    var ap = r * 0.9, ext = ap / Math.cos(Math.PI / n) * 1.32;
    if (cx + ext < 0 || cx - ext > W - 1) return;
    for (k = 0; k < n; k++) { pc[k] = Math.cos(ang + k * TAU / n) / ap; ps[k] = Math.sin(ang + k * TAU / n) / ap; }
    var y0 = Math.ceil(cy - ext), y1 = Math.floor(cy + ext), x0 = Math.ceil(cx - ext), x1 = Math.floor(cx + ext);
    if (y0 < 0) y0 = 0; if (y1 > H - 1) y1 = H - 1; if (x0 < 0) x0 = 0; if (x1 > W - 1) x1 = W - 1;
    var ir2 = 1 / (r * r), kp = (1 - round) * LQ, kr = round * LQ * ir2;
    for (y = y0; y <= y1; y++) {
      var dy = y - cy, o = (y * W + x0) * 3;
      for (x = x0; x <= x1; x++, o += 3) {
        var dx = x - cx, m = 0;
        for (k = 0; k < n; k++) { var dd = dx * pc[k] + dy * ps[k]; if (dd > m) m = dd; }
        var q = m * m * kp + (dx * dx + dy * dy) * kr;
        if (q >= 255) continue;
        var a = lut[q | 0];
        acc[o] += cr * a; acc[o + 1] += cg * a; acc[o + 2] += cb * a;
      }
    }
  };
  // soft light around a lamp, on the coarse grid
  Painter.prototype.halo = function (cx, cy, R, cr, cg, cb) {
    var CS = this.CS, gw = this.gw, gh = this.gh, g = this.glow, G = this.gauss, gx = cx / CS, gy = cy / CS, Rg = R / CS, x, y;
    if (Rg < 2.4) { var s = Rg / 2.4; s *= s; cr *= s; cg *= s; cb *= s; Rg = 2.4; }
    var y0 = Math.ceil(gy - Rg), y1 = Math.floor(gy + Rg), x0 = Math.ceil(gx - Rg), x1 = Math.floor(gx + Rg);
    if (y0 < 0) y0 = 0; if (y1 > gh - 1) y1 = gh - 1; if (x0 < 0) x0 = 0; if (x1 > gw - 1) x1 = gw - 1;
    var k = 255 / (Rg * Rg);
    for (y = y0; y <= y1; y++) {
      var dy = y - gy, qy = dy * dy * k, o = (y * gw + x0) * 3;
      for (x = x0; x <= x1; x++, o += 3) {
        var dx = x - gx, q = dx * dx * k + qy;
        if (q >= 255) continue;
        var a = G[q | 0];
        g[o] += cr * a; g[o + 1] += cg * a; g[o + 2] += cb * a;
      }
    }
  };

  // Draw the frame for time t (seconds from the start of the track) into out, an RGBA byte array of W * H * 4.
  Painter.prototype.draw = function (out, t, fade) {
    var W = this.W, H = this.H, v = this.visAt(t), i, j, k, x, y, c;
    var spd = this.calm ? 0.34 : 1, go = this.at(this.travel, t) * spd, tt = t * spd, tc = this.at(this.tclock, t) * spd;
    var fd = fade == null ? 1 : fade;
    var sKick = this.env(this.sKick, t), sBass = this.env(this.sBass, t), sHat = this.env(this.sHat, t), sPerc = this.env(this.sPerc, t), sLine = this.env(this.sLine, t), sAll = this.env(this.sAll, t);
    var sTex = this.sTex ? this.env(this.sTex, t) : 1;
    if (this.calm) { sKick = sBass = sHat = sPerc = sLine = sAll = sTex = 1; }
    var acc = this.acc, glow = this.glow, gw = this.gw, gh = this.gh, CS = this.CS;
    acc.fill(0); glow.fill(0);
    var WH = W / H, yh = H * (0.655 + 0.045 * Math.sin(go * 0.33 + 0.6) + 0.006 * Math.sin(tt * 0.043));   // where the ground begins: it rises and sinks slowly along the way
    var focus = (0.86 + 0.34 * v.rev) * (1 + 0.25 * v.veil - 0.12 * v.bleach) * (1 + 0.03 * (sAll - 1));   // how far out of focus
    var dim = (1 - 0.42 * v.veil) * (1 - 0.1 * v.bleach);                 // the filter over the mix takes light away
    var haloK = (0.3 + 0.55 * v.rev + 0.5 * v.grain) * (1 + 0.5 * v.veil) * (1 - 0.5 * v.bleach);
    var softAdd = 0.16 * v.rev + 0.34 * v.veil, hollow = v.bleach;

    // ---- the colours: the set of the pad's voicing, melted along the glide; little pad leaves pale sodium light
    var w5 = [v.w0, v.w1, v.w2, v.w3, v.w4], palR = this.palR, palG = this.palG, palB = this.palB, airR = 0, airG = 0, airB = 0;
    var sat = 0.16 + 0.84 * v.dA * (0.45 + 0.55 * v.dL), lampGain = 0.62 + 0.5 * v.dBright;
    for (c = 0; c < 6; c++) {
      var r = 0, g = 0, b = 0;
      for (i = 0; i < 5; i++) if (w5[i] > 0.001) { var col = PALC[i][c]; r += w5[i] * col[0]; g += w5[i] * col[1]; b += w5[i] * col[2]; }
      var lum = 0.3 * r + 0.59 * g + 0.11 * b + 40;
      palR[c] = lum * 1.06 + (r - lum * 1.06) * sat; palG[c] = lum * 0.9 + (g - lum * 0.9) * sat; palB[c] = lum * 0.66 + (b - lum * 0.66) * sat;
    }
    for (i = 0; i < 5; i++) if (w5[i] > 0.001) { airR += w5[i] * PALA[i][0]; airG += w5[i] * PALA[i][1]; airB += w5[i] * PALA[i][2]; }

    // ---- bass: the wet ground. Each lamp above it is mirrored as one long streak, broken into dashes by the ripples of the water
    var bOn = v.bA * v.bL * (0.82 + 0.18 * sBass), reflI = 0.95 * bOn, gr0 = v.bR, gg0 = v.bG, gb0 = v.bB;
    var dReach = 0.05 + 0.24 * v.bDepth, dWander = 0.004 + 0.03 * v.bDrift, lRefl = this.lRefl;
    profile(lRefl, 0.75 - 0.4 * v.bGrit, 1, 0);
    var self = this;
    // The streak is a column of flat dashes, one for each ripple of the water. A ripple keeps its own shift, width and
    // light while it travels down the streak toward the viewer, so the reflection shivers without ever jumping.
    var brk = 0.9 - 0.5 * v.bTail, dE = 0.45 - 0.25 * v.bGrit, dVar = 0.35 + 0.5 * v.bGrit, rip = tt * (0.25 + 0.8 * v.bMot), wob = H * dWander * 1.6, TX = this.tex;
    function mirror(px, py, rr, cr, cg, cb, share, id) {
      var k2 = reflI * share; if (k2 < 0.003 || py > yh - 2 || px < -0.3 * H || px > W + 0.3 * H) return;
      var up = (yh - py) / H, lr = (0.3 * cr + 0.59 * cg + 0.11 * cb) / 70, mr = 0.3, x, y;
      cr = (cr + (gr0 * lr - cr) * mr) * k2; cg = (cg + (gg0 * lr - cg) * mr) * k2; cb = (cb + (gb0 * lr - cb) * mr) * k2;
      var len = H * (0.035 + 0.85 * up + dReach) * (0.75 + 0.5 * hash(id, 701)), y0 = Math.ceil(yh + 0.5), y1 = Math.floor(yh + len), il = 1 / len, h1 = hash(id, 700), un = px / H * 0.8;
      if (y1 > H - 1) y1 = H - 1;
      for (y = y0; y <= y1; y++) {
        var dyp = y - yh, s = dyp * il, vc = 1.5 * Math.log(dyp / H * 8 + 1), rc = vc * 7 - rip + h1 * 9, ri = Math.floor(rc), rf = rc - ri;
        var shape = 1 - brk * (1 - sm(0, dE, rf) * sm(1, 1 - dE, rf));
        var water = 0.55 + 0.9 * sm(0.3, 0.7, tex(TX, 256, un, vc * 0.8 - rip * 0.1));
        var a = Math.sin(Math.PI * Math.sqrt(s)) * (1.15 - 0.6 * s) * shape * (1 - dVar * hash(ri, id + 3333)) * water;
        if (a < 0.01) continue;
        var w = (rr * (0.5 + 0.7 * s) + 0.004 * H) * (0.65 + 0.8 * hash(ri, id + 7777));
        if (w < 1.3) { a *= w / 1.3; w = 1.3; }
        var cx = px + wob * (0.3 + 1.2 * s) * (hash(ri, id) - 0.5) * 2;
        var xa = Math.ceil(cx - w * 1.3), xb = Math.floor(cx + w * 1.3); if (xa < 0) xa = 0; if (xb > W - 1) xb = W - 1;
        var kq = LQ / (w * w), o = (y * W + xa) * 3, dx = xa - cx, ar = cr * a, ag = cg * a, ab = cb * a;
        for (x = xa; x <= xb; x++, o += 3, dx += 1) { var e = lRefl[(dx * dx * kq) | 0]; acc[o] += ar * e; acc[o + 1] += ag * e; acc[o + 2] += ab * e; }
      }
    }
    // one lamp and all that belongs to it: the disc, its soft halo, its image in the ground
    function lamp(px, py, rr, cr, cg, cb, lut, refl, id, nd) {
      if (px + rr * 4 < -0.2 * H || px - rr * 4 > W + 0.2 * H) return;
      self.disc(px, py, rr, rr, cr, cg, cb, lut);
      var R = rr * (2.2 + 2.2 * v.rev) + 0.035 * H, e = haloK * 2.4 * rr * rr / (R * R) + 0.012 * haloK;
      self.halo(px, py, R, cr * e, cg * e, cb * e);
      if (refl > 0) mirror(px, py, rr, cr, cg, cb, refl, id, nd);
    }

    // ---- kick: the nearest lamps, very large and dim, passing fastest
    if (v.kA > 0.002) {
      profile(this.lKick, 0.55 - 0.42 * v.kD + 0.2 * v.veil, 0.8 - 0.3 * hollow, 0.12 + 0.75 * v.kD + 0.4 * hollow);
      var kSp = 0.72, kV = 2.0, kOff = go * kV, k0 = Math.floor((kOff - 0.8) / kSp), k1 = Math.ceil((kOff + WH + 0.8) / kSp);
      var kI = 66 * v.kL * (0.9 + 0.1 * sKick) * (1 + 0.12 * v.duck) * (1 - 0.25 * v.veil);
      for (k = k0; k <= k1; k++) {
        var on = sm(0, 0.3, v.kA * 1.3 - hash(k, 11)); if (on < 0.004) continue;
        var kx = ((k + 0.2 + 0.6 * hash(k, 12)) * kSp - kOff) * H, ky = H * (0.2 + 0.66 * hash(k, 13) + 0.012 * Math.sin(tt * 0.11 + k));
        var kr = H * (0.19 + 0.13 * v.kW + 0.07 * hash(k, 14)) * (0.9 + 0.1 * focus) * (1 + 0.04 * (sKick - 1));
        var warm = v.kT * 0.8 + 0.2 * hash(k, 15), a3 = palR[3] * 0.25, b3 = palG[3] * 0.25, c3 = palB[3] * 0.25;
        var cr1 = (150 + 70 * warm) * 0.75 + a3, cg1 = (22 + 100 * warm) * 0.75 + b3, cb1 = (36 - 10 * warm) * 0.75 + c3;
        var ki = kI * on / 150;
        this.disc(kx, ky, kr, kr, cr1 * ki, cg1 * ki, cb1 * ki, this.lKick);
        this.halo(kx, ky, kr * 1.9, cr1 * ki * 0.2, cg1 * ki * 0.2, cb1 * ki * 0.2);
      }
    }

    // ---- pad: the city, three depths of round lamps that come on one at a time
    if (v.dA > 0.002) {
      var cityI = lampGain * dim * (1 - 0.1 * v.duck), tw = 0.1 + 0.3 * v.dMot, bob = 0.004 + 0.012 * v.dMot;
      for (var L = 0; L < 3; L++) {
        var lp = LAYER[L], off = go * lp.v + L * 7.31, c0 = Math.floor((off - 0.5) / lp.sp), c1 = Math.ceil((off + WH + 0.5) / lp.sp), lut = this.lCity[L];
        var rMean = H * (lp.r0 + lp.r1) * 0.5 * focus;
        profile(lut, Math.min(0.6, Math.max(lp.soft + softAdd, 1.3 / rMean)), 0.74 * (1 - 0.85 * hollow), lp.rim + 0.5 * hollow);
        for (k = c0; k <= c1; k++) {
          var s0 = L * 16 + 100, X = (k + 0.12 + 0.76 * hash(k, s0)) * lp.sp;
          var dens = 0.58 + 0.42 * Math.sin(X * 1.31 + L * 2.1) * Math.sin(X * 0.47 + L + 1.7);
          if (hash(k, s0 + 1) > dens) continue;
          var on2 = sm(0, 0.25, v.dA * 1.25 - hash(k, s0 + 2)); if (on2 < 0.004) continue;
          var hy = hash(k, s0 + 3), ph = hash(k, s0 + 4) * TAU, hr = hash(k, s0 + 5), hc = hash(k, s0 + 6);
          var px = (X - off) * H, py = yh - H * (lp.y0 + (lp.y1 - lp.y0) * Math.pow(hy, lp.yp)) + H * bob * Math.sin(tt * (0.13 + 0.2 * hr) + ph);
          var rr = H * (lp.r0 + (lp.r1 - lp.r0) * hr * hr) * focus;
          var li = lp.I * (0.7 + 0.6 * hash(k, s0 + 7)) * cityI * on2 * (1 + tw * Math.sin(tt * (0.21 + 0.47 * hash(k, s0 + 8)) + ph * 3)) / 255;
          c = hc < CUM[0] ? 0 : hc < CUM[1] ? 1 : hc < CUM[2] ? 2 : hc < CUM[3] ? 3 : hc < CUM[4] ? 4 : 5;
          lamp(px, py, rr, palR[c] * li, palG[c] * li, palB[c] * li, lut, lp.refl, k * 3 + L, lp.nd);
          // space delay: a faint second image of the lamp, as in a double pane
          if (L > 0 && v.sDelay > 0.01) {
            var gi = li * 0.22 * v.sDelay, gd = H * (0.018 + 0.05 * v.sDelay) * (0.6 + 0.4 * L);
            this.disc(px + gd, py + gd * 0.55, rr * 1.12, rr * 1.12, palR[c] * gi, palG[c] * gi, palB[c] * gi, lut);
          }
        }
      }
    }

    // ---- perc: many-sided discs, a middle depth of their own
    if (v.pA > 0.002) {
      var pt = [v.pt0, v.pt1, v.pt2, v.pt3, v.pt4], pSp = 0.2, pV = 0.86, pOff = go * pV + 3.3, p0 = Math.floor((pOff - 0.4) / pSp), p1 = Math.ceil((pOff + WH + 0.4) / pSp);
      var pSoft = 0.035 + 0.26 * v.pDec + softAdd * 0.6, pI = 250 * v.pL * dim * (0.85 + 0.15 * sPerc) * (1 - 0.1 * v.duck) / 255;
      profile(this.lPerc, pSoft, 0.5 * (1 - 0.8 * hollow), 0.55 + 0.4 * hollow);
      for (k = p0; k <= p1; k++) {
        if (hash(k, 31) * 0.98 > v.pHits + 0.0) { var edge = sm(0, 0.08, v.pHits + 0.04 - hash(k, 31) * 0.98); if (edge < 0.004) continue; } else edge = 1;
        var on3 = edge * sm(0, 0.3, v.pA * 1.3 - hash(k, 32)); if (on3 < 0.004) continue;
        var qx = ((k + 0.15 + 0.7 * hash(k, 33)) * pSp - pOff) * H, qy = yh - H * (0.04 + 0.5 * hash(k, 34)) + H * 0.01 * Math.sin(tt * 0.17 + k * 1.7);
        var qr = H * (0.036 + 0.034 * v.pLen) * (0.75 + 0.5 * hash(k, 35)) * focus;
        for (i = 0; i < 5; i++) if (pt[i] > 0.01) {
          var ns = SIDES[i], ang = v.pRot / 16 * (TAU / ns) + hash(k, 36) * 0.5 + 0.2 * Math.sin(tt * 0.05 + k), ci = PSLOT[i], pw = pI * on3 * pt[i];
          this.poly(qx, qy, qr * (1.12 - 0.06 * i), ns, ang, 0.12 + 0.5 * v.pDec, palR[ci] * pw, palG[ci] * pw, palB[ci] * pw, this.lPerc);
          var hR = qr * 3 + 0.03 * H, he = haloK * 1.6 * qr * qr / (hR * hR);
          this.halo(qx, qy, hR, palR[ci] * pw * he, palG[ci] * pw * he, palB[ci] * pw * he);
          mirror(qx, qy, qr, palR[ci] * pw, palG[ci] * pw, palB[ci] * pw, 0.55, k * 5 + 2000 + i, 5);
        }
      }
    }

    // ---- line: a chain of small lamps. One lamp for every note of the sequence, at the height of its note; rests are gaps.
    if (v.lA > 0.002) {
      var gl = this.glide(t, 'line'), gSp = 0.031, gOff = go * 1.0 + 1.9, g0 = Math.floor((gOff - 0.3) / gSp), g1 = Math.ceil((gOff + WH + 0.5) / gSp);
      var hc2 = v.lCut, lr = 225 + 30 * hc2, lg = 52 + 150 * hc2 * hc2 + 40 * hc2, lb = 26 + 150 * hc2 * hc2 * hc2;
      var gI = 1.25 * v.lL * dim * (0.82 + 0.18 * sLine) * (1 - 0.1 * v.duck), gR = H * (0.0095 + 0.011 * v.lDec) * focus;
      var nE = v.lDelay * 3, eGapX = H * (0.02 + 0.035 * v.sDelay), eGapY = H * (0.022 + 0.012 * v.sDelay);
      var stA = gl.from.steps, stB = gl.to.steps, nA = P.LINE_LENGTHS[gl.from.length], nB = P.LINE_LENGTHS[gl.to.length], ge = gl.e;
      profile(this.lLine, Math.min(0.6, Math.max(0.12 + softAdd, 1.3 / gR)), 0.6 * (1 - 0.8 * hollow), 0.35 + 0.4 * hollow);
      profile(this.lGhost, 0.5, 0.7, 0.1);
      for (k = g0; k <= g1; k++) {
        var on4 = sm(0, 0.3, v.lA * 1.3 - hash(k, 41)); if (on4 < 0.004) continue;
        // the note this place in the chain holds, before and after the glide (a changed length melts one chain into the other)
        var ia = ((k % nA) + nA) % nA, ib = ((k % nB) + nB) % nB, da = stA[ia], db = nA === nB ? stB[ib] : stA[ia], amt, deg;
        if (da < 0 && db < 0) amt = 0; else if (da < 0) { amt = ge; deg = db; } else if (db < 0) { amt = 1 - ge; deg = da; } else { amt = 1; deg = da + (db - da) * ge; }
        for (var pass = 0; pass < (nA === nB ? 1 : 2); pass++) {
          if (nA !== nB) { var dd2 = pass === 0 ? stA[ia] : stB[ib]; if (dd2 < 0) continue; deg = dd2; amt = pass === 0 ? 1 - ge : ge; }
          if (amt < 0.01) continue;
          var X2 = k * gSp, gx = (X2 - gOff) * H;
          var gy = yh - H * (0.2 + 0.034 * deg + 0.07 * Math.sin(X2 * 1.15) + 0.03 * Math.sin(X2 * 2.9 + 1));
          var gi2 = gI * on4 * amt * (0.85 + 0.3 * hash(k, 42));
          lamp(gx, gy, gR, lr * gi2, lg * gi2, lb * gi2, this.lLine, 0.45, k + 9000, 3);
          // reso: a hard bright point in the middle of each lamp
          var cR = Math.max(1.15, gR * (0.42 - 0.2 * v.lReso)), ck = gi2 * (0.5 + 1.4 * v.lReso) * Math.min(1, gR * 0.35 / cR);
          this.disc(gx, gy, cR, cR, (lr + 20) * ck, (lg + 60) * ck, (lb + 90) * ck, this.lBlob);
          // delay: echoes of the lamp trail behind it, each one larger and fainter
          for (j = 1; j < nE + 0.99; j++) {
            var ew = (nE - j + 1); if (ew > 1) ew = 1; if (ew < 0.01) continue;
            ew *= gi2 * Math.pow(0.52, j);
            this.disc(gx + j * eGapX, gy + j * eGapY, gR * (1 + 0.22 * j), gR * (1 + 0.22 * j), lr * ew, lg * ew, lb * ew, this.lGhost);
          }
        }
      }
    }

    // ---- the air: a faint wash of the pad's colour above the ground, and the ground's own sheen (bass)
    var airI = v.dA * (0.35 + 0.65 * v.dL) * (0.25 + 0.75 * v.dBright) * dim * 0.2, o, gy0 = yh / CS;
    for (y = 0; y < gh; y++) {
      var gyy = y - gy0, up3 = -gyy * CS / H, rowA = gyy < 0 ? airI * (0.35 + 0.65 * Math.exp(-up3 * 5)) * (1 - Math.exp(-up3 * 40)) : 0;
      var sheen = gyy > 0 ? bOn * (0.035 + 0.4 * Math.exp(-gyy * CS / H * 10)) * 0.3 : 0;
      o = y * gw * 3;
      if (gyy > 0.5 && bOn > 0.003) {
        // the ground mirrors the soft light above it
        var my = gy0 - gyy * 0.7, m0 = Math.floor(my), mf = my - m0, mk = bOn * 0.5 * Math.exp(-gyy * CS / H * 2.2);
        if (m0 < 0) { m0 = 0; mf = 0; }
        var ma = m0 * gw * 3, mb = ma + gw * 3;
        for (x = 0; x < gw; x++, o += 3, ma += 3, mb += 3) {
          var mr2 = glow[ma] + (glow[mb] - glow[ma]) * mf, mg2 = glow[ma + 1] + (glow[mb + 1] - glow[ma + 1]) * mf, mb2 = glow[ma + 2] + (glow[mb + 2] - glow[ma + 2]) * mf;
          var ml = (0.3 * mr2 + 0.59 * mg2 + 0.11 * mb2) / 60 * 0.4;
          glow[o] += (mr2 * 0.6 + gr0 * ml) * mk + gr0 * sheen; glow[o + 1] += (mg2 * 0.6 + gg0 * ml) * mk + gg0 * sheen; glow[o + 2] += (mb2 * 0.6 + gb0 * ml) * mk + gb0 * sheen;
        }
      } else if (rowA > 0 || sheen > 0) {
        for (x = 0; x < gw; x++, o += 3) { glow[o] += airR * rowA + gr0 * sheen; glow[o + 1] += airG * rowA + gg0 * sheen; glow[o + 2] += airB * rowA + gb0 * sheen; }
      }
    }

    // ---- hats: beads of water on the glass, in focus, creeping down the pane; each one catches the light behind it
    if (v.hA > 0.002) {
      var hI = v.hL * (0.85 + 0.15 * sHat) * (1 - 0.25 * v.veil), cnt = 0.2 + 0.8 * v.hDens, hr0 = 150 + 85 * v.hTone, hg0 = 150 + 95 * v.hTone, hb0 = 138 + 117 * v.hTone;
      var bR = Math.max(1.2, H * 0.0052), bK = H * 0.0052 / bR; bK *= bK;
      var wav = v.hShuf * 0.02 * H, lBlob = this.lBlob, lDrop = this.lDrop;
      profile(lDrop, 0.32, 0.3, 0.85);
      for (k = 0; k < 240; k++) {
        var hu = hash(k, 51);
        var ex = sm(0, 0.06, cnt + 0.03 - hu * 0.97); if (ex < 0.004) continue;
        var on5 = ex * sm(0, 0.3, v.hA * 1.3 - hash(k, 52)); if (on5 < 0.004) continue;
        var per = 18 + 26 * hash(k, 53), cyc = tt / per + hash(k, 54), ci2 = Math.floor(cyc), s = cyc - ci2;
        var bx0 = (hash(k * 7 + ci2, 55) * 1.12 - 0.02) * W, by0 = (Math.pow(hash(k * 7 + ci2, 56), 1.25) * 0.96 - 0.05) * H, run = (0.06 + 0.12 * hash(k, 57)) * H, life = Math.sin(Math.PI * s);
        life = life > 0.3 ? 1 : life / 0.3; life *= on5;
        var sz = 0.75 + 0.75 * hash(k, 58), lean = 0.18 + 0.3 * hash(k, 59);
        var bx = bx0 - s * run * lean + wav * Math.sin(s * 17 + k), by = by0 + s * run + wav * 0.3 * Math.sin(s * 11 + k * 2);
        if (bx < 2 || bx > W - 3 || by < 2 || by > H - 3) continue;
        var ai = ((by | 0) * W + (bx | 0)) * 3, gxi = Math.round(bx / CS), gyi = Math.round(by / CS), gi3 = (gyi * gw + gxi) * 3;
        var lr3 = acc[ai] * 0.5 + glow[gi3] * 2.2, lg3 = acc[ai + 1] * 0.5 + glow[gi3 + 1] * 2.2, lb3 = acc[ai + 2] * 0.5 + glow[gi3 + 2] * 2.2;
        var ll = 0.3 * lr3 + 0.59 * lg3 + 0.11 * lb3, bb = hI * life * bK * sz * (0.3 + ll / 45);
        if (bb > 2) bb = 2;
        var cr5 = (hr0 * 0.62 + lr3 * 0.8) * bb, cg5 = (hg0 * 0.62 + lg3 * 0.8) * bb, cb5 = (hb0 * 0.62 + lb3 * 0.8) * bb;
        var sw = sm(0, 0.35, v.hOpen * 1.2 - hash(k, 60)), rb = bR * (0.75 + 0.4 * sz);
        if (sw < 0.99) this.disc(bx, by, rb, rb, cr5 * (1 - sw), cg5 * (1 - sw), cb5 * (1 - sw), lBlob);
        if (sw > 0.01) { var rd = rb * (1.2 + 1.3 * sw * sz), dk = sw * 0.34; this.disc(bx, by, rd, rd * 1.12, cr5 * dk, cg5 * dk, cb5 * dk, lDrop); this.disc(bx - rd * 0.3, by - rd * 0.38, rb * 0.8, rb * 0.8, cr5 * sw * 0.7, cg5 * sw * 0.7, cb5 * sw * 0.7, lBlob); }
      }
    }

    // ---- texture: mist on the glass, on the coarse grid; where it lies the lamps behind it smear into soft light
    var mist = this.mist, tOn = v.tA * v.tL * (0.8 + 0.2 * sTex), kw = [v.k0, v.k1, v.k2, v.k3, v.k4, v.k5], T = this.tex;
    var mSpeck = 0, mStreak = 0, mGlow = 0, mR = 0, mG = 0, mB = 0;
    if (tOn > 0.003) {
      mist.fill(0);
      for (i = 0; i < 6; i++) if (kw[i] > 0.004) {
        var M = MIST[i], wk = kw[i], dx2 = tc * M[2], dy2 = tc * M[3], lo2 = M[4], hi2 = M[5] + 0.12 * v.tDepth;
        mSpeck += wk * M[6]; mStreak += wk * M[7]; mGlow += wk * M[10]; mR += wk * M[11]; mG += wk * M[12]; mB += wk * M[13];
        var bandY = 0.5 + 0.34 * Math.sin(tc * 0.11), sweepX = 0.5 * WH + 0.75 * WH * Math.sin(tc * 0.075);
        for (y = 0; y < gh; y++) for (x = 0; x < gw; x++) {
          var ux = x * CS / H, uy = y * CS / H, nz = tex(T, 256, ux * M[0] * 0.5 + dx2 + i * 0.37, uy * M[1] * 0.5 + dy2 + 0.3 * tex(T, 256, ux * 0.21 - dx2 * 0.5, uy * 0.21 + 0.61));
          var f = sm(lo2, hi2, nz);
          if (M[8]) { var bd = (uy - bandY) / 0.22; f = (0.25 + 0.75 * f) * Math.exp(-bd * bd); }
          if (M[9]) f *= 0.15 + 0.85 * sm(-0.5, 0.5, (ux - sweepX) * (Math.cos(tc * 0.075) > 0 ? -1 : 1) * 1.0 + 0.2);
          mist[y * gw + x] += wk * f;
        }
      }
      var pale = 0.25 + 0.75 * v.tTone; mR += (235 - mR) * pale * 0.6; mG += (235 - mG) * pale * 0.6; mB += (235 - mB) * pale * 0.6;
    }
    var mK = tOn * (0.7 + 0.5 * v.tDepth) * mGlow * 1.15, mAmb = tOn * 0.05 * (0.5 + 0.5 * v.tTone) * dim, mDark = tOn * (0.42 - 0.2 * v.tDepth);
    var fineS = (0.035 + tOn * mSpeck * 0.55 * (1.2 - 0.5 * v.tDepth)) / 127, fineK = (0.03 + tOn * mStreak * 0.55 * (1.2 - 0.5 * v.tDepth)) / 127;
    mR *= mAmb; mG *= mAmb; mB *= mAmb;

    // ---- pixels: sharp light through the pane, plus the soft light, plus the mist; then the room, grain, tone
    var speck = this.speck, streakT = this.strk, vig = this.vig, grain = this.grain, tone = this.tone;
    var gAmp = (1.0 + 5.2 * v.grain) / 127, goff = this.calm ? 0 : (Math.floor(t * 12) * 1877) % 4099, lift = 1.2 * v.grain + 9 * v.bleach, gk = dim * 0.9 + 0.1;
    var inv = 1 / CS, pi = 0, ao = 0, oo = 0, hasMist = tOn > 0.003;
    for (y = 0; y < H; y++) {
      var gy1 = Math.floor(y * inv), fy = (y - gy1 * CS) * inv, row = gy1 * gw, gxl = -1;
      var Ra = 0, Rb = 0, Ga = 0, Gb = 0, Ba = 0, Bb = 0, Ma = 0, Mb = 0;
      for (x = 0; x < W; x++, pi++, ao += 3, oo += 4) {
        var gx1 = (x * inv) | 0, fx = (x - gx1 * CS) * inv;
        if (gx1 !== gxl) {
          var a0 = (row + gx1) * 3, a1 = a0 + gw * 3; gxl = gx1;
          Ra = glow[a0] + (glow[a1] - glow[a0]) * fy; Rb = glow[a0 + 3] + (glow[a1 + 3] - glow[a0 + 3]) * fy;
          Ga = glow[a0 + 1] + (glow[a1 + 1] - glow[a0 + 1]) * fy; Gb = glow[a0 + 4] + (glow[a1 + 4] - glow[a0 + 4]) * fy;
          Ba = glow[a0 + 2] + (glow[a1 + 2] - glow[a0 + 2]) * fy; Bb = glow[a0 + 5] + (glow[a1 + 5] - glow[a0 + 5]) * fy;
          if (hasMist) { var m00 = row + gx1, m01 = m00 + gw; Ma = mist[m00] + (mist[m01] - mist[m00]) * fy; Mb = mist[m00 + 1] + (mist[m01 + 1] - mist[m00 + 1]) * fy; }
        }
        var fine = 1 + speck[pi] * fineS + streakT[pi] * fineK;
        var pr = acc[ao] * fine, pg = acc[ao + 1] * fine, pb = acc[ao + 2] * fine;
        var sr = Ra + (Rb - Ra) * fx, sg = Ga + (Gb - Ga) * fx, sb = Ba + (Bb - Ba) * fx;
        if (hasMist) {
          var mv = Ma + (Mb - Ma) * fx, mf2 = mv * fine * fine, keep = 1 - mDark * mv, sk = 1 + mK * mf2;
          pr = pr * keep + sr * sk + mR * mf2; pg = pg * keep + sg * sk + mG * mf2; pb = pb * keep + sb * sk + mB * mf2;
        } else { pr += sr; pg += sg; pb += sb; }
        var vg = vig[pi] * fd, gr = grain[pi + goff] * gAmp + lift;
        pr = (pr * gk + gr) * vg; pg = (pg * gk + gr) * vg; pb = (pb * gk + gr * 1.15) * vg;
        out[oo] = tone[pr < 0 ? 0 : pr > 510 ? 2040 : (pr * 4) | 0]; out[oo + 1] = tone[pg < 0 ? 0 : pg > 510 ? 2040 : (pg * 4) | 0]; out[oo + 2] = tone[pb < 0 ? 0 : pb > 510 ? 2040 : (pb * 4) | 0]; out[oo + 3] = 255;
      }
    }
  };

  // the three depths of the city: spacing along the way, speed, size range, height range above the ground,
  // how the heights bunch toward the ground, light, softness of the edge, ring, share of light mirrored below
  var LAYER = [
    { sp: 0.05, v: 0.30, r0: 0.011, r1: 0.026, y0: 0.012, y1: 0.2, yp: 1.8, I: 400, soft: 0.16, rim: 0.2, refl: 1.0, nd: 4 },
    { sp: 0.1, v: 0.62, r0: 0.032, r1: 0.07, y0: 0.05, y1: 0.46, yp: 1.25, I: 250, soft: 0.07, rim: 0.3, refl: 0.8, nd: 6 },
    { sp: 0.24, v: 1.15, r0: 0.085, r1: 0.15, y0: 0.14, y1: 0.66, yp: 1.0, I: 135, soft: 0.05, rim: 0.36, refl: 0.5, nd: 7 }
  ];
  var PALC = PAL.map(function (p) { return p.lamps.map(hex); }), PALA = PAL.map(function (p) { return hex(p.air); });

  if (NODE) module.exports = Painter; else root.SWPaint = Painter;
})(typeof self !== 'undefined' ? self : this);
