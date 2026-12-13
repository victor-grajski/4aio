// Checks that need no ears or eyes, for protocol 0.2. Usage: node verify2.js score.json [otherWav for comparison]
const fs = require('fs');
const P = require('./src/protocol.js');
const { bake } = require('./bake.js');
const score = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const sr = 48000, { L, R, reports } = bake(score, sr);
const c = score.clock, stepSec = 60 / c.bpm / c.stepsPerBeat, spp = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
const barSamp = Math.round(16 * stepSec * sr);
function readWav(f) {
  const b = fs.readFileSync(f); let o = 12, fmt = null, data = null;
  while (o < b.length - 8) { const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), sr: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) }; if (id === 'data') { data = b.subarray(o + 8, o + 8 + n); break; } o += 8 + n + (n & 1); }
  const n = data.length / (fmt.ch * fmt.bits / 8), l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { if (fmt.bits === 16) { l[i] = data.readInt16LE(i * 4) / 32768; r[i] = data.readInt16LE(i * 4 + 2) / 32768; } else { l[i] = data.readInt32LE(i * 6) << 8 >> 8; } }
  return { L: l, R: r, sr: fmt.sr };
}
// 1. non-finite, peak
let bad = 0, peak = 0;
for (let i = 0; i < L.length; i++) { if (!isFinite(L[i]) || !isFinite(R[i])) bad++; const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > peak) peak = a; }
console.log('1. samples', L.length, 'seconds', (L.length / sr).toFixed(1), 'non-finite', bad, 'sample peak dBFS', (20 * Math.log10(peak)).toFixed(2));
// 2. kick timing where the kick is clearly in
let worst = 0, n = 0, sum = 0; const errs = [];
for (let p = 0; p < c.phrases; p++) {
  if (!(reports[p] && reports[p].kick > -16)) continue;
  for (let b = 0; b < 32; b++) {
    const exp = Math.round((p * spp + b * 4) * stepSec * sr); let best = -1, bestD = 0;
    for (let k = exp - 1920; k < exp + 1920; k++) {
      if (k < 64 || k + 64 >= L.length) continue; let pre = 0, post = 0;
      for (let j = 1; j <= 48; j++) { pre += L[k - j] * L[k - j]; post += L[k + j] * L[k + j]; }
      const d = post - pre; if (d > bestD) { bestD = d; best = k; }
    }
    if (best >= 0) { const e = (best - exp) / sr * 1000; sum += e; n++; errs.push(e); if (Math.abs(e) > Math.abs(worst)) worst = e; }
  }
}
errs.sort((a, b) => a - b);
console.log('2. kick onsets measured', n, 'mean offset ms', (sum / n).toFixed(2), 'median', errs[n >> 1].toFixed(2), 'p95', errs[Math.floor(n * 0.95)].toFixed(2), 'worst', worst.toFixed(2), '(16th =', (stepSec * 1000).toFixed(1), 'ms)');
// 3. blend: loudness per bar, whole mix and five bands; biggest bar-to-bar step and the step across phrase lines
function bands(l, r) {
  const fc = [110, 350, 1400, 5000], nb = 5, nbars = Math.floor(l.length / barSamp), out = [];
  const a = fc.map(f => 1 - Math.exp(-2 * Math.PI * f / sr)), z1 = [0, 0, 0, 0], z2 = [0, 0, 0, 0];
  for (let b = 0; b < nbars; b++) {
    const e = new Float64Array(nb + 1);
    for (let i = b * barSamp; i < (b + 1) * barSamp; i++) {
      const x = (l[i] + r[i]) * 0.5; e[nb] += x * x; let prev = x;
      const lp = [];
      for (let k = 0; k < 4; k++) { z1[k] += a[k] * (x - z1[k]); z2[k] += a[k] * (z1[k] - z2[k]); lp.push(z2[k]); }
      const bd = [lp[0], lp[1] - lp[0], lp[2] - lp[1], lp[3] - lp[2], x - lp[3]];
      for (let k = 0; k < nb; k++) e[k] += bd[k] * bd[k];
    }
    out.push(Array.from(e, v => 10 * Math.log10(v / barSamp + 1e-12)));
  }
  return out;
}
function blend(name, l, r, floor) {
  const B = bands(l, r), names = ['sub <110', 'low 110-350', 'mid 350-1.4k', 'high 1.4-5k', 'air >5k', 'whole mix'];
  console.log('3. ' + name + ': bars', B.length, '(only bars above ' + floor + ' dB count)');
  for (let k = 0; k < 6; k++) {
    let mx = 0, at = -1, steps = [], line = [], inner = [];
    for (let b = 1; b < B.length; b++) {
      if (B[b][k] < floor || B[b - 1][k] < floor) continue;
      const d = Math.abs(B[b][k] - B[b - 1][k]); steps.push(d); (b % 8 === 0 ? line : inner).push(d);
      if (d > mx) { mx = d; at = b; }
    }
    steps.sort((x, y) => x - y); const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
    const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
    console.log('   ' + names[k].padEnd(13), 'largest step', mx.toFixed(2), 'dB at bar', at, '(phrase ' + (at / 8).toFixed(2) + ')', '| p95', steps[Math.floor(steps.length * 0.95)].toFixed(2), '| mean across phrase lines', mean(line).toFixed(2), 'vs inside phrases', mean(inner).toFixed(2));
  }
}
blend('this render', L, R, -60);
if (process.argv[3]) { const w = readWav(process.argv[3]); blend('comparison ' + process.argv[3], w.L, w.R, -60); }
