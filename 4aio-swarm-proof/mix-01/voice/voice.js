'use strict';
/**
 * voice.js: a small formant speech synthesizer in the Klatt tradition.
 * Plain Node.js, no packages. Phonemes in (ARPAbet), mono Float32Array at 48 kHz out.
 *
 *   const { speak, PHONES } = require('./voice.js');
 *   const pcm = speak('W IY1 / AA1 R / HH IY1 R', { pitch: 95, rate: 1, breath: 0.3, whisper: false });
 *
 * Phoneme string: space separated ARPAbet symbols, optional stress digit on vowels
 * (1 primary, 2 secondary, 0 unstressed), "/" or "|" as a word mark (ignored by the
 * synth, there for the reader), "_" or "," for a short pause, "." for a long one.
 * "DX" is the American flap (the t of "water").
 *
 * Signal path (one pass, sample by sample):
 *
 *   glottal pulse train --tilt lowpass--+
 *   (jitter, shimmer)                   +--> nasal path mixed in --> F1 F2 F3 (moving)
 *   aspiration noise (breath, h, -------+                        --> F4..F8 (fixed) --+
 *   whisper)                                                                          +--> out
 *   frication noise --> bank of 7 fixed band filters + bypass, per-phoneme gains -----+
 *
 * Every phoneme is one or more "segments" with targets (formants, bandwidths, the
 * three source amplitudes, noise band gains, nasality). Control tracks are built
 * at 1 ms resolution as a sum of smooth S-curves, one per segment boundary, so
 * targets blend into each other (coarticulation, undershoot on short sounds)
 * instead of switching.
 */

const SR = 48000;            // output sample rate
const FRAME = SR / 1000;     // samples per 1 ms control frame
const CTRL = 12;             // filter coefficients are refreshed every 12 samples (0.25 ms)

// ---- overall tuning ---------------------------------------------------------
const TEMPO = 1.20;          // global duration multiplier (the voice is unhurried)
const VOICE_GAIN = 0.20;     // glottal source level into the formant cascade
const ASP_GAIN = 0.20;       // aspiration noise level into the formant cascade
const FRIC_GAIN = 0.36;      // frication noise level (parallel branch)
const BREATH_GAIN = 0.45;    // breath noise mixed into voicing, times opts.breath
const WHISPER_GAIN = 0.6;    // aspiration that replaces voicing when whispering
const AIR = 0.012;           // a trace of the breath noise goes round the formants: air above 7 kHz

const NASAL_POLE = 270;      // Hz: the low nasal formant
const NASAL_ZERO = 450;      // Hz: the zero that eats most of F1 in a nasal
// F4..F8 do not move. F4/F5 are a low, large vocal tract; F6..F8 only keep the top
// octave from falling off a cliff at 48 kHz (the "higher pole correction").
const FIXED_FORMANTS = [[3300, 250], [3850, 300], [4900, 600], [5900, 800], [6900, 1000]];
// Frication filter bank: [centre Hz, bandwidth Hz]. An 8th "band" is an unfiltered bypass.
const NOISE_BANDS = [[1300, 450], [1900, 600], [2700, 800], [3700, 1100], [5000, 1500], [6500, 2100], [8500, 3000]];
const ZERO = [0, 0, 0, 0, 0, 0, 0, 0];

// Noise spectra: gains for the 7 bands + bypass.
const NOISE = {
  S:  [0, 0, 0, 0.08, 0.55, 1.0, 0.7, 0.05],          // high and sharp
  SH: [0, 0.15, 1.0, 0.85, 0.45, 0.25, 0.1, 0],       // lower, around 2.5 to 4 kHz
  F:  [0.06, 0.08, 0.1, 0.12, 0.16, 0.22, 0.3, 0.12], // weak and flat
  TH: [0.03, 0.06, 0.08, 0.1, 0.18, 0.3, 0.36, 0.1],  // weak, tilted up
  P:  [0.6, 0.45, 0.3, 0.2, 0.12, 0.08, 0.05, 0.1],   // labial burst: diffuse, falling
  T:  [0, 0.05, 0.25, 0.6, 1.0, 0.8, 0.5, 0.1],       // alveolar burst: high
  Kb: [0.5, 1.0, 0.45, 0.15, 0.08, 0.04, 0, 0.03],    // velar burst next to back vowels: compact, mid
  Kf: [0, 0.3, 1.0, 0.7, 0.2, 0.1, 0, 0.03],          // velar burst next to front vowels
};

