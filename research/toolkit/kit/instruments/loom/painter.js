// The loom's picture: a piece of dark cloth seen from the front. It reads the same score the sound reads, nothing else.
// warp: seven upright threads that brighten and sway when plucked. weft: six dyed bands in slow waves.
// treadle: a dim bar along the bottom edge, and a pale bow that climbs from it with every thump.
// Nothing flashes: every light takes a third of a second or more to open.
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var Base = NODE ? require('../../core/painter-base.js') : root.SWPainterBase;
  var Core = NODE ? require('../../core/score.js') : root.SWCore;
  var S = NODE ? require('./spec.js') : root.LoomSpec;
  var proto = Core.make(S.SPEC);
  var DYE = [[176, 56, 44], [200, 152, 52], [58, 84, 176], [62, 140, 92]];      // one colour per chord
  var CLOTH = [40, 31, 26], THREAD = [236, 220, 186], BOW = [210, 196, 220], BANDS = 6, TAU = 6.283185307179586;
  function rise(age, sec) { var r = age / sec; return r <= 0 ? 0 : r >= 1 ? 1 : r * r * (3 - 2 * r); }

  function Painter(W, H, data) {
    Base.call(this, W, H, data);
    var x, y, cell = Math.max(2, Math.round(W / 213));
    this.weave = new Float32Array(W * H);                    // the plain weave of the cloth: over, under, over, under
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      this.weave[y * W + x] = 0.82 + 0.2 * ((cx + cy) & 1) + 0.12 * (S.hash(cx, cy) - 0.5);
    }
    this.acc = new Float32Array(W * H * 3);
  }
  Painter.prototype = Object.create(Base.prototype);
  Painter.dataFrom = Base.dataFrom(proto);

  Painter.prototype.draw = function (out, t, fade) {
    var W = this.W, H = this.H, acc = this.acc, weave = this.weave, x, y, i, k, n, slow = this.calm ? 0.33 : 1;
    var d = this.d, w = this.where(t), back = Math.ceil(24 / d.phraseSec), ph, f, dy, cy, y0, y1;
    for (i = 0, k = 0; k < W * H; k++, i += 3) { f = weave[k]; acc[i] = CLOTH[0] * f; acc[i + 1] = CLOTH[1] * f; acc[i + 2] = CLOTH[2] * f; }

    // weft: six bands across, coloured by the chord
    var g = this.glide(t, 'weft'), on = g.from.on + (g.to.on - g.from.on) * g.e, lv = this.val(t, 'weft', 'level'), sheen = this.val(t, 'weft', 'sheen');
    var c0 = DYE[g.from.chord], c1 = DYE[g.to.chord], cr = c0[0] + (c1[0] - c0[0]) * g.e, cg = c0[1] + (c1[1] - c0[1]) * g.e, cb = c0[2] + (c1[2] - c0[2]) * g.e;
    var dense = on * (0.22 + 0.11 * lv), core = on * (0.05 + 0.13 * sheen), sig = H * 0.026;
    var run = this.travelled(t, function (tt) { return 0.02 + 0.05 * this.val(tt, 'weft', 'sway'); }, 'weft') * slow;
    if (dense > 0.004) for (x = 0; x < W; x++) {
      var u = x / W;
      for (n = 0; n < BANDS; n++) {
        cy = (0.13 + 0.148 * n + 0.022 * Math.sin(TAU * (u * 1.4 + run + n * 0.37)) + 0.008 * Math.sin(TAU * (u * 4.1 - run * 1.6 + n * 0.11))) * H;
        y0 = Math.max(0, Math.floor(cy - sig * 2.3)); y1 = Math.min(H - 1, Math.ceil(cy + sig * 2.3));
        for (y = y0; y <= y1; y++) {
          dy = (y - cy) / sig; dy *= dy; f = Math.exp(-dy) * dense; var h = Math.exp(-dy * 14) * core * 150;
          i = (y * W + x) * 3; acc[i] += cr * f + h; acc[i + 1] += cg * f + h; acc[i + 2] += cb * f + h * 0.9;
        }
      }
    }

    // treadle: a bar along the bottom edge, and a bow climbing from it for every thump still in the air
    var tOn = this.val(t, 'treadle', 'on'), tLv = this.val(t, 'treadle', 'level'), bar = tOn * (0.4 + 0.1 * tLv);
    if (bar > 0.004) for (y = Math.floor(H * 0.9); y < H; y++) {
      f = (y / H - 0.9) / 0.1; f = f * f * bar;
      for (x = 0, i = y * W * 3; x < W; x++, i += 3) { acc[i] += BOW[0] * f; acc[i + 1] += BOW[1] * f; acc[i + 2] += BOW[2] * f; }
    }
    for (ph = Math.max(0, w.phrase - back); ph <= w.phrase; ph++) {
      var GT = d.glides[ph].treadle;
      for (k = 0; k < S.SLOTS; k++) {
        var th = S.treadleAt(GT, ph, k); if (!th) continue;
        var age = t - (ph + k / S.SLOTS) * d.phraseSec, life = 2.2 + 1.3 * th.weight; if (age < 0 || age > life * 3) continue;
        var lum = rise(age, 0.4) * Math.exp(-age / life) * Math.min(1.3, th.amp) * 0.75; if (lum < 0.005) continue;
        var up = 0.97 - age * (0.17 - 0.03 * th.weight), bs = H * (0.010 + 0.007 * th.weight);
        for (x = 0; x < W; x++) {
          var uu = x / W - 0.5; cy = (up + 0.22 * uu * uu) * H;
          y0 = Math.max(0, Math.floor(cy - bs * 2.3)); y1 = Math.min(H - 1, Math.ceil(cy + bs * 2.3));
          for (y = y0; y <= y1; y++) { dy = (y - cy) / bs; f = Math.exp(-dy * dy) * lum; i = (y * W + x) * 3; acc[i] += BOW[0] * f; acc[i + 1] += BOW[1] * f; acc[i + 2] += BOW[2] * f; }
        }
      }
    }

    // warp: seven threads. The same warpAt() the sound engine uses says which thread is plucked and when.
    var wOn = this.val(t, 'warp', 'on'), wLv = this.val(t, 'warp', 'level'), tone = this.val(t, 'warp', 'tone');
    var glow = [0, 0, 0, 0, 0, 0, 0], lean = [0, 0, 0, 0, 0, 0, 0];
    for (ph = Math.max(0, w.phrase - back); ph <= w.phrase; ph++) {
      var GW = d.glides[ph].warp;
      for (k = 0; k < S.SLOTS; k++) {
        var st = S.warpAt(GW, ph, k); if (!st) continue;
        var a = t - (ph + k / S.SLOTS) * d.phraseSec, ring = st.ringSec * 1.6; if (a < 0 || a > ring * 6) continue;
        var e = rise(a, 0.35) * Math.exp(-a / ring) * Math.min(1.3, st.amp);
        glow[st.deg] += e; lean[st.deg] += e * Math.sin(TAU * 0.9 * a);
      }
    }
    var rest = wOn * (0.16 + 0.035 * wLv), ts = W * (0.0062 - 0.0008 * tone), sharp = 0.7 + 0.12 * tone;
    for (n = 0; n < 7; n++) {
      var light = (rest + 0.75 * Math.min(1.6, glow[n])) * sharp; if (light < 0.004) continue;
      var home = 0.14 + 0.12 * n, sw = 0.012 * Math.max(-1.5, Math.min(1.5, lean[n])), mode = 1 + (n % 3);
      for (y = 0; y < H; y++) {
        var cx = (home + sw * Math.sin(Math.PI * mode * y / H)) * W, x0 = Math.max(0, Math.floor(cx - ts * 2.5)), x1 = Math.min(W - 1, Math.ceil(cx + ts * 2.5));
        for (x = x0; x <= x1; x++) { var dx = (x - cx) / ts; f = Math.exp(-dx * dx) * light; i = (y * W + x) * 3; acc[i] += THREAD[0] * f; acc[i + 1] += THREAD[1] * f; acc[i + 2] += THREAD[2] * f; }
      }
    }
    for (i = 0, k = 0; i < W * H * 3; i += 3, k += 4) {            // soft shoulder so bright places never clip hard
      var R = acc[i] * fade, Gc = acc[i + 1] * fade, B = acc[i + 2] * fade;
      out[k] = R > 200 ? 200 + (R - 200) * 0.3 : R; out[k + 1] = Gc > 200 ? 200 + (Gc - 200) * 0.3 : Gc; out[k + 2] = B > 200 ? 200 + (B - 200) * 0.3 : B; out[k + 3] = 255;
    }
  };
  if (NODE) module.exports = Painter; else root.LoomPainter = Painter;
})(typeof self !== 'undefined' ? self : this);
