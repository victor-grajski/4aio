// The starter instrument's picture. It reads the same score the sound reads, nothing else.
// ground: a glowing mass rising from the bottom edge. air: a drifting band of haze. bell: soft lamps that bloom and fade.
// Nothing here moves on the beat and nothing flashes: every light rises and falls slowly.
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var Base = NODE ? require('../../core/painter-base.js') : root.SWPainterBase;
  var Core = NODE ? require('../../core/score.js') : root.SWCore;
  var S = NODE ? require('./spec.js') : root.StarterSpec;
  var proto = Core.make(S.SPEC);
  var GROUND = [[150, 34, 22], [176, 108, 24], [40, 128, 70], [30, 86, 170], [112, 52, 168]];   // one colour per ground pitch
  var LAMP = [[255, 150, 70], [255, 196, 96], [236, 232, 150], [150, 226, 200], [130, 180, 255], [190, 160, 255]];   // per bell tone
  var NS = 64;

  function Painter(W, H, data) {
    Base.call(this, W, H, data);
    var i, s = 12345;
    this.noise = new Float32Array(NS * NS);
    for (i = 0; i < NS * NS; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; this.noise[i] = s / 0x7fffffff; }
    this.acc = new Float32Array(W * H * 3);
  }
  Painter.prototype = Object.create(Base.prototype);
  Painter.dataFrom = Base.dataFrom(proto);

  // smooth noise 0..1, repeating every NS cells
  Painter.prototype.n2 = function (x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, a = this.noise;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var x0 = ((xi % NS) + NS) % NS, x1 = (x0 + 1) % NS, y0 = ((yi % NS) + NS) % NS, y1 = (y0 + 1) % NS;
    var p = a[y0 * NS + x0], q = a[y0 * NS + x1], r = a[y1 * NS + x0], u = a[y1 * NS + x1];
    return p + (q - p) * fx + (r - p + (p - q + u - r) * fx) * fy;
  };

  Painter.prototype.draw = function (out, t, fade) {
    var W = this.W, H = this.H, acc = this.acc, x, y, i, k, slow = this.calm ? 0.33 : 1;
    // ground
    var g = this.glide(t, 'ground'), gOn = g.from.on + (g.to.on - g.from.on) * g.e, gLv = this.val(t, 'ground', 'level'), beat = this.val(t, 'ground', 'beat');
    var c0 = GROUND[g.from.pitch], c1 = GROUND[g.to.pitch], gr = c0[0] + (c1[0] - c0[0]) * g.e, gg = c0[1] + (c1[1] - c0[1]) * g.e, gb = c0[2] + (c1[2] - c0[2]) * g.e;
    var top = 1 - gOn * (0.2 + 0.07 * gLv), ripple = 0.012 + 0.012 * beat;
    var gPhase = this.travelled(t, function (tt) { return 0.05 + 0.1 * this.val(tt, 'ground', 'beat'); }, 'ground') * slow;
    // air
    var aOn = this.val(t, 'air', 'on'), aLv = this.val(t, 'air', 'level'), aH = this.val(t, 'air', 'height');
    var aY = 0.78 - aH * 0.1, aDen = aOn * (0.25 + 0.11 * aLv), warm = 1 - aH / 6;
    var ar = 120 + 90 * warm, ag = 150 + 10 * warm, ab = 190 - 70 * warm;
    var drift = this.travelled(t, function (tt) { return 0.25 + 0.5 * this.val(tt, 'air', 'breath'); }, 'air') * slow;
    for (y = 0, i = 0; y < H; y++) {
      var v = y / H, base = 5 + 9 * v, band = (v - aY) / 0.2, bandW = Math.exp(-band * band);
      for (x = 0; x < W; x++, i += 3) {
        var u = x / W, r = base, gn = base, b = base + 5;
        var edge = top + ripple * (this.n2(u * 6 + gPhase, 3.7) - 0.5) * 4 + ripple * (this.n2(u * 17 - gPhase * 1.7, 9.1) - 0.5) * 2;
        var m = (v - edge) / 0.3; if (m > 0) { if (m > 1) m = 1; m = m * m * (3 - 2 * m) * gOn; r += gr * m; gn += gg * m; b += gb * m; }
        if (aDen > 0.004 && bandW > 0.01) {
          var hz = this.n2(u * 5 + drift * 0.6, v * 9 + drift * 0.13) * 0.65 + this.n2(u * 13 - drift * 0.35, v * 21) * 0.35;
          hz = (hz - 0.3) * 1.6; if (hz > 0) { hz = (hz > 1 ? 1 : hz) * bandW * aDen; r += ar * hz; gn += ag * hz; b += ab * hz; }
        }
        acc[i] = r; acc[i + 1] = gn; acc[i + 2] = b;
      }
    }
    // bell: every stroke still ringing is a lamp. The same bellAt() the sound engine uses says where the strokes are.
    var d = this.d, w = this.where(t), back = Math.ceil(30 / d.phraseSec), minDim = Math.min(W, H);
    for (var ph = Math.max(0, w.phrase - back); ph <= w.phrase; ph++) {
      var G = d.glides[ph].bell;
      for (k = 0; k < S.SLOTS; k++) {
        var st = S.bellAt(G, ph, k); if (!st) continue;
        var age = t - (ph + k / S.SLOTS) * d.phraseSec; if (age < 0 || age > st.ringSec * 5) continue;
        var rise = age / 0.35; if (rise > 1) rise = 1; rise = rise * rise * (3 - 2 * rise);          // a lamp takes a third of a second to open
        var lum = rise * Math.exp(-age / (st.ringSec * 1.2)) * Math.min(1.3, st.amp * 1.6); if (lum < 0.01) continue;
        var rad = minDim * (0.05 + 0.03 * Math.sqrt(st.ringSec)) * (1 + 0.5 * Math.min(1, age / st.ringSec));
        var cx = (0.08 + 0.84 * st.x) * W, cy = (0.08 + 0.5 * st.y) * H, col = LAMP[st.tone];
        var x0 = Math.max(0, Math.floor(cx - rad * 2.5)), x1 = Math.min(W - 1, Math.ceil(cx + rad * 2.5)), y0 = Math.max(0, Math.floor(cy - rad * 2.5)), y1 = Math.min(H - 1, Math.ceil(cy + rad * 2.5));
        for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
          var dx = (x - cx) / rad, dy = (y - cy) / rad, f = Math.exp(-(dx * dx + dy * dy) * 0.9) * lum * 0.55;
          i = (y * W + x) * 3; acc[i] += col[0] * f; acc[i + 1] += col[1] * f; acc[i + 2] += col[2] * f;
        }
      }
    }
    for (i = 0, k = 0; i < W * H * 3; i += 3, k += 4) {            // soft shoulder so bright places never clip hard
      var R = acc[i] * fade, Gc = acc[i + 1] * fade, B = acc[i + 2] * fade;
      out[k] = R > 200 ? 200 + (R - 200) * 0.3 : R; out[k + 1] = Gc > 200 ? 200 + (Gc - 200) * 0.3 : Gc; out[k + 2] = B > 200 ? 200 + (B - 200) * 0.3 : B; out[k + 3] = 255;
    }
  };
  if (NODE) module.exports = Painter; else root.StarterPainter = Painter;
})(typeof self !== 'undefined' ? self : this);
