// swarm-score/0.4 — the protocol: one clock, one shared state, a short list of legal moves.
// New in 0.3: an eighth part (texture, the third deck), and a dialect: a few small settings of
// the sound that a swarm fixes before it plays, so that swarms can differ a little in sound
// while they differ a lot in picture. Each swarm also brings its own painter.
// Since 0.2: every change glides. A move names how many phrases it takes to arrive, and the
// part cannot move again until it has arrived. Pure data + pure functions, Node and browser.
(function (root) {
  'use strict';

  var SPEC = {
    version: 'swarm-score/0.4',
    clock: { bpm: 132, stepsPerBeat: 4, beatsPerBar: 4, barsPerPhrase: 8, phrases: 32 },
    key: 'F (minor with a flat second available)',
    rule: 'One agent holds one part. A move starts at the top of the phrase being decided and glides in over 2, 4 or 8 phrases. While a part is gliding it cannot move. Holding is the default.',
    overChoices: [2, 4, 8],
    maxBy: 3,
    moves: {
      hold: { fields: {}, meaning: 'Change nothing this phrase.' },
      nudge: { fields: { param: 'name of one parameter of your part', by: '-3..3, not 0', over: '2, 4 or 8 phrases' }, meaning: 'Glide one parameter by up to three steps of its ladder. The sound and the picture ease from the old value to the new one across the whole glide. Out of range is refused, except rotate, which wraps. Turning a part on or off is a fade of the same length.' },
      step: { fields: { index: '0..15', by: '-3..3, not 0', over: '2, 4 or 8 phrases' }, meaning: 'Only for parts with a steps array (line). Move one step of the sequence up or down the scale. -1 is a rest, 0..7 are scale degrees. During the glide the old and the new note trade places a few at a time.' }
    },
    parts: {
      kick: {
        hears: 'Four-on-the-floor kick drum.',
        sees: 'How crisp the seams between the colour layers are and how fast the surface flows. With no kick the picture goes to mist.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing (fades over the glide)' },
          level: { min: 0, max: 8, init: 4, doc: 'loudness in 1.5 dB steps / crispness of the seams' },
          weight: { min: 0, max: 4, init: 2, doc: 'tail length: 0 short and dry, 4 long and heavy / broader layers' },
          tone: { min: 0, max: 4, init: 1, doc: 'pitch of the body, low to higher (sound only)' },
          drive: { min: 0, max: 4, init: 1, doc: 'saturation and click, clean to hard / contrast' }
        }
      },
      bass: {
        hears: 'The low end under the kick: a rumble (the kick fed through a dark room) plus a sub pulse.',
        sees: 'The dark mass that rises from the bottom of the picture, and its slow breathing.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing (fades over the glide)' },
          level: { min: 0, max: 8, init: 4, doc: 'loudness in 1.5 dB steps / height of the dark mass' },
          depth: { min: 0, max: 4, init: 1, doc: 'low-pass of the rumble, 0 only sub, 4 growling / how far the mass reaches up' },
          drift: { min: 0, max: 3, init: 1, doc: 'slow sweep of that low-pass over four bars, 0 still, 3 wide / how much the edge of the mass undulates' },
          grit: { min: 0, max: 4, init: 1, doc: 'saturation of the rumble, clean to gritty (adds harmonics small speakers can play) / texture inside the mass' },
          tail: { min: 0, max: 4, init: 2, doc: 'how long the room under the kick rings, tight to long / softness of the edge' },
          motion: { min: 0, max: 4, init: 1, doc: 'sub pulse pattern: 0 none (rumble only), 1 off-beat, 2 off-beat pairs, 3 rolling sixteenths, 4 three-against-four' },
          note: { min: 0, max: 3, init: 0, doc: 'pitch of the sub: 0 root, 1 flat second above, 2 flat seventh below, 3 minor third above / tint of the mass' }
        }
      },
      hats: {
        hears: 'Closed and open hi-hats.',
        sees: 'Fine bright threads that ride the flow in the upper part of the picture.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing (fades over the glide)' },
          level: { min: 0, max: 8, init: 4, doc: 'loudness in 1.5 dB steps / brightness of the threads' },
          density: { min: 0, max: 4, init: 1, doc: 'closed hats: 0 none, 1 off-beat eighths, 2 accented sixteenths, 3 steady sixteenths, 4 sixteenths with ghost rolls / number of threads' },
          open: { min: 0, max: 4, init: 0, doc: 'open hat on the off-beat: 0 none, 1 short .. 4 long / how far the threads reach down' },
          tone: { min: 0, max: 4, init: 2, doc: 'dark to bright / warm grey to icy white' },
          shuffle: { min: 0, max: 3, init: 0, doc: 'swing of the in-between sixteenths, 0 straight / waviness of the threads' }
        }
      },
      perc: {
        hears: 'One percussion voice playing a euclidean pattern that can run against the bar.',
        sees: 'Small windows that open in the layers and show another colour of the same palette, drifting with the flow.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing (fades over the glide)' },
          level: { min: 0, max: 8, init: 4, doc: 'loudness in 1.5 dB steps / brightness of the cells' },
          hits: { min: 1, max: 9, init: 3, doc: 'how many hits are spread over the pattern / how many cells' },
          rotate: { min: 0, max: 15, init: 2, wrap: true, doc: 'shift of the pattern in sixteenths (wraps) / where the cells sit' },
          length: { min: 0, max: 4, init: 0, doc: 'pattern length in sixteenths: 0=16, 1=12, 2=10, 3=7, 4=5 (shorter lengths phase against the kick) / size of the cells' },
          timbre: { min: 0, max: 4, init: 2, doc: '0 low tom, 1 hand drum, 2 rim click, 3 metal, 4 high blip / which other colour shows through' },
          decay: { min: 0, max: 3, init: 1, doc: 'short to long / soft or hard cell edges' }
        }
      },
      line: {
        hears: 'A quiet pulsing tone deep in the mix: a filtered sequence through a dotted delay. Its pattern is chosen before it is first heard and then never changes; only its tone moves.',
        sees: 'One thin glowing thread across the picture at a height set by pitch; echoes run beside it.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing (fades over the glide)' },
          level: { min: 0, max: 8, init: 4, doc: 'loudness in 1.5 dB steps / brightness of the thread' },
          cutoff: { min: 0, max: 7, init: 2, doc: 'filter, closed to open / ember red to pale gold' },
          reso: { min: 0, max: 4, init: 1, doc: 'filter resonance, plain to ringing / how sharp the core of the thread is' },
          decay: { min: 0, max: 4, init: 1, doc: 'note length, plucked to held / thickness of the thread' },
          length: { min: 0, max: 6, init: 0, doc: 'how many steps loop: 0=16, 1=12, 2=10, 3=9, 4=7, 5=6, 6=5 (shorter lengths phase against the bar)' },
          delay: { min: 0, max: 4, init: 2, doc: 'send into the dotted-eighth delay / number of echo threads' }
        },
        steps: { count: 16, min: -1, max: 7, init: [0, -1, -1, 0, -1, -1, 0, -1, -1, 0, -1, -1, 0, -1, -1, -1], doc: 'the sequence. -1 rest; 0..7 are F Gb Ab Bb C Db Eb F. It starts as one note in a three-three-three-three-four pulse.' }
      },
      pad: {
        hears: 'A slow detuned chord drone in a large room.',
        sees: 'The colours themselves. Each voicing has its own palette, and one palette melts into the next over the glide.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing (fades over the glide)' },
          level: { min: 0, max: 8, init: 4, doc: 'loudness in 1.5 dB steps / how much colour there is (off is near monochrome)' },
          bright: { min: 0, max: 5, init: 1, doc: 'filter, dark to open / luminance' },
          voicing: { min: 0, max: 4, init: 0, doc: '0 open fifths (deep sea: teal, indigo, coral), 1 minor (ultramarine, violet, cadmium orange), 2 minor seventh (magenta, viridian, lemon), 3 flat-second cluster (oxblood, ochre, acid green, cyan), 4 minor add nine (olive, cobalt, vermilion). Notes that change cross-fade, shared notes stay.' },
          motion: { min: 0, max: 3, init: 1, doc: 'slow filter movement, still to restless / how restless the flow is' }
        }
      },
      space: {
        hears: 'The room and the bus everything passes through.',
        sees: 'The softness between layers, the veil over the whole picture, the grain.',
        params: {
          reverb: { min: 0, max: 4, init: 2, doc: 'room size and tail / softness and bloom' },
          delay: { min: 0, max: 4, init: 2, doc: 'delay feedback / how far apart the echo threads sit' },
          filter: { min: 0, max: 6, init: 3, doc: 'DJ filter over the mix, swept over the glide: 3 open; 2,1,0 close a low-pass over everything but kick and bass (dark veil); 4,5,6 raise a high-pass over everything including kick and bass (bleached, thin)' },
          duck: { min: 0, max: 4, init: 2, doc: 'sidechain pump from the kick, none to deep / depth of the dark mass breathing' },
          noise: { min: 0, max: 4, init: 1, doc: 'air and hiss bed / grain' }
        }
      },
      texture: {
        hears: 'The third deck: a texture made from scratch that visits the track once, briefly and quietly, and leaves. Most of the track has none.',
        sees: 'A fine second surface drifting over the first: a weave, dust or shimmer, depending on the kind.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing (fades over the glide)' },
          level: { min: 0, max: 8, init: 4, doc: 'loudness in 1.5 dB steps / how much of the second surface shows' },
          kind: { min: 0, max: 5, init: 0, doc: 'which texture: 0 air (a slow breathing band of noise), 1 dust (sparse crackle through a resonator), 2 metal (bowed inharmonic partials that beat slowly), 3 tide (a band of noise that climbs and falls over bars), 4 choir (a voiceless vowel drone on the root), 5 swell (noise that rises toward a bar line and lets go). Kinds cross-fade over the glide.' },
          tone: { min: 0, max: 4, init: 2, doc: 'dark to bright / cool to pale' },
          motion: { min: 0, max: 3, init: 1, doc: 'how fast the texture itself moves, still to restless (tide and swell: 32, 16, 8, 4 and 16, 8, 4, 2 bars) / how fast the second surface drifts' },
          depth: { min: 0, max: 4, init: 2, doc: 'how far back it sits: send into the room / how soft the second surface is' }
        }
      }
    }
  };

  // The dialect: small differences in sound that a swarm fixes before it plays. Narrow on purpose.
  var DIALECT = {
    bpm: { min: 128, max: 136, init: 132, whole: true, doc: 'tempo' },
    root: { choices: [-5, -2, -1, 0, 1, 2, 5], init: 0, doc: 'key, in semitones from F: up to two either way, or a fifth away (-5 is C, 5 is Bb) so that tracks in one mix sit a fifth apart. Line, pad and the pitched textures move with it; the sub is folded back into the bottom octave; the kick follows only up to two semitones' },
    delaySteps: { choices: [3, 5, 6], init: 3, doc: 'length of the echo in sixteenths: 3 dotted eighth, 5 an odd five, 6 dotted quarter' },
    hatMetal: { min: 0.8, max: 1.25, init: 1, doc: 'pitch of the metal in the hats, lower to higher' },
    padDetune: { min: 0.5, max: 2, init: 1, doc: 'how far the pad voices sit apart, tight to wide' },
    rumble: { min: 0.8, max: 1.3, init: 1, doc: 'size of the dark room the kick feeds for the low end, small to large' }
  };
  var ROOT_NAMES = { '-5': 'C', '-2': 'Eb', '-1': 'E', '0': 'F', '1': 'Gb', '2': 'G', '5': 'Bb' };
  function normDialect(d) {
    var out = {}, k;
    d = d || {};
    for (k in DIALECT) {
      var def = DIALECT[k], v = d[k];
      if (def.choices) out[k] = def.choices.indexOf(v) >= 0 ? v : def.init;
      else { v = typeof v === 'number' && isFinite(v) ? v : def.init; if (def.whole) v = Math.round(v); out[k] = Math.min(def.max, Math.max(def.min, v)); }
    }
    return out;
  }
  function clockFor(dialect, phrases) { var c = JSON.parse(JSON.stringify(SPEC.clock)); c.bpm = normDialect(dialect).bpm; if (phrases >= 8 && phrases <= 64) c.phrases = Math.round(phrases); return c; }
  function keyFor(dialect) { return ROOT_NAMES[String(normDialect(dialect).root)] + ' (minor with a flat second available)'; }
  function phraseSeconds(clock) { return clock.stepsPerBeat * clock.beatsPerBar * clock.barsPerPhrase * 60 / clock.bpm / clock.stepsPerBeat; }

  var PART_NAMES = Object.keys(SPEC.parts);
  var LINE_LENGTHS = [16, 12, 10, 9, 7, 6, 5];
  var PERC_LENGTHS = [16, 12, 10, 7, 5];

  function initialState() {
    var s = {};
    PART_NAMES.forEach(function (p) {
      var def = SPEC.parts[p];
      s[p] = {};
      Object.keys(def.params).forEach(function (k) { s[p][k] = def.params[k].init; });
      if (def.steps) s[p].steps = def.steps.init.slice();
    });
    return s;
  }

  function cloneState(s) { return JSON.parse(JSON.stringify(s)); }

  // Checks the shape and range of a move against a state. Returns { ok, error, next } and never
  // mutates its input. Whether the part is free to move, and whether the glide fits before the
  // end of the piece, is checked by checkTiming.
  function applyMove(state, part, move) {
    var def = SPEC.parts[part];
    if (!def) return { ok: false, error: 'unknown part ' + part };
    if (!move || typeof move !== 'object') return { ok: false, error: 'move must be an object' };
    var next = cloneState(state);
    if (move.op === 'hold') return { ok: true, next: next, before: null, after: null };
    if (move.op !== 'nudge' && move.op !== 'step') return { ok: false, error: 'unknown op ' + move.op + '. Legal ops: hold, nudge, step' };
    if (!(Number.isInteger(move.by) && move.by !== 0 && Math.abs(move.by) <= SPEC.maxBy)) return { ok: false, error: 'by must be a whole number from -' + SPEC.maxBy + ' to ' + SPEC.maxBy + ', not 0' };
    if (SPEC.overChoices.indexOf(move.over) < 0) return { ok: false, error: 'over must be one of ' + SPEC.overChoices.join(', ') + ' (phrases the change takes to arrive)' };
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

  // Walk a score. Returns for every phrase the settled target state and, per part, the glide in
  // progress: { from, to, g0, g1, start, over } where g0..g1 is the share of the glide this phrase
  // covers. A part that is not gliding has from === to and g0 = g1 = 1.
  function walk(score, upTo) {
    var s = cloneState(score.initial), act = {}, states = [], glides = [];
    PART_NAMES.forEach(function (part) { if (!s[part]) s[part] = initialState()[part]; });   // older scores have fewer parts
    var n = upTo == null ? score.clock.phrases : upTo;
    for (var p = 0; p < n; p++) {
      (score.events || []).forEach(function (e) {
        if (e.phrase !== p || !e.move || e.move.op === 'hold') return;
        if (!checkTiming(e.move, p, act[e.part] ? act[e.part].start + act[e.part].over : 0, score.clock.phrases).ok) return;
        var r = applyMove(s, e.part, e.move);
        if (!r.ok) return;
        act[e.part] = { from: cloneState(s[e.part]), to: cloneState(r.next[e.part]), start: p, over: e.move.over };
        s = r.next;
      });
      var g = {};
      PART_NAMES.forEach(function (part) {
        var a = act[part];
        if (a && p < a.start + a.over) g[part] = { from: a.from, to: a.to, g0: (p - a.start) / a.over, g1: (p - a.start + 1) / a.over, start: a.start, over: a.over };
        else { var cur = cloneState(s[part]); g[part] = { from: cur, to: cur, g0: 1, g1: 1, start: -1, over: 0 }; }
      });
      states.push(cloneState(s)); glides.push(g);
    }
    return { states: states, glides: glides };
  }
  function statesFromScore(score) { return walk(score).states; }
  function glidesFromScore(score, upTo) { return walk(score, upTo).glides; }

  function ease(g) { return g <= 0 ? 0 : g >= 1 ? 1 : g * g * (3 - 2 * g); }

  function moveText(e) {
    var m = e.move;
    if (!m || m.op === 'hold') return 'hold';
    var tail = ' over ' + m.over + ' phrases';
    if (m.op === 'nudge') return m.param + ' ' + e.before + ' → ' + e.after + tail;
    if (m.op === 'step') return 'step ' + m.index + ': ' + e.before + ' → ' + e.after + tail;
    return m.op;
  }

  root.SPEC = SPEC;
  root.DIALECT = DIALECT;
  root.normDialect = normDialect;
  root.clockFor = clockFor;
  root.keyFor = keyFor;
  root.phraseSeconds = phraseSeconds;
  root.PART_NAMES = PART_NAMES;
  root.LINE_LENGTHS = LINE_LENGTHS;
  root.PERC_LENGTHS = PERC_LENGTHS;
  root.initialState = initialState;
  root.cloneState = cloneState;
  root.applyMove = applyMove;
  root.checkTiming = checkTiming;
  root.statesFromScore = statesFromScore;
  root.glidesFromScore = glidesFromScore;
  root.ease = ease;
  root.moveText = moveText;
})(typeof module !== 'undefined' && module.exports ? module.exports : (self.SW = self.SW || {}));