// ---- phoneme table ----------------------------------------------------------
// f: [F1, F2, F3] targets in Hz (an adult, low voice). dur: inherent duration in ms
// at rate 1 before TEMPO. Vowel durations are for a stressed vowel.
// to: second target of a diphthong. amp: voicing amplitude. tr: how long (ms) the
// formants take to travel into or out of this sound.
const vowel = (f, dur, to) => ({ kind: 'vowel', f, dur, to });
const PHONES = {
  // vowels
  IY: vowel([280, 2250, 2950], 150),   // bEEt
  IH: vowel([400, 1950, 2550], 115),   // bIt
  EH: vowel([550, 1800, 2500], 130),   // bEt
  AE: vowel([680, 1720, 2450], 175),   // bAt
  AA: vowel([730, 1100, 2450], 175),   // fAther
  AO: vowel([580, 880, 2450], 175),    // bOUGHt
  AH: vowel([640, 1200, 2400], 130),   // bUt (AH0 is spoken as AX)
  AX: vowel([500, 1400, 2450], 85),    // schwa
  UH: vowel([450, 1050, 2250], 115),   // bOOk
  UW: vowel([320, 950, 2250], 160),    // bOOt
  ER: vowel([490, 1350, 1700], 165),   // bIRd
  // diphthongs: two targets, a long glide between them
  EY: vowel([500, 1900, 2550], 190, [360, 2150, 2750]),
  AY: vowel([720, 1200, 2500], 215, [420, 1950, 2600]),
  OW: vowel([550, 1050, 2400], 190, [380, 850, 2300]),
  AW: vowel([720, 1300, 2450], 215, [450, 950, 2300]),
  OY: vowel([550, 880, 2400], 230, [400, 1900, 2550]),
  // glides and liquids: vowel-like, quieter, slow transitions
  W: { kind: 'glide', f: [300, 650, 2200], dur: 75, amp: 0.7, tr: 90 },
  Y: { kind: 'glide', f: [270, 2150, 3000], dur: 75, amp: 0.7, tr: 90 },
  R: { kind: 'liquid', f: [330, 1100, 1500], dur: 85, amp: 0.8, tr: 90 },
  L: { kind: 'liquid', f: [360, 1000, 2700], dur: 85, amp: 0.75, tr: 65 },
  // nasals: mouth closed, sound through the nose. Low nasal formant (the 270 Hz
  // pole) plus a zero at 450 Hz that eats most of F1; wide upper bandwidths.
  // The pole/zero pair is a fixed side path that is faded in (see render).
  M: { kind: 'nasal', f: [480, 1100, 2130], dur: 85, amp: 0.65, tr: 45 },
  N: { kind: 'nasal', f: [480, 1500, 2500], dur: 80, amp: 0.65, tr: 45 },
  NG: { kind: 'nasal', f: [480, 2000, 2600], dur: 90, amp: 0.65, tr: 45 },
  // fricatives: noise through the band filters; the voiced ones add weak voicing
  S: { kind: 'fric', f: [320, 1500, 2550], dur: 115, noise: NOISE.S, namp: 0.4 },
  Z: { kind: 'fric', f: [300, 1500, 2550], dur: 80, noise: NOISE.S, namp: 0.22, voiced: true, amp: 0.45 },
  SH: { kind: 'fric', f: [300, 1850, 2500], dur: 115, noise: NOISE.SH, namp: 0.72 },
  ZH: { kind: 'fric', f: [300, 1850, 2500], dur: 80, noise: NOISE.SH, namp: 0.38, voiced: true, amp: 0.45 },
  F: { kind: 'fric', f: [340, 1100, 2100], dur: 100, noise: NOISE.F, namp: 0.21 },
  V: { kind: 'fric', f: [300, 1100, 2100], dur: 65, noise: NOISE.F, namp: 0.11, voiced: true, amp: 0.5 },
  TH: { kind: 'fric', f: [320, 1400, 2550], dur: 95, noise: NOISE.TH, namp: 0.17 },
  DH: { kind: 'fric', f: [300, 1400, 2550], dur: 50, noise: NOISE.TH, namp: 0.07, voiced: true, amp: 0.5 },
  // h: aspiration noise through the formants of the vowel that follows; between
  // voiced sounds the voice does not stop, it only turns breathy
  HH: { kind: 'asp', dur: 70 },
  // stops: closure (silence, or a low voice bar), a short noise burst, and for
  // p t k before a vowel a stretch of aspiration. f is the formant "locus".
  P: { kind: 'stop', f: [250, 900, 2150], closure: 80, burstMs: 10, burst: NOISE.P, bamp: 0.3, vot: 45 },
  B: { kind: 'stop', f: [250, 900, 2150], closure: 65, burstMs: 8, burst: NOISE.P, bamp: 0.2, voiced: true },
  T: { kind: 'stop', f: [250, 1750, 2650], closure: 70, burstMs: 12, burst: NOISE.T, bamp: 0.4, vot: 50 },
  D: { kind: 'stop', f: [250, 1750, 2650], closure: 55, burstMs: 10, burst: NOISE.T, bamp: 0.25, voiced: true },
  K: { kind: 'stop', f: [250, 1300, 2100], closure: 70, burstMs: 16, burst: NOISE.Kb, bamp: 0.4, vot: 55, velar: true },
  G: { kind: 'stop', f: [250, 1300, 2100], closure: 55, burstMs: 12, burst: NOISE.Kb, bamp: 0.25, voiced: true, velar: true },
  // affricates: a closure released into a short sh / zh
  CH: { kind: 'affric', f: [300, 1850, 2500], closure: 50, dur: 75, noise: NOISE.SH, namp: 0.72 },
  JH: { kind: 'affric', f: [300, 1850, 2500], closure: 40, dur: 55, noise: NOISE.SH, namp: 0.38, voiced: true, amp: 0.4 },
  // flap
  DX: { kind: 'flap', f: [300, 1600, 2600], dur: 26, amp: 0.4 },
};

