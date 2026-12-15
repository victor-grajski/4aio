// Painter (protocol 0.3), direction "cut glass".
// A dark wall of hard-edged facets. Every facet is a small flat window onto one slow field of
// coloured light behind the wall, and every facet bends that field its own way, so streaks of
// light cross the planes in different directions and are cut off at the seams. Nothing flows:
// the planes stay where they are (they only shift a little) and brighten and dim in turn.
// Every frame is a pure function of the time and the score.
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var P = NODE ? require('../../src/protocol.js') : root.SW;
  var TAU = 6.283185307179586;
  var EN = 256, EM = EN - 1;          // the light field behind the glass is a 256 x 256 torus
  var NCLS = 64;                      // twinkle classes for corner glints and dust

  function hash2(x, y, s) {
    var n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
    n = (n ^ (n >>> 13)) | 0; n = Math.imul(n, 1274126177); n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {          // smooth value noise, 0..1
    var x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    var a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }
  function sstep(a, b, x) { var u = (x - a) / (b - a); u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); }
  function hex(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }

  // One set of lamps per pad voicing: the ground behind everything, a broad lamp, a second lamp,
  // a thin strong accent, small pale highlights, and the colour of the light the seams catch.
  var PAL = [
    ['#04100f', '#0e8f68', '#1d57a8', '#f6a21e', '#e6f6ea', '#bfeedd'],   // 0 open fifths: bottle green, steel blue, amber
    ['#06071c', '#1f45e0', '#cf3f93', '#ffd070', '#f3ecff', '#c9d2ff'],   // 1 minor: sapphire, rose, pale gold
    ['#0d0618', '#8440d0', '#12a08c', '#f4e23c', '#fff4dc', '#e3ccff'],   // 2 minor seventh: amethyst, sea green, citrine
    ['#160406', '#c81a36', '#c9801a', '#b4f000', '#58e2f2', '#ffc9b0'],   // 3 flat-second cluster: garnet, dark amber, uranium green, cold cyan
    ['#0b0806', '#cc6428', '#2148cc', '#f2e8d2', '#ff6a48', '#ffd9b8']    // 4 minor add nine: copper, cobalt, pearl, vermilion
  ].map(function (p) { var o = []; p.forEach(function (h) { var c = hex(h); o.push(c[0], c[1], c[2]); }); return o; });
  // tint of the deep panes, by bass note
  var DEEP = [[16, 30, 128], [118, 16, 46], [10, 86, 78], [84, 26, 132]];
  // which light the hatched fields take, by perc timbre: weights on [broad lamp, second lamp, accent, highlight, white]
  var TIMB = [[1, 0, 0, 0, 0.1], [0.1, 1, 0, 0, 0.1], [0, 0, 0.1, 1, 0.2], [0, 0.1, 1, 0.1, 0], [0, 0, 0, 0.3, 1]];
  // the frost, by texture kind: [haze, dust, scratches, tide, inner light, rime, r, g, b]
  var TEXK = [
    [1.0, 0.05, 0.0, 0.15, 0.2, 0.0, 150, 188, 210],    // 0 air: whole planes mist over and clear
    [0.1, 1.0, 0.1, 0.0, 0.0, 0.15, 255, 238, 205],     // 1 dust: pits in the glass that catch the light
    [0.0, 0.1, 1.0, 0.1, 0.0, 0.1, 196, 206, 222],      // 2 metal: fine parallel scratches, a direction per plane
    [0.2, 0.0, 0.1, 1.0, 0.1, 0.1, 120, 206, 190],      // 3 tide: a broad pale band of planes climbing the wall
    [0.2, 0.0, 0.0, 0.1, 1.0, 0.0, 228, 172, 206],      // 4 choir: a soft light inside each plane, angular
    [0.1, 0.1, 0.0, 0.2, 0.1, 1.0, 232, 232, 238]       // 5 swell: rime growing in from the seams
  ];
  var BSCALE = [0.11, 0.17, 0.25, 0.36, 0.5];           // size of the deep regions by bass motion
  var PPITCH = [1, 0.8, 0.64, 0.5, 0.4];                // pitch of the hatching by perc length

  // what each part's settings mean for the picture (numbers that can be eased)
  function vis(part, s, v) {
    var i, a;
    if (part === 'kick') { v.kOn = s.on; v.kCut = 0.3 + 0.7 * s.on * (0.45 + 0.55 * s.level / 8); v.kSeam = s.on * (0.4 + 0.6 * s.level / 8); v.kSize = 0.76 + 0.14 * s.weight; v.kDrive = s.drive / 4; v.kTone = s.tone / 4; }
    else if (part === 'bass') {
      v.bA = s.on * (0.45 + 0.55 * s.level / 8); v.bCover = 0.3 + 0.085 * s.depth; v.bDrift = s.drift / 3; v.bGrit = s.grit / 4; v.bTail = s.tail / 4; v.bScale = BSCALE[s.motion];
      a = DEEP[s.note]; v.bR = a[0]; v.bG = a[1]; v.bB = a[2];
    }
    else if (part === 'hats') { v.hB = s.on * (0.35 + 0.65 * s.level / 8); v.hDens = 0.16 + 0.2 * s.density; v.hOpen = s.open / 4; v.hTone = s.tone / 4; v.hShuf = s.shuffle / 3; }
    else if (part === 'perc') {
      v.pB = s.on * (0.4 + 0.6 * s.level / 8); v.pFrac = 0.07 + 0.036 * (s.hits - 1); v.pRot = s.rotate / 16; v.pPitch = PPITCH[s.length]; v.pDec = s.decay / 3;
      a = TIMB[s.timbre]; for (i = 0; i < 5; i++) v['pT' + i] = a[i];
    }
    else if (part === 'line') { v.lB = s.on * (0.4 + 0.6 * s.level / 8); v.lCut = s.cutoff / 7; v.lReso = s.reso / 4; v.lDec = s.decay / 4; v.lLen = s.length / 6; v.lDelay = s.delay; }
    else if (part === 'pad') {
      v.dOn = s.on; v.dC = s.on * (0.45 + 0.55 * s.level / 8); v.dBright = s.bright / 5; v.dMotion = s.motion / 3;
      a = PAL[s.voicing]; for (i = 0; i < 18; i++) v['c' + i] = a[i];
    }
    else if (part === 'space') { v.sRev = s.reverb / 4; v.sDelay = s.delay / 4; v.sVeil = s.filter < 3 ? (3 - s.filter) / 3 : 0; v.sBleach = s.filter > 3 ? (s.filter - 3) / 3 : 0; v.sDuck = s.duck / 4; v.sNoise = s.noise / 4; }
    else if (part === 'texture') {
      v.tB = s.on * (0.3 + 0.7 * s.level / 8); v.tTone = s.tone / 4; v.tMot = s.motion / 3; v.tDepth = s.depth / 4;
      a = TEXK[s.kind]; for (i = 0; i < 9; i++) v['tK' + i] = a[i];
    }
    return v;
  }

  // a soft bar of light on the torus
  function addBar(arr, cx, cy, len, wid, ang, amp, hard) {
    var ca = Math.cos(ang), sa = Math.sin(ang), x, y;
    for (y = 0; y < EN; y++) {
      var dy = y - cy; dy -= EN * Math.round(dy / EN);
      for (x = 0; x < EN; x++) {
        var dx = x - cx; dx -= EN * Math.round(dx / EN);
        var u = (dx * ca + dy * sa) / len, w = (-dx * sa + dy * ca) / wid, q = u * u + w * w;
        if (q > 9) continue;
        var f = hard ? Math.exp(-q * q * 0.7) : Math.exp(-q);
        arr[y * EN + x] += amp * f;
      }
    }
  }

  function Painter(W, H, data) {
    this.W = W; this.H = H; this.d = data; this.calm = false;
    var i, k, x, y, un = H / 360; this.un = un;
    // the field of light behind the glass: four lamps as weights, coloured each frame
    var eA = this.eA = new Float32Array(EN * EN), eB = this.eB = new Float32Array(EN * EN), eC = this.eC = new Float32Array(EN * EN), eD = this.eD = new Float32Array(EN * EN);
    for (k = 0; k < 4; k++) addBar(eA, hash2(k, 1, 11) * EN, hash2(k, 2, 11) * EN, 30 + 38 * hash2(k, 3, 11), 11 + 13 * hash2(k, 4, 11), hash2(k, 5, 11) * 3.14, 0.6 + 0.45 * hash2(k, 6, 11), 0);
    for (k = 0; k < 4; k++) addBar(eB, hash2(k, 1, 23) * EN, hash2(k, 2, 23) * EN, 24 + 28 * hash2(k, 3, 23), 6 + 8 * hash2(k, 4, 23), hash2(k, 5, 23) * 3.14, 0.65 + 0.5 * hash2(k, 6, 23), 0);
    for (k = 0; k < 6; k++) addBar(eC, hash2(k, 1, 37) * EN, hash2(k, 2, 37) * EN, 18 + 30 * hash2(k, 3, 37), 2.4 + 2.8 * hash2(k, 4, 37), hash2(k, 5, 37) * 3.14, 0.9 + 0.5 * hash2(k, 6, 37), 1);
    for (k = 0; k < 9; k++) addBar(eD, hash2(k, 1, 51) * EN, hash2(k, 2, 51) * EN, 5 + 12 * hash2(k, 3, 51), 1.4 + 1.6 * hash2(k, 4, 51), hash2(k, 5, 51) * 3.14, 1.0 + 0.7 * hash2(k, 6, 51), 1);
    this.env = new Int32Array(EN * EN);
    // per pixel: a fixed sub-texel jitter (the grain of the glass itself) packed with a dust value
    this.dit = new Int32Array(W * H);
    for (i = 0; i < W * H; i++) this.dit[i] = (Math.floor(hash2(i, 3, 91) * 256)) | (Math.floor(hash2(i, 5, 93) * 256) << 8) | (Math.floor(hash2(i, 9, 95) * 65536) << 16);
    this.grain = new Int8Array(65536); for (i = 0; i < 65536; i++) this.grain[i] = Math.round((hash2(i, 7, 3) + hash2(i, 13, 5) - 1) * 127);
    // rime texture (0..255) and a line of scratches
    var fro = this.fro = new Uint8Array(65536);
    for (y = 0; y < 256; y++) for (x = 0; x < 256; x++) {
      var n = 0, amp = 1, fq = 8, sum = 0;
      for (k = 0; k < 4; k++) { var px = x / 256 * fq, py = y / 256 * fq, x0 = Math.floor(px), y0 = Math.floor(py), tx = px - x0, ty = py - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        var a = hash2(x0 % fq, y0 % fq, 60 + k), b = hash2((x0 + 1) % fq, y0 % fq, 60 + k), c = hash2(x0 % fq, (y0 + 1) % fq, 60 + k), d = hash2((x0 + 1) % fq, (y0 + 1) % fq, 60 + k);
        n += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty); sum += amp; amp *= 0.6; fq *= 2; }
      fro[y * 256 + x] = Math.round(255 * n / sum);
    }
    var scr = this.scr = new Float32Array(1024);
    for (i = 0; i < 1024; i++) { var s1 = hash2(i, 1, 71), s2 = hash2(i >> 2, 2, 71), s3 = hash2(i >> 4, 3, 71); scr[i] = Math.pow(s1, 14) * 0.5 + Math.pow(s2, 9) * 0.3 + s3 * s3 * 0.06; }
    // per-frame tables
    this.seamL = new Float32Array(260); this.grooveL = new Float32Array(260); this.rimeL = new Float32Array(260); this.coreL = new Float32Array(260);
    this.glintL = new Float32Array(260); this.runL = new Float32Array(260); this.beamL = new Float32Array(516); this.hatchL = new Float32Array(260);
    this.toneL = new Uint8ClampedArray(1028); this.twG = new Float32Array(NCLS); this.twD = new Float32Array(NCLS);
    // cells: the smallest facets decide how many there can be
    var minSize = 64 * un * 0.74, mc = (Math.ceil(W / minSize) + 5) * (Math.ceil(H / minSize) + 5); this.maxCells = mc;
    var F = Float32Array, c1 = ['sx', 'sy', 'sw', 'cnx', 'cny', 'cof', 'cB', 'sink'], f1 = ['fau', 'fav', 'm00', 'm01', 'm10', 'm11', 'fbr', 'ftr', 'ftg', 'ftb', 'fgx', 'fgy', 'fy0', 'fsl', 'fbm', 'fpw', 'h1x', 'h1y', 'h2x', 'h2y', 'hcr', 'qx', 'qy', 'qs', 'fco', 'fbs'];
    for (i = 0; i < c1.length; i++) this[c1[i]] = new F(mc);
    for (i = 0; i < f1.length; i++) this[f1[i]] = new F(mc * 2);
    this.hcl = new Int32Array(mc);
    this.nc = new Int32Array(9); this.nx = new F(9); this.ny = new F(9); this.nw = new F(9); this.inv = new F(81); this.pairB = new F(81);
    this.xb = new Int32Array(Math.ceil(W / minSize) + 8); this.yb = new Int32Array(Math.ceil(H / minSize) + 8);
    this.v = {};
    this.prep();
    // run the drawing a few times now, so the first frames the page asks for are as quick as the later ones
    var warm = new Uint8ClampedArray(W * H * 4), total = data.phrases * data.phraseSec;
    for (i = 0; i < 6; i++) this.draw(warm, total * (0.08 + 0.17 * (i % 5)), 1);
  }

  // What the page hands the painter.
  Painter.dataFrom = function (score, baked) {
    var c = score.clock, stepSec = 60 / c.bpm / c.stepsPerBeat, spp = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
    return { glides: P.glidesFromScore(score), phraseSec: stepSec * spp, phrases: c.phrases, fps: baked.fps, nm: baked.nm, scale: baked.scale, m: baked.meters };
  };

  Painter.prototype.meter = function (ch, f) { var d = this.d, n = d.m.length / d.nm; if (f < 0) f = 0; if (f >= n) f = n - 1; return d.m[f * d.nm + ch] / 255 * d.scale[ch]; };

  // Smooth the meters once: the picture answers the slow swell of a voice, never single hits.
  Painter.prototype.prep = function () {
    var d = this.d, n = Math.max(1, Math.floor(d.m.length / d.nm)), self = this, f;
    function follow(ch, up, down) {
      var out = new Float32Array(n), slow = new Float32Array(n), e = 0, s = 0, ku = 1 - Math.exp(-1 / (up * d.fps)), kd = 1 - Math.exp(-1 / (down * d.fps)), ks = 1 - Math.exp(-1 / (4 * d.fps));
      for (f = 0; f < n; f++) { var x = self.meter(ch, f); e += (x - e) * (x > e ? ku : kd); s += (e - s) * ks; out[f] = e; slow[f] = s; }
      for (f = 0; f < n; f++) { var rel = out[f] / (slow[f] + 1e-5); out[f] = rel > 2 ? 2 : rel; }
      // a second, slower pass: what is left is a swell over seconds, with no beat in it
      var o2 = new Float32Array(n), z = out[0], kz = 1 - Math.exp(-1 / (1.1 * d.fps));
      for (f = 0; f < n; f++) { z += (out[f] - z) * kz; o2[f] = z; }
      z = o2[n - 1]; for (f = n - 1; f >= 0; f--) { z += (o2[f] - z) * kz; out[f] = z; }
      return out;
    }
    this.eKick = follow(0, 0.7, 1.4); this.eBass = follow(1, 0.7, 1.4); this.eHat = follow(2, 0.6, 1.2); this.ePerc = follow(3, 0.6, 1.2);
    this.eLine = follow(4, 0.6, 1.2); this.eAll = follow(6, 1.0, 2.0); this.eTex = follow(d.nm > 8 ? 8 : 6, 0.8, 1.6);
    var pitch = new Float32Array(n), p = this.meter(5, 0), kp = 1 - Math.exp(-1 / (2.5 * d.fps));
    for (f = 0; f < n; f++) { p += (this.meter(5, f) - p) * kp; pitch[f] = p; }
    this.ePitch = pitch;
    // Two clocks, integrated once so any second can be opened: how far the light has turned, and how far the frost has crept.
    var total = d.phrases * d.phraseSec + 12, N = Math.ceil(total / 0.5) + 2, acc = 0, acc2 = 0;
    this.travel = new Float32Array(N); this.creep = new Float32Array(N);
    for (f = 0; f < N; f++) {
      this.travel[f] = acc; this.creep[f] = acc2; var t = f * 0.5;
      acc += 0.5 * (0.62 + 0.38 * this.val(t, 'kick', 'on') + 0.3 * this.val(t, 'pad', 'on') * this.val(t, 'pad', 'motion') / 3);
      acc2 += 0.5 * (0.35 + 1.3 * this.val(t, 'texture', 'motion') / 3);
    }
  };
  Painter.prototype.env1 = function (arr, t) { var x = t * this.d.fps, i = Math.floor(x), fr = x - i, n = arr.length; if (i < 0) return arr[0]; if (i >= n - 1) return arr[n - 1]; return arr[i] + (arr[i + 1] - arr[i]) * fr; };
  function readAcc(a, t) { var x = t / 0.5, i = Math.floor(x); if (i < 0) return 0; if (i >= a.length - 1) return a[a.length - 1]; return a[i] + (a[i + 1] - a[i]) * (x - i); }
  Painter.prototype.dist = function (t) { return readAcc(this.travel, t); };

  Painter.prototype.glide = function (t, part) {
    var d = this.d, ph = Math.floor(t / d.phraseSec), fr = t / d.phraseSec - ph;
    if (ph < 0) { ph = 0; fr = 0; } if (ph >= d.phrases) { ph = d.phrases - 1; fr = 1; }
    var g = d.glides[ph][part];
    return { from: g.from, to: g.to, e: g.g0 >= 1 ? 1 : P.ease(g.g0 + (g.g1 - g.g0) * fr) };
  };
  Painter.prototype.val = function (t, part, param) { var g = this.glide(t, part); return g.from[param] + (g.to[param] - g.from[param]) * g.e; };

  // every setting of every part at time t, eased across its glide
  Painter.prototype.visAt = function (t) {
    var v = this.v, names = P.PART_NAMES, i, k;
    for (i = 0; i < names.length; i++) {
      var g = this.glide(t, names[i]), a = vis(names[i], g.from, {}), b = vis(names[i], g.to, {}), e = g.e;
      if (names[i] === 'perc') { if (b.pRot - a.pRot > 0.5) a.pRot += 1; else if (a.pRot - b.pRot > 0.5) b.pRot += 1; }   // the rotation wraps: go the short way round
      for (k in a) v[k] = a[k] + (b[k] - a[k]) * e;
    }
    return v;
  };

  Painter.prototype.draw = function (out, t, fade) {
    var W = this.W, H = this.H, un = this.un, i, k, x, y, c, f;
    var speed = this.calm ? 0.33 : 1, go = this.dist(t) * speed, cr = readAcc(this.creep, t) * speed, tt = t * speed;
    var v = this.visAt(t);
    var eKick = this.env1(this.eKick, t), eBass = this.env1(this.eBass, t), eHat = this.env1(this.eHat, t), ePerc = this.env1(this.ePerc, t), eLine = this.env1(this.eLine, t), eAll = this.env1(this.eAll, t), eTex = this.env1(this.eTex, t), pitch = this.env1(this.ePitch, t);
    function sw(e, amt) { return 1 + amt * (e - 1); }      // a swell around 1
    if (fade === undefined) fade = 1;

    // ---- the light: colours of the lamps (pad), veiled or bleached by the bus filter ----
    var sat = 0.12 + 0.88 * v.dC, veil = v.sVeil, bleach = v.sBleach;
    var lampGain = (0.42 + 0.3 * v.dC + 0.55 * v.dBright * v.dOn) * (0.6 + 0.4 * v.kOn) * (1 - 0.3 * veil) * sw(eAll, 0.1 * v.sDuck + 0.04);
    var col = this._col || (this._col = new Float32Array(18));
    for (k = 0; k < 6; k++) {
      var r = v['c' + (k * 3)], g = v['c' + (k * 3 + 1)], b = v['c' + (k * 3 + 2)], lum = 0.3 * r + 0.55 * g + 0.15 * b, s2 = sat * (1 - 0.45 * veil - 0.5 * bleach);
      r = lum + (r - lum) * s2; g = lum + (g - lum) * s2; b = lum + (b - lum) * s2;
      if (veil > 0) { r *= 1 - 0.25 * veil; g *= 1 - 0.3 * veil; b *= 1 - 0.18 * veil; }
      if (bleach > 0) { r += (215 - r) * 0.3 * bleach; g += (222 - g) * 0.3 * bleach; b += (230 - b) * 0.3 * bleach; }
      col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b;
    }
    // the lamps breathe against each other, slowly, so the balance of colour keeps changing
    var gA = lampGain * (0.72 + 0.28 * Math.sin(go * 0.021 + 0.4)), gB = lampGain * (0.7 + 0.3 * Math.sin(go * 0.017 + 2.6)), gC = lampGain * (0.75 + 0.25 * Math.sin(go * 0.027 + 4.4)), gD = lampGain * (0.7 + 0.3 * Math.sin(go * 0.031 + 1.3));
    var contrast = 0.85 + 0.5 * v.kDrive;
    var Ar = col[3] * gA, Ag = col[4] * gA, Ab = col[5] * gA, Br = col[6] * gB, Bg = col[7] * gB, Bb = col[8] * gB, Cr = col[9] * gC, Cg = col[10] * gC, Cb = col[11] * gC, Dr = col[12] * gD, Dg = col[13] * gD, Db = col[14] * gD;
    var gnd = 0.45 + 1.8 * v.dC, g0r = col[0] * gnd, g0g = col[1] * gnd, g0b = col[2] * gnd;
    var env = this.env, eA = this.eA, eB = this.eB, eC = this.eC, eD = this.eD;
    for (i = 0; i < EN * EN; i++) {
      var wa = eA[i], wb = eB[i], wc = eC[i], wd = eD[i];
      if (contrast !== 1) { wa = wa * (1 + (contrast - 1) * (wa - 0.4)); wb = wb * (1 + (contrast - 1) * (wb - 0.4)); }
      var er = g0r + wa * Ar + wb * Br + wc * Cr + wd * Dr, eg = g0g + wa * Ag + wb * Bg + wc * Cg + wd * Dg, eb = g0b + wa * Ab + wb * Bb + wc * Cb + wd * Db;
      env[i] = (er > 255 ? 255 : er < 0 ? 0 : er) | ((eg > 255 ? 255 : eg < 0 ? 0 : eg) << 8) | ((eb > 255 ? 255 : eb < 0 ? 0 : eb) << 16);
    }

    // ---- tables for this frame ----
    var seamL = this.seamL, grooveL = this.grooveL, rimeL = this.rimeL, coreL = this.coreL, glintL = this.glintL, runL = this.runL, beamL = this.beamL, hatchL = this.hatchL, toneL = this.toneL, twG = this.twG, twD = this.twD;
    var size = 64 * un * v.kSize, ES = 8 / un;                // ES: table entries per pixel of distance
    var cut = v.kCut, rev = v.sRev;
    var seamW = (0.55 + 0.5 * (1 - v.kDrive)) * un, haloW = (2.5 + 8 * rev) * un, bevel = (4 + 10 * v.sDelay) * un, bevelW = (0.7 + 0.9 * rev) * un;
    var grooveD = 0.3 + 0.3 * cut, grooveW = (0.9 + 0.5 * (1 - v.kDrive)) * un;
    var rimeW = (3 + 7 * v.tDepth) * un * sw(eTex, 0.5), coreR = size * 0.36;
    var glR = (1.5 + 0.6 * v.hShuf) * un, runLen = (5 + 30 * v.hOpen) * un;
    for (k = 0; k < 260; k++) {
      var e = k / ES, q;
      q = e / seamW; var sp = Math.exp(-q * q) + 0.32 * rev * Math.exp(-e / haloW);
      q = (e - bevel) / bevelW; sp += (0.07 + 0.13 * v.sDelay) * Math.exp(-q * q);
      seamL[k] = sp;
      q = e / grooveW; grooveL[k] = 1 - grooveD * Math.exp(-q * q);
      rimeL[k] = Math.exp(-e / rimeW);
      q = e / coreR; q = q > 1 ? 1 : q; coreL[k] = q * q * (3 - 2 * q);
      q = e / glR; glintL[k] = Math.exp(-q * q) + (0.16 + 0.3 * rev) * Math.exp(-e / (3.2 * un));
      runL[k] = Math.exp(-e / runLen);
      var u = k / 255; u = u > 1 ? 1 : u;                    // hatch: u is 0 in the middle of a stud, 1 on a cut line
      var lw = 0.16 + 0.22 * v.pDec, hs = sstep(1 - lw, 1 - lw * (0.15 + 0.6 * (1 - v.pDec)), u);
      hatchL[k] = 0.7 * hs + 0.36 * (1 - u) * (1 - u);
    }
    seamL[259] = 0; rimeL[259] = 0; glintL[259] = 0; runL[259] = 0; grooveL[259] = 1; coreL[259] = 1;
    // the beam of the line: core, soft halo, echoes to one side
    var bw = (0.8 + 2.1 * v.lDec) * un, gap = (6 + 11 * v.sDelay) * un, BR = 4.6 * gap + 10 * un, BS = 256 / BR;
    for (k = 0; k < 516; k++) {
      var dd = (k - 256) / BS, ad = dd < 0 ? -dd : dd, pr;
      q = ad / bw; pr = (1 - 0.45 * v.lReso) * Math.exp(-q * q); q = ad / (0.36 * bw); pr += 1.3 * v.lReso * Math.exp(-q * q);
      pr += (0.1 + 0.2 * rev) * Math.exp(-ad / (3.5 * bw + 2 * un));
      for (i = 1; i <= 4; i++) { var we = v.lDelay - i + 1; we = we < 0 ? 0 : we > 1 ? 1 : we; if (we > 0) { q = (dd - i * gap) / (bw * (1 + 0.25 * i)); pr += we * Math.pow(0.56, i) * Math.exp(-q * q); } }
      beamL[k] = (k < 2 || k > 513) ? 0 : pr;
    }
    // tone: a soft shoulder, the veil and the bleach of the bus filter, the fade
    var lift = 10 * bleach + 3.2 * v.sNoise, gainT = (1 - 0.2 * veil) * (1 - 0.12 * bleach);
    for (k = 0; k < 1028; k++) {
      var tv = k * gainT; tv = tv < 150 ? tv : 150 + (tv - 150) / (1 + (tv - 150) / 150);
      if (veil > 0) tv = tv * (1 - 0.35 * veil) + 0.35 * veil * tv * tv / 255;
      toneL[k] = (tv + lift) * fade;
    }
    // twinkle classes: corner glints (hats) and dust (texture)
    var shuf = v.hShuf;
    for (k = 0; k < NCLS; k++) {
      var h1 = hash2(k, 1, 131), h2 = hash2(k, 2, 131), h3 = hash2(k, 3, 131), on = (v.hDens - h1) * 7 + 0.5; on = on < 0 ? 0 : on > 1 ? 1 : on;
      var s = 0.5 + 0.5 * Math.sin(tt * (0.55 + (0.5 + 0.9 * shuf) * h2) + h3 * TAU); s = s * s;
      twG[k] = on * ((0.5 - 0.3 * shuf) + (0.5 + 0.3 * shuf) * s) * (1 - 0.35 * shuf * h2);
      s = 0.5 + 0.5 * Math.sin(cr * (0.5 + 1.1 * h2) + h1 * TAU); twD[k] = s * s * s;
    }

    // ---- the cells ----
    var panx = 40.5 + go * 0.026, pany = 20.5 + go * 0.011 + 0.35 * Math.sin(go * 0.013);
    var gi0 = Math.floor(panx - W / 2 / size), gi1 = Math.floor(panx + (W / 2 - 1) / size), gj0 = Math.floor(pany - H / 2 / size), gj1 = Math.floor(pany + (H / 2 - 1) / size);
    var xb = this.xb, yb = this.yb, CW = gi1 - gi0 + 3, CH = gj1 - gj0 + 3, a, b;
    if (CW * CH > this.maxCells) { CW = Math.min(CW, Math.floor(this.maxCells / CH)); gi1 = gi0 + CW - 3; }
    for (k = 0; k <= gi1 - gi0 + 1; k++) { a = Math.ceil((gi0 + k - panx) * size + W / 2); xb[k] = a < 0 ? 0 : a > W ? W : a; } xb[0] = 0; xb[gi1 - gi0 + 1] = W;
    for (k = 0; k <= gj1 - gj0 + 1; k++) { a = Math.ceil((gj0 + k - pany) * size + H / 2); yb[k] = a < 0 ? 0 : a > H ? H : a; } yb[0] = 0; yb[gj1 - gj0 + 1] = H;
    var sx = this.sx, sy = this.sy, swt = this.sw, cnx = this.cnx, cny = this.cny, cof = this.cof, cB = this.cB, sink = this.sink, hcl = this.hcl;
    var fau = this.fau, fav = this.fav, m00 = this.m00, m01 = this.m01, m10 = this.m10, m11 = this.m11, fbr = this.fbr, ftr = this.ftr, ftg = this.ftg, ftb = this.ftb, fgx = this.fgx, fgy = this.fgy;
    var fy0 = this.fy0, fsl = this.fsl, fbm = this.fbm, fpw = this.fpw, h1x = this.h1x, h1y = this.h1y, h2x = this.h2x, h2y = this.h2y, hcr = this.hcr, qx = this.qx, qy = this.qy, qs = this.qs, fco = this.fco, fbs = this.fbs;
    var s0 = 0.44 * 360 / H;                                  // texels of light per pixel when the glass is flat
    var Dx = 4096 + go * 4.6 + 40 * Math.sin(go * 0.019), Dy = 4096 + go * 2.3 + 46 * Math.cos(go * 0.015);     // the light turning behind the wall
    var L1 = go * 0.085, L2 = 1.1 - go * 0.052, L1x = Math.cos(L1), L1y = Math.sin(L1), L2x = Math.cos(L2), L2y = Math.sin(L2);   // the two lights the seams catch
    var wobA = cut * (9 + 15 * v.dMotion);
    // bass: which facets sink
    var bA = v.bA, bThr = 0.5 + (v.bCover - 0.5) * 0.85, bSoft = 0.025 + 0.15 * v.bTail, bSc = v.bScale, bdx = go * 0.012 * (0.3 + v.bDrift), bdy = go * 0.007 * (0.3 + v.bDrift);
    var deepR = v.bR * (1 - 0.5 * bleach), deepG = v.bG * (1 - 0.5 * bleach), deepB = v.bB * (1 - 0.5 * bleach), deepSw = sw(eBass, 0.35);
    // line
    var lB = v.lB * sw(eLine, 0.3), tanA = Math.tan(-0.3 - 0.28 * v.lLen + 0.1 * Math.sin(go * 0.043)), yL = H * (0.68 - 0.38 * pitch);
    // perc
    var pB = v.pB * sw(ePerc, 0.3), pPitch = 9.5 * un * v.pPitch, pInv = 1 / pPitch;
    // texture
    var tB = v.tB * sw(eTex, 0.25), tHaze = tB * v.tK0, tDust = tB * v.tK1, tScr = tB * v.tK2, tTide = tB * v.tK3, tCore = tB * v.tK4, tRime = tB * v.tK5, tt2 = v.tTone;
    var tR = v.tK6 * (0.75 + 0.25 * tt2) + (246 - v.tK6) * 0.5 * tt2, tG = v.tK7 * (0.85 + 0.15 * tt2) + (240 - v.tK7) * 0.5 * tt2, tBl = v.tK8 * (1.05 - 0.05 * tt2) + (226 - v.tK8) * 0.5 * tt2;
    if (bleach > 0 || veil > 0) { var tl = (tR + tG + tBl) / 3, tm = 0.4 * (veil + bleach); tR += (tl - tR) * tm; tG += (tl - tG) * tm; tBl += (tl - tBl) * tm; tR *= 1 - 0.3 * veil; tG *= 1 - 0.3 * veil; tBl *= 1 - 0.25 * veil; }
    tR += (col[15] - tR) * 0.34; tG += (col[16] - tG) * 0.34; tBl += (col[17] - tBl) * 0.34;
    var tidePos = cr * 0.05, tSoft = v.tDepth;
    for (b = 0; b < CH; b++) for (a = 0; a < CW; a++) {
      var ci = gi0 - 1 + a, cj = gj0 - 1 + b;
      c = b * CW + a;
      var j1 = hash2(ci, cj, 1), j2 = hash2(ci, cj, 2), j3 = hash2(ci, cj, 3), j4 = hash2(ci, cj, 4), j5 = hash2(ci, cj, 5);
      var oa = go * (0.1 + 0.16 * j3) * (j4 < 0.5 ? 1 : -1) + j5 * TAU;
      var ux = ci + 0.5 + 0.34 * (2 * j1 - 1) + 0.1 * Math.cos(oa), uy = cj + 0.5 + 0.34 * (2 * j2 - 1) + 0.1 * Math.sin(oa * 0.83 + j1 * 5);
      var px = (ux - panx) * size + W / 2, py = (uy - pany) * size + H / 2;
      sx[c] = px; sy[c] = py; swt[c] = size * size * 0.5 * (j3 - 0.5 + 0.32 * Math.sin(go * (0.05 + 0.07 * j5) + j4 * TAU)); hcl[c] = (hash2(ci, cj, 6) * 1024) | 0;
      // the ridge that splits a facet in two; it swings slowly, so both halves change shape
      var j7 = hash2(ci, cj, 7), j8 = hash2(ci, cj, 8), ca2 = j7 * TAU + go * 0.012 * (j8 - 0.5), rnx = Math.cos(ca2), rny = Math.sin(ca2);
      cnx[c] = rnx; cny[c] = rny;
      cof[c] = j8 < 0.72 ? size * (0.3 * (j7 - 0.5) + 0.17 * Math.sin(go * (0.045 + 0.05 * j1) + j2 * TAU)) : 1e9;
      // does this facet belong to the deep (bass)?
      var bn = vnoise(ux * bSc + bdx + 11.3, uy * bSc - bdy + 7.7, 201) * 0.75 + vnoise(ux * bSc * 2.1 - bdx, uy * bSc * 2.1 + bdy, 202) * 0.25;
      bn += v.bGrit * 0.22 * (hash2(ci, cj, 9) - 0.5) + 0.07 * v.bDrift * Math.sin(go * (0.11 + 0.1 * j2) + j3 * TAU);
      var sk = bA * (1 - sstep(bThr - bSoft, bThr + bSoft, bn)); sink[c] = sk;
      // the light the ridge catches
      var d1 = rnx * L1x + rny * L1y, d2 = rnx * L2x + rny * L2y; d1 *= d1; d2 *= d2;
      cB[c] = (0.035 + 0.965 * (d1 * d1 * d1 * d1 + 0.6 * d2 * d2 * d2 * d2)) * (0.5 + 0.5 * j1) * (1 - 0.7 * sk);
      var vx = (px - W / 2) / W, vy = (py - H / 2) / H, vig = 1 - 1.05 * (vx * vx * 1.1 + vy * vy * 1.25); vig = vig < 0.25 ? 0.25 : vig;
      var hz = vnoise(ux * 0.33 + cr * 0.045, uy * 0.33 - cr * 0.03, 301); hz = hz * hz * (3 - 2 * hz); hz = hz * hz;
      var tproj = (ux * 0.21 - uy * 0.34) * 0.5 + tidePos + 0.12 * (j5 - 0.5), tfr = tproj - Math.floor(tproj), tide = sstep(0.0, 0.3, tfr) * (1 - sstep(0.34, 0.62, tfr));
      var flat = tHaze * 0.5 * hz + tTide * 0.34 * tide;
      for (k = 0; k < 2; k++) {
        f = c * 2 + k;
        var r1 = hash2(ci, cj, 20 + k), r2 = hash2(ci, cj, 30 + k), r3 = hash2(ci, cj, 40 + k), r4 = hash2(ci, cj, 50 + k), r5 = hash2(ci, cj, 60 + k), r6 = hash2(ci, cj, 70 + k);
        var th = r1 * TAU + 0.25 * Math.sin(go * (0.03 + 0.04 * r2) + r3 * TAU), sc = s0 * cut * (0.4 + 1.5 * r2 * r2), ct = Math.cos(th) * sc, st = Math.sin(th) * sc, idn = s0 * (1 - cut);
        m00[f] = idn + ct; m01[f] = -st; m10[f] = st; m11[f] = idn + ct;
        var wa2 = go * (0.16 + 0.26 * r4) + r5 * TAU;
        fau[f] = Dx + s0 * (px - W / 2) + cut * (r3 - 0.5) * 80 + wobA * Math.cos(wa2);
        fav[f] = Dy + s0 * (py - H / 2) + cut * (r4 - 0.5) * 80 + wobA * Math.sin(wa2 * 0.9 + r6 * 4);
        var tilt = 1 + (0.55 + 0.4 * v.kDrive) * cut * (r6 - 0.5);
        fbr[f] = vig * tilt * (1 - 0.86 * sk);
        var dg = sk * deepSw * vig * (0.21 + 0.24 * r5);
        ftr[f] = deepR * dg + tR * flat * vig; ftg[f] = deepG * dg + tG * flat * vig; ftb[f] = deepB * dg + tBl * flat * vig;
        var ga = r2 * TAU; fgx[f] = Math.cos(ga) * 1.5 / size; fgy[f] = Math.sin(ga) * 1.5 / size;
        fco[f] = (0.6 + 0.6 * r3) * (1 - 0.5 * sk);
        // the beam (line): each facet bends it its own way
        var sl = tanA + cut * (r5 - 0.5) * 0.9;
        fsl[f] = sl; fy0[f] = yL + tanA * (px - W / 2) + cut * (r6 - 0.5) * 0.3 * H - py; fbm[f] = lB * (0.5 + 0.6 * r1) * (1 - 0.4 * sk); fbs[f] = BS / Math.sqrt(1 + sl * sl);
        // the hatching (perc): which facets carry it
        var sel = r4 + v.pRot; sel -= Math.floor(sel); var pw = (v.pFrac - sel) / 0.035; pw = pw < 0 ? 0 : pw > 1 ? 1 : pw;
        fpw[f] = pw * pB * (1 - 0.5 * sk);
        var ha = r5 * 3.14159, hb = ha + 1.05 + 0.5 * r6;
        h1x[f] = Math.cos(ha) * pInv; h1y[f] = Math.sin(ha) * pInv; h2x[f] = Math.cos(hb) * pInv; h2y[f] = Math.sin(hb) * pInv; hcr[f] = go * 0.09 * (r1 - 0.5) + r2 * 8;
        // scratches (texture kind metal): one direction per facet
        var qa = r6 * 3.14159; qx[f] = Math.cos(qa) * 0.95 / un; qy[f] = Math.sin(qa) * 0.95 / un; qs[f] = 4096 + r3 * 900 + cr * 3.2 * (r1 - 0.5);
      }
    }

    // ---- the pixels, one grid square of the mosaic at a time ----
    var nc = this.nc, nx = this.nx, ny = this.ny, nw = this.nw, inv = this.inv, pairB = this.pairB, dit = this.dit, grain = this.grain, fro = this.fro, scr = this.scr;
    var seamR = 258 / ES, kSeam = v.kSeam * sw(eKick, 0.25) * (0.75 + 0.5 * v.kDrive), kt = 0.12 + 0.3 * v.kTone;
    var sR = (col[15] + (255 - col[15]) * kt) * kSeam, sG = (col[16] + (250 - col[16]) * kt) * kSeam, sB = (col[17] + (240 - col[17]) * kt) * kSeam;
    var hB = v.hB * sw(eHat, 0.3) * 1.5, hT = v.hTone, hR = (205 + 22 * hT) * hB, hG = (182 + 58 * hT) * hB, hBl = (158 + 97 * hT) * hB, hRun = 0.5 * v.hOpen + 0.06, glintR = (8 + 5 * rev) * un;
    var lc = v.lCut, lR = 255, lG = 74 + 150 * lc, lBl = 30 + 122 * lc * lc;
    var pR = v.pT0 * col[3] + v.pT1 * col[6] + v.pT2 * col[9] + v.pT3 * col[12] + v.pT4 * 240, pG = v.pT0 * col[4] + v.pT1 * col[7] + v.pT2 * col[10] + v.pT3 * col[13] + v.pT4 * 244, pBl = v.pT0 * col[5] + v.pT1 * col[8] + v.pT2 * col[11] + v.pT3 * col[14] + v.pT4 * 250;
    var pm = Math.max(pR, pG, pBl, 1), pk = 88 / pm, pLens = 30; pR *= pk; pG *= pk; pBl *= pk;
    var gAmp = (0.02 + 0.05 * v.sNoise), gAdd = 0.4 + 1.5 * v.sNoise, gOff = (hash2(Math.floor(tt * 30), 17, 5) * 65536) | 0;
    var dustThr = (tDust * (0.012 + 0.016 * (1 - tSoft)) * 65536) | 0, dustA = 150 + 110 * (1 - tSoft), froOx = (cr * 1.7) | 0, froOy = (cr * 0.9) | 0, rimeCut = 0.55;
    var doBeam = lB > 0.003, doPerc = pB > 0.003, doRime = tRime > 0.004, doCore = tCore > 0.004, doScr = tScr > 0.004, doGl = hB > 0.003, doDust = dustThr > 0;
    var gjn = gj1 - gj0, gin = gi1 - gi0, gy, gx;
    for (gy = 0; gy <= gjn; gy++) {
      var ya = yb[gy], ye = yb[gy + 1]; if (ya >= ye) continue;
      for (gx = 0; gx <= gin; gx++) {
        var xa = xb[gx], xe = xb[gx + 1]; if (xa >= xe) continue;
        k = 0;
        for (b = 0; b < 3; b++) for (a = 0; a < 3; a++) { c = (gy + b) * CW + gx + a; nc[k] = c; nx[k] = sx[c]; ny[k] = sy[c]; nw[k] = swt[c]; k++; }
        for (a = 0; a < 9; a++) for (b = 0; b < 9; b++) {
          if (a === b) { inv[a * 9 + b] = 0; pairB[a * 9 + b] = 0; continue; }
          var ax = nx[b] - nx[a], ay = ny[b] - ny[a], il = 1 / Math.sqrt(ax * ax + ay * ay + 1e-6);
          inv[a * 9 + b] = 0.5 * il;
          var c1 = (ax * L1x + ay * L1y) * il, c2 = (ax * L2x + ay * L2y) * il; c1 *= c1; c2 *= c2;
          var ska = sink[nc[a]], skb = sink[nc[b]];
          pairB[a * 9 + b] = (0.035 + 0.965 * (c1 * c1 * c1 * c1 + 0.6 * c2 * c2 * c2 * c2)) * (0.55 + 0.45 * ((hcl[nc[a]] ^ hcl[nc[b]]) & 255) / 255) * (1 - 0.8 * (ska < skb ? ska : skb));
        }
        var n0x = nx[0], n0y = ny[0], n1x = nx[1], n1y = ny[1], n2x = nx[2], n2y = ny[2], n3x = nx[3], n3y = ny[3], n4x = nx[4], n4y = ny[4], n5x = nx[5], n5y = ny[5], n6x = nx[6], n6y = ny[6], n7x = nx[7], n7y = ny[7], n8x = nx[8], n8y = ny[8];
        for (y = ya; y < ye; y++) {
          var p = y * W + xa; i = p * 4;
          var e0 = y - n0y, e1 = y - n1y, e2 = y - n2y, e3 = y - n3y, e4 = y - n4y, e5 = y - n5y, e6 = y - n6y, e7 = y - n7y, e8 = y - n8y;
          e0 = e0 * e0 - nw[0]; e1 = e1 * e1 - nw[1]; e2 = e2 * e2 - nw[2]; e3 = e3 * e3 - nw[3]; e4 = e4 * e4 - nw[4]; e5 = e5 * e5 - nw[5]; e6 = e6 * e6 - nw[6]; e7 = e7 * e7 - nw[7]; e8 = e8 * e8 - nw[8];
          for (x = xa; x < xe; x++, i += 4, p++) {
            // nearest three seeds
            var dx = x - n0x, d = dx * dx + e0, da = d, db = 1e12, dc = 1e12, ia = 0, ib = 0, ic = 0;
            dx = x - n1x; d = dx * dx + e1; if (d < da) { db = da; ib = ia; da = d; ia = 1; } else { db = d; ib = 1; }
            dx = x - n2x; d = dx * dx + e2; if (d < db) { if (d < da) { dc = db; ic = ib; db = da; ib = ia; da = d; ia = 2; } else { dc = db; ic = ib; db = d; ib = 2; } } else { dc = d; ic = 2; }
            dx = x - n3x; d = dx * dx + e3; if (d < dc) { if (d < db) { dc = db; ic = ib; if (d < da) { db = da; ib = ia; da = d; ia = 3; } else { db = d; ib = 3; } } else { dc = d; ic = 3; } }
            dx = x - n4x; d = dx * dx + e4; if (d < dc) { if (d < db) { dc = db; ic = ib; if (d < da) { db = da; ib = ia; da = d; ia = 4; } else { db = d; ib = 4; } } else { dc = d; ic = 4; } }
            dx = x - n5x; d = dx * dx + e5; if (d < dc) { if (d < db) { dc = db; ic = ib; if (d < da) { db = da; ib = ia; da = d; ia = 5; } else { db = d; ib = 5; } } else { dc = d; ic = 5; } }
            dx = x - n6x; d = dx * dx + e6; if (d < dc) { if (d < db) { dc = db; ic = ib; if (d < da) { db = da; ib = ia; da = d; ia = 6; } else { db = d; ib = 6; } } else { dc = d; ic = 6; } }
            dx = x - n7x; d = dx * dx + e7; if (d < dc) { if (d < db) { dc = db; ic = ib; if (d < da) { db = da; ib = ia; da = d; ia = 7; } else { db = d; ib = 7; } } else { dc = d; ic = 7; } }
            dx = x - n8x; d = dx * dx + e8; if (d < dc) { if (d < db) { dc = db; ic = ib; if (d < da) { db = da; ib = ia; da = d; ia = 8; } else { db = d; ib = 8; } } else { dc = d; ic = 8; } }
            c = nc[ia];
            dx = x - sx[c]; var dy = y - sy[c];
            var eab = (db - da) * inv[ia * 9 + ib], eac = (dc - da) * inv[ia * 9 + ic];
            // which side of the ridge
            var rs = dx * cnx[c] + dy * cny[c] - cof[c], er2;
            if (rs > 0) { f = c * 2 + 1; er2 = rs; } else { f = c * 2; er2 = -rs; }
            var ed, sb;
            if (eab < eac) { ed = eab; sb = pairB[ia * 9 + ib]; } else { ed = eac; sb = pairB[ia * 9 + ic]; }
            if (er2 < ed) { ed = er2; sb = cB[c]; }
            // the facet's own window onto the light
            var dv = dit[p], pu = 0, pv = 0, hv = 0, pw2 = fpw[f];
            if (pw2 > 0) {       // hatched facet: every little stud is a lens of its own
              var ha2 = dx * h1x[f] + dy * h1y[f] + hcr[f], hb2 = dx * h2x[f] + dy * h2y[f] - hcr[f];
              ha2 -= Math.floor(ha2); hb2 -= Math.floor(hb2); pu = (ha2 - 0.5) * pw2 * pLens; pv = (hb2 - 0.5) * pw2 * pLens;
              ha2 = ha2 < 0.5 ? 1 - 2 * ha2 : 2 * ha2 - 1; hb2 = hb2 < 0.5 ? 1 - 2 * hb2 : 2 * hb2 - 1;
              hv = hatchL[((ha2 > hb2 ? ha2 : hb2) * 255) | 0] * pw2;
            }
            var eu = (fau[f] + m00[f] * dx + m01[f] * dy + pu + (dv & 255) * 0.00390625) | 0, ev = (fav[f] + m10[f] * dx + m11[f] * dy + pv + ((dv >> 8) & 255) * 0.00390625) | 0;
            var ec = env[((ev & EM) << 8) | (eu & EM)];
            var br = fbr[f], tg = 1 + dx * fgx[f] + dy * fgy[f]; tg = tg < 0.2 ? 0.2 : tg;
            var R = (ec & 255) * br + ftr[f] * tg, G = ((ec >> 8) & 255) * br + ftg[f] * tg, B = ((ec >> 16) & 255) * br + ftb[f] * tg;
            var ek = (ed * ES) | 0; if (ek > 259) ek = 259;
            if (doCore) { var cg = tCore * coreL[ek] * fco[f] * 0.36; R += tR * cg; G += tG * cg; B += tBl * cg; }
            if (hv > 0) { R = R * (1 + 0.5 * hv) + pR * hv; G = G * (1 + 0.5 * hv) + pG * hv; B = B * (1 + 0.5 * hv) + pBl * hv; }
            if (doScr) { var sv = scr[((dx * qx[f] + dy * qy[f] + qs[f]) | 0) & 1023] * tScr * (0.42 + 0.42 * br); R += tR * sv; G += tG * sv; B += tBl * sv; }
            if (doBeam) {
              var bi = ((dy - fsl[f] * dx - fy0[f]) * fbs[f] + 256.5) | 0;
              if (bi > 0 && bi < 515) { var bv = beamL[bi] * fbm[f]; R += lR * bv; G += lG * bv; B += lBl * bv; }
            }
            if (ek < 259) {
              var gr = grooveL[ek]; R *= gr; G *= gr; B *= gr;
              var sv2 = seamL[ek] * sb; R += sR * sv2; G += sG * sv2; B += sB * sv2;
              if (doRime) { var rm = rimeL[ek] * tRime * (fro[(((y + froOy) & 255) << 8) | ((x + froOx) & 255)] * 0.0058 - rimeCut); if (rm > 0) { R += tR * rm; G += tG * rm; B += tBl * rm; } }
              if (doGl) {
                var qv = eab + eac;
                if (qv < glintR) {
                  var gk = (qv * ES) | 0, tw = twG[(hcl[nc[ia]] + hcl[nc[ib]] + hcl[nc[ic]]) & 63];
                  var gv = (glintL[gk > 259 ? 259 : gk] + hRun * runL[gk > 259 ? 259 : gk] * seamL[ek]) * tw;
                  R += hR * gv; G += hG * gv; B += hBl * gv;
                }
              }
            }
            if (doDust && (dv >>> 16) < dustThr) { var dw = twD[(dv >> 10) & 63] * dustA * (0.3 + 0.7 * br); R += tR * dw * 0.0039; G += tG * dw * 0.0039; B += tBl * dw * 0.0039; }
            // grain, tone
            var gn = grain[(p + gOff) & 65535] * 0.0079, gm = 1 + gn * gAmp; gn = (gn + 0.6) * gAdd + 0.5;
            R = (R * gm + gn) | 0; G = (G * gm + gn) | 0; B = (B * gm + gn) | 0;
            out[i] = toneL[R > 1027 ? 1027 : R < 0 ? 0 : R]; out[i + 1] = toneL[G > 1027 ? 1027 : G < 0 ? 0 : G]; out[i + 2] = toneL[B > 1027 ? 1027 : B < 0 ? 0 : B]; out[i + 3] = 255;
          }
        }
      }
    }
  };

  if (NODE) module.exports = Painter; else root.SWPaint = Painter;
})(typeof self !== 'undefined' ? self : this);
