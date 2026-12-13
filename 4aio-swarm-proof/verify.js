// Checks that need no ears or eyes. Usage: node verify.js score.json
const fs = require('fs');
const P = require('./src/protocol.js');
const Painter = require('./src/paint.js');
const { bake } = require('./bake.js');
const score = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const sr = 48000, { L, R, baked } = bake(score, sr);
const c = score.clock, stepSec = 60 / c.bpm / c.stepsPerBeat, spp = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
const states = P.statesFromScore(score);
// 1. non-finite, peak
let bad = 0, peak = 0;
for (let i = 0; i < L.length; i++) { if (!isFinite(L[i]) || !isFinite(R[i])) bad++; const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > peak) peak = a; }
console.log('samples', L.length, 'seconds', (L.length / sr).toFixed(1), 'non-finite', bad, 'sample peak dBFS', (20 * Math.log10(peak)).toFixed(2));
// 2. timing: kick onsets in the audio against the grid, in phrases where the kick plays
let worst = 0, n = 0, sum = 0; const errs = [];
for (let p = 0; p < c.phrases; p++) {
  if (!states[p].kick.on) continue;
  for (let b = 0; b < 32; b++) {
    const exp = Math.round((p * spp + b * 4) * stepSec * sr);
    // onset = steepest rise of a short energy window near the expected sample
    let best = -1, bestD = 0;
    for (let k = exp - 1920; k < exp + 1920; k++) {
      if (k < 64 || k + 64 >= L.length) continue;
      let pre = 0, post = 0;
      for (let j = 1; j <= 48; j++) { pre += L[k - j] * L[k - j]; post += L[k + j] * L[k + j]; }
      const d = post - pre * 1.0; if (d > bestD) { bestD = d; best = k; }
    }
    if (best >= 0) { const err = (best - exp) / sr * 1000; sum += err; n++; errs.push(err); if (Math.abs(err) > Math.abs(worst)) worst = err; }
  }
}
console.log('kick onsets measured', n, 'mean offset ms', (sum / n).toFixed(2), 'worst ms', worst.toFixed(2), '(one 16th step is', (stepSec * 1000).toFixed(1), 'ms)');
errs.sort((a, b) => a - b); console.log('offset ms: min', errs[0].toFixed(2), 'median', errs[errs.length >> 1].toFixed(2), 'p95', errs[Math.floor(errs.length * 0.95)].toFixed(2), 'max', errs[errs.length - 1].toFixed(2));
if (process.argv[3] === 'audio') process.exit(0);
// 3. picture follows state: run the painter and measure the canvas at the end of each phrase
const data = Painter.dataFrom(baked, states, stepSec, spp);
const W = 640, H = 360, p = new Painter(W, H, data), out = new Uint8Array(W * H * 4);
const rows = [];
for (let ph = 0; ph < c.phrases; ph++) {
  const T = (ph + 1) * spp * stepSec - 0.5;
  while (p.t + 1 / 60 <= T) p.step(1 / 60);
  p.draw(out);
  let lum = 0, red = 0, redN = 0, top = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, r = out[i], g = out[i + 1], b = out[i + 2];
    lum += 0.3 * r + 0.6 * g + 0.1 * b;
    if (y > H * 0.78) { redN++; if (r > g * 1.5 && r > 40) red++; }
    if (y < H * 0.42 && r > 150 && g > 150 && b > 150) top++;
  }
  const st = states[ph];
  rows.push({ ph, kick: st.kick.on, bassNote: st.bass.on ? st.bass.note : '-', hats: st.hats.on, voicing: Painter.PAL[st.pad.voicing].name, lum: +(lum / (W * H)).toFixed(1), redLowShare: +(red / redN).toFixed(3), brightTopPx: top });
}
console.table(rows);
