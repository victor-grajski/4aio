// The starter instrument's sound engine. Plain JavaScript, no dependencies, about 150 lines.
// It meets the engine contract in docs/CONTRACTS.md:
//   same score in, same samples out; any block size gives the same samples; nothing looks ahead.
(function (root) {
  'use strict';
  var S = (typeof module !== 'undefined' && module.exports) ? require('./spec.js') : root.StarterSpec;
  var TAU = 6.283185307179586, CTL = 64, TAIL_SECONDS = 6;
  var BEAT_HZ = [0, 0.25, 0.6, 1.3, 2.6], BREATH_HZ = [0.03, 0.06, 0.12, 0.25];
  function db(x) { return x <= 1e-12 ? -120 : Math.round(100 * Math.log10(x)) / 10; }
  function lerp(a, b, e) { return a + (b - a) * e; }

  function Engine(sr, score) {
    var c = score.clock;
    this.sr = sr; this.phrases = c.phrases;
    this.phraseLen = c.beatsPerBar * c.barsPerPhrase * 60 / c.bpm * sr;
    this.tail = Math.round(TAIL_SECONDS * sr); this.endAt = Math.round(c.phrases * this.phraseLen);
    this.glides = []; this.n = 0;
    this.gPh = new Float64Array(15);                       // ground: per note, left, right and an octave above
    this.gW = new Float64Array(5); this.gWt = new Float64Array(5);
    this.c = { gAmp: 0, beat: 0, aAmp: 0, aCut: Math.log(400), breath: 0.06 }; this.t = { gAmp: 0, beat: 0, aAmp: 0, aCut: Math.log(400), breath: 0.06 };
    this.seedL = 0x1234567; this.seedR = 0x89abcde; this.breathPh = 0;
    this.f = [0, 0, 0, 0]; this.g = 0; this.k = 0.5;      // air filter state (two channels) and coefficients
    this.voices = []; for (var i = 0; i < 16; i++) this.voices.push({ on: false, age: 0, f: 0, dec: 1, amp: 0, l: 0, r: 0, p1: 0, p2: 0, p3: 0 });
    this.dLen = Math.round(0.75 * 60 / c.bpm * sr); this.dL = new Float32Array(this.dLen); this.dR = new Float32Array(this.dLen); this.dPos = 0;
    this.meterHop = Math.round(sr / 30); this.meterNames = ['ground', 'air', 'bell', 'all'];
    this.mAcc = [0, 0, 0, 0]; this.mOut = [];
    this.rep = { n: 0, ground: 0, air: 0, bell: 0, master: 0, peak: 0 };
    this.ph = -1; this.nextSlotAt = 0; this.slot = 0; this.phStart = 0; this.phEnd = 1;
  }
  Engine.prototype.phraseStart = function (p) { return Math.round(p * this.phraseLen); };
  Engine.prototype.addPhrase = function (g) { this.glides.push(g); };
  Engine.prototype.report = function () {
    var r = this.rep, n = Math.max(1, r.n), out = { ground: db(r.ground / n), air: db(r.air / n), bell: db(r.bell / n), master: db(r.master / n), peak: Math.round(200 * Math.log10(Math.max(r.peak, 1e-6))) / 10 };
    this.rep = { n: 0, ground: 0, air: 0, bell: 0, master: 0, peak: 0 };
    return out;
  };
  Engine.prototype.takeMeters = function () { var out = new Float32Array(this.mOut); this.mOut = []; return out; };

  function rnd(o, key) { var s = o[key]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; o[key] = s; return (s | 0) / 2147483648; }

  // Called every 64 samples, at fixed places on the timeline: read this phrase's glides and set targets.
  Engine.prototype.control = function () {
    var n = this.n, t = this.t, c = this.c, i;
    while (this.ph + 1 <= this.phrases && n >= this.phraseStart(this.ph + 1)) {     // a new phrase begins
      this.ph++; this.phStart = this.phraseStart(this.ph); this.phEnd = this.phraseStart(this.ph + 1); this.slot = 0; this.nextSlotAt = this.phStart;
    }
    var G = this.ph < this.phrases ? this.glides[this.ph] : null;
    if (!G) { t.gAmp = 0; t.aAmp = 0; }                                             // after the last phrase everything fades
    else {
      var fr = (n - this.phStart) / (this.phEnd - this.phStart);
      var g = G.ground, e = g.g0 >= 1 ? 1 : S.ease(g.g0 + (g.g1 - g.g0) * fr);
      t.gAmp = lerp(g.from.on, g.to.on, e) * Math.pow(10, (lerp(g.from.level, g.to.level, e) - 4) * 3 / 20);
      t.beat = lerp(BEAT_HZ[g.from.beat], BEAT_HZ[g.to.beat], e);
      for (i = 0; i < 5; i++) this.gWt[i] = 0;
      this.gWt[g.from.pitch] += 1 - e; this.gWt[g.to.pitch] += e;                   // a choice: old and new cross-fade
      var a = G.air; e = a.g0 >= 1 ? 1 : S.ease(a.g0 + (a.g1 - a.g0) * fr);
      t.aAmp = lerp(a.from.on, a.to.on, e) * Math.pow(10, (lerp(a.from.level, a.to.level, e) - 4) * 3 / 20);
      t.aCut = Math.log(180 * Math.pow(2, lerp(a.from.height, a.to.height, e) * 0.8));
      t.breath = lerp(BREATH_HZ[a.from.breath], BREATH_HZ[a.to.breath], e);
      while (this.slot < S.SLOTS && n >= this.nextSlotAt) {                         // bell strokes
        var b = S.bellAt(G.bell, this.ph, this.slot);
        if (b) { var v = this.voices[b.id % this.voices.length]; v.on = true; v.age = 0; v.f = 220 * Math.pow(2, b.semi / 12); v.dec = b.ringSec * this.sr; v.amp = b.amp; v.l = Math.sqrt(0.5 - 0.4 * b.pan); v.r = Math.sqrt(0.5 + 0.4 * b.pan); v.p1 = v.p2 = v.p3 = 0; }
        this.slot++; this.nextSlotAt = Math.round(this.phStart + this.slot * (this.phEnd - this.phStart) / S.SLOTS);
      }
    }
    var kf = G ? 0.02 : 0.004;
    for (var key in t) c[key] += (t[key] - c[key]) * kf;                             // no setting ever jumps
    for (i = 0; i < 5; i++) this.gW[i] += (this.gWt[i] - this.gW[i]) * 0.02;
    var w = Math.tan(Math.PI * Math.min(0.45, Math.exp(c.aCut) / this.sr)); this.g = w; this.k = 0.7;
  };

  Engine.prototype.render = function (L, R, N) {
    var sr = this.sr, c = this.c, rep = this.rep, f = this.f, i, j, HOP = this.meterHop;
    for (i = 0; i < N; i++) {
      if (this.n % CTL === 0) this.control();
      // ground
      var gl = 0, gr = 0;
      for (j = 0; j < 5; j++) {
        var hz = 55 * Math.pow(2, S.SEMI[j] / 12), w = this.gW[j];
        this.gPh[j * 3] += hz / sr; this.gPh[j * 3 + 1] += (hz + c.beat) / sr; this.gPh[j * 3 + 2] += hz * 2.003 / sr;
        if (w > 1e-4) { var o = 0.22 * Math.sin(TAU * this.gPh[j * 3 + 2]); gl += w * (Math.sin(TAU * this.gPh[j * 3]) + o); gr += w * (Math.sin(TAU * this.gPh[j * 3 + 1]) + o); }
      }
      gl *= c.gAmp * 0.30; gr *= c.gAmp * 0.30;
      // air: noise through a band filter, breathing
      this.breathPh += c.breath / sr;
      var br = 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(TAU * this.breathPh)), g = this.g, k = this.k, d = 1 / (1 + g * (g + k));
      var xl = rnd(this, 'seedL'), xr = rnd(this, 'seedR');
      var v1 = (f[0] + g * (xl - f[1])) * d, v2 = f[1] + g * v1; f[0] = 2 * v1 - f[0]; f[1] = 2 * v2 - f[1]; var al = v1 * c.aAmp * br * 0.5;
      v1 = (f[2] + g * (xr - f[3])) * d; v2 = f[3] + g * v1; f[2] = 2 * v1 - f[2]; f[3] = 2 * v2 - f[3]; var ar = v1 * c.aAmp * br * 0.5;
      // bell
      var bl = 0, bR = 0;
      for (j = 0; j < this.voices.length; j++) {
        var v = this.voices[j]; if (!v.on) continue;
        var env = Math.min(1, v.age / (0.006 * sr)) * Math.exp(-v.age / v.dec);
        v.p1 += v.f / sr; v.p2 += v.f * 2.76 / sr; v.p3 += v.f * 5.4 / sr;
        var s = (Math.sin(TAU * v.p1) + 0.45 * Math.sin(TAU * v.p2) * Math.exp(-v.age / (v.dec * 0.5)) + 0.2 * Math.sin(TAU * v.p3) * Math.exp(-v.age / (v.dec * 0.25))) * env * v.amp * 0.2;
        bl += s * v.l; bR += s * v.r; v.age++;
        if (v.age > v.dec * 9) v.on = false;
      }
      // echo for the bell and a little of the air, crossing sides
      var p = this.dPos, eL = this.dL[p], eR = this.dR[p];
      this.dL[p] = bl + al * 0.2 + eR * 0.42; this.dR[p] = bR + ar * 0.2 + eL * 0.42; this.dPos = (p + 1) % this.dLen;
      var xL = gl + al + bl + eL * 0.5, xR = gr + ar + bR + eR * 0.5;
      xL = Math.tanh(xL * 1.1) * 0.85; xR = Math.tanh(xR * 1.1) * 0.85;                // soft ceiling, never clips
      if (this.n >= this.endAt) { var q = 1 - (this.n - this.endAt) / this.tail; q = q <= 0 ? 0 : q * q * (3 - 2 * q); xL *= q; xR *= q; }   // whatever still rings after the last phrase fades with the tail
      L[i] = xL; R[i] = xR;
      // what the players and the painter are told
      var mono = (xL + xR) * 0.5, gg = (gl * gl + gr * gr) * 0.5, aa = (al * al + ar * ar) * 0.5, bb = (bl * bl + bR * bR) * 0.5;      // each part's own sound before the shared echo
      rep.n++; rep.ground += gg; rep.air += aa; rep.bell += bb; rep.master += mono * mono;
      if (Math.abs(xL) > rep.peak) rep.peak = Math.abs(xL); if (Math.abs(xR) > rep.peak) rep.peak = Math.abs(xR);
      this.mAcc[0] += Math.sqrt(gg); this.mAcc[1] += Math.sqrt(aa); this.mAcc[2] += Math.sqrt(bb); this.mAcc[3] += Math.abs(mono);
      this.n++;
      if (this.n % HOP === 0) { for (j = 0; j < 4; j++) { this.mOut.push(this.mAcc[j] / HOP); this.mAcc[j] = 0; } }
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine; else root.StarterEngine = Engine;
})(typeof self !== 'undefined' ? self : this);
