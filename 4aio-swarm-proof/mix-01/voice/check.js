'use strict';
/**
 * check.js: what can be checked without ears.
 *   node check.js          all sections
 * A files   every wav: header, length, peak, words per second; every sample finite
 * B formants spectral peaks of sustained vowels against the targets in PHONES
 * C levels  consonant level against the vowel next to it
 * D joins   high-frequency energy at smooth phoneme joins (a click would stand out)
 * E pitch   measured fundamental through one line
 */
const fs = require('fs');
const path = require('path');
const { speak, PHONES } = require('./voice.js');
const { LINES, lineOpts, wordCount } = require('./make.js');
const SR = 48000;
const db = (x) => 20 * Math.log10(Math.max(x, 1e-12));

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(ang * k), s = Math.sin(ang * k);
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * c - im[i + k + len / 2] * s;
        const vi = re[i + k + len / 2] * s + im[i + k + len / 2] * c;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
      }
    }
  }
}

// Averaged power spectrum of x[a..b), then smoothed over +-halfHz (Hann kernel).
function envelope(x, a, b, halfHz) {
  const nfft = 4096, hop = 1024, ps = new Float64Array(nfft / 2);
  let count = 0;
  for (let s = a; s + nfft <= b; s += hop) {
    const re = new Float64Array(nfft), im = new Float64Array(nfft);
    for (let i = 0; i < nfft; i++) re[i] = x[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / nfft));
    fft(re, im);
    for (let i = 0; i < nfft / 2; i++) ps[i] += re[i] * re[i] + im[i] * im[i];
    count++;
  }
  const h = Math.round(halfHz / (SR / nfft)), sm = new Float64Array(nfft / 2);
  for (let i = 0; i < nfft / 2; i++) {
    let acc = 0, wsum = 0;
    for (let k = -h; k <= h; k++) {
      const j = i + k;
      if (j < 0 || j >= nfft / 2) continue;
      const w = 0.5 + 0.5 * Math.cos(Math.PI * k / (h + 1));
      acc += w * ps[j]; wsum += w;
    }
    sm[i] = acc / wsum / Math.max(1, count);
  }
  return { sm, binHz: SR / nfft };
}

// Search between the midpoints to the neighbouring formant targets.
function peakNear(env, target, below, above) {
  const lo = Math.floor(Math.max(target * 0.7, (target + below) / 2) / env.binHz);
  const hi = Math.ceil(Math.min(target * 1.3, (target + above) / 2) / env.binHz);
  let best = lo;
  for (let i = lo; i <= hi; i++) if (env.sm[i] > env.sm[best]) best = i;
  const edge = best === lo || best === hi;
  const y0 = Math.log(env.sm[best - 1]), y1 = Math.log(env.sm[best]), y2 = Math.log(env.sm[best + 1]);
  const off = (y0 - y2) / (2 * (y0 - 2 * y1 + y2) || 1);
  return { hz: (best + (edge ? 0 : off)) * env.binHz, edge, level: 10 * Math.log10(env.sm[best]) };
}

const rms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const mid = (seg, keep) => {            // the middle part of a segment, in samples
  const a = seg.start + seg.dur * (1 - keep) / 2, b = seg.start + seg.dur * (1 + keep) / 2;
  return [Math.round(a * SR), Math.round(b * SR)];
};

