// swarm-score/0.1 — the protocol: one clock, one shared state, a short list of legal moves.
// Pure data + pure functions. Runs the same in Node and in a browser.
(function (root) {
  'use strict';

  var SPEC = {
    version: 'swarm-score/0.1',
    clock: { bpm: 132, stepsPerBeat: 4, beatsPerBar: 4, barsPerPhrase: 8, phrases: 20 },
    key: 'F (minor with a flat second available)',
    rule: 'One agent holds one part. Each phrase an agent sends at most one move for its own part. Holding is the default.',
    moves: {
      hold: { fields: {}, meaning: 'Change nothing this phrase.' },
      nudge: { fields: { param: 'name of one parameter of your part', dir: '+1 or -1' }, meaning: 'Move one parameter one step along its ladder. Out of range is refused, except rotate, which wraps.' },
      step: { fields: { index: '0..15', dir: '+1 or -1' }, meaning: 'Only for parts with a steps array (line). Move one step of the sequence one scale degree up or down. -1 is a rest, 0..7 are scale degrees.' }
    },
    parts: {
      kick: {
        hears: 'Four-on-the-floor kick drum.',
        sees: 'The lurch of the whole surface on each beat and the pale scraped streaks it leaves.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing' },
          weight: { min: 0, max: 4, init: 2, doc: 'tail length: 0 short and dry, 4 long and heavy / longer pale streaks' },
          tone: { min: 0, max: 4, init: 1, doc: 'pitch of the body, low to higher / where on the surface the scrape starts' },
          drive: { min: 0, max: 4, init: 1, doc: 'saturation and click, clean to hard / contrast of the scrape' }
        }
      },
      bass: {
        hears: 'Rumble under the kick (the kick fed through a dark room) plus a sub pulse.',
        sees: 'The dark mass in the lower third and how hard the big bands slide against each other.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing' },
          level: { min: 0, max: 4, init: 2, doc: 'loudness / weight of the dark mass' },
          depth: { min: 0, max: 4, init: 1, doc: 'low-pass of the rumble, 0 only sub, 4 growling / height of the mass' },
          motion: { min: 0, max: 4, init: 1, doc: 'sub pulse pattern: 0 none (rumble tail only), 1 off-beat, 2 off-beat pairs, 3 rolling sixteenths, 4 three-against-four' },
          note: { min: 0, max: 3, init: 0, doc: 'pitch of the sub: 0 root, 1 flat second above, 2 flat seventh below, 3 minor third above' }
        }
      },
      hats: {
        hears: 'Closed and open hi-hats.',
        sees: 'Fine bright horizontal scratches in the upper part of the surface.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing' },
          level: { min: 0, max: 4, init: 2, doc: 'loudness / brightness of scratches' },
          density: { min: 0, max: 4, init: 1, doc: 'closed hats: 0 none, 1 off-beat eighths, 2 accented sixteenths, 3 steady sixteenths, 4 sixteenths with ghost rolls' },
          open: { min: 0, max: 4, init: 0, doc: 'open hat on the off-beat: 0 none, 1 short .. 4 long / length of scratches' },
          tone: { min: 0, max: 4, init: 2, doc: 'dark to bright / grey to white' },
          shuffle: { min: 0, max: 3, init: 0, doc: 'swing of the in-between sixteenths, 0 straight' }
        }
      },
      perc: {
        hears: 'One percussion voice playing a euclidean pattern that can run against the bar.',
        sees: 'Short vertical cuts across the streaks, placed by position in the pattern.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing' },
          level: { min: 0, max: 4, init: 2, doc: 'loudness / brightness of cuts' },
          hits: { min: 1, max: 9, init: 3, doc: 'how many hits are spread over the pattern' },
          rotate: { min: 0, max: 15, init: 2, wrap: true, doc: 'shift of the pattern in sixteenths (wraps)' },
          length: { min: 0, max: 4, init: 0, doc: 'pattern length in sixteenths: 0=16, 1=12, 2=10, 3=7, 4=5 (shorter lengths phase against the kick)' },
          timbre: { min: 0, max: 4, init: 2, doc: '0 low tom, 1 hand drum, 2 rim click, 3 metal, 4 high blip / color of cuts' },
          decay: { min: 0, max: 3, init: 1, doc: 'short to long / height of cuts' }
        }
      },
      line: {
        hears: 'The hypnotic sequence: a filtered saw line through a dotted delay.',
        sees: 'Colored bands laid at a height set by pitch; echoes repeat them along the surface.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing' },
          level: { min: 0, max: 4, init: 2, doc: 'loudness / opacity of bands' },
          cutoff: { min: 0, max: 7, init: 2, doc: 'filter, closed to open / dull red to bright orange, longer bands' },
          reso: { min: 0, max: 4, init: 2, doc: 'filter resonance, plain to squelchy' },
          decay: { min: 0, max: 4, init: 1, doc: 'note length, plucked to held / thickness of bands' },
          length: { min: 0, max: 6, init: 0, doc: 'how many steps loop: 0=16, 1=12, 2=10, 3=9, 4=7, 5=6, 6=5 (shorter lengths phase against the bar)' },
          delay: { min: 0, max: 4, init: 2, doc: 'send into the dotted-eighth delay / number of echo bands' }
        },
        steps: { count: 16, min: -1, max: 7, init: [0, -1, -1, 0, -1, -1, 0, -1, -1, 2, -1, -1, 0, -1, 1, -1], doc: 'the sequence. -1 rest; 0..7 are F Gb Ab Bb C Db Eb F' }
      },
      pad: {
        hears: 'A slow detuned chord drone in a large room.',
        sees: 'The underpainting: broad soft color fields. Each voicing has its own palette.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 playing' },
          level: { min: 0, max: 4, init: 2, doc: 'loudness / how fast the underpainting is laid' },
          bright: { min: 0, max: 5, init: 1, doc: 'filter, dark to open / luminance of the fields' },
          voicing: { min: 0, max: 4, init: 0, doc: '0 open fifths (slate), 1 minor (prussian blue), 2 minor seventh (violet grey), 3 flat-second cluster (oxblood), 4 minor add nine (ochre green)' },
          motion: { min: 0, max: 3, init: 1, doc: 'slow filter movement, still to restless' }
        }
      },
      space: {
        hears: 'The room and the bus everything passes through.',
        sees: 'How long paint lingers, the veil over the whole surface, the pump of light on each kick, the grain.',
        params: {
          reverb: { min: 0, max: 4, init: 2, doc: 'room size and tail / how long paint lingers' },
          delay: { min: 0, max: 4, init: 2, doc: 'delay feedback / how many echoes' },
          filter: { min: 0, max: 6, init: 3, doc: 'DJ filter over the mix: 3 open; 2,1,0 close a low-pass over everything but kick and bass (dark veil); 4,5,6 raise a high-pass over everything including kick and bass (bleached, thin)' },
          duck: { min: 0, max: 4, init: 2, doc: 'sidechain pump from the kick, none to deep / pump of light' },
          noise: { min: 0, max: 4, init: 1, doc: 'air and hiss bed / grain' }
        }
      }
    }
  };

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

  // Returns { ok, error, next } and never mutates its input.
  function applyMove(state, part, move) {
    var def = SPEC.parts[part];
    if (!def) return { ok: false, error: 'unknown part ' + part };
    if (!move || typeof move !== 'object') return { ok: false, error: 'move must be an object' };
    var next = cloneState(state);
    if (move.op === 'hold') return { ok: true, next: next, before: null, after: null };
    if (move.op === 'nudge') {
      var pd = def.params[move.param];
      if (!pd) return { ok: false, error: 'part ' + part + ' has no param ' + move.param + '. Its params: ' + Object.keys(def.params).join(', ') };
      if (move.dir !== 1 && move.dir !== -1) return { ok: false, error: 'dir must be 1 or -1' };
      var v = state[part][move.param] + move.dir;
      if (pd.wrap) { var span = pd.max - pd.min + 1; v = ((v - pd.min) % span + span) % span + pd.min; }
      else if (v < pd.min || v > pd.max) return { ok: false, error: move.param + ' is at ' + state[part][move.param] + ' and its range is ' + pd.min + '..' + pd.max };
      next[part][move.param] = v;
      return { ok: true, next: next, before: state[part][move.param], after: v };
    }
    if (move.op === 'step') {
      if (!def.steps) return { ok: false, error: 'part ' + part + ' has no steps' };
      var i = move.index;
      if (!(Number.isInteger(i) && i >= 0 && i < def.steps.count)) return { ok: false, error: 'index must be 0..' + (def.steps.count - 1) };
      if (move.dir !== 1 && move.dir !== -1) return { ok: false, error: 'dir must be 1 or -1' };
      var w = state[part].steps[i] + move.dir;
      if (w < def.steps.min || w > def.steps.max) return { ok: false, error: 'step ' + i + ' is at ' + state[part].steps[i] + ' and its range is ' + def.steps.min + '..' + def.steps.max };
      next[part].steps[i] = w;
      return { ok: true, next: next, before: state[part].steps[i], after: w };
    }
    return { ok: false, error: 'unknown op ' + move.op + '. Legal ops: hold, nudge, step' };
  }

  // Rebuild the state heard in every phrase from a score.
  function statesFromScore(score) {
    var s = cloneState(score.initial);
    var out = [];
    for (var p = 0; p < score.clock.phrases; p++) {
      (score.events || []).forEach(function (e) {
        if (e.phrase === p && e.move && e.move.op !== 'hold') {
          var r = applyMove(s, e.part, e.move);
          if (r.ok) s = r.next;
        }
      });
      out.push(cloneState(s));
    }
    return out;
  }

  function moveText(e) {
    var m = e.move;
    if (!m || m.op === 'hold') return 'hold';
    if (m.op === 'nudge') return m.param + ' ' + e.before + ' → ' + e.after;
    if (m.op === 'step') return 'step ' + m.index + ': ' + e.before + ' → ' + e.after;
    return m.op;
  }

  root.SPEC = SPEC;
  root.PART_NAMES = PART_NAMES;
  root.LINE_LENGTHS = LINE_LENGTHS;
  root.PERC_LENGTHS = PERC_LENGTHS;
  root.initialState = initialState;
  root.cloneState = cloneState;
  root.applyMove = applyMove;
  root.statesFromScore = statesFromScore;
  root.moveText = moveText;
})(typeof module !== 'undefined' && module.exports ? module.exports : (self.SW = self.SW || {}));
