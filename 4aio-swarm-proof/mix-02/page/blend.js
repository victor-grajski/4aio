// The picture blend of the mix: dissolves one painter's picture into the next through a fixed soft noise mask.
// No DOM in here. Node: module.exports = Blend. Browser: self.SWBlend = Blend.
//
//   new Blend(W, H, decks)        decks: [{ painter, start, end }] in mix seconds, painters built at W x H.
//                                 `painter` is only read when a deck has to be drawn, so it may be a lazy getter.
//   blend.draw(out, tMix, frameIndex, fade)   fills an RGBA buffer (W * H * 4)
//   blend.where(tMix)             { a, b, u, w }: deck indexes (b is -1 outside overlaps) and place in the overlap
//
// Inside an overlap of A (outgoing) and B (incoming):  out = A + (B - A) * m, with
//   m = smoothstep(clamp((w * (1 + soft) - n(x, y)) / soft, 0, 1)),  w = smoothstep(u),  soft = 0.35.
// n is a seeded value noise with features about a quarter of the picture width. It is rank-equalised, so that the
// share of the picture inside the soft edge stays the same from start to end, and it spans exactly 0..1.
(function (root) {
  'use strict';
  var SOFT = 0.35, NQ = 4096, STALE = 0.5, SEED = 7, CELLS = 5, EVEN = 0.5;

  function smoothstep(x) { return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); }

  // integer hash of a lattice point, 0..1. Only integer maths, so every engine gives the same numbers.
  function hash(ix, iy, seed) {
    var h = (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ seed) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967295;
  }
  // value noise, quintic fade (smoother than bilinear: no creases at the lattice lines)
  function vnoise(x, y, seed) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    var ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    var a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  // The mask noise for one size: Float32Array, W * H, exactly 0 at its lowest point and exactly 1 at its highest.
  // Two octaves of value noise on lattices turned different ways (so no edge follows the pixel grid), then
  // spread toward an even spread of levels: `even` 0 keeps the raw noise, 1 makes every level equally common.
  function makeNoise(W, H, seed, across, even) {
    if (seed == null) seed = SEED;
    var N = W * H, raw = new Float32Array(N), x, y, i = 0, lo = Infinity, hi = -Infinity;
    var cells = (across || CELLS) / W;                       // lattice cells across the width; the cells are square
    if (even == null) even = EVEN;
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++, i++) {
        var u = (x + 0.5) * cells, v = (y + 0.5) * cells;
        var n = vnoise(u * 0.891 - v * 0.454 + 3.7, u * 0.454 + v * 0.891 + 9.2, seed)                      // turned 27 degrees
          + 0.3 * vnoise((u * 0.788 + v * 0.616) * 1.9 + 11.3, (v * 0.788 - u * 0.616) * 1.9 + 5.1, seed ^ 0x9e37);   // turned -38
        raw[i] = n; if (n < lo) lo = n; if (n > hi) hi = n;
      }
    }
    // the share of pixels that lie below each level, through a histogram
    var BINS = 65536, hist = new Uint32Array(BINS), bin = new Uint16Array(N), k = (BINS - 1) / ((hi - lo) || 1);
    for (i = 0; i < N; i++) { var q = Math.round((raw[i] - lo) * k); bin[i] = q; hist[q]++; }
    var below = new Float64Array(BINS), run = 0, top = 0;
    for (i = 0; i < BINS; i++) { below[i] = run; if (hist[i]) top = run; run += hist[i]; }
    var out = new Float32Array(N);
    for (i = 0; i < N; i++) out[i] = top > 0 ? (1 - even) * bin[i] / (BINS - 1) + even * below[bin[i]] / top : 0;
    return out;
  }

  function Blend(W, H, decks, opts) {
    this.W = W; this.H = H; this.decks = decks; this.soft = SOFT;
    this.noise = makeNoise(W, H, opts && opts.seed != null ? opts.seed : SEED);
    var N = W * H, i;
    this.nq = new Uint16Array(N);                           // the same noise, as an index into the per-frame table
    for (i = 0; i < N; i++) this.nq[i] = Math.round(this.noise[i] * (NQ - 1));
    this.lut = new Uint16Array(NQ); this.lutW = -1;         // mask value 0..256 for every noise level
    this.buf = []; this.bufT = []; this.bufFade = [];       // one picture per deck, and the time it was painted for
    for (i = 0; i < decks.length; i++) { this.buf.push(null); this.bufT.push(NaN); this.bufFade.push(NaN); }
    this.redrawn = 0;                                       // painters redrawn by the last draw call (1 or 2)
  }
  Blend.SOFT = SOFT;
  Blend.smoothstep = smoothstep;
  Blend.makeNoise = makeNoise;

  // Which decks sound at mix time t. a: the deck to show (the outgoing one inside an overlap), b: the incoming
  // deck or -1, u: place in the overlap 0..1, w = smoothstep(u).
  Blend.prototype.where = function (t) {
    var d = this.decks, n = d.length, i, a = -1, b = -1;
    for (i = 0; i < n; i++) if (t >= d[i].start && t < d[i].end) { a = b; b = i; }      // the two latest live decks
    if (b < 0) {                                            // before the first deck or after the last
      for (i = 0; i < n; i++) if (t >= d[i].start) b = i;
      if (b < 0) b = 0;
      return { a: b, b: -1, u: 0, w: 0 };
    }
    if (a < 0) return { a: b, b: -1, u: 0, w: 0 };
    var span = d[a].end - d[b].start, u = span > 0 ? (t - d[b].start) / span : 1;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    return { a: a, b: b, u: u, w: smoothstep(u) };
  };

  Blend.prototype.setMask = function (w) {
    if (w === this.lutW) return;
    var lut = this.lut, edge = w * (1 + SOFT), i;
    for (i = 0; i < NQ; i++) lut[i] = Math.round(256 * smoothstep((edge - i / (NQ - 1)) / SOFT));
    this.lutW = w;
  };
  // the mask as numbers 0..1 for a place u in an overlap (for tests and for anyone who wants to look at it)
  Blend.prototype.mask = function (u) {
    this.setMask(smoothstep(u));
    var N = this.W * this.H, m = new Float32Array(N), i;
    for (i = 0; i < N; i++) m[i] = this.lut[this.nq[i]] / 256;
    return m;
  };

  Blend.prototype.paintDeck = function (i, t, fade) {
    var d = this.decks[i];
    if (!this.buf[i]) this.buf[i] = new Uint8ClampedArray(this.W * this.H * 4);
    d.painter.draw(this.buf[i], t - d.start, fade);
    this.bufT[i] = t; this.bufFade[i] = fade; this.redrawn++;
  };

  Blend.prototype.draw = function (out, tMix, frameIndex, fade) {
    if (fade == null) fade = 1;
    var at = this.where(tMix), d = this.decks, i;
    this.redrawn = 0;
    if (at.b < 0) {                                         // one picture: straight to the output
      d[at.a].painter.draw(out, tMix - d[at.a].start, fade);
      for (i = 0; i < d.length; i++) this.bufT[i] = NaN;    // whatever was kept is old now
      this.redrawn = 1;
      return at;
    }
    var A = at.a, B = at.b;
    // a kept picture is good when it was painted for a moment close to this one, with the same fade
    var okA = Math.abs(tMix - this.bufT[A]) <= STALE && this.bufFade[A] === fade;
    var okB = Math.abs(tMix - this.bufT[B]) <= STALE && this.bufFade[B] === fade;
    var turnA = (frameIndex & 1) === 0;
    if (!okA || turnA) this.paintDeck(A, tMix, fade);       // one painter a call, taking turns;
    if (!okB || !turnA) this.paintDeck(B, tMix, fade);      // both on the first call and after a seek
    var a = this.buf[A], b = this.buf[B];
    if (at.u <= 0) { out.set(a); return at; }
    if (at.u >= 1) { out.set(b); return at; }
    this.setMask(at.w);
    var lut = this.lut, nq = this.nq, N = this.W * this.H, o = 0, m, v;
    for (i = 0; i < N; i++, o += 4) {
      m = lut[nq[i]];
      if (m === 0) { out[o] = a[o]; out[o + 1] = a[o + 1]; out[o + 2] = a[o + 2]; }
      else if (m === 256) { out[o] = b[o]; out[o + 1] = b[o + 1]; out[o + 2] = b[o + 2]; }
      else {
        v = a[o]; out[o] = v + (((b[o] - v) * m + 128) >> 8);
        v = a[o + 1]; out[o + 1] = v + (((b[o + 1] - v) * m + 128) >> 8);
        v = a[o + 2]; out[o + 2] = v + (((b[o + 2] - v) * m + 128) >> 8);
      }
      out[o + 3] = 255;
    }
    return at;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Blend; else root.SWBlend = Blend;
})(typeof self !== 'undefined' ? self : this);