// ---- A files ----------------------------------------------------------------
function sectionFiles() {
  console.log('\nA. FILES');
  const index = JSON.parse(fs.readFileSync(path.join(__dirname, 'lines.json'), 'utf8'));
  let minS = 1e9, maxS = 0, bad = 0, minPk = 0, maxPk = -99, wpsLo = 1e9, wpsHi = 0, wpsSum = 0;
  for (const e of index) {
    for (const key of ['v', 'w']) {
      const buf = fs.readFileSync(path.join(__dirname, e.files[key]));
      const ok = buf.toString('ascii', 0, 4) === 'RIFF' && buf.readUInt16LE(22) === 1 && buf.readUInt32LE(24) === SR && buf.readUInt16LE(34) === 16;
      const n = buf.readUInt32LE(40) / 2, secs = n / SR;
      let pk = 0;
      for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(buf.readInt16LE(44 + i * 2)));
      const pkDb = db(pk / 32767);
      const edge = Math.max(Math.abs(buf.readInt16LE(44)), Math.abs(buf.readInt16LE(44 + (n - 1) * 2)));
      if (!ok || secs < 1.2 || secs > 6 || edge > 2 || Math.abs(pkDb + 3) > 0.2) { bad++; console.log('  PROBLEM', e.files[key], ok, secs, pkDb, edge); }
      minS = Math.min(minS, secs); maxS = Math.max(maxS, secs); minPk = Math.min(minPk, pkDb); maxPk = Math.max(maxPk, pkDb);
    }
    const wps = wordCount(e.text) / e.seconds_voiced;
    wpsLo = Math.min(wpsLo, wps); wpsHi = Math.max(wpsHi, wps); wpsSum += wps;
  }
  console.log('  ' + index.length * 2 + ' files, ' + bad + ' problems. duration ' + minS.toFixed(2) + ' .. ' + maxS.toFixed(2) +
    ' s, peak ' + minPk.toFixed(2) + ' .. ' + maxPk.toFixed(2) + ' dBFS');
  console.log('  words per second: ' + wpsLo.toFixed(2) + ' .. ' + wpsHi.toFixed(2) + ', mean ' + (wpsSum / index.length).toFixed(2));
  // every float sample finite, straight from the synth
  let nonFinite = 0, total = 0, rawPeak = 0;
  LINES.forEach((line, i) => {
    for (const whisper of [false, true]) {
      const x = speak(line.phonemes, Object.assign({}, lineOpts(line, i), { whisper }));
      for (let k = 0; k < x.length; k++) { if (!Number.isFinite(x[k])) nonFinite++; else rawPeak = Math.max(rawPeak, Math.abs(x[k])); }
      total += x.length;
    }
  });
  console.log('  float samples checked: ' + total + ', non-finite: ' + nonFinite + ', largest raw value ' + rawPeak.toFixed(3));
}

// ---- B formants -------------------------------------------------------------
function sectionFormants() {
  console.log('\nB. FORMANTS of sustained vowels (measured spectral peak / target, Hz)');
  for (const whisper of [false, true]) {
    console.log(whisper ? '  whispered (F1 target is raised on purpose: F1*1.06+30)' : '  voiced');
    for (const v of ['IY', 'IH', 'EH', 'AE', 'AA', 'AO', 'UW', 'ER']) {
      const ph = v + '1', opts = { rate: 0.2, whisper, seed: 7 };
      const x = speak(ph, opts), plan = speak.plan(ph, opts);
      const seg = plan.segments.find((s) => s.kind === 'vowel');
      const [a, b] = mid(seg, 0.6);
      const env = envelope(x, a, b, 70);
      let l1 = 0;
      const cells = seg.f.map((t, k) => {
        const p = peakNear(env, t, k ? seg.f[k - 1] : 0, k < 2 ? seg.f[k + 1] : 3300);
        if (k === 0) l1 = p.level; else return 'F' + (k + 1) + ' ' + p.hz.toFixed(0).padStart(4) + '/' + t.toFixed(0).padStart(4) + ' (' + (p.hz - t >= 0 ? '+' : '') + (p.hz - t).toFixed(0) + (p.edge ? ' edge' : '') + ', ' + (p.level - l1).toFixed(0) + ' dB re F1)';
        return 'F' + (k + 1) + ' ' + p.hz.toFixed(0).padStart(4) + '/' + t.toFixed(0).padStart(4) + ' (' + (p.hz - t >= 0 ? '+' : '') + (p.hz - t).toFixed(0) + (p.edge ? ' edge' : '') + ')';
      });
      console.log('    ' + v.padEnd(3) + cells.join('   '));
    }
  }
}

// ---- C levels ---------------------------------------------------------------
function sectionLevels() {
  console.log('\nC. LEVELS: consonant RMS relative to the vowel AA beside it (dB)');
  const row = (whisper) => {
    const cells = [];
    for (const c of ['M', 'N', 'NG', 'L', 'R', 'W', 'Y', 'Z', 'V', 'HH', 'S', 'SH', 'F', 'TH']) {
      const ph = 'AA1 ' + c + ' AA1', opts = { whisper, seed: 3 };
      const x = speak(ph, opts), plan = speak.plan(ph, opts);
      const vs = plan.segments.find((s) => s.kind === 'vowel'), cs = plan.segments.find((s) => s.label === c);
      cells.push(c + ' ' + (db(rms(x, ...mid(cs, 0.5))) - db(rms(x, ...mid(vs, 0.5)))).toFixed(1));
    }
    return cells.join('  ');
  };
  console.log('  voiced:    ' + row(false));
  console.log('  whispered: ' + row(true));
  const v = speak('AA1', { seed: 3 }), w = speak('AA1', { seed: 3, whisper: true });
  const seg = speak.plan('AA1').segments.find((s) => s.kind === 'vowel');
  console.log('  raw vowel AA rms: voiced ' + db(rms(v, ...mid(seg, 0.5))).toFixed(1) + ' dBFS, whispered ' + db(rms(w, ...mid(seg, 0.5))).toFixed(1) + ' dBFS');
}

