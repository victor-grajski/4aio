// The starter instrument's spec: three parts, a slow clock. Small on purpose: copy this folder and change it.
// This file is data plus the few pure functions that the sound engine and the painter must agree on.
(function (root) {
  'use strict';
  var SPEC = {
    version: 'starter/0.1',
    clock: { bpm: 90, stepsPerBeat: 4, beatsPerBar: 4, barsPerPhrase: 4, phrases: 12 },
    key: 'A minor pentatonic',
    rule: 'One player holds one part. One move per phrase: hold, nudge one setting, or (bell only) step one note of its list. Every change arrives slowly, over 1, 2 or 4 phrases, and the part cannot move again until it has arrived. Holding is the default.',
    overChoices: [1, 2, 4],
    maxBy: 2,
    parts: {
      ground: {
        hears: 'A low drone: two pure tones a little apart, so the sound slowly throbs.',
        sees: 'A glowing mass rising from the bottom edge. Its colour is its pitch, its rippling edge is the throb.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 sounding (fades over the change) / the mass sinks away or rises' },
          level: { min: 0, max: 6, init: 4, doc: 'loudness in 3 dB steps / how high the mass reaches' },
          pitch: { min: 0, max: 4, init: 0, doc: 'which note: 0 A, 1 C, 2 D, 3 E, 4 G; old and new cross-fade / deep red, amber, green, blue, violet' },
          beat: { min: 0, max: 4, init: 1, doc: 'how far apart the two tones sit: 0 still, 4 a fast throb / how lively the edge ripples' }
        }
      },
      air: {
        hears: 'A band of soft noise that breathes in and out.',
        sees: 'A drifting band of haze across the picture.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 sounding (fades over the change) / the haze clears or gathers' },
          level: { min: 0, max: 6, init: 3, doc: 'loudness in 3 dB steps / how dense the haze is' },
          height: { min: 0, max: 6, init: 2, doc: 'pitch of the band, low rumble to high hiss / how high in the picture the haze hangs, and warm to cold' },
          breath: { min: 0, max: 3, init: 1, doc: 'speed of the breathing, very slow to quick / how fast the haze drifts' }
        }
      },
      bell: {
        hears: 'Single soft bell strokes, spread evenly over the phrase, each ringing out into an echo.',
        sees: 'Soft lamps that bloom in the dark upper part of the picture and fade as the stroke rings out.',
        params: {
          on: { min: 0, max: 1, init: 0, doc: '0 silent, 1 sounding (fades over the change) / lamps stop or start appearing' },
          level: { min: 0, max: 6, init: 3, doc: 'loudness in 3 dB steps / brightness of the lamps' },
          hits: { min: 1, max: 7, init: 3, doc: 'strokes per phrase, spread evenly over 16 beats; old and new counts trade places a few strokes at a time / how many lamps' },
          ring: { min: 0, max: 4, init: 2, doc: 'how long a stroke rings, short to very long / how long a lamp stays and how wide it grows' }
        },
        steps: { count: 8, min: 0, max: 5, init: [2, 2, 3, 2, 2, 4, 2, 0], doc: 'the notes the strokes walk through, one per stroke, starting again each phrase: 0 A, 1 C, 2 D, 3 E, 4 G, 5 high A / the colour of each lamp, warm to cold' }
      }
    }
  };
  var SLOTS = 16;                                  // bell strokes can fall on 16 places in a phrase
  var SEMI = [0, 3, 5, 7, 10, 12];                 // semitones above A
  var RING_SEC = [0.5, 1.0, 2.0, 3.5, 6.0];
  function ease(g) { return g <= 0 ? 0 : g >= 1 ? 1 : g * g * (3 - 2 * g); }
  // a repeatable number 0..1 from two whole numbers (no Math.random anywhere: the same score must give the same piece)
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  // The bell stroke at one place of one phrase, or null. g is the bell's glide in that phrase.
  // Both the engine and the painter call this, so what is heard and what is seen cannot disagree.
  function bellAt(g, phrase, slot) {
    var e = g.g0 >= 1 ? 1 : ease(g.g0 + (g.g1 - g.g0) * (slot / SLOTS));
    var id = phrase * SLOTS + slot, use = hash(id, 1) < e ? g.to : g.from;      // choices trade places a few at a time
    if ((slot * use.hits) % SLOTS >= use.hits) return null;                      // even spread of `hits` strokes over 16 places
    var amp = (g.from.on + (g.to.on - g.from.on) * e) * Math.pow(10, ((g.from.level + (g.to.level - g.from.level) * e) - 4) * 3 / 20);
    if (amp < 0.003) return null;
    var tone = use.steps[Math.floor(slot * use.hits / SLOTS) % use.steps.length];        // which stroke of the phrase this is picks its note
    return { id: id, amp: amp * (0.6 + 0.4 * hash(id, 2)), semi: SEMI[tone], tone: tone, ringSec: RING_SEC[use.ring], pan: hash(id, 3) * 2 - 1, x: hash(id, 4), y: hash(id, 5) };
  }
  var api = { SPEC: SPEC, SLOTS: SLOTS, SEMI: SEMI, RING_SEC: RING_SEC, ease: ease, hash: hash, bellAt: bellAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StarterSpec = api;
})(typeof self !== 'undefined' ? self : this);