const STRESS_DUR = { 1: 1.0, 2: 0.88, 0: 0.68, none: 0.85 };
const STRESS_AMP = { 1: 1.0, 2: 0.92, 0: 0.75, none: 0.9 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---- small DSP parts --------------------------------------------------------
// Deterministic noise, so that a rebuild gives the same files.
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Klatt's two-pole resonator with unity gain at DC: a cascade of these gives the
// right relative formant heights without any per-formant amplitude control.
class Resonator {
  constructor() { this.a = 1; this.b = 0; this.c = 0; this.y1 = 0; this.y2 = 0; }
  set(f, bw) {
    const r = Math.exp(-Math.PI * bw / SR);
    this.c = -r * r;
    this.b = 2 * r * Math.cos(2 * Math.PI * f / SR);
    this.a = 1 - this.b - this.c;
    return this;
  }
  run(x) {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

// The exact inverse of a Resonator: a spectral zero (used for nasals).
class AntiResonator {
  constructor() { this.a = 1; this.b = 0; this.c = 0; this.x1 = 0; this.x2 = 0; }
  set(f, bw) {
    const r = Math.exp(-Math.PI * bw / SR);
    const c = -r * r, b = 2 * r * Math.cos(2 * Math.PI * f / SR), a = 1 - b - c;
    this.a = 1 / a; this.b = -b / a; this.c = -c / a;
    return this;
  }
  run(x) {
    const y = this.a * x + this.b * this.x1 + this.c * this.x2;
    this.x2 = this.x1; this.x1 = x;
    return y;
  }
}

// Band-pass with a peak gain of about 1, for the frication bank. Two identical
// two-pole sections in a row, so the skirts fall at 12 dB per octave and an "s"
// keeps out of the region where "sh" lives.
class BandPass {
  constructor(f, bw) {
    const r = Math.exp(-Math.PI * bw / SR);
    this.g = (1 - r * r) / 2;
    this.b = 2 * r * Math.cos(2 * Math.PI * f / SR);
    this.c = -r * r;
    this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0; this.z1 = 0; this.z2 = 0;
  }
  run(x) {
    const y = this.g * (x - this.x2) + this.b * this.y1 + this.c * this.y2;
    const z = this.g * (y - this.y2) + this.b * this.z1 + this.c * this.z2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; this.z2 = this.z1; this.z1 = z;
    return z;
  }
}

// ---- text side: phoneme string -> list of segments with targets -------------
function options(opts) {
  const o = Object.assign({ pitch: 95, rate: 1, breath: 0.3, whisper: false, seed: 1 }, opts || {});
  o.pitch = clamp(Number.isFinite(+o.pitch) ? +o.pitch : 95, 40, 400);
  o.rate = clamp(Number.isFinite(+o.rate) ? +o.rate : 1, 0.1, 4);
  o.breath = clamp(Number.isFinite(+o.breath) ? +o.breath : 0.3, 0, 1);
  o.whisper = !!o.whisper;
  return o;
}

function parse(str) {
  const items = [];
  for (const tok of String(str).trim().split(/\s+/)) {
    if (tok === '' || tok === '/' || tok === '|') continue;
    if (tok === '_' || tok === ',') { items.push({ pause: true, dur: 240 }); continue; }
    if (tok === '.') { items.push({ pause: true, dur: 420 }); continue; }
    const m = /^([A-Z]+)([012])?$/.exec(tok.toUpperCase());
    if (!m || !PHONES[m[1]]) throw new Error('voice.js: unknown phoneme "' + tok + '"');
    items.push({ name: m[1], p: PHONES[m[1]], stress: m[2] === undefined ? null : +m[2], len: 1 });
  }
  // Phrase-final lengthening: the last vowel before a pause (or the end) and what
  // follows it are drawn out, as a calm speaker does.
  for (let i = 0; i <= items.length; i++) {
    if (i < items.length && !items[i].pause) continue;
    let j = i - 1;
    while (j >= 0 && !items[j].pause && items[j].p.kind !== 'vowel') j--;
    if (j >= 0 && !items[j].pause) {
      items[j].len = 1.35;
      for (let k = j + 1; k < i; k++) items[k].len = 1.2;
    }
  }
  return items;
}

function expand(items, o) {
  const segs = [];
  const push = (s) => {
    segs.push(Object.assign({ f: null, b: [70, 100, 160], av: 0, ah: 0, af: 0, ng: ZERO, nas: 0,
      tr: 0, steady: false, stress: null, copy: 'next' }, s));
  };
  const sonorant = (it) => it && !it.pause && (it.p.kind === 'vowel' || it.p.kind === 'glide' || it.p.kind === 'liquid');
  const vowelNear = (i) => {
    for (const j of [i + 1, i - 1, i + 2, i - 2]) {
      const x = items[j];
      if (x && !x.pause && x.p.kind === 'vowel') return x.p;
    }
    return PHONES.AX;
  };

  push({ label: 'sil', kind: 'pause', dur: 40, copy: 'next' });
  for (let i = 0; i < items.length; i++) {
    const it = items[i], prev = items[i - 1], next = items[i + 1];
    if (it.pause) {
      // two halves: the first keeps the formants of what came before, the second
      // already holds those of what comes next, so nothing glides audibly.
      push({ label: '_', kind: 'pause', dur: it.dur / o.rate / 2, copy: 'prev' });
      push({ label: '_', kind: 'pause', dur: it.dur / o.rate / 2, copy: 'next' });
      continue;
    }
    const p = it.p, name = it.name;
    const d = it.len * TEMPO / o.rate;           // duration scale for this phoneme
    switch (p.kind) {
      case 'vowel': {
        const q = (name === 'AH' && it.stress === 0) ? PHONES.AX : p;   // unstressed AH is schwa
        const key = it.stress === null ? 'none' : it.stress;
        const dur = q.dur * STRESS_DUR[key] * d, av = STRESS_AMP[key];
        if (q.to) {
          push({ label: name, kind: 'vowel', f: q.f, av, dur: dur * 0.42, stress: it.stress, accentDur: dur });
          push({ label: name + '>', kind: 'vowel', f: q.to, av: av * 0.92, dur: dur * 0.58, trIn: dur * 0.6 });
        } else {
          push({ label: name, kind: 'vowel', f: q.f, av, dur, stress: it.stress, accentDur: dur });
        }
        break;
      }
      case 'glide':
      case 'liquid': {
        let f = p.f;
        if (name === 'L' && !(next && !next.pause && next.p.kind === 'vowel')) f = [450, 850, 2650];  // dark l
        push({ label: name, kind: p.kind, f, b: [60, 100, 150], av: p.amp, dur: p.dur * d, tr: p.tr });
        break;
      }
      case 'nasal':
        push({ label: name, kind: 'nasal', f: p.f, b: [60, 200, 220], av: p.amp, nas: 1, dur: p.dur * d, tr: p.tr, steady: true });
        break;
      case 'fric':
        push({ label: name, kind: 'fric', f: p.f, b: [80, 120, 180], av: p.voiced ? p.amp : 0, af: p.namp, ng: p.noise,
          dur: p.dur * d, tr: 55, steady: true });
        break;
      case 'asp':
        push({ label: name, kind: 'asp', ah: 0.35, av: prev && !prev.pause && (sonorant(prev) || prev.p.kind === 'nasal') ? 0.3 : 0,
          dur: p.dur * d, copy: 'next' });
        break;
      case 'flap':
        push({ label: name, kind: 'flap', f: p.f, av: p.amp, dur: p.dur * d, tr: 40, steady: true });
        break;
      case 'stop':
      case 'affric': {
        let f = p.f, burst = p.burst;
        if (p.velar) {                             // velars follow the vowel next to them
          const front = vowelNear(i).f[1] > 1500;
          f = front ? [250, 2100, 2500] : [250, 1300, 2100];
          burst = front ? NOISE.Kf : NOISE.Kb;
        }
        const last = !next || next.pause;
        push({ label: name + '-', kind: 'closure', f, b: [60, 110, 170], av: p.voiced ? 0.22 : 0, dur: p.closure * d, tr: 50, steady: true });
        if (p.kind === 'affric') {
          push({ label: name, kind: 'burst', f, b: [80, 120, 180], av: p.voiced ? p.amp : 0, af: p.namp, ng: p.noise, dur: p.dur * d, tr: 55, steady: true });
          break;
        }
        push({ label: name + '*', kind: 'burst', f, av: p.voiced ? 0.15 : 0, af: p.bamp * (last ? 0.55 : 1), ng: burst,
          dur: p.burstMs, tr: 50, steady: true });
        const afterS = prev && !prev.pause && prev.name === 'S';
        if (!p.voiced && sonorant(next) && !afterS) {  // aspirated p t k
          const strong = next.stress === 1 || next.p.kind !== 'vowel';
          push({ label: name + 'h', kind: 'asp', ah: 0.4, dur: p.vot * (strong ? 1 : 0.5) * d, tr: 50, copy: 'next' });
        }
        break;
      }
    }
  }
  push({ label: 'sil', kind: 'pause', dur: 60, copy: 'prev' });

  // Segments without formants of their own (silence, h, aspiration) borrow them.
  for (let i = segs.length - 1; i >= 0; i--) {
    if (!segs[i].f && segs[i].copy === 'next' && segs[i + 1] && segs[i + 1].f) segs[i].f = segs[i + 1].f;
  }
  for (let i = 0; i < segs.length; i++) {
    if (!segs[i].f && segs[i - 1] && segs[i - 1].f) segs[i].f = segs[i - 1].f;
  }
  for (let i = segs.length - 1; i >= 0; i--) {
    if (!segs[i].f) segs[i].f = (segs[i + 1] && segs[i + 1].f) || PHONES.AX.f;
  }

  // Whisper: no voicing at all. Everything that was voiced becomes aspiration
  // noise through the same formants; F1 sits higher and is wider with the
  // glottis open, as in real whispering.
  if (o.whisper) {
    for (const s of segs) {
      if (s.av > 0 && s.kind !== 'closure' && s.kind !== 'burst') {
        // nasals get extra: noise loses most of its energy in a nasal's low formant
        s.ah = Math.max(s.ah, s.av * WHISPER_GAIN * (s.kind === 'nasal' ? 1.8 : 1));
      }
      s.av = 0;
      s.f = [s.f[0] * 1.06 + 30, s.f[1], s.f[2]];
      s.b = [s.b[0] * 1.5 + 40, s.b[1] * 1.2, s.b[2] * 1.2];
    }
  }

  let t = 0;
  for (const s of segs) { s.start = t; t += s.dur; }
  return { segs, ms: t };
}

// ---- control tracks ---------------------------------------------------------
// How long amplitudes take to change at the boundary between segments a and b.
function ampTime(a, b) {
  if (b.kind === 'burst') return 3;           // a release is sudden
  if (a.kind === 'burst') return 10;
  if (a.kind === 'pause') return 40;          // soft start of a phrase
  if (b.kind === 'pause') return 80;          // voice dies away
  if (a.kind === 'nasal' || b.kind === 'nasal') return 14;   // the velum is quick
  if (a.kind === 'flap' || b.kind === 'flap') return 12;
  if (b.kind === 'closure') return 18;
  return 25;
}

function buildTracks(segs, nF, o) {
  const K = segs.length;
  const fT = new Float64Array(K), fC = new Float64Array(K), aT = new Float64Array(K), aC = new Float64Array(K);
  for (let k = 1; k < K; k++) {
    const a = segs[k - 1], b = segs[k];
    let T = b.trIn || Math.max(a.tr, b.tr) || 90;     // vowel to vowel: 90 ms
    // Between a "steady" sound (stop, nasal, fricative) and a gliding one, most
    // of the formant movement happens inside the gliding one.
    let shift = 0;
    if (a.steady && !b.steady) shift = 0.3 * T;
    else if (!a.steady && b.steady) shift = -0.3 * T;
    fT[k] = T; fC[k] = b.start + shift;
    aT[k] = ampTime(a, b); aC[k] = b.start;
  }
  // value(t) = first target + sum over boundaries of (step * S-curve)
  const track = (get, T, C) => {
    const out = new Float64Array(nF).fill(get(segs[0]));
    for (let k = 1; k < K; k++) {
      const delta = get(segs[k]) - get(segs[k - 1]);
      if (delta === 0) continue;
      const w = Math.max(1, T[k]), t0 = C[k] - w / 2;
      for (let t = Math.max(0, Math.floor(t0)); t < nF; t++) {
        const x = (t - t0) / w;
        out[t] += delta * (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x));
      }
    }
    return out;
  };
  return {
    f1: track((s) => s.f[0], fT, fC), f2: track((s) => s.f[1], fT, fC), f3: track((s) => s.f[2], fT, fC),
    b1: track((s) => s.b[0], aT, aC), b2: track((s) => s.b[1], aT, aC), b3: track((s) => s.b[2], aT, aC),
    av: track((s) => s.av, aT, aC), ah: track((s) => s.ah, aT, aC), af: track((s) => s.af, aT, aC),
    nas: track((s) => s.nas, aT, aC),
    ng: ZERO.map((_, j) => track((s) => s.ng[j], aT, aC)),
    f0: pitchTrack(segs, nF, o),
  };
}

// Pitch: every phrase falls slowly (declination), the last one falls a little
// further at its end, and each primary-stressed vowel gets a small rise.
function pitchTrack(segs, nF, o) {
  const phrases = [];
  let cur = null;
  for (const s of segs) {
    if (s.kind === 'pause') { cur = null; continue; }
    if (!cur) { cur = { a: s.start, b: s.start }; phrases.push(cur); }
    cur.b = s.start + s.dur;
  }
  const J = phrases.length, f0 = new Float64Array(nF);
  let j = 0;
  for (let t = 0; t < nF; t++) {
    while (j < J - 1 && t > (phrases[j].b + phrases[j + 1].a) / 2) j++;
    const p = phrases[j] || { a: 0, b: nF };
    const x = clamp((t - p.a) / Math.max(1, p.b - p.a), 0, 1);
    const top = Math.max(1.0, 1.06 - 0.025 * j);
    const bottom = j === J - 1 ? 0.92 : top - 0.07;
    let m = top + (bottom - top) * x;
    if (j === J - 1) { const u = clamp((t - (p.b - 350)) / 350, 0, 1); m *= 1 - 0.045 * u * u; }
    f0[t] = m;
  }
  let first = true;
  for (const s of segs) {
    if (s.kind === 'pause') { first = true; continue; }
    if (s.kind === 'vowel' && s.stress === 1 && s.accentDur) {
      const c = s.start + 0.4 * s.accentDur, w = 170, h = first ? 0.075 : 0.05;
      first = false;
      for (let t = Math.max(0, Math.floor(c - w)); t < Math.min(nF, c + w); t++) {
        f0[t] += h * 0.5 * (1 + Math.cos(Math.PI * (t - c) / w));
      }
    }
  }
  for (let t = 0; t < nF; t++) f0[t] *= o.pitch;
  return f0;
}

// ---- the synthesizer proper -------------------------------------------------
function render(tr, nF, o) {
  const N = nF * FRAME;
  const out = new Float32Array(N);
  const rnd = makeRng(o.seed);
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7320508;   // unit variance

  const r1 = new Resonator(), r2 = new Resonator(), r3 = new Resonator();
  const fixed = FIXED_FORMANTS.map(([f, bw]) => new Resonator().set(f, bw));
  const nasalPole = new Resonator().set(NASAL_POLE, 100);
  const nasalZero = new AntiResonator().set(NASAL_ZERO, 100);
  const bank = NOISE_BANDS.map(([f, bw]) => new BandPass(f, bw));

  // Voice quality. More breath: the glottis stays open longer in each cycle and
  // closes less sharply (more spectral tilt).
  const oq = 0.55 + 0.2 * o.breath;                                      // open quotient
  const tiltK = 1 - Math.exp(-2 * Math.PI * (3000 - 1600 * o.breath) / SR);

  const at = (track, x) => {                                              // read a 1 ms track at frame position x
    const i = Math.floor(x);
    if (i >= nF - 1) return track[nF - 1];
    return track[i] + (track[i + 1] - track[i]) * (x - i);
  };

  let phase = 0, jit = 1, shim = 1, tilt = 0;
  let aspPrev = 0, fricLow = 0, dcX = 0, dcY = 0;
  let av = 0, ah = 0, af = 0, nas = 0, dAv = 0, dAh = 0, dAf = 0, dNas = 0, f0 = o.pitch;
  const g = new Float64Array(8);
  const TWO_PI = 2 * Math.PI;

  for (let n = 0; n < N; n++) {
    if (n % CTRL === 0) {                         // control rate: move the filters, read the targets
      const x = n / FRAME, x2 = (n + CTRL) / FRAME, t = n / SR;
      r1.set(at(tr.f1, x), at(tr.b1, x));
      r2.set(at(tr.f2, x), at(tr.b2, x));
      r3.set(at(tr.f3, x), at(tr.b3, x));
      for (let j = 0; j < 8; j++) g[j] = at(tr.ng[j], x);
      av = at(tr.av, x); dAv = (at(tr.av, x2) - av) / CTRL;
      ah = at(tr.ah, x); dAh = (at(tr.ah, x2) - ah) / CTRL;
      af = at(tr.af, x); dAf = (at(tr.af, x2) - af) / CTRL;
      nas = at(tr.nas, x); dNas = (at(tr.nas, x2) - nas) / CTRL;
      // slow irregular drift of the pitch (Klatt's "flutter")
      f0 = at(tr.f0, x) * (1 + 0.006 * (Math.sin(TWO_PI * 12.7 * t) + Math.sin(TWO_PI * 7.1 * t) + Math.sin(TWO_PI * 4.7 * t)));
    }

    // Voiced source: derivative of a glottal flow pulse a*t^2 - b*t^3 (KLGLOTT88
    // shape). It rises gently while the glottis opens and snaps back to zero at
    // closure. That step is band-limited (polyBLEP), then softened by the tilt filter.
    const dt = f0 * jit / SR;
    phase += dt;
    if (phase >= 1) {                             // new cycle: new jitter and shimmer
      phase -= 1;
      jit = 1 + 0.016 * (rnd() - 0.5);
      shim = 1 + 0.08 * (rnd() - 0.5);
    }
    let gl = 0;
    if (phase < oq) { const u = phase / oq; gl = 2 * u - 3 * u * u; }
    const d = phase - oq;
    if (d >= 0 && d < dt) { const q = d / dt; gl -= 0.5 * (1 - q) * (1 - q); }
    else if (d < 0 && d > -dt) { const q = d / dt; gl += 0.5 * (1 + q) * (1 + q); }
    tilt += tiltK * (gl * shim - tilt);

    // Aspiration noise: h, the puff after p t k, the breath in the voice (louder
    // while the glottis is open), and the whole source when whispering.
    const w = gauss();
    const asp = w - 0.75 * aspPrev; aspPrev = w;
    const open = phase < oq ? 1 : 0.3;
    const breathSrc = ASP_GAIN * asp * (ah + BREATH_GAIN * o.breath * av * open);
    const src = VOICE_GAIN * av * tilt + breathSrc;

    // Vocal tract. The nasal zero and pole are fixed filters on a side path that
    // is cross-faded in for m, n, ng. (Moving the zero itself, as Klatt does at a
    // 5 ms frame rate, thumps: its coefficients are huge and nearly cancel.)
    // Then three moving formants and five fixed ones.
    const yn = nasalPole.run(nasalZero.run(src));
    let y = src + nas * (yn - src);
    y = r3.run(r2.run(r1.run(y)));
    for (let k = 0; k < fixed.length; k++) y = fixed[k].run(y);

    // Frication: its own noise, high-passed, through the fixed band filters.
    // Neighbouring bands are summed with opposite sign so they do not cancel
    // between their centres. Voiced fricatives pulse with the glottis.
    const w2 = gauss();
    fricLow += 0.18 * (w2 - fricLow);
    const hn = w2 - fricLow;
    let fr = g[7] * hn, sign = 1;
    for (let k = 0; k < 7; k++) { fr += sign * g[k] * bank[k].run(hn); sign = -sign; }
    const pulse = av > 0.05 ? (phase < 0.5 ? 1 : 0.35) : 1;
    const s = y + AIR * breathSrc + FRIC_GAIN * af * pulse * fr;

    dcY = s - dcX + 0.996 * dcY; dcX = s;         // DC blocker, about 30 Hz
    out[n] = dcY;
    av += dAv; ah += dAh; af += dAf; nas += dNas;
  }

  let peak = 0;                                   // safety: never return anything above full scale
  for (let n = 0; n < N; n++) { const a = Math.abs(out[n]); if (a > peak) peak = a; }
  if (peak > 0.98) { const k = 0.98 / peak; for (let n = 0; n < N; n++) out[n] *= k; }
  return out;
}

// ---- public -----------------------------------------------------------------
/**
 * speak(phonemes, opts) -> Float32Array (mono, 48000 Hz)
 * opts.pitch   base pitch in Hz (default 95)
 * opts.rate    speed, 1 = normal, 2 = twice as fast (default 1)
 * opts.breath  0..1 breathiness of the voice (default 0.3)
 * opts.whisper true: noise source only (default false)
 * opts.seed    integer, changes the noise and the jitter (default 1)
 */
function speak(phonemes, opts) {
  const o = options(opts);
  const { segs, ms } = expand(parse(phonemes), o);
  const nF = Math.ceil(ms);
  return render(buildTracks(segs, nF, o), nF, o);
}

// For inspection and tests: where each segment starts, without rendering.
speak.plan = function plan(phonemes, opts) {
  const o = options(opts);
  const { segs, ms } = expand(parse(phonemes), o);
  return {
    seconds: Math.ceil(ms) / 1000,
    segments: segs.map((s) => ({ label: s.label, kind: s.kind, start: s.start / 1000, dur: s.dur / 1000, f: s.f.slice() })),
  };
};
speak.sampleRate = SR;

module.exports = { speak, PHONES };
