// Live use of the proof-02 toolkit: an open-ended score, an engine driver that renders a little
// ahead of the speakers and closes each phrase when the render head reaches its top, causal
// meters for the picture, and a painter that reads them. Pure logic: runs in Node and the browser.
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var P = NODE ? require('./protocol.js') : root;
  var Engine = NODE ? require('./audio.js').Engine : root.Engine;
  var Painter = NODE ? require('./paint.js') : self.SWPaint;
  var NO_END = 1e9;

  // ---- a score with no fixed length: the same walk as protocol.js walk(), one phrase at a time
  function LiveScore(initial) {
    this.initial = P.cloneState(initial || P.initialState());
    this.s = P.cloneState(this.initial);
    this.act = {};
    this.events = [];
    this.glides = [];
  }
  // moves: [{ part, move, agent, note }] in the order they count. Returns the events as recorded.
  LiveScore.prototype.close = function (moves) {
    var p = this.glides.length, self = this, out = [];
    (moves || []).forEach(function (m) {
      var ev = { phrase: p, part: m.part, agent: m.agent || m.part, move: m.move || { op: 'hold' }, note: m.note || '' };
      if (ev.move.op !== 'hold') {
        var a = self.act[m.part], busy = a ? a.start + a.over : 0;
        var t = P.checkTiming(ev.move, p, busy, NO_END), r = t.ok ? P.applyMove(self.s, m.part, ev.move) : t;
        if (!r.ok) { ev.refused = r.error; ev.move = { op: 'hold' }; }
        else {
          self.act[m.part] = { from: P.cloneState(self.s[m.part]), to: P.cloneState(r.next[m.part]), start: p, over: ev.move.over };
          self.s = r.next; ev.before = r.before; ev.after = r.after;
        }
      }
      self.events.push(ev); out.push(ev);
    });
    var g = {};
    P.PART_NAMES.forEach(function (part) {
      var a = self.act[part];
      if (a && p < a.start + a.over) g[part] = { from: a.from, to: a.to, g0: (p - a.start) / a.over, g1: (p - a.start + 1) / a.over, start: a.start, over: a.over };
      else { var cur = P.cloneState(self.s[part]); g[part] = { from: cur, to: cur, g0: 1, g1: 1, start: -1, over: 0 }; }
    });
    this.glides.push(g);
    return out;
  };
  // the phrase at which a part is free to move again (0 if it is free)
  LiveScore.prototype.busyUntil = function (part) { var a = this.act[part]; return a ? a.start + a.over : 0; };

  // ---- the engine driver
  var FPS = 30, FOL_RING = 4096, METER_RING = 8192, TAIL_SEC = 9;
  function Follower(up, down) {
    this.ku = 1 - Math.exp(-1 / (up * FPS)); this.kd = 1 - Math.exp(-1 / (down * FPS)); this.ks = 1 - Math.exp(-1 / (4 * FPS));
    this.e = 0; this.s = 0; this.ring = new Float32Array(FOL_RING);
  }
  Follower.prototype.push = function (f, x) {
    this.e += (x - this.e) * (x > this.e ? this.ku : this.kd); this.s += (this.e - this.s) * this.ks;
    var rel = this.e / (this.s + 1e-5); this.ring[f % FOL_RING] = rel > 2 ? 2 : rel;
  };

  function LiveSet(sr) {
    this.sr = sr;
    var eng = this.eng = new Engine(sr);
    eng.totalPhrases = NO_END;
    eng.meters = new Float32Array(METER_RING * Engine.NM); eng.meterRing = METER_RING;
    this.score = new LiveScore(P.initialState());
    eng.glides = this.score.glides;
    var c = P.SPEC.clock;
    this.phraseSec = 60 / c.bpm / c.stepsPerBeat * c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
    this.closed = 0;            // phrases closed so far = index of the next phrase to close
    this.ended = false; this.endSample = -1; this.wantEnd = false;
    this.heard = [];            // heard[r] = loudness report of phrase r, known once r has been rendered
    this.collect = null;        // function (r) -> moves for phrase r, or null to end the set here
    this.onClose = null;        // function (r, events) after phrase r is closed
    this.fol = { duck: new Follower(0.7, 1.4), hat: new Follower(0.6, 1.2), perc: new Follower(0.6, 1.2), line: new Follower(0.6, 1.2), pitch: { ring: new Float32Array(FOL_RING), p: null } };
    this.frames = 0;            // picture meter frames computed so far
    this.kp = 1 - Math.exp(-1 / (2.5 * FPS));
    this.renderMs = 0; this.renderedSamples = 0;
  }
  LiveSet.FPS = FPS; LiveSet.TAIL_SEC = TAIL_SEC;
  LiveSet.prototype.phraseStart = function (p) { return this.eng.phraseStartSample(p); };
  LiveSet.prototype.head = function () { return this.eng.n; };
  LiveSet.prototype.done = function () { return this.ended && this.eng.n >= this.endSample; };

  LiveSet.prototype.closePhrase = function () {
    var r = this.closed, eng = this.eng;
    if (r > 0) { this.heard[r - 1] = eng.report(); }
    eng.resetReport();
    var moves = this.wantEnd ? null : (this.collect ? this.collect(r) : []);
    if (moves === null) {       // no glides for phrase r: the engine fades out by itself and rings for a few seconds
      this.ended = true; this.endSample = this.phraseStart(r) + Math.round(TAIL_SEC * this.sr);
      if (this.onClose) this.onClose(r, null);
      return;
    }
    var events = this.score.close(moves);
    this.closed = r + 1;
    if (this.onClose) this.onClose(r, events);
  };

  // Render until the head reaches `target` (a sample index). sink(L, R) gets each block.
  LiveSet.prototype.renderTo = function (target, sink, block) {
    var eng = this.eng, B = block || 2048, t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now()), n0 = eng.n;
    while (eng.n < target && !this.done()) {
      if (!this.ended && eng.n >= this.phraseStart(this.closed)) { this.closePhrase(); if (this.ended && this.done()) break; }
      var limit = this.ended ? this.endSample : this.phraseStart(this.closed);
      var N = Math.min(B, target - eng.n, limit - eng.n);
      if (N <= 0) break;
      var L = new Float32Array(N), R = new Float32Array(N);
      eng.render(L, R, N);
      this.meterFrames();
      sink(L, R);
    }
    this.renderMs += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0; this.renderedSamples += eng.n - n0;
  };

  // The picture's slow envelopes, computed as the sound is made (the offline painter scans the whole piece instead).
  LiveSet.prototype.meterFrames = function () {
    var eng = this.eng, NM = Engine.NM, HOP = Engine.METER_HOP, src = eng.meters, sr = this.sr, fol = this.fol, v = [0, 0, 0, 0, 0, 0, 0, 0];
    for (;;) {
      var f = this.frames, a = Math.floor(f / FPS * sr / HOP), b = Math.max(a + 1, Math.floor((f + 1) / FPS * sr / HOP));
      if (eng.n <= (b - 1) * HOP) break;
      for (var c = 0; c < NM; c++) { var s = 0; for (var k = a; k < b; k++) s += Math.abs(src[(k % METER_RING) * NM + c]); v[c] = s / (b - a); }
      fol.duck.push(f, v[0]); fol.hat.push(f, v[2]); fol.perc.push(f, v[3]); fol.line.push(f, v[4]);
      var pt = fol.pitch; if (pt.p === null) pt.p = v[5]; pt.p += (v[5] - pt.p) * this.kp; pt.ring[f % FOL_RING] = pt.p;
      this.frames = f + 1;
    }
  };
  LiveSet.prototype.envAt = function (ring, t) {
    var x = t * FPS, i = Math.floor(x), fr = x - i, hi = this.frames - 1, lo = Math.max(0, this.frames - FOL_RING + 1);
    if (hi < 0) return 1;
    if (i < lo) return ring[lo % FOL_RING];
    if (i >= hi) return ring[hi % FOL_RING];
    var p = ring[i % FOL_RING], q = ring[(i + 1) % FOL_RING];
    return p + (q - p) * fr;
  };

  // ---- the proof's painter, reading a set that is still being played
  function LivePainter(W, H, set) {
    this.set = set;
    var d = { glides: set.score.glides, phraseSec: set.phraseSec, fps: FPS, nm: Engine.NM, scale: [1, 1, 1, 1, 1, 1, 1, 1], m: new Uint8Array(Engine.NM) };
    Object.defineProperty(d, 'phrases', { get: function () { return Math.max(1, set.score.glides.length); } });
    Painter.call(this, W, H, d);
  }
  LivePainter.prototype = Object.create(Painter.prototype);
  LivePainter.prototype.constructor = LivePainter;
  LivePainter.prototype.prep = function () {
    var f = this.set.fol;
    this.eDuck = f.duck.ring; this.eHat = f.hat.ring; this.ePerc = f.perc.ring; this.eLine = f.line.ring; this.ePitch = f.pitch.ring;
    this.tau = new Float64Array(2 * 3600 * 48 + 4);   // flow time every half second, room for 48 hours
    this.tauDone = 1; this.tauAcc = 0;
  };
  LivePainter.prototype.env = function (ring, t) { return this.set.envAt(ring, t); };
  // flow time is a running sum; it is only extended over phrases whose glides are already known
  LivePainter.prototype.ensureTau = function (t) {
    var need = Math.min(Math.floor(t / 0.5) + 2, this.tau.length - 1), set = this.set, known = set.score.glides.length * set.phraseSec;
    while (this.tauDone <= need) {
      var f = this.tauDone - 1;
      if (f * 0.5 >= known && !set.ended) break;
      var v = this.visAt(f * 0.5);
      this.tauAcc += 0.5 * (0.3 + 0.45 * v.kA + 0.2 * v.padMotion * v.padC + 0.15 * v.hB + 0.1 * v.bH);
      this.tau[this.tauDone++] = this.tauAcc;
    }
  };
  LivePainter.prototype.draw = function (out, t, fade) {
    if (!this.set.score.glides.length) return;
    this.ensureTau(t);
    var tmax = (this.tauDone - 1) * 0.5 - 1e-6;      // never read flow time that is not summed yet
    if (t > tmax) t = tmax; if (t < 0) t = 0;
    Painter.prototype.draw.call(this, out, t, fade);
  };

  root.LiveScore = LiveScore;
  root.LiveSet = LiveSet;
  root.LivePainter = LivePainter;
})(typeof module !== 'undefined' && module.exports ? module.exports : (self.SW = self.SW || {}));
