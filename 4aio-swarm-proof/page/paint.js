// swarm-score painter: turns the shared state, the engine's trigger events and its meters into a scraped picture.
// Plain JS, no DOM: the same code runs in the page and in Node (for checking frames).
// One blade sweeps the canvas left to right and back, once per 2 bars. Each voice loads paint just ahead of the
// blade at the moment it sounds, so horizontal position is time inside the 2-bar loop and the blade drags it all.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SWPaint = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function h2(i, j) { var n = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
  function vn(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
    var a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  }
  // palettes per pad voicing: ground, deep, mid, light (linear-ish rgb)
  var PAL = [
    { name: 'slate',         g: [0.018, 0.020, 0.024], d: [0.085, 0.100, 0.115], m: [0.24, 0.27, 0.30], l: [0.62, 0.65, 0.66] },
    { name: 'prussian blue', g: [0.011, 0.018, 0.030], d: [0.030, 0.085, 0.160], m: [0.10, 0.24, 0.38], l: [0.56, 0.66, 0.72] },
    { name: 'violet grey',   g: [0.020, 0.017, 0.028], d: [0.105, 0.080, 0.150], m: [0.30, 0.25, 0.38], l: [0.66, 0.62, 0.70] },
    { name: 'oxblood',       g: [0.024, 0.010, 0.011], d: [0.200, 0.030, 0.035], m: [0.42, 0.085, 0.07], l: [0.72, 0.60, 0.55] },
    { name: 'ochre green',   g: [0.018, 0.020, 0.012], d: [0.110, 0.130, 0.050], m: [0.42, 0.36, 0.11], l: [0.72, 0.70, 0.52] }
  ];
  // accent colours for the line, by semitone above the root
  var ACC = { 0: [0.80, 0.06, 0.03], 1: [0.62, 0.03, 0.16], 3: [0.92, 0.36, 0.03], 5: [0.94, 0.70, 0.06], 7: [0.10, 0.50, 0.26], 8: [0.05, 0.42, 0.50], 10: [0.10, 0.20, 0.70], 12: [0.90, 0.84, 0.74] };
  var PERC_COL = [[0.78, 0.74, 0.66], [0.60, 0.44, 0.28], [0.86, 0.86, 0.84], [0.52, 0.80, 0.88], [0.70, 0.70, 0.72]];
  var SETTLE_TAU = [6, 9, 14, 20, 30];

  function Painter(W, H, data) {
    this.W = W; this.H = H; this.d = data;
    this.buf = new Float32Array(W * H * 3);
    this.tmp = new Float32Array(W * 3);
    this.carry = new Float32Array(H * 3);
    this.acc = new Float32Array(H); this.band = new Int16Array(H);
    var bi = 0, left = 0; for (y = 0; y < H; y++) { if (left <= 0) { bi++; var hb = h2(bi, 41); left = 3 + Math.floor(hb * hb * 44); } this.band[y] = bi; left--; }
    this.grain = new Int8Array(W * H);
    this.vig = new Float32Array(W * H);
    var i, x, y;
    for (i = 0; i < W * H; i++) this.grain[i] = Math.round((h2(i, 77) + h2(i, 191) - 1) * 127);
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var dx = (x / W - 0.5) * 1.15, dy = (y / H - 0.5) * 1.25, r2 = dx * dx + dy * dy;
      var sv = Math.min(1, Math.max(0, (r2 - 0.12) / 0.6)); this.vig[y * W + x] = 1 - 0.5 * sv * sv * (3 - 2 * sv);
    }
    this.lut = new Uint8Array(2048);
    for (i = 0; i < 2048; i++) { var v = i / 2047 * 3; var q = Math.pow(1 - Math.exp(-v * 1.7), 1 / 2.2); q += 0.45 * (q * q * (3 - 2 * q) - q); this.lut[i] = Math.round(255 * q); }
    this.reset();
  }
  Painter.PAL = PAL;
  Painter.prototype.reset = function () {
    var W = this.W, H = this.H, b = this.buf, g = PAL[0].g, x, y, o;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      o = (y * W + x) * 3; var n = 0.75 + 0.5 * vn(x * 0.012, y * 0.21);
      b[o] = g[0] * n; b[o + 1] = g[1] * n; b[o + 2] = g[2] * n;
    }
    for (y = 0; y < H; y++) { this.carry[y * 3] = g[0]; this.carry[y * 3 + 1] = g[1]; this.carry[y * 3 + 2] = g[2]; }
    this.acc.fill(0);
    this.t = 0; this.ei = 0; this.bx = 0; this.lurch = 0; this.kicks = 0; this.pending = [];
    this.rms = 0; this.frame = 0; this.pal = 0; this.palMix = [PAL[0].g.slice(), PAL[0].d.slice(), PAL[0].m.slice(), PAL[0].l.slice()];
    this.seedEvents();
  };
  Painter.prototype.seedEvents = function () { // find first event at or after this.t
    var ev = this.d.events, lo = 0, hi = ev.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (ev[mid][0] < this.t) lo = mid + 1; else hi = mid; }
    this.ei = lo; this.pending.length = 0;
  };
  Painter.prototype.jump = function (t) { this.t = t; this.seedEvents(); };

  // blend a rectangle toward colour c; ragged = share of pixels skipped by noise
  Painter.prototype.rect = function (x0, y0, w, h, c, alpha, ragged, seed) {
    var W = this.W, H = this.H, b = this.buf, x, y, o, a;
    x0 = Math.round(x0); y0 = Math.round(y0); w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    for (y = y0; y < y0 + h; y++) {
      if (y < 0 || y >= H) continue;
      for (x = x0; x < x0 + w; x++) {
        var xx = ((x % W) + W) % W;
        a = alpha;
        if (ragged > 0) { var r = vn(xx * 0.07 + seed, y * 0.8 + seed * 1.7); if (r < ragged) continue; a *= 0.6 + 0.4 * (r - ragged) / (1 - ragged); }
        o = (y * W + xx) * 3;
        b[o] += (c[0] - b[o]) * a; b[o + 1] += (c[1] - b[o + 1]) * a; b[o + 2] += (c[2] - b[o + 2]) * a;
      }
    }
  };

  Painter.prototype.onEvent = function (e, st, dir) {
    var W = this.W, H = this.H, type = e[1], v = e[2], a = e[3], b = e[4], P = this.palMix;
    var x0 = this.bx + dir * 3, i, c, y, h, w;
    if (type === 0) { // kick: a pale ragged stripe the full height, and a lurch of the whole surface
      this.kicks++;
      w = 6 + a * 3;
      var bright = (0.50 + 0.07 * b) * (0.7 + 0.6 * h2(this.kicks, 23));
      c = [P[3][0] * bright, P[3][1] * bright, P[3][2] * bright];
      var seed = this.kicks * 7.31;
      for (y = 0; y < H; y += 3) {
        var n = vn(y * 0.011 + 2.2, e[0] * 0.021) * 0.62 + vn(y * 0.03 + seed, seed * 0.3) * 0.38;
        if (n < 0.53) continue;
        this.rect(dir > 0 ? x0 : x0 - w, y, w * (0.4 + n), 3, c, Math.min(0.92, (0.55 + 0.07 * b) * (0.25 + n)), 0.2 + 0.06 * b, seed + y * 0.37);
      }
      this.lurch = (1.2 + 0.7 * a) * (this.calm ? 0.3 : 1);
    } else if (type === 1) { // sub pulse: dark mass in the lower part
      var top = H * (0.80 - 0.065 * b);
      c = a === 1 ? [0.085, 0.006, 0.012] : a === 2 ? [0.02, 0.035, 0.03] : a === 3 ? [0.045, 0.03, 0.006] : [0.008, 0.010, 0.014];
      w = 16;
      for (y = Math.round(top); y < H; y += 2) {
        var depth = (y - top) / (H - top);
        this.rect(dir > 0 ? x0 : x0 - w, y, w, 2, c, (0.25 + 0.6 * depth) * v, 0.25 - 0.2 * depth, 3.3 + this.kicks);
      }
    } else if (type === 2 || type === 3) { // hats: fine pale scratches high up
      var open = type === 3, tone = open ? b : a, nS = open ? 5 : 3;
      var tc = 0.55 + 0.11 * tone;
      c = [0.80 * tc, 0.86 * tc, 0.93 * tc];
      for (i = 0; i < nS; i++) {
        var r1 = h2(this.frame * 13 + i, this.ei), r2 = h2(this.frame * 7 + i, this.ei + 5);
        y = H * (0.05 + 0.36 * r1);
        w = open ? 46 + 80 * r2 : 6 + 14 * r2;
        this.rect(dir > 0 ? x0 : x0 - w, y, w, 1, c, (open ? 0.30 : 0.38) * Math.min(1, v), 0, 0);
      }
    } else if (type === 4) { // perc: a vertical cut
      var tb = b | 0; c = PERC_COL[tb] || PERC_COL[2];
      var dec = st ? st.perc.decay : 1;
      h = 26 + 22 * dec + 30 * v; y = H * (0.30 + 0.34 * a) - h / 2;
      this.rect(x0, y, tb === 4 ? 4 : 2, h, c, 0.85 * v, tb === 4 ? 0.4 : 0.08, a * 31);
    } else if (type === 5) { // line: a coloured dab at the height of its pitch
      var semi = Math.round(a * 12); c = ACC[semi] || ACC[0];
      var k = 0.42 + 0.075 * b; c = [c[0] * k, c[1] * k, c[2] * k];
      this.dab(x0, dir, semi, b, c, 0.9 * v);
      var dl = st ? st.line.delay : 0;
      for (i = 1; i <= dl; i++) this.pending.push([e[0] + i * 3 * this.d.stepSec, semi, b, c, 0.9 * v * Math.pow(0.5, i)]);
    }
  };
  Painter.prototype.dab = function (x0, dir, semi, cut, c, alpha) {
    var H = this.H, w = 20 + 5 * cut, h = 7 + 2.2 * cut;
    var y = H * (0.71 - 0.58 * semi / 12) - h / 2 + (h2(this.frame, semi) - 0.5) * 5;
    this.rect(dir > 0 ? x0 : x0 - w, y, w, h, c, alpha * 0.85, 0.34, semi * 3.1 + x0 * 0.013);
  };

  Painter.prototype.step = function (dt) {
    var d = this.d, W = this.W, H = this.H, buf = this.buf, t = this.t, x, y, o, i;
    var phraseSec = d.stepSec * d.stepsPerPhrase, ph = Math.floor(t / phraseSec);
    var st = ph < d.states.length ? d.states[ph] : null;
    var dk = d.meter(t, 0), bassE = d.meter(t, 1), padL = d.meter(t, 7), rms = d.meter(t, 8), lineE = d.meter(t, 4);
    this.rms += (rms - this.rms) * 0.08;
    this.frame++;
    // palette follows the pad voicing, slowly
    var tp = PAL[st ? st.pad.voicing : this.pal], keys = ['g', 'd', 'm', 'l'];
    if (st) this.pal = st.pad.voicing;
    for (i = 0; i < 4; i++) for (x = 0; x < 3; x++) this.palMix[i][x] += (tp[keys[i]][x] - this.palMix[i][x]) * 0.004;
    // blade: there and back once per 4 bars (one crossing per 2 bars)
    var sweep = d.stepSec * 32, u = (t / sweep) % 2, dir = u < 1 ? 1 : -1, f = u < 1 ? u : 2 - u;
    var nbx = f * (W - 1), pbx = this.bx;
    // 1. the surface drags sideways in bands, and lurches on the kick
    var drag = 0.10 + 0.05 * (st ? st.pad.motion : 0);
    this.lurch *= 0.80;
    var tmp = this.tmp, acc = this.acc, tt = t * 0.045;
    for (y = 0; y < H; y++) {
      var bd = this.band[y], nb = (vn(bd * 0.37 + 3.1, tt * 0.25) - 0.5) * 0.3 + (h2(bd, 3) - 0.5) * Math.sin(tt * (0.6 + 2.2 * h2(bd, 5)) + 6.283 * h2(bd, 9));
      acc[y] += nb * 2 * drag * 2 + (h2(bd, 17) - 0.5) * 2 * this.lurch * (0.5 + h2(bd, this.kicks));
      var s = acc[y] | 0;
      if (s !== 0) {
        acc[y] -= s; var r0 = y * W * 3, n3 = W * 3, s3;
        if (s > 0) { if (s >= W) s = W - 1; s3 = s * 3; tmp.set(buf.subarray(r0 + n3 - s3, r0 + n3)); buf.copyWithin(r0 + s3, r0, r0 + n3 - s3); buf.set(tmp.subarray(0, s3), r0); }
        else { s = -s; if (s >= W) s = W - 1; s3 = s * 3; tmp.set(buf.subarray(r0, r0 + s3)); buf.copyWithin(r0, r0 + s3, r0 + n3); buf.set(tmp.subarray(0, s3), r0 + n3 - s3); }
      }
    }
    // 2. sounding voices load paint just ahead of the blade
    this.bx = nbx;
    var ev = d.events;
    while (this.ei < ev.length && ev[this.ei][0] <= t) { this.onEvent(ev[this.ei], st, dir); this.ei++; }
    for (i = this.pending.length - 1; i >= 0; i--) {
      var pe = this.pending[i];
      if (pe[0] <= t) { this.dab(this.bx + dir * 3, dir, pe[1], pe[2], pe[3], pe[4]); this.pending.splice(i, 1); }
    }
    // 3. the pad is the paint on the blade
    var P = this.palMix, carry = this.carry, bright = st ? st.pad.bright : 1, padRate = Math.min(1, padL) * 0.05;
    if (padRate > 0) {
      var bk = 0.34 + 0.12 * bright, ts = t * 0.02;
      for (y = 0; y < H; y++) {
        var sel = vn(y * 0.016 + 1.7, ts) * 0.75 + vn(y * 0.11 + 5.3, ts * 1.7) * 0.25;
        var c0, c1, m;
        if (sel < 0.46) { c0 = P[0]; c1 = P[1]; m = sel / 0.46; } else if (sel < 0.66) { c0 = P[1]; c1 = P[2]; m = (sel - 0.46) / 0.20; } else { c0 = P[2]; c1 = P[3]; m = Math.min(1, (sel - 0.66) / 0.3) * (0.25 + 0.15 * bright); }
        o = y * 3;
        carry[o] += ((c0[0] + (c1[0] - c0[0]) * m) * bk - carry[o]) * padRate;
        carry[o + 1] += ((c0[1] + (c1[1] - c0[1]) * m) * bk - carry[o + 1]) * padRate;
        carry[o + 2] += ((c0[2] + (c1[2] - c0[2]) * m) * bk - carry[o + 2]) * padRate;
      }
    }
    // 4. the blade drags across the columns it crossed this step
    var xa = Math.round(pbx), xb = Math.round(nbx), sx = xb >= xa ? 1 : -1, pass = Math.floor(t / sweep);
    var depBase = 0.30 + 0.45 * Math.min(1, padL) + 0.25 * dk, thr = 0.44;
    if (Math.abs(xb - xa) < W / 2) for (x = xa; x !== xb; x += sx) {
      for (y = 0; y < H; y++) {
        var p = vn(x * 0.0045 + pass * 5.7, y * 0.085 + pass * 2.3) * 0.7 + vn(x * 0.03, y * 0.6 + pass) * 0.3;
        if (p < thr) continue;
        var kk = (p - thr) / (1 - thr), dep = Math.min(0.95, kk * 1.6 * depBase);
        o = (y * W + x) * 3; var co = y * 3, r = buf[o], g = buf[o + 1], bl = buf[o + 2];
        buf[o] = r + (carry[co] - r) * dep; buf[o + 1] = g + (carry[co + 1] - g) * dep; buf[o + 2] = bl + (carry[co + 2] - bl) * dep;
        var pick = (r + g + bl > carry[co] + carry[co + 1] + carry[co + 2]) ? 0.22 : 0.025;
        carry[co] += (r - carry[co]) * pick; carry[co + 1] += (g - carry[co + 1]) * pick; carry[co + 2] += (bl - carry[co + 2]) * pick;
      }
    }
    // 5. the rumble keeps the lower part dark under the blade
    if (bassE > 0.02 && st && st.bass.on) {
      var topB = H * (0.80 - 0.065 * st.bass.depth), ba = Math.min(0.5, bassE * 0.9);
      var bc = st.bass.note === 1 ? [0.07, 0.006, 0.012] : [0.008, 0.010, 0.014];
      this.rect(this.bx - 2, topB, 5, H - topB, bc, ba, 0.3, t * 3);
    }
    // wet edges soften a little
    if (this.frame % 6 === 3) {
      var rw = W * 3, e2 = (H - 1) * rw, dv = 0.045;
      for (o = rw; o < e2; o++) buf[o] += (buf[o - rw] + buf[o + rw] - 2 * buf[o]) * dv;
    }
    // 6. paint settles toward the ground; a long room holds it longer
    if (this.frame % 4 === 0) {
      var tau = SETTLE_TAU[st ? st.space.reverb : 2], ks = 4 * dt / tau, g0 = P[0][0], g1 = P[0][1], g2 = P[0][2], n = W * H * 3;
      for (o = 0; o < n; o += 3) { buf[o] += (g0 - buf[o]) * ks; buf[o + 1] += (g1 - buf[o + 1]) * ks; buf[o + 2] += (g2 - buf[o + 2]) * ks; }
    }
    this.dk = dk; this.st = st; this.lineE = lineE;
    this.t = t + dt;
  };

  Painter.prototype.advanceTo = function (t, maxSteps) {
    var dt = 1 / 60, n = 0;
    if (t - this.t > 0.5 || t < this.t - 0.05) this.jump(t - dt);
    while (this.t + dt <= t && n < (maxSteps || 8)) { this.step(dt); n++; }
    if (this.t + dt <= t) this.jump(t - dt);
    return n;
  };

  // write the display image (RGBA bytes). fade: 0..1 overall dim (ending).
  Painter.prototype.draw = function (out, fade) {
    var W = this.W, H = this.H, buf = this.buf, lut = this.lut, grain = this.grain, vig = this.vig, st = this.st;
    var duck = st ? st.space.duck : 0, filt = st ? st.space.filter : 3, nz = st ? st.space.noise : 1;
    var gain = (0.66 + 1.3 * this.rms) * (1 - 0.085 * duck * (this.calm ? 0 : (this.dk || 0))) * (fade === undefined ? 1 : fade);
    var lp = filt < 3 ? (3 - filt) / 3 : 0, hp = filt > 3 ? (filt - 3) / 3 : 0;
    gain *= 1 - 0.45 * lp;
    var desat = 0.75 * lp + 0.3 * hp, lift = 0.10 * hp, gAmt = (0.005 + 0.005 * nz) / 127;
    var go = (Math.random() * W * H) | 0, n = W * H, i, o, r, g, b, l, k, gr, S = 2047 / 3;
    for (i = 0, o = 0; i < n; i++, o += 3) {
      k = gain * vig[i]; gr = grain[(i + go) % n] * gAmt;
      r = buf[o]; g = buf[o + 1]; b = buf[o + 2];
      if (desat > 0) { l = 0.25 * r + 0.6 * g + 0.15 * b; r += (l - r) * desat; g += (l - g) * desat; b += (l - b) * desat; }
      r = (r * k + lift + gr) * S; g = (g * k + lift + gr) * S; b = (b * k + lift + gr) * S;
      var j = i * 4;
      out[j] = lut[r < 0 ? 0 : r > 2047 ? 2047 : r | 0]; out[j + 1] = lut[g < 0 ? 0 : g > 2047 ? 2047 : g | 0]; out[j + 2] = lut[b < 0 ? 0 : b > 2047 ? 2047 : b | 0]; out[j + 3] = 255;
    }
  };

  // helper: unpack baked data {fps, nm, scale[], meters(Uint8Array), events(Float32Array 5 per event)}
  Painter.dataFrom = function (baked, states, stepSec, stepsPerPhrase) {
    var ev = [], e = baked.events, i, m = baked.meters, nm = baked.nm, fps = baked.fps, sc = baked.scale, frames = m.length / nm;
    for (i = 0; i < e.length; i += 5) ev.push([e[i], e[i + 1], e[i + 2], e[i + 3], e[i + 4]]);
    return {
      states: states, stepSec: stepSec, stepsPerPhrase: stepsPerPhrase, events: ev,
      meter: function (t, ch) { var f = Math.round(t * fps); if (f < 0 || f >= frames) return 0; return m[f * nm + ch] * sc[ch] / 255; }
    };
  };
  return Painter;
});
