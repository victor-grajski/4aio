// The picture half of the toolkit (protocol 0.3), home direction: a slow liquid surface.
// Since proof 02 the surface flows faster (FLOW), and the texture part shows as a fine second
// surface drifting over the first.
// Every frame is a pure function of the time and the score, so the picture can be opened at any
// second. Nothing moves on the beat. Colour layers are bent by a slow flow; each voice is one
// kind of mark in that flow, and every setting eases across its glide exactly as the sound does.
(function (root) {
  'use strict';
  var P = (typeof module !== 'undefined' && module.exports) ? require('./protocol.js') : root;
  var TAU = 6.283185307179586;
  var FLOW = 1.7;   // how much faster the surface moves than it did in proof 02
  // second surface, one row per texture kind: [scale along, scale across, filaments, veil, r, g, b]
  var TEXV = [[0.6, 0.9, 0.05, 1.0, 150, 190, 210], [7, 7, 1.0, 0.0, 255, 240, 210], [0.5, 5, 0.8, 0.2, 190, 200, 215], [0.4, 1.6, 0.2, 0.9, 120, 200, 190], [0.8, 0.8, 0.0, 1.0, 220, 170, 200], [1.2, 2.5, 0.5, 0.6, 230, 230, 235]];

  function hash2(x, y, s) {
    var n = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
    n = (n ^ (n >>> 13)) | 0; n = Math.imul(n, 1274126177); n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }
  // tileable value noise texture, a few octaves, values 0..1
  function makeTex(size, baseCells, octaves, seed, fall) {
    var t = new Float32Array(size * size), amp = 1, sum = 0, cells = baseCells, o, x, y;
    for (o = 0; o < octaves; o++) {
      var lat = new Float32Array(cells * cells);
      for (y = 0; y < cells; y++) for (x = 0; x < cells; x++) lat[y * cells + x] = hash2(x, y, seed + o * 17);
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
  function hex(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }

  // One palette per pad voicing: [share of the layer stack, colour, softness of the seam after it]
  var PAL = [
    { name: 'deep sea', stops: [[.26, '#06131f', .05], [.14, '#0e5a63', .012], [.14, '#2a2a72', .05], [.06, '#7fd1b9', .008], [.17, '#0a2233', .04], [.05, '#f0654a', .01], [.05, '#e8d9b0', .03], [.13, '#0a3a44', .05]] },
    { name: 'ultramarine and cadmium', stops: [[.26, '#080a26', .05], [.16, '#2430c8', .012], [.10, '#6a35d6', .04], [.05, '#ff8a1e', .008], [.17, '#120b3a', .05], [.08, '#b9a4ff', .012], [.12, '#1a1f8a', .04], [.06, '#ffd9a8', .02]] },
    { name: 'magenta, viridian, lemon', stops: [[.24, '#170a1c', .05], [.14, '#c81e6e', .012], [.12, '#0e8f6c', .04], [.05, '#f6e75a', .008], [.20, '#2a1036', .05], [.09, '#f1d6e0', .012], [.10, '#116b5a', .04], [.06, '#ff5aa0', .02]] },
    { name: 'oxblood, ochre, acid', stops: [[.28, '#170406', .05], [.16, '#7d0f20', .012], [.12, '#c88a1a', .04], [.04, '#b6f000', .008], [.20, '#2b0a0c', .05], [.05, '#1fc8d8', .01], [.10, '#5a0a16', .04], [.05, '#f0d9a0', .02]] },
    { name: 'olive, cobalt, vermilion', stops: [[.25, '#0d1108', .05], [.15, '#5e6c20', .012], [.13, '#1e4fd6', .04], [.05, '#ea431d', .008], [.20, '#0a1230', .05], [.08, '#e9e3c9', .012], [.09, '#8a9a3a', .04], [.05, '#6fa0ff', .02]] }
  ];
  var LUTN = 1024;
  function buildLut(pal) {
    var lut = new Float32Array(LUTN * 3), st = pal.stops, n = st.length, pos = [], cols = [], i, k, acc = 0;
    for (i = 0; i < n; i++) { pos.push(acc); acc += st[i][0]; cols.push(hex(st[i][1])); }
    for (k = 0; k < LUTN; k++) {
      var x = k / LUTN, b = n - 1;
      for (i = 0; i < n; i++) if (x >= pos[i]) b = i;
      var nb = (b + 1) % n, end = b === n - 1 ? 1 : pos[b + 1], pb = (b + n - 1) % n;
      var c = cols[b], r = c[0], g = c[1], bl = c[2], w, m;
      w = st[b][2]; m = (x - (end - w)) / (2 * w);              // seam to the next layer
      if (m > 0) { m = m > 0.5 ? 0.5 : m; m = m * m * (3 - 2 * m); r += (cols[nb][0] - r) * m; g += (cols[nb][1] - g) * m; bl += (cols[nb][2] - bl) * m; }
      w = st[pb][2]; m = ((pos[b] + w) - x) / (2 * w);          // seam from the layer before
      if (m > 0) { m = m > 0.5 ? 0.5 : m; m = m * m * (3 - 2 * m); r += (cols[pb][0] - r) * m; g += (cols[pb][1] - g) * m; bl += (cols[pb][2] - bl) * m; }
      lut[k * 3] = r; lut[k * 3 + 1] = g; lut[k * 3 + 2] = bl;
    }
    return lut;
  }
  var TINT = [hex('#04070c'), hex('#12030a'), hex('#030c08'), hex('#0a0412')];

  // what each part's settings mean for the picture (numbers that can be eased)
  function vis(part, s, v) {
    if (part === 'kick') { v.kA = s.on * (0.55 + 0.45 * s.level / 8); v.kW = s.weight / 4; v.kD = s.drive / 4; }
    else if (part === 'bass') {
      v.bH = s.on * (0.35 + 0.65 * s.level / 8); v.bDepth = s.depth / 4; v.bDrift = s.drift / 3; v.bGrit = s.grit / 4; v.bTail = s.tail / 4;
      var t = TINT[s.note]; v.bTr = t[0]; v.bTg = t[1]; v.bTb = t[2];
    }
    else if (part === 'hats') { v.hB = s.on * (0.3 + 0.7 * s.level / 8); v.hDens = s.density / 4; v.hOpen = s.open / 4; v.hTone = s.tone / 4; v.hShuf = s.shuffle / 3; }
    else if (part === 'perc') {
      v.pB = s.on * (0.35 + 0.65 * s.level / 8); v.pHits = (s.hits - 1) / 8; v.pRot = s.rotate / 16; v.pLen = s.length / 4; v.pDec = s.decay / 3;
      v.pOff = 0.22 + 0.13 * s.timbre;
    }
    else if (part === 'line') { v.lB = s.on * (0.35 + 0.65 * s.level / 8); v.lCut = s.cutoff / 7; v.lReso = s.reso / 4; v.lDec = s.decay / 4; v.lDelay = s.delay / 4; }
    else if (part === 'pad') {
      v.padC = s.on * (0.45 + 0.55 * s.level / 8); v.padBright = s.bright / 5; v.padMotion = s.motion / 3;
      for (var i = 0; i < 5; i++) v['w' + i] = s.voicing === i ? 1 : 0;
    }
    else if (part === 'texture') {
      v.tB = s.on * (0.35 + 0.65 * s.level / 8); v.tTone = s.tone / 4; v.tMot = s.motion / 3; v.tDepth = s.depth / 4;
      var tv = TEXV[s.kind]; v.tSx = tv[0]; v.tSy = tv[1]; v.tFil = tv[2]; v.tVeil = tv[3]; v.tR = tv[4]; v.tG = tv[5]; v.tBl = tv[6];
    }
    else if (part === 'space') { v.rev = s.reverb / 4; v.sDelay = s.delay / 4; v.veil = s.filter < 3 ? (3 - s.filter) / 3 : 0; v.bleach = s.filter > 3 ? (s.filter - 3) / 3 : 0; v.duck = s.duck / 4; v.grain = s.noise / 4; }
    return v;
  }

  function Painter(W, H, data) {
    this.W = W; this.H = H; this.d = data;
    var i, x, y;
    this.CS = 8; this.gw = Math.ceil(W / this.CS) + 1; this.gh = Math.ceil(H / this.CS) + 1;
    this.gU = new Float32Array(this.gw * this.gh); this.gV = new Float32Array(this.gw * this.gh);
    this.gN = new Float32Array(this.gw * this.gh); this.gC = new Float32Array(this.gw * this.gh);
    this.TS = 512; this.t1 = makeTex(512, 6, 5, 11, 0.55); this.t3 = makeTex(256, 5, 2, 37, 0.45);
    this.luts = PAL.map(buildLut); this.lut = new Float32Array(LUTN * 3); this.lutB = new Float32Array(LUTN * 3);
    this.NV = 1024; this.vMass = new Float32Array(this.NV); this.vThread = new Float32Array(this.NV); this.vHat = new Float32Array(this.NV);
    this.ridge = new Float32Array(256); for (i = 0; i < 256; i++) { var r = 1 - Math.abs(2 * i / 255 - 1); this.ridge[i] = Math.pow(r, 40); }
    this.vig = new Float32Array(W * H);
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) { var dx = (x / W - 0.5) * 1.05, dy = (y / H - 0.5) * 1.15, q = dx * dx + dy * dy; this.vig[y * W + x] = 1 - 0.55 * q * q * 4 - 0.25 * q; }
    this.grain = new Int8Array(W * H + 4099); for (i = 0; i < this.grain.length; i++) this.grain[i] = Math.round((hash2(i, 7, 3) + hash2(i, 13, 5) - 1) * 127);
    this.tone = new Uint8ClampedArray(1024); for (i = 0; i < 1024; i++) { var u = i / 4 / 255; u = u > 1 ? 1 : u; var s = u * u * (3 - 2 * u); this.tone[i] = 255 * Math.pow(u * 0.55 + s * 0.45, 0.8); }
    this.lumRow = new Float32Array(W);
    this.vA = {}; this.vB = {}; this.v = {};
    this.calm = false;
    this.prep();
  }
  Painter.PAL = PAL;

  // per-frame data baked beside the audio: slow envelopes of the voices, 30 a second
  Painter.dataFrom = function (score, baked) {
    var c = score.clock, stepSec = 60 / c.bpm / c.stepsPerBeat, spp = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
    return { glides: P.glidesFromScore(score), phraseSec: stepSec * spp, phrases: c.phrases, fps: baked.fps, nm: baked.nm, scale: baked.scale, m: baked.meters };
  };

  Painter.prototype.meter = function (ch, f) { var d = this.d, n = d.m.length / d.nm; if (f < 0) f = 0; if (f >= n) f = n - 1; return d.m[f * d.nm + ch] / 255 * d.scale[ch]; };

  // smooth the baked envelopes once: the picture answers the voices softly, never per hit
  Painter.prototype.prep = function () {
    var d = this.d, n = d.m.length / d.nm, f, self = this;
    function follow(ch, up, down) {
      var out = new Float32Array(n), slow = new Float32Array(n), e = 0, s = 0, ku = 1 - Math.exp(-1 / (up * d.fps)), kd = 1 - Math.exp(-1 / (down * d.fps)), ks = 1 - Math.exp(-1 / (4 * d.fps));
      for (f = 0; f < n; f++) { var x = self.meter(ch, f); e += (x - e) * (x > e ? ku : kd); s += (e - s) * ks; out[f] = e; slow[f] = s; }
      for (f = 0; f < n; f++) { var rel = out[f] / (slow[f] + 1e-5); out[f] = rel > 2 ? 2 : rel; }   // relative swell around 1
      return out;
    }
    this.eDuck = follow(0, 0.7, 1.4); this.eHat = follow(2, 0.6, 1.2); this.ePerc = follow(3, 0.6, 1.2); this.eLine = follow(4, 0.6, 1.2);
    this.eTex = d.nm > 8 ? follow(8, 0.8, 1.6) : null;
    var pitch = new Float32Array(n), p = this.meter(5, 0), kp = 1 - Math.exp(-1 / (2.5 * d.fps));
    for (f = 0; f < n; f++) { p += (this.meter(5, f) - p) * kp; pitch[f] = p; }
    this.ePitch = pitch;
    // flow time: the surface moves faster when more is playing; integrate once so any second can be opened
    var total = d.phrases * d.phraseSec + 12, N = Math.ceil(total / 0.5) + 2, acc = 0;
    this.tau = new Float32Array(N);
    for (f = 0; f < N; f++) { this.tau[f] = acc; var v = this.visAt(f * 0.5); acc += 0.5 * FLOW * (0.3 + 0.45 * v.kA + 0.2 * v.padMotion * v.padC + 0.15 * v.hB + 0.1 * v.bH); }
  };
  Painter.prototype.env = function (arr, t) { var x = t * this.d.fps, i = Math.floor(x), fr = x - i, n = arr.length; if (i < 0) return arr[0]; if (i >= n - 1) return arr[n - 1]; return arr[i] + (arr[i + 1] - arr[i]) * fr; };

  Painter.prototype.visAt = function (t) {
    var d = this.d, ph = Math.floor(t / d.phraseSec), fr = t / d.phraseSec - ph, v = this.v, a = this.vA, b = this.vB, names = P.PART_NAMES, i, k;
    if (ph < 0) { ph = 0; fr = 0; } if (ph >= d.phrases) { ph = d.phrases - 1; fr = 1; }
    var G = d.glides[ph];
    for (i = 0; i < names.length; i++) {
      var g = G[names[i]], e = g.g0 >= 1 ? 1 : P.ease(g.g0 + (g.g1 - g.g0) * fr);
      for (k in a) delete a[k]; for (k in b) delete b[k];
      vis(names[i], g.from, a); vis(names[i], g.to, b);
      for (k in a) v[k] = a[k] + (b[k] - a[k]) * e;
    }
    return v;
  };

  function sm(a, b, x) { var t = (x - a) / (b - a); if (t <= 0) return 0; if (t >= 1) return 1; return t * t * (3 - 2 * t); }

  // Draw the frame for time t (seconds) into an RGBA byte array. fade 0..1 darkens (used for the tail).
  Painter.prototype.draw = function (out, t, fade) {
    var W = this.W, H = this.H, v = this.visAt(t), i, k, x, y;
    var ti = t / 0.5, t0 = Math.floor(ti), tn = this.tau.length;
    var tau = t0 >= tn - 1 ? this.tau[tn - 1] : this.tau[t0] + (this.tau[t0 + 1] - this.tau[t0]) * (ti - t0);
    if (this.calm) tau *= 0.35;
    var eDuck = this.env(this.eDuck, t), eHat = this.env(this.eHat, t), ePerc = this.env(this.ePerc, t), eLine = this.env(this.eLine, t), pitch = this.env(this.ePitch, t);
    var eTex = this.eTex ? this.env(this.eTex, t) : 1;
    if (this.calm) { eDuck = 1; eHat = 1; ePerc = 1; eLine = 1; eTex = 1; }

    // ---- colours: blend the palettes, set how much colour, how bright, how crisp
    var lut = this.lut, lb = this.lutB, w = [v.w0, v.w1, v.w2, v.w3, v.w4], L = this.luts;
    var sat = 0.12 + 0.88 * v.padC, gain = (0.62 + 0.3 * v.padBright) * (0.8 + 0.2 * v.padC);
    for (k = 0; k < LUTN * 3; k += 3) {
      var r = 0, g = 0, b = 0;
      for (i = 0; i < 5; i++) if (w[i] > 0.001) { r += w[i] * L[i][k]; g += w[i] * L[i][k + 1]; b += w[i] * L[i][k + 2]; }
      var lum = 0.3 * r + 0.59 * g + 0.11 * b;
      // with little pad the layers fall back to a cool slate monochrome
      lb[k] = (lum * 0.86 + (r - lum * 0.86) * sat) * gain; lb[k + 1] = (lum * 0.95 + (g - lum * 0.95) * sat) * gain; lb[k + 2] = (lum * 1.12 + (b - lum * 1.12) * sat) * gain;
    }
    // seams: crisp with a full kick, mist without one; more reverb softens them too
    var blur = Math.round((1 - v.kA) * 46 + v.rev * 10 + 2), pass, src = lb, dst = lut, tmp;
    for (pass = 0; pass < 2; pass++) {
      for (var ch = 0; ch < 3; ch++) {
        var acc = 0;
        for (k = -blur; k <= blur; k++) acc += src[((k + LUTN) % LUTN) * 3 + ch];
        for (k = 0; k < LUTN; k++) { dst[k * 3 + ch] = acc / (2 * blur + 1); acc += src[((k + blur + 1) % LUTN) * 3 + ch] - src[((k - blur + LUTN) % LUTN) * 3 + ch]; }
      }
      tmp = src; src = dst; dst = tmp;
    }
    lut = src;

    // ---- 1D profiles along the warped vertical axis (index 0..NV covers -0.25..1.25)
    var NV = this.NV, vMass = this.vMass, vThread = this.vThread, vHat = this.vHat;
    var breath = (eDuck - 1) * 0.012 * (0.3 + v.duck) * (this.calm ? 0 : 1);
    var edge = 1.02 - v.bH * (0.2 + 0.3 * v.bDepth) + breath, soft = 0.03 + 0.11 * v.bTail + 0.05 * v.rev;
    var y0 = 0.6 - pitch * 0.34, tw = 0.0035 + 0.006 * v.lDec, core = 1 + 2.2 * v.lReso, nEcho = Math.round(v.lDelay * 3), eGap = 0.022 + 0.03 * v.sDelay;
    var lI = v.lB * (0.72 + 0.28 * eLine);
    var hatLow = 0.3 + 0.38 * v.hOpen;
    for (k = 0; k < NV; k++) {
      var yy = k / NV * 1.5 - 0.25;
      vMass[k] = sm(edge - soft, edge + soft, yy) * (v.bH > 0.001 ? 1 : 0) * Math.min(1, v.bH * 3);
      var th = 0, dd = (yy - y0) / tw;
      th = Math.exp(-dd * dd * core) + 0.22 * Math.exp(-dd * dd / 40);
      for (i = 1; i <= nEcho; i++) { dd = (yy - y0 - i * eGap) / tw; th += Math.pow(0.5, i) * (Math.exp(-dd * dd * core) + 0.2 * Math.exp(-dd * dd / 40)); dd = (yy - y0 + i * eGap * 0.6) / tw; th += Math.pow(0.4, i) * 0.5 * Math.exp(-dd * dd * core); }
      vThread[k] = th * lI;
      vHat[k] = (1 - sm(hatLow - 0.18, hatLow + 0.12, yy)) * sm(-0.2, 0.06, yy + 0.1);
    }
    // thread colour: ember red to pale gold with the filter
    var hc = v.lCut, lr = 215 + 40 * hc, lg = 40 + 190 * hc * hc + 30 * hc, lbl = 22 + 150 * hc * hc * hc;
    // hat thread colour: warm grey to icy white
    var hr = 150 + 80 * v.hTone, hg = 150 + 95 * v.hTone, hb = 140 + 115 * v.hTone, hI = v.hB * (0.7 + 0.3 * eHat) * 0.9;
    var pI = v.pB * (0.72 + 0.28 * ePerc), pThr = 0.72 - 0.1 * v.pHits, pEdge = 0.03 + 0.06 * v.pDec;

    // ---- the flow, on a coarse grid
    var CS = this.CS, gw = this.gw, gh = this.gh, gU = this.gU, gV = this.gV, gN = this.gN, gC = this.gC, t3 = this.t3;
    var rest = 0.55 + 0.45 * v.padMotion + 0.25 * v.bDrift * v.bH, A1 = 0.17 * rest, A2 = 0.075 * rest;
    var cs = 3.2 + 3.2 * v.pLen, cox = v.pRot * 3.7 + tau * 0.004, coy = v.pRot * 1.9;
    for (y = 0; y < gh; y++) for (x = 0; x < gw; x++) {
      var px = x * CS / H, py = y * CS / H;
      var a1x = Math.sin(py * 2.1 + tau * 0.11 + 1.3) + 0.5 * Math.sin(py * 4.3 - tau * 0.07 + px * 1.7);
      var a1y = Math.sin(px * 1.9 - tau * 0.09 + 0.7) + 0.5 * Math.sin(px * 3.7 + tau * 0.13 + py * 2.3);
      var qx = px + A1 * a1x, qy = py + A1 * 0.5 * a1y;
      var a2x = Math.sin(qy * 3.3 + tau * 0.17) + 0.5 * Math.sin(qx * 5.1 - tau * 0.21 + 2.0);
      var a2y = Math.sin(qx * 2.9 + tau * 0.15 + 4.0) + 0.5 * Math.sin(qy * 6.1 + tau * 0.19);
      var U = qx + A2 * a2x + tau * 0.012, V = qy + A2 * 0.6 * a2y;
      var gi = y * gw + x;
      gU[gi] = U; gV[gi] = V;
      gN[gi] = tex(t3, 256, U * 0.23 + 0.31, V * 0.37 + tau * 0.003);
      gC[gi] = tex(t3, 256, U * cs * 0.4 + cox, V * cs * 0.62 + coy + 0.5);
    }

    // ---- pixels
    var t1 = this.t1, TS = this.TS, TM = TS - 1, ridge = this.ridge, vig = this.vig, grain = this.grain, tone = this.tone, lumRow = this.lumRow;
    var bands = 1.55 - 0.45 * v.kW, hf = 15 + 16 * v.hDens, wav = 0.006 * v.hShuf, contrast = 1 + 0.25 * v.kD;
    var veil = v.veil, bleach = v.bleach, fd = fade == null ? 1 : fade;
    var gAmp = (1.6 + 5 * v.grain) / 127, goff = this.calm ? 0 : (Math.floor(t * 12) * 1877) % 4099;
    var massDark = 0.9 - 0.25 * bleach, grit = 0.1 + 0.5 * v.bGrit, emb = 0.55 * v.kA + 0.15;
    var tI = (v.tB || 0) * (0.7 + 0.3 * eTex), tsx = v.tSx || 1, tsy = v.tSy || 1, tdr = tau * (0.006 + 0.016 * (v.tMot || 0));
    var tVeil = (v.tVeil || 0) * (0.6 + 0.4 * (v.tDepth || 0)) * 0.42 * tI, tFil = (v.tFil || 0) * (1.1 - 0.6 * (v.tDepth || 0)) * 0.6 * tI;
    var tw2 = 0.35 + 0.65 * (v.tTone || 0), tcr = (v.tR || 0) + (255 - (v.tR || 0)) * tw2 * 0.6, tcg = (v.tG || 0) + (255 - (v.tG || 0)) * tw2 * 0.6, tcb = (v.tBl || 0) + (255 - (v.tBl || 0)) * tw2 * 0.6;
    var inv = 1 / CS, o = 0, pi = 0;
    for (y = 0; y < H; y++) {
      var gy = Math.floor(y * inv), fy = (y - gy * CS) * inv, row = gy * gw;
      var gxl = -1, Ua = 0, Ub = 0, Va = 0, Vb = 0, Na = 0, Nb = 0, Ca = 0, Cb = 0;
      for (x = 0; x < W; x++, o += 4, pi++) {
        var gx = (x * inv) | 0, fx = (x - gx * CS) * inv;
        if (gx !== gxl) {
          var g00 = row + gx, g01 = g00 + gw; gxl = gx;
          Ua = gU[g00] + (gU[g01] - gU[g00]) * fy; Ub = gU[g00 + 1] + (gU[g01 + 1] - gU[g00 + 1]) * fy;
          Va = gV[g00] + (gV[g01] - gV[g00]) * fy; Vb = gV[g00 + 1] + (gV[g01 + 1] - gV[g00 + 1]) * fy;
          Na = gN[g00] + (gN[g01] - gN[g00]) * fy; Nb = gN[g00 + 1] + (gN[g01 + 1] - gN[g00 + 1]) * fy;
          Ca = gC[g00] + (gC[g01] - gC[g00]) * fy; Cb = gC[g00 + 1] + (gC[g01 + 1] - gC[g00 + 1]) * fy;
        }
        var Up = Ua + (Ub - Ua) * fx, Vp = Va + (Vb - Va) * fx, n0 = Na + (Nb - Na) * fx, nc = Ca + (Cb - Ca) * fx;
        // fine paint texture, stretched along the flow
        var tx = Up * 0.55 * TS, ty = Vp * 2.6 * TS, ix = Math.floor(tx), iy = Math.floor(ty), ax = tx - ix, ay = ty - iy;
        var i0 = ((iy & TM) * TS) + (ix & TM), i1 = ((iy & TM) * TS) + ((ix + 1) & TM), i2 = (((iy + 1) & TM) * TS) + (ix & TM), i3 = (((iy + 1) & TM) * TS) + ((ix + 1) & TM);
        var n1 = t1[i0] + (t1[i1] - t1[i0]) * ax + (t1[i2] - t1[i0]) * ay + (t1[i0] - t1[i1] - t1[i2] + t1[i3]) * ax * ay;
        // the layer stack
        var h = Vp * bands + (n0 - 0.5) * 1.7 + (n1 - 0.5) * 0.04 + tau * 0.0035;
        h -= Math.floor(h);
        var li = (h * LUTN) | 0; li *= 3;
        var pr = lut[li], pg = lut[li + 1], pb = lut[li + 2];
        var tex1 = 0.9 + 0.2 * n1;
        pr *= tex1; pg *= tex1; pb *= tex1;
        // perc: cells of another colour opening in the layers
        if (pI > 0.002) {
          var cm = (nc - pThr) / pEdge;
          if (cm > 0) {
            cm = cm > 1 ? 1 : cm; cm = cm * cm * (3 - 2 * cm) * pI;
            var h2 = h + v.pOff + (nc - pThr) * 1.4; h2 -= Math.floor(h2); var l2 = ((h2 * LUTN) | 0) * 3;
            pr += (lut[l2] * 1.25 + 14 - pr) * cm; pg += (lut[l2 + 1] * 1.25 + 14 - pg) * cm; pb += (lut[l2 + 2] * 1.25 + 14 - pb) * cm;
          }
        }
        // bass: the dark mass
        var vk = ((Vp + (n0 - 0.5) * (0.1 + 0.22 * v.bDrift) + 0.25) * (NV / 1.5)) | 0; if (vk < 0) vk = 0; else if (vk >= NV) vk = NV - 1;
        var ms = vMass[vk];
        if (ms > 0.002) { var md = ms * massDark, gt = 1 + (n1 - 0.5) * grit * 2; gt *= 2.2 + 3.2 * n0; pr = pr * (1 - md) + v.bTr * md * gt; pg = pg * (1 - md) + v.bTg * md * gt; pb = pb * (1 - md) + v.bTb * md * gt; }
        // ridge light along the seams (paint has thickness)
        var lumP = 0.3 * pr + 0.59 * pg + 0.11 * pb, rim = y === 0 ? 0 : (lumP - lumRow[x]) * emb; lumRow[x] = lumP;
        if (rim > 1.5) rim = rim > 27.5 ? 26 : rim - 1.5; else if (rim < -1.5) rim = rim < -27.5 ? -26 : rim + 1.5; else rim = 0;
        pr += rim; pg += rim; pb += rim;
        // line: one glowing thread and its echoes
        var vl = ((Vp + (n0 - 0.5) * 0.07 + 0.25) * (NV / 1.5)) | 0; if (vl < 0) vl = 0; else if (vl >= NV) vl = NV - 1;
        var thv = vThread[vl];
        if (thv > 0.003) { thv *= 0.75 + 0.5 * n1; pr += lr * thv; pg += lg * thv; pb += lbl * thv; }
        // hats: fine threads riding the flow
        if (hI > 0.002) {
          var hz = vHat[vk];
          if (hz > 0.01) {
            var hn = tex(t3, 256, Up * 0.31 + 0.7, (Vp + wav * Math.sin(Up * 46)) * hf * 0.11 + n0 * 0.6);
            var rd = ridge[(hn * 255) | 0] * hz * hI * (0.3 + 1.4 * n0);
            pr += hr * rd; pg += hg * rd; pb += hb * rd;
          }
        }
        // texture: a fine second surface drifting over the first
        if (tI > 0.002) {
          var n2 = tex(t1, 512, Up * tsx * 0.5 + tdr, Vp * tsy * 0.5 - tdr * 0.7 + n0 * 0.15);
          var tvl = n2 < 0.5 ? 0 : n2 > 0.72 ? 1 : (n2 - 0.5) / 0.22; tvl = tvl * tvl * (3 - 2 * tvl) * tVeil;
          var tfl = ridge[(n2 * 255) | 0] * tFil, ta = tvl + tfl;
          pr += (tcr - pr * 0.5) * ta; pg += (tcg - pg * 0.5) * ta; pb += (tcb - pb * 0.5) * ta;
        }
        // the room: veil, bleach, vignette, grain
        if (contrast !== 1) { pr = (pr - 60) * contrast + 60; pg = (pg - 60) * contrast + 60; pb = (pb - 60) * contrast + 60; }
        if (veil > 0.001) { var lv = 0.3 * pr + 0.59 * pg + 0.11 * pb, dv = 1 - 0.5 * veil, sv = 0.55 * veil; pr = (pr + (lv * 0.9 - pr) * sv) * dv; pg = (pg + (lv * 0.96 - pg) * sv) * dv; pb = (pb + (lv * 1.08 - pb) * sv) * dv; }
        if (bleach > 0.001) { var bq = 0.42 * bleach; pr += (212 - pr) * bq; pg += (208 - pg) * bq; pb += (200 - pb) * bq; }
        var vg = vig[pi] * fd, gr = grain[pi + goff] * gAmp;
        pr = (pr + gr) * vg; pg = (pg + gr) * vg; pb = (pb + gr) * vg;
        out[o] = tone[pr < 0 ? 0 : pr > 255 ? 1020 : (pr * 4) | 0]; out[o + 1] = tone[pg < 0 ? 0 : pg > 255 ? 1020 : (pg * 4) | 0]; out[o + 2] = tone[pb < 0 ? 0 : pb > 255 ? 1020 : (pb * 4) | 0]; out[o + 3] = 255;
      }
    }
  };

  function tex(t, S, u, v) {
    var x = u * S, y = v * S, ix = Math.floor(x), iy = Math.floor(y), ax = x - ix, ay = y - iy, M = S - 1;
    var a = t[(iy & M) * S + (ix & M)], b = t[(iy & M) * S + ((ix + 1) & M)], c = t[((iy + 1) & M) * S + (ix & M)], d = t[((iy + 1) & M) * S + ((ix + 1) & M)];
    return a + (b - a) * ax + (c - a) * ay + (a - b - c + d) * ax * ay;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = Painter; else self.SWPaint = Painter;
})(typeof module !== 'undefined' && module.exports ? module.exports : (self.SW = self.SW || {}));
