// Painter skeleton (protocol 0.3). Copy to runs/<id>/paint.js and replace the drawing.
// It already meets the contract: Painter.dataFrom(score, baked), new Painter(W, H, data),
// draw(out, t, fade), the calm flag, and it is stateless. What it draws is deliberately nothing.
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var P = NODE ? require('../../src/protocol.js') : root.SW;   // the protocol: P.PART_NAMES, P.ease, P.glidesFromScore, P.SPEC
  var PARTS = P.PART_NAMES;

  function Painter(W, H, data) {
    this.W = W; this.H = H; this.d = data; this.calm = false;   // calm: the viewer asked for reduced motion; move at about a third of the speed
    // Build every table you need here, once (noise fields, palettes, per-pixel coordinates...). Keep it under 4 seconds.
    this.prep();
  }

  // What the page hands the painter. Keep this function as it is.
  Painter.dataFrom = function (score, baked) {
    var c = score.clock, stepSec = 60 / c.bpm / c.stepsPerBeat, spp = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
    return { glides: P.glidesFromScore(score), phraseSec: stepSec * spp, phrases: c.phrases, fps: baked.fps, nm: baked.nm, scale: baked.scale, m: baked.meters };
  };

  // raw meter value of channel ch at meter frame f (30 frames a second)
  Painter.prototype.meter = function (ch, f) { var d = this.d, n = d.m.length / d.nm; if (f < 0) f = 0; if (f >= n) f = n - 1; return d.m[f * d.nm + ch] / 255 * d.scale[ch]; };

  // Smooth the meters once. Never draw a raw meter: the picture answers the slow swell of a voice, not single hits.
  Painter.prototype.prep = function () {
    var d = this.d, n = d.m.length / d.nm, self = this, f;
    // follow(ch, up, down): an envelope with the given rise and fall times in seconds, returned relative to its own
    // four second average, so it hovers around 1 (0..2) and says "this voice is swelling" or "sinking"
    function follow(ch, up, down) {
      var out = new Float32Array(n), slow = new Float32Array(n), e = 0, s = 0, ku = 1 - Math.exp(-1 / (up * d.fps)), kd = 1 - Math.exp(-1 / (down * d.fps)), ks = 1 - Math.exp(-1 / (4 * d.fps));
      for (f = 0; f < n; f++) { var x = self.meter(ch, f); e += (x - e) * (x > e ? ku : kd); s += (e - s) * ks; out[f] = e; slow[f] = s; }
      for (f = 0; f < n; f++) { var rel = out[f] / (slow[f] + 1e-5); out[f] = rel > 2 ? 2 : rel; }
      return out;
    }
    this.eKick = follow(0, 0.7, 1.4); this.eBass = follow(1, 0.7, 1.4); this.eHat = follow(2, 0.6, 1.2); this.ePerc = follow(3, 0.6, 1.2);
    this.eLine = follow(4, 0.6, 1.2); this.eAll = follow(6, 1.0, 2.0); this.eTex = follow(8, 0.8, 1.6);
    // If something in your picture travels, integrate its speed once here (every half second), so that any second of the
    // piece can be opened directly. Example: a clock that runs faster while the kick is on.
    var total = d.phrases * d.phraseSec + 12, N = Math.ceil(total / 0.5) + 2, acc = 0;
    this.travel = new Float32Array(N);
    for (f = 0; f < N; f++) { this.travel[f] = acc; var k = this.glide(f * 0.5, 'kick'); acc += 0.5 * (0.4 + 0.6 * (k.from.on + (k.to.on - k.from.on) * k.e)); }
  };
  // read a smoothed envelope at time t (seconds)
  Painter.prototype.env = function (arr, t) { var x = t * this.d.fps, i = Math.floor(x), fr = x - i, n = arr.length; if (i < 0) return arr[0]; if (i >= n - 1) return arr[n - 1]; return arr[i] + (arr[i + 1] - arr[i]) * fr; };
  // read the travelled distance at time t
  Painter.prototype.dist = function (t) { var x = t / 0.5, i = Math.floor(x), a = this.travel; if (i < 0) return 0; if (i >= a.length - 1) return a[a.length - 1]; return a[i] + (a[i + 1] - a[i]) * (x - i); };

  // The glide one part is in at time t: { from, to, e }. from and to are that part's settings (for example
  // { on: 0, level: 4, ... }), e runs 0..1, already eased. A part at rest has from equal to to and e = 1.
  // For a number (level, tone...) use from + (to - from) * e. For a choice (pad voicing, texture kind, perc timbre,
  // bass note) draw the look of from and the look of to and mix them by e, so one melts into the other.
  Painter.prototype.glide = function (t, part) {
    var d = this.d, ph = Math.floor(t / d.phraseSec), fr = t / d.phraseSec - ph;
    if (ph < 0) { ph = 0; fr = 0; } if (ph >= d.phrases) { ph = d.phrases - 1; fr = 1; }
    var g = d.glides[ph][part];
    return { from: g.from, to: g.to, e: g.g0 >= 1 ? 1 : P.ease(g.g0 + (g.g1 - g.g0) * fr) };
  };
  // one numeric setting, eased
  Painter.prototype.val = function (t, part, param) { var g = this.glide(t, part); return g.from[param] + (g.to[param] - g.from[param]) * g.e; };

  // Draw the frame for time t (seconds from the start of the track) into out, an RGBA byte array of W * H * 4.
  // fade 0..1 scales the light (the page uses it at the end). Must not depend on earlier calls.
  Painter.prototype.draw = function (out, t, fade) {
    var W = this.W, H = this.H, x, y, i = 0;
    var speed = this.calm ? 0.33 : 1, go = this.dist(t) * speed;   // use go wherever something travels
    var padOn = this.val(t, 'pad', 'on');
    for (y = 0; y < H; y++) for (x = 0; x < W; x++, i += 4) {
      var v = 18 + 14 * padOn * (y / H);
      out[i] = v * fade; out[i + 1] = v * fade; out[i + 2] = (v + 6) * fade; out[i + 3] = 255;
    }
  };

  if (NODE) module.exports = Painter; else root.SWPaint = Painter;
})(typeof self !== 'undefined' ? self : this);