// ---- D joins ----------------------------------------------------------------
// The signal is low-passed at 6 kHz (four one-pole stages, so the faint "air"
// noise above the voice does not swamp the measure), then its second difference
// is taken (a +12 dB/octave tilt up to 6 kHz). Energy in 12 ms windows
// (longer than a pitch period). At a join between two smooth sounds the largest
// window within 8 ms is compared with the louder of its two sides (median of the
// 60 ms before, median of the 60 ms after). A step from a dull sound to a bright
// one scores about 0 dB; a click sticks out above both sides.
function sectionJoins() {
  console.log('\nD. JOINS: high-frequency energy at smooth joins against their surroundings');
  const smooth = new Set(['vowel', 'glide', 'liquid', 'nasal']);
  const all = [];
  LINES.forEach((line, i) => {
    const opts = lineOpts(line, i);
    const x = Float64Array.from(speak(line.phonemes, opts)), plan = speak.plan(line.phonemes, opts);
    const kLp = 1 - Math.exp(-2 * Math.PI * 6000 / SR);
    for (let pass = 0; pass < 4; pass++) { let y = 0; for (let k = 0; k < x.length; k++) { y += kLp * (x[k] - y); x[k] = y; } }
    const hop = Math.round(0.002 * SR), win = Math.round(0.012 * SR), e = [];
    for (let s = 2; s + win < x.length; s += hop) {
      let acc = 0;
      for (let k = s; k < s + win; k++) { const d2 = x[k] - 2 * x[k - 1] + x[k - 2]; acc += d2 * d2; }
      e.push(acc);
    }
    for (let k = 1; k < plan.segments.length; k++) {
      const a = plan.segments[k - 1], b = plan.segments[k];
      if (!smooth.has(a.kind) || !smooth.has(b.kind)) continue;
      const c = Math.round((b.start - 0.006) * SR / hop);
      let mx = 0; const left = [], right = [];
      for (let j = c - 34; j <= c + 34; j++) {
        if (j < 0 || j >= e.length) continue;
        if (j < c - 4) left.push(e[j]); else if (j > c + 4) right.push(e[j]); else mx = Math.max(mx, e[j]);
      }
      left.sort((p, q) => p - q); right.sort((p, q) => p - q);
      all.push({ r: 10 * Math.log10(mx / Math.max(left[left.length >> 1], right[right.length >> 1])), where: line.id + ' ' + a.label + '>' + b.label + ' @' + b.start.toFixed(2) + 's' });
    }
  });
  all.sort((p, q) => q.r - p.r);
  const med = all[all.length >> 1].r;
  console.log('  ' + all.length + ' joins. median ' + med.toFixed(1) + ' dB, worst five: ' + all.slice(0, 5).map((j) => j.r.toFixed(1) + ' dB ' + j.where).join(' | '));
}

// ---- E pitch ----------------------------------------------------------------
function sectionPitch() {
  console.log('\nE. PITCH measured by autocorrelation (Hz)');
  for (const idx of [0, 9]) {
    const line = LINES[idx], opts = lineOpts(line, idx);
    const x = speak(line.phonemes, opts), plan = speak.plan(line.phonemes, opts);
    const vals = [];
    for (const seg of plan.segments) {
      if (seg.kind !== 'vowel' || seg.dur < 0.07) continue;
      const c = Math.round((seg.start + seg.dur / 2) * SR), n = 2400;
      let best = 0, bl = 0;
      for (let lag = Math.round(SR / 180); lag <= Math.round(SR / 60); lag++) {
        let acc = 0;
        for (let k = c - n; k < c + n; k++) acc += x[k] * x[k + lag];
        if (acc > best) { best = acc; bl = lag; }
      }
      vals.push(seg.label + ' ' + (SR / bl).toFixed(1));
    }
    console.log('  ' + line.id + ': ' + vals.join(', '));
  }
}

sectionFiles();
sectionFormants();
sectionLevels();
sectionJoins();
sectionPitch();
