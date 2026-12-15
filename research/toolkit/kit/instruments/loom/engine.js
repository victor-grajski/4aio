// The loom's sound engine. Plain JavaScript, no dependencies.
// warp: plucked strings (a short burst of noise going round a delay line). weft: a chord of two-oscillator reed tones.
// treadle: a sine thump whose pitch falls. Same score in, same samples out; any block size; nothing looks ahead.
(function (root) {
  'use strict';
  var S = (typeof module !== 'undefined' && module.exports) ? require('./spec.js') : root.LoomSpec;
  var TAU = 6.283185307179586, CTL = 64, TAIL_SECONDS = 5, D3 = 146.832, THUMP_HZ = 55;
  var INDEX = [0.15, 0.6, 1.2, 2.0, 3.0], SWAY_HZ = [0.04, 0.1, 0.25, 0.6];
  function db(x) { return x <= 1e-12 ? -120 : Math.round(100 * Math.log10(x)) / 10; }
  function lerp(a, b, e) { return a + (b - a) * e; }

  function Engine(sr, score) {
    var c = score.clock, i, j;
    this.sr = sr; this.phrases = c.phrases;
    this.phraseLen = c.beatsPerBar * c.barsPerPhrase * 60 / c.bpm * sr;
    this.tail = Math.round(TAIL_SECONDS * sr); this.endAt = Math.round(c.phrases * this.phraseLen);
    this.glides = []; this.n = 0;
    // weft: 4 chords of 3 notes, each note a carrier and a modulator
    this.wHz = new Float64Array(12); for (i = 0; i < 4; i++) for (j = 0; j < 3; j++) this.wHz[i * 3 + j] = D3 * Math.pow(2, S.CHORDS[i][j] / 12);
    this.wPc = new Float64Array(12); this.wPm = new Float64Array(12); this.wL = new Float64Array(12); this.wR = new Float64Array(12);
    this.wW = new Float64Array(4); this.wWt = new Float64Array(4); this.swayPh = 0;
    this.c = { wAmp: 0, index: INDEX[1], sway: SWAY_HZ[1] }; this.t = { wAmp: 0, index: INDEX[1], sway: SWAY_HZ[1] };
    // warp: 8 strings
    var maxN = Math.ceil(sr / D3) + 4;
    this.strings = []; for (i = 0; i < 8; i++) this.strings.push({ on: false, buf: new Float32Array(maxN), N: 1, pos: 0, xp: 0, ax: 0, ay: 0, s: 0.5, C: 0, g: 0, amp: 0, l: 0.7, r: 0.7, age: 0, life: 0 });
    this.dLen = Math.max(1, Math.round(0.75 * 60 / c.bpm * sr)); this.dL = new Float32Array(this.dLen); this.dR = new Float32Array(this.dLen); this.dPos = 0;
    // treadle: 4 thumps
    this.thumps = []; for (i = 0; i < 4; i++) this.thumps.push({ on: false, age: 0, dur: 1, amp: 0, ph: 0, drop: 1 });
    this.meterHop = Math.round(sr / 30); this.meterNames = ['warp', 'weft', 'treadle', 'all'];
    this.mAcc = [0, 0, 0, 0]; this.mOut = [];
    this.rep = { n: 0, warp: 0, weft: 0, treadle: 0, master: 0, peak: 0 };
    this.ph = -1; this.nextSlotAt = 0; this.slot = 0; this.phStart = 0; this.phEnd = 1;
  }
  Engine.prototype.phraseStart = function (p) { return Math.round(p * this.phraseLen); };
  Engine.prototype.addPhrase = function (g) { this.glides.push(g); };
  Engine.prototype.report = function () {
    var r = this.rep, n = Math.max(1, r.n), out = { warp: db(r.warp / n), weft: db(r.weft / n), treadle: db(r.treadle / n), master: db(r.master / n), peak: Math.round(200 * Math.log10(Math.max(r.peak, 1e-6))) / 10 };
    this.rep = { n: 0, warp: 0, weft: 0, treadle: 0, master: 0, peak: 0 };
    return out;
  };
  Engine.prototype.takeMeters = function () { var out = new Float32Array(this.mOut); this.mOut = []; return out; };

  // start one string: fill its delay line with a repeatable burst of noise, duller or brighter with the tone
  Engine.prototype.pluck = function (b) {
    var v = this.strings[b.id % this.strings.length], sr = this.sr, P = sr / (D3 * Math.pow(2, b.semi / 12));
    var s = 0.5 - 0.09 * b.tone, N = Math.floor(P - s - 0.1), d = P - s - N, i, seed = ((b.id + 1) * 2654435761) | 0 || 1;
    var a = 0.15 + 0.2 * b.tone, z = 0, mean = 0, buf = v.buf;
    for (i = 0; i < N; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; z += a * ((seed | 0) / 2147483648 - z); buf[i] = z; mean += z; }
    mean /= N; var norm = 1 / Math.sqrt(a / (2 - a));
    for (i = 0; i < N; i++) buf[i] = (buf[i] - mean) * norm;
    var pan = (b.deg - 3) / 3;
    v.on = true; v.N = N; v.pos = 0; v.xp = 0; v.ax = 0; v.ay = 0; v.s = s; v.C = (1 - d) / (1 + d);
    v.g = Math.exp(-P / (b.ringSec * sr)); v.amp = b.amp; v.l = Math.sqrt(0.5 - 0.35 * pan); v.r = Math.sqrt(0.5 + 0.35 * pan); v.age = 0; v.life = b.ringSec * 7 * sr;
  };

  // Called every 64 samples, at fixed places on the timeline: read this phrase's glides and set targets.
  Engine.prototype.control = function () {
    var n = this.n, t = this.t, c = this.c, i;
    while (this.ph + 1 <= this.phrases && n >= this.phraseStart(this.ph + 1)) {     // a new phrase begins
      this.ph++; this.phStart = this.phraseStart(this.ph); this.phEnd = this.phraseStart(this.ph + 1); this.slot = 0; this.nextSlotAt = this.phStart;
    }
    var G = this.ph < this.phrases ? this.glides[this.ph] : null;
    if (!G) t.wAmp = 0;                                                             // after the last phrase the chord fades
    else {
      var fr = (n - this.phStart) / (this.phEnd - this.phStart);
      var w = G.weft, e = w.g0 >= 1 ? 1 : S.ease(w.g0 + (w.g1 - w.g0) * fr);
      t.wAmp = S.gain(w, e);
      t.index = lerp(INDEX[w.from.sheen], INDEX[w.to.sheen], e);
      t.sway = lerp(SWAY_HZ[w.from.sway], SWAY_HZ[w.to.sway], e);
      for (i = 0; i < 4; i++) this.wWt[i] = 0;
      this.wWt[w.from.chord] += 1 - e; this.wWt[w.to.chord] += e;                   // a choice: old and new cross-fade
      while (this.slot < S.SLOTS && n >= this.nextSlotAt) {                         // plucks and thumps
        var b = S.warpAt(G.warp, this.ph, this.slot); if (b) this.pluck(b);
        var k = S.treadleAt(G.treadle, this.ph, this.slot);
        if (k) { var v = this.thumps[k.id % this.thumps.length]; v.on = true; v.age = 0; v.dur = k.sec * this.sr; v.amp = k.amp; v.ph = 0; v.drop = 0.8 + 0.5 * k.weight; }
        this.slot++; this.nextSlotAt = Math.round(this.phStart + this.slot * (this.phEnd - this.phStart) / S.SLOTS);
      }
    }
    var kf = G ? 0.02 : 0.004;
    for (var key in t) c[key] += (t[key] - c[key]) * kf;                             // no setting ever jumps
    for (i = 0; i < 4; i++) this.wW[i] += (this.wWt[i] - this.wW[i]) * 0.02;
    this.swayPh += c.sway * CTL / this.sr;
    for (i = 0; i < 12; i++) {                                                       // each tone leans left and right in its own time
      this.wL[i] = 0.55 + 0.45 * Math.sin(TAU * (this.swayPh + i * 0.31)); this.wR[i] = 0.55 + 0.45 * Math.sin(TAU * (this.swayPh + i * 0.31 + 0.25));
    }
  };

  Engine.prototype.render = function (L, R, N) {
    var sr = this.sr, c = this.c, rep = this.rep, i, j, HOP = this.meterHop, v;
    for (i = 0; i < N; i++) {
      if (this.n % CTL === 0) this.control();
      // weft
      var wl = 0, wr = 0;
      for (j = 0; j < 12; j++) {
        this.wPc[j] += this.wHz[j] / sr; this.wPm[j] += this.wHz[j] * 2.003 / sr;
        var w = this.wW[(j / 3) | 0];
        if (w > 1e-4) { var o = w * Math.sin(TAU * this.wPc[j] + c.index * Math.sin(TAU * this.wPm[j])); wl += o * this.wL[j]; wr += o * this.wR[j]; }
      }
      wl *= c.wAmp * 0.11; wr *= c.wAmp * 0.11;
      // warp
      var pl = 0, pr = 0;
      for (j = 0; j < this.strings.length; j++) {
        v = this.strings[j]; if (!v.on) continue;
        var x = v.buf[v.pos], lp = x + v.s * (v.xp - x); v.xp = x;
        var y = v.C * lp + v.ax - v.C * v.ay; v.ax = lp; v.ay = y;
        v.buf[v.pos] = y * v.g; v.pos++; if (v.pos >= v.N) v.pos = 0;
        var s = x * v.amp * 0.45 * Math.min(1, v.age / (0.002 * sr));
        pl += s * v.l; pr += s * v.r; v.age++;
        if (v.age > v.life) v.on = false;
      }
      // treadle
      var tm = 0;
      for (j = 0; j < this.thumps.length; j++) {
        v = this.thumps[j]; if (!v.on) continue;
        v.ph += THUMP_HZ * (1 + v.drop * Math.exp(-v.age / (0.035 * sr))) / sr;
        tm += Math.sin(TAU * v.ph) * Math.min(1, v.age / (0.004 * sr)) * Math.exp(-v.age / v.dur) * v.amp * 0.4; v.age++;
        if (v.age > v.dur * 9) v.on = false;
      }
      // a soft echo for the plucks, crossing sides
      var p = this.dPos, eL = this.dL[p], eR = this.dR[p];
      this.dL[p] = pl + eR * 0.35; this.dR[p] = pr + eL * 0.35; this.dPos = (p + 1) % this.dLen;
      var xL = wl + pl + tm + eL * 0.45, xR = wr + pr + tm + eR * 0.45;
      xL = Math.tanh(xL * 1.1) * 0.85; xR = Math.tanh(xR * 1.1) * 0.85;                // soft ceiling, never clips
      if (this.n >= this.endAt) { var q = 1 - (this.n - this.endAt) / this.tail; q = q <= 0 ? 0 : q * q * (3 - 2 * q); xL *= q; xR *= q; }   // whatever still rings after the last phrase fades with the tail
      L[i] = xL; R[i] = xR;
      // what the players and the painter are told
      var mono = (xL + xR) * 0.5, pp = (pl * pl + pr * pr) * 0.5 + (eL * eL + eR * eR) * 0.1, ww = (wl * wl + wr * wr) * 0.5, tt = tm * tm;
      rep.n++; rep.warp += pp; rep.weft += ww; rep.treadle += tt; rep.master += mono * mono;
      if (Math.abs(xL) > rep.peak) rep.peak = Math.abs(xL); if (Math.abs(xR) > rep.peak) rep.peak = Math.abs(xR);
      this.mAcc[0] += Math.sqrt(pp); this.mAcc[1] += Math.sqrt(ww); this.mAcc[2] += Math.sqrt(tt); this.mAcc[3] += Math.abs(mono);
      this.n++;
      if (this.n % HOP === 0) { for (j = 0; j < 4; j++) { this.mOut.push(this.mAcc[j] / HOP); this.mAcc[j] = 0; } }
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine; else root.LoomEngine = Engine;
})(typeof self !== 'undefined' ? self : this);
