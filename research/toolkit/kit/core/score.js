// swarm-score core. One clock, one shared state, a short list of legal moves.
// Nothing in this file knows what the parts are. The parts come from an instrument's spec:
//   spec = { version, clock, overChoices, maxBy, parts: { name: { hears, sees, params: { p: { min, max, init, doc, wrap? } }, steps? } } }
// make(spec) returns the pure functions every other tool uses: legal moves, and the walk that turns a
// score into the glide every part is in during every phrase. Pure data and pure functions; loads in Node
// (require) and in a browser (self.SWCore).
(function (root) {
  'use strict';

  function ease(g) { return g <= 0 ? 0 : g >= 1 ? 1 : g * g * (3 - 2 * g); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  // seconds in one phrase
  function phraseSeconds(clock) { return clock.beatsPerBar * clock.barsPerPhrase * 60 / clock.bpm; }

  // Is this a spec the tools can work with? Returns a list of problems (empty when fine).
  function checkSpec(spec) {
    var bad = [], c = spec && spec.clock;
    if (!spec || typeof spec !== 'object') return ['spec must be an object'];
    if (typeof spec.version !== 'string') bad.push('version must be a string, for example "my-instrument/0.1"');
    if (!c || !(c.bpm > 0) || !(c.stepsPerBeat > 0) || !(c.beatsPerBar > 0) || !(c.barsPerPhrase > 0) || !(c.phrases > 0)) bad.push('clock needs bpm, stepsPerBeat, beatsPerBar, barsPerPhrase, phrases');
    if (!Array.isArray(spec.overChoices) || !spec.overChoices.length || spec.overChoices.some(function (o) { return !(Number.isInteger(o) && o > 0); })) bad.push('overChoices must be a list of whole phrase counts, for example [1, 2, 4]');
    if (!(Number.isInteger(spec.maxBy) && spec.maxBy > 0)) bad.push('maxBy must be a whole number above 0');
    var names = spec.parts ? Object.keys(spec.parts) : [];
    if (!names.length) bad.push('parts must hold at least one part');
    names.forEach(function (p) {
      var d = spec.parts[p];
      if (typeof d.hears !== 'string' || !d.hears) bad.push(p + ': hears must say in words what this part sounds like');
      if (typeof d.sees !== 'string' || !d.sees) bad.push(p + ': sees must say in words what this part looks like');
      var ks = d.params ? Object.keys(d.params) : [];
      if (!ks.length) bad.push(p + ': needs at least one param');
      ks.forEach(function (k) {
        var q = d.params[k];
        if (!(Number.isInteger(q.min) && Number.isInteger(q.max) && Number.isInteger(q.init) && q.min <= q.init && q.init <= q.max && q.min < q.max)) bad.push(p + '.' + k + ': min, max, init must be whole numbers with min <= init <= max and min < max');
        if (typeof q.doc !== 'string' || !q.doc) bad.push(p + '.' + k + ': doc must say what each end of the ladder means, for the ear and for the eye');
      });
      if (d.steps && !(Number.isInteger(d.steps.count) && Array.isArray(d.steps.init) && d.steps.init.length === d.steps.count)) bad.push(p + ': steps needs count, min, max and an init list of that length');
    });
    return bad;
  }

  function make(spec) {
    var PART_NAMES = Object.keys(spec.parts);

    function initialState() {
      var s = {};
      PART_NAMES.forEach(function (p) {
        var def = spec.parts[p];
        s[p] = {};
        Object.keys(def.params).forEach(function (k) { s[p][k] = def.params[k].init; });
        if (def.steps) s[p].steps = def.steps.init.slice();
      });
      return s;
    }

    // Checks the shape and range of a move against a state. Returns { ok, error, next, before, after }.
    // Never changes its input.
    function applyMove(state, part, move) {
      var def = spec.parts[part];
      if (!def) return { ok: false, error: 'unknown part ' + part };
      if (!move || typeof move !== 'object') return { ok: false, error: 'move must be an object' };
      var next = clone(state);
      if (move.op === 'hold') return { ok: true, next: next, before: null, after: null };
      if (move.op !== 'nudge' && move.op !== 'step') return { ok: false, error: 'unknown op ' + move.op + '. Legal ops: hold, nudge, step' };
      if (!(Number.isInteger(move.by) && move.by !== 0 && Math.abs(move.by) <= spec.maxBy)) return { ok: false, error: 'by must be a whole number from -' + spec.maxBy + ' to ' + spec.maxBy + ', not 0' };
      if (spec.overChoices.indexOf(move.over) < 0) return { ok: false, error: 'over must be one of ' + spec.overChoices.join(', ') + ' (phrases the change takes to arrive)' };
      if (move.op === 'nudge') {
        var pd = def.params[move.param];
        if (!pd) return { ok: false, error: 'part ' + part + ' has no param ' + move.param + '. Its params: ' + Object.keys(def.params).join(', ') };
        var v = state[part][move.param] + move.by;
        if (pd.wrap) { var span = pd.max - pd.min + 1; v = ((v - pd.min) % span + span) % span + pd.min; }
        else if (v < pd.min || v > pd.max) return { ok: false, error: move.param + ' is at ' + state[part][move.param] + ' and its range is ' + pd.min + '..' + pd.max };
        next[part][move.param] = v;
        return { ok: true, next: next, before: state[part][move.param], after: v };
      }
      if (!def.steps) return { ok: false, error: 'part ' + part + ' has no steps' };
      var i = move.index;
      if (!(Number.isInteger(i) && i >= 0 && i < def.steps.count)) return { ok: false, error: 'index must be 0..' + (def.steps.count - 1) };
      var w = state[part].steps[i] + move.by;
      if (w < def.steps.min || w > def.steps.max) return { ok: false, error: 'step ' + i + ' is at ' + state[part].steps[i] + ' and its range is ' + def.steps.min + '..' + def.steps.max };
      next[part].steps[i] = w;
      return { ok: true, next: next, before: state[part].steps[i], after: w };
    }

    // busyUntil: the phrase at which the part's glide in progress arrives (0 if none).
    function checkTiming(move, phrase, busyUntil, totalPhrases) {
      if (!move || move.op === 'hold') return { ok: true };
      if (phrase < busyUntil) return { ok: false, error: 'this part is still gliding and is free again at phrase ' + busyUntil };
      if (phrase + move.over > totalPhrases) return { ok: false, error: 'a glide over ' + move.over + ' phrases from phrase ' + phrase + ' would arrive after the piece ends at phrase ' + totalPhrases };
      return { ok: true };
    }

    // Walk a score. For every phrase: the settled state, and per part the glide in progress
    // { from, to, g0, g1, start, over }, where g0..g1 is the share of the glide this phrase covers.
    // A part at rest has from equal to to and g0 = g1 = 1.
    function walk(score, upTo) {
      var s = clone(score.initial), act = {}, states = [], glides = [], init = initialState();
      PART_NAMES.forEach(function (part) { if (!s[part]) s[part] = init[part]; });
      var n = upTo == null ? score.clock.phrases : upTo;
      for (var p = 0; p < n; p++) {
        (score.events || []).forEach(function (e) {
          if (e.phrase !== p || !e.move || e.move.op === 'hold') return;
          if (!checkTiming(e.move, p, act[e.part] ? act[e.part].start + act[e.part].over : 0, score.clock.phrases).ok) return;
          var r = applyMove(s, e.part, e.move);
          if (!r.ok) return;
          act[e.part] = { from: clone(s[e.part]), to: clone(r.next[e.part]), start: p, over: e.move.over };
          s = r.next;
        });
        var g = {};
        PART_NAMES.forEach(function (part) {
          var a = act[part];
          if (a && p < a.start + a.over) g[part] = { from: a.from, to: a.to, g0: (p - a.start) / a.over, g1: (p - a.start + 1) / a.over, start: a.start, over: a.over };
          else { var cur = clone(s[part]); g[part] = { from: cur, to: cur, g0: 1, g1: 1, start: -1, over: 0 }; }
        });
        states.push(clone(s)); glides.push(g);
      }
      return { states: states, glides: glides };
    }

    function moveText(e) {
      var m = e.move;
      if (!m || m.op === 'hold') return 'hold';
      var tail = ' over ' + m.over + (m.over === 1 ? ' phrase' : ' phrases');
      if (m.op === 'nudge') return m.param + ' ' + e.before + ' -> ' + e.after + tail;
      if (m.op === 'step') return 'step ' + m.index + ': ' + e.before + ' -> ' + e.after + tail;
      return m.op;
    }

    // An empty score for this spec. phrases may shorten or lengthen the piece.
    function newScore(extra) {
      var c = clone(spec.clock), sc = { version: spec.version, core: 'swarm-score-core/0.1', clock: c, initial: initialState(), events: [], heard: [] }, k;
      for (k in (extra || {})) sc[k] = extra[k];
      return sc;
    }

    return {
      spec: spec, PART_NAMES: PART_NAMES, initialState: initialState, cloneState: clone, applyMove: applyMove,
      checkTiming: checkTiming, walk: walk,
      statesFromScore: function (score) { return walk(score).states; },
      glidesFromScore: function (score, upTo) { return walk(score, upTo).glides; },
      moveText: moveText, newScore: newScore, ease: ease, phraseSeconds: phraseSeconds
    };
  }

  root.make = make; root.ease = ease; root.checkSpec = checkSpec; root.phraseSeconds = phraseSeconds;
})(typeof module !== 'undefined' && module.exports ? module.exports : (self.SWCore = self.SWCore || {}));
