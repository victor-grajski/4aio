// What every painter needs, written once. A painter built on this draws one frame for any second of a piece,
// from the score alone: no memory of earlier frames, so any second can be opened directly, live or afterwards.
//   var Base = require('../../core/painter-base.js')   (in a browser: self.SWPainterBase)
//   function Painter(W, H, data) { Base.call(this, W, H, data); ...build your tables once... }
//   Painter.prototype = Object.create(Base.prototype);
//   Painter.dataFrom = Base.dataFrom(proto);            proto = Core.make(spec)
//   Painter.prototype.draw = function (out, t, fade) { ...fill out, RGBA bytes, W * H * 4... };
(function (root) {
  'use strict';
  function ease(g) { return g <= 0 ? 0 : g >= 1 ? 1 : g * g * (3 - 2 * g); }
  function Base(W, H, data) { this.W = W; this.H = H; this.d = data; this.calm = false; }
  // dataFrom(proto) returns the function the tools call: (score, baked) -> the data handed to the painter.
  // baked (slow loudness meters of the finished sound) is optional: a live picture has no finished sound yet.
  Base.dataFrom = function (proto) {
    return function (score, baked) {
      var c = score.clock;
      var d = { glides: proto.glidesFromScore(score), phraseSec: proto.phraseSeconds(c), phrases: c.phrases, clock: c };
      if (baked) { d.fps = baked.fps; d.nm = baked.nm; d.names = baked.names; d.scale = baked.scale; d.m = baked.meters; }
      return d;
    };
  };
  // which phrase time t (seconds) falls in, and how far through it (0..1)
  Base.prototype.where = function (t) {
    var d = this.d, ph = Math.floor(t / d.phraseSec), fr = t / d.phraseSec - ph;
    if (ph < 0) { ph = 0; fr = 0; }
    if (ph >= d.glides.length) { ph = d.glides.length - 1; fr = 1; }
    return { phrase: ph, fr: fr };
  };
  // The glide one part is in at time t: { from, to, e }. e runs 0..1, already eased. At rest from equals to and e is 1.
  // For a number use from + (to - from) * e. For a choice draw both looks and mix them by e.
  Base.prototype.glide = function (t, part) {
    var w = this.where(t), g = this.d.glides[w.phrase][part];
    return { from: g.from, to: g.to, e: g.g0 >= 1 ? 1 : ease(g.g0 + (g.g1 - g.g0) * w.fr) };
  };
  Base.prototype.val = function (t, part, param) { var g = this.glide(t, part); return g.from[param] + (g.to[param] - g.from[param]) * g.e; };
  // How far something has travelled by time t when its speed is speedAt(t). Summed in steps of a quarter second from
  // the start, so the answer for one second never depends on which frames were drawn before.
  Base.prototype.travelled = function (t, speedAt, key) {
    var c = this._tr || (this._tr = {}), a = c[key] || (c[key] = [0]), dt = 0.25, i = Math.floor(t / dt);
    if (i < 0) return 0;
    while (a.length <= i + 1) a.push(a[a.length - 1] + dt * speedAt.call(this, (a.length - 1) * dt));
    return a[i] + (a[i + 1] - a[i]) * (t / dt - i);
  };
  // a slow loudness meter by name at time t, 0..1 of its own largest value (0 when no baked meters were given)
  Base.prototype.meter = function (name, t) {
    var d = this.d; if (!d.m) return 0;
    var ch = d.names.indexOf(name); if (ch < 0) return 0;
    var n = d.m.length / d.nm, f = Math.round(t * d.fps); if (f < 0) f = 0; if (f >= n) f = n - 1;
    return d.m[f * d.nm + ch] / 255;
  };
  Base.ease = ease;
  if (typeof module !== 'undefined' && module.exports) module.exports = Base; else root.SWPainterBase = Base;
})(typeof self !== 'undefined' ? self : this);
