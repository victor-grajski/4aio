// Picture checks without eyes. Usage: node pictest.js score.json [v1dir]
const fs = require('fs');
const P = require('./src/protocol.js');
const Painter = require('./src/paint.js');
const { bake } = require('./bake.js');
const score = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const { baked } = bake(score, 48000);
const c = score.clock, phraseSec = 128 * 60 / c.bpm / 4, beatHz = c.bpm / 60;
const W = 320, H = 180;
function series(drawAt, t0, n, fps) {
  const out = new Uint8Array(W * H * 4), prev = new Uint8Array(W * H * 4), lum = [], dif = [];
  for (let f = 0; f < n; f++) {
    drawAt(out, t0 + f / fps);
    let s = 0, d = 0;
    for (let i = 0; i < W * H * 4; i += 4) { const y = 0.3 * out[i] + 0.6 * out[i + 1] + 0.1 * out[i + 2]; s += y; d += Math.abs(out[i] - prev[i]) + Math.abs(out[i + 1] - prev[i + 1]) + Math.abs(out[i + 2] - prev[i + 2]); }
    lum.push(s / (W * H)); if (f) dif.push(d / (W * H * 3)); prev.set(out);
  }
  return { lum, dif };
}
function atFreq(x, fps, hz) { // amplitude of the component at hz, as a share of the mean
  const m = x.reduce((a, b) => a + b, 0) / x.length; let re = 0, im = 0;
  for (let i = 0; i < x.length; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (x.length - 1)); re += (x[i] - m) * w * Math.cos(2 * Math.PI * hz * i / fps); im += (x[i] - m) * w * Math.sin(2 * Math.PI * hz * i / fps); }
  return { mean: m, share: 4 * Math.hypot(re, im) / x.length / (m || 1) };
}
function beatReport(name, s, fps) {
  const l = atFreq(s.lum, fps, beatHz), d = atFreq(s.dif, fps, beatHz), l2 = atFreq(s.lum, fps, beatHz * 2), off = atFreq(s.lum, fps, beatHz * 0.73);
  const mx = Math.max(...s.dif), mn = Math.min(...s.dif);
  console.log(name + ': mean brightness', l.mean.toFixed(1), '| brightness swing at the beat', (100 * l.share).toFixed(2) + '%', '(at an unrelated rate ' + (100 * off.share).toFixed(2) + '%)', '| frame-to-frame change: mean', d.mean.toFixed(2), 'levels, swing at the beat', (100 * d.share).toFixed(1) + '%', 'max/min', (mx / (mn || 1e-9)).toFixed(1));
}
const p = new Painter(W, H, Painter.dataFrom(score, baked));
for (const ph of [6, 12, 20.5, 23]) beatReport('proof 02 at phrase ' + ph, series((o, t) => p.draw(o, t), ph * phraseSec, 360, 30), 30);
if (process.argv[3]) {
  const d = process.argv[3], P1 = require(d + '/src/protocol.js'), Painter1 = require(d + '/src/paint.js'), b1 = require(d + '/bake.js');
  const s1 = JSON.parse(fs.readFileSync(d + '/score.json', 'utf8')), bk = b1.bake(s1, 48000).baked, c1 = s1.clock, st = 60 / c1.bpm / c1.stepsPerBeat;
  const p1 = new Painter1(W, H, Painter1.dataFrom(bk, P1.statesFromScore(s1), st, 128));
  for (const ph of [6, 12]) {
    const T0 = ph * 128 * st; while (p1.t + 1 / 60 <= T0) p1.step(1 / 60);
    beatReport('proof 01 at phrase ' + ph, series((o, t) => { while (p1.t + 1 / 60 <= t) p1.step(1 / 60); p1.draw(o); }, T0, 360, 30), 30);
  }
}
// picture follows state
const states = P.statesFromScore(score), out = new Uint8Array(W * H * 4);
console.log('phrase | pad on voicing | kick on | brightness | colourfulness | mean hue');
for (let ph = 0; ph < c.phrases; ph++) {
  p.draw(out, (ph + 0.97) * phraseSec);
  let lum = 0, ch = 0, hx = 0, hy = 0;
  for (let i = 0; i < W * H * 4; i += 4) { const r = out[i], g = out[i + 1], b = out[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); lum += 0.3 * r + 0.6 * g + 0.1 * b; ch += mx - mn; const a = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b); hx += (mx - mn) * Math.cos(a); hy += (mx - mn) * Math.sin(a); }
  const s = states[ph];
  console.log(String(ph).padStart(2), '|', s.pad.on, s.pad.voicing, '|', s.kick.on, '|', (lum / (W * H)).toFixed(1).padStart(5), '|', (ch / (W * H)).toFixed(1).padStart(5), '|', ((Math.atan2(hy, hx) * 180 / Math.PI + 360) % 360).toFixed(0).padStart(3));
}
