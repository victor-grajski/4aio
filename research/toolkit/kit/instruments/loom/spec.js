// The loom: a small instrument about weaving. Three parts: warp (plucked threads), weft (a held chord), treadle (a low thump).
// This file is data plus the few pure functions that the sound engine and the painter must agree on.
(function (root) {
  'use strict';
  var SPEC = {
    version: 'loom/0.1',
    clock: { bpm: 96, stepsPerBeat: 4, beatsPerBar: 4, barsPerPhrase: 2, phrases: 16 },
    key: 'D dorian',
    rule: 'One player holds one part. One move per phrase: hold, nudge one setting, or (warp only) step one note of its list. Every change arrives slowly, over 1, 2 or 4 phrases, and the part cannot move again until it has arrived. Holding is the default.',
    overChoices: [1, 2, 4],
    maxBy: 2,
    parts: {
      warp: {
        hears: 'Plucked strings in an uneven, repeating rhythm, each pluck ringing briefly with a soft echo.',
        sees: 'Seven pale upright threads. A plucked thread brightens slowly and sways, then settles.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 sounding (fades over the change) / the threads fade out or appear' },
          level: { min: 0, max: 6, init: 4, doc: 'loudness in 3 dB steps / how bright the threads are' },
          pace: { min: 0, max: 3, init: 1, doc: 'plucks per phrase: 3, 5, 8 or 11, spread as evenly as 16 places allow; old and new rhythms trade places a few plucks at a time / how often a thread lights up' },
          tone: { min: 0, max: 4, init: 2, doc: 'how the string is plucked, dull and short to bright and long ringing / thick soft threads to thin sharp ones' }
        },
        steps: { count: 6, min: 0, max: 6, init: [0, 4, 2, 5, 4, 1], doc: 'the notes the plucks walk through, one per pluck, starting again each phrase: 0 D, 1 E, 2 F, 3 G, 4 A, 5 C, 6 high D / which of the seven threads is plucked, left to right' }
      },
      weft: {
        hears: 'A held chord of hollow, reedy tones that slowly lean from side to side.',
        sees: 'Six dyed bands running across the cloth in slow waves. Their colour is the chord.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 sounding (fades over the change) / the bands fade out or appear' },
          level: { min: 0, max: 6, init: 3, doc: 'loudness in 3 dB steps / how strong the colour of the bands is' },
          chord: { min: 0, max: 3, init: 0, doc: 'which chord: 0 D minor, 1 G major, 2 A minor, 3 C major; old and new cross-fade / red, yellow, blue, green' },
          sheen: { min: 0, max: 4, init: 1, doc: 'how bright the tone is, from round and plain to glassy and buzzing / a pale line along the middle of each band, faint to strong' },
          sway: { min: 0, max: 3, init: 1, doc: 'how fast the tones lean from side to side, very slow to quick / how fast the waves travel along the bands' }
        }
      },
      treadle: {
        hears: 'A low, soft thump, a few times per phrase.',
        sees: 'A dim bar along the bottom edge. Each thump sends a pale bow slowly climbing from it and fading.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 sounding (fades over the change) / the bar and its bows fade out or appear' },
          level: { min: 0, max: 6, init: 4, doc: 'loudness in 3 dB steps / how bright the bar and the bows are' },
          count: { min: 1, max: 6, init: 2, doc: 'thumps per phrase, spread as evenly as 16 places allow; old and new counts trade places a few thumps at a time / how many bows are climbing at once' },
          weight: { min: 0, max: 3, init: 1, doc: 'a short light tap to a long deep boom / thin quick bows to broad slow ones' }
        }
      }
    }
  };
  var SLOTS = 16;                                  // plucks and thumps can fall on 16 places in a phrase
  var SEMI = [0, 2, 3, 5, 7, 10, 12];              // semitones above D
  var PACE = [3, 5, 8, 11];                        // plucks per phrase
  var THUMP_SEC = [0.12, 0.24, 0.45, 0.8];
  var CHORDS = [[0, 3, 7], [5, 9, 12], [7, 10, 14], [-2, 2, 5]];   // semitones above D for each chord
  function ease(g) { return g <= 0 ? 0 : g >= 1 ? 1 : g * g * (3 - 2 * g); }
  // a repeatable number 0..1 from two whole numbers (the same score must always give the same piece)
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  function gain(g, e) { return (g.from.on + (g.to.on - g.from.on) * e) * Math.pow(10, ((g.from.level + (g.to.level - g.from.level) * e) - 4) * 3 / 20); }
  function easeAt(g, slot) { return g.g0 >= 1 ? 1 : ease(g.g0 + (g.g1 - g.g0) * (slot / SLOTS)); }
  // The pluck at one place of one phrase, or null. g is the warp's glide in that phrase.
  // Both the engine and the painter call this, so what is heard and what is seen cannot disagree.
  function warpAt(g, phrase, slot) {
    var e = easeAt(g, slot), id = phrase * SLOTS + slot, use = hash(id, 11) < e ? g.to : g.from;
    var hits = PACE[use.pace];
    if ((slot * hits) % SLOTS >= hits) return null;
    var amp = gain(g, e); if (amp < 0.003) return null;
    var deg = use.steps[Math.floor(slot * hits / SLOTS) % use.steps.length];
    var tone = g.from.tone + (g.to.tone - g.from.tone) * e;
    return { id: id, amp: amp * (0.7 + 0.3 * hash(id, 12)), deg: deg, semi: SEMI[deg], tone: tone, ringSec: 0.7 + 0.5 * tone };
  }
  // The thump at one place of one phrase, or null.
  function treadleAt(g, phrase, slot) {
    var e = easeAt(g, slot), id = phrase * SLOTS + slot, use = hash(id, 21) < e ? g.to : g.from;
    if ((slot * use.count) % SLOTS >= use.count) return null;
    var amp = gain(g, e); if (amp < 0.003) return null;
    var w = g.from.weight + (g.to.weight - g.from.weight) * e, lo = Math.floor(w), hi = Math.min(3, lo + 1);
    return { id: id, amp: amp, weight: w, sec: THUMP_SEC[lo] + (THUMP_SEC[hi] - THUMP_SEC[lo]) * (w - lo) };
  }
  var api = { SPEC: SPEC, SLOTS: SLOTS, SEMI: SEMI, PACE: PACE, CHORDS: CHORDS, ease: ease, hash: hash, gain: gain, warpAt: warpAt, treadleAt: treadleAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LoomSpec = api;
})(typeof self !== 'undefined' ? self : this);
