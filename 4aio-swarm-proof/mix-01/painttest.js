// Checks a painter without eyes, and paints stills for eyes.
// Usage: node painttest.js <painter.js> <score.json> <outDir> [quick]
// A painter passes when every line says PASS. Stills land in outDir (sheet.png and three frames).
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const P = require('./src/protocol.js'); const { bake } = require('./bake.js');
const [pfile, sfile, outDir, quick] = process.argv.slice(2);
const Painter = require(path.resolve(pfile));
const score = JSON.parse(fs.readFileSync(sfile, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
let fails = 0; const say = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
say(typeof Painter === 'function' && typeof Painter.dataFrom === 'function' && typeof Painter.prototype.draw === 'function', 'shape in Node: module.exports is the Painter, with Painter.dataFrom and draw');
// shape in a browser: no module, no require; protocol is on self.SW
try {
  const self = { SW: {} }; const sb = vm.createContext({ self, Math, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int8Array, Int16Array, Int32Array, Uint16Array, Uint32Array, Array, Object, JSON, Number, String, Boolean, isFinite, isNaN, parseInt, parseFloat, console: { log() {} } });
  vm.runInContext(fs.readFileSync('./src/protocol.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(pfile, 'utf8'), sb);
  say(typeof self.SWPaint === 'function' && typeof self.SWPaint.dataFrom === 'function', 'shape in a browser: with no module and no require, self.SWPaint is the Painter');
} catch (e) { say(false, 'shape in a browser: the file threw without module/require: ' + e.message); }
const { baked } = bake(score, 48000);
const c = score.clock, phraseSec = P.phraseSeconds(c), beatHz = c.bpm / 60, total = c.phrases * phraseSec;
const W = 640, H = 360, data = Painter.dataFrom(score, baked);
let t0 = process.hrtime.bigint(); const p = new Painter(W, H, data); const setup = Number(process.hrtime.bigint() - t0) / 1e6;
const out = new Uint8ClampedArray(W * H * 4);
const times = []; for (let i = 0; i < 12; i++) times.push((i + 0.6) / 12 * total);
let ms = 0, bad = 0; const means = [];
for (const T of times) {
  t0 = process.hrtime.bigint(); p.draw(out, T, 1); ms += Number(process.hrtime.bigint() - t0) / 1e6;
  let s = 0; for (let i = 0; i < out.length; i += 4) { s += out[i] + out[i + 1] + out[i + 2]; if (out[i + 3] !== 255) bad++; }
  means.push(s / (W * H * 3));
  const rgb = Buffer.alloc(W * H * 3); for (let i = 0; i < W * H; i++) { rgb[i * 3] = out[i * 4]; rgb[i * 3 + 1] = out[i * 4 + 1]; rgb[i * 3 + 2] = out[i * 4 + 2]; }
  fs.writeFileSync(outDir + '/f' + String(times.indexOf(T)).padStart(2, '0') + '.ppm', Buffer.concat([Buffer.from('P6\n' + W + ' ' + H + '\n255\n'), rgb]));
}
say(setup < 4000, 'setup takes ' + setup.toFixed(0) + ' ms (limit 4000)');
say(ms / 12 < 40, 'a frame at 640x360 takes ' + (ms / 12).toFixed(1) + ' ms on average here (limit 40; the page drops to a smaller canvas when a frame takes over 27)');
say(bad === 0, 'every pixel is opaque (alpha 255)');
say(Math.max(...means) > 14, 'not a black picture: mean level over the piece runs ' + means.map(m => m.toFixed(0)).join(' ') + ' (the brightest must pass 14)');
say(Math.max(...means) < 150, 'not a glaring picture: brightest mean level ' + Math.max(...means).toFixed(0) + ' (limit 150)');
// stateless
const a = new Uint8ClampedArray(W * H * 4), b = new Uint8ClampedArray(W * H * 4);
p.draw(a, total * 0.61, 1); p.draw(b, total * 0.2, 1); p.draw(b, total * 0.9, 1); p.draw(b, total * 0.61, 1);
let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
say(diff === 0, 'stateless: the frame for one second is the same whenever it is asked for (' + diff + ' bytes differ)');
p.draw(b, total * 0.61, 0.3); let sa = 0, sb2 = 0; for (let i = 0; i < a.length; i += 4) { sa += a[i] + a[i + 1] + a[i + 2]; sb2 += b[i] + b[i + 1] + b[i + 2]; }
say(sb2 < sa * 0.7, 'fade darkens the frame (fade 0.3 gives ' + (100 * sb2 / sa).toFixed(0) + '% of the light)');
try { p.calm = true; p.draw(b, total * 0.4, 1); p.calm = false; say(true, 'calm mode draws'); } catch (e) { say(false, 'calm mode threw: ' + e.message); }
// other sizes
try { for (const [w, h] of [[480, 270], [320, 180]]) { const q = new Painter(w, h, data); q.draw(new Uint8ClampedArray(w * h * 4), total * 0.5, 1); } say(true, 'draws at 480x270 and 320x180'); } catch (e) { say(false, 'smaller sizes threw: ' + e.message); }
// nothing moves on the beat, nothing flashes
const w2 = 320, h2 = 180, p2 = new Painter(w2, h2, data), o2 = new Uint8ClampedArray(w2 * h2 * 4), prev = new Uint8ClampedArray(w2 * h2 * 4);
function atFreq(x, fps, hz) { const m = x.reduce((u, v) => u + v, 0) / x.length; let re = 0, im = 0; for (let i = 0; i < x.length; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (x.length - 1)); re += (x[i] - m) * w * Math.cos(2 * Math.PI * hz * i / fps); im += (x[i] - m) * w * Math.sin(2 * Math.PI * hz * i / fps); } return { mean: m, share: 4 * Math.hypot(re, im) / x.length / (m || 1) }; }
let worstL = 0, worstD = 0, worstJump = 0, flowMean = 0, nwin = 0;
for (const ph of (quick ? [0.38, 0.7] : [0.19, 0.38, 0.64, 0.82]).map(x => x * c.phrases)) {
  const lum = [], dif = [];
  for (let f = 0; f < 300; f++) {
    p2.draw(o2, ph * phraseSec + f / 30, 1); let s = 0, d = 0;
    for (let i = 0; i < o2.length; i += 4) { s += 0.3 * o2[i] + 0.6 * o2[i + 1] + 0.1 * o2[i + 2]; d += Math.abs(o2[i] - prev[i]) + Math.abs(o2[i + 1] - prev[i + 1]) + Math.abs(o2[i + 2] - prev[i + 2]); }
    lum.push(s / (w2 * h2)); if (f) dif.push(d / (w2 * h2 * 3)); prev.set(o2);
  }
  const l = atFreq(lum, 30, beatHz), d = atFreq(dif, 30, beatHz), l2 = atFreq(lum, 30, beatHz * 2), lh = atFreq(lum, 30, beatHz / 2);
  worstL = Math.max(worstL, l.share, l2.share, lh.share); worstD = Math.max(worstD, d.share);
  for (let f = 1; f < lum.length; f++) worstJump = Math.max(worstJump, Math.abs(lum[f] - lum[f - 1]) / (l.mean + 4));
  flowMean += d.mean; nwin++;
}
say(worstL < 0.008, 'brightness does not pulse with the beat: swing at the beat, half beat and double beat is at most ' + (100 * worstL).toFixed(2) + '% of the mean (limit 0.8%)');
say(worstD < 0.06, 'movement does not pulse with the beat: swing of the frame-to-frame change is at most ' + (100 * worstD).toFixed(1) + '% (limit 6%)');
say(worstJump < 0.03, 'nothing flashes: the largest brightness step between two frames is ' + (100 * worstJump).toFixed(2) + '% (limit 3%)');
say(flowMean / nwin > 0.6, 'it moves: mean frame-to-frame change ' + (flowMean / nwin).toFixed(2) + ' levels at 30 frames a second (must pass 0.6; the picture of proof 02 measured 0.67 to 0.82 by this measure and was called a little slow, the home picture now measures 0.82 to 0.88)');
// every part shows
const T = 0.7 * c.phrases * phraseSec; p2.draw(prev, T, 1);
for (const part of P.PART_NAMES) {
  const s2 = JSON.parse(JSON.stringify(score)); s2.events = s2.events.filter(e => e.part !== part);
  const q = new Painter(w2, h2, Painter.dataFrom(s2, baked)); q.draw(o2, T, 1);
  let d = 0; for (let i = 0; i < o2.length; i += 4) d += Math.abs(o2[i] - prev[i]) + Math.abs(o2[i + 1] - prev[i + 1]) + Math.abs(o2[i + 2] - prev[i + 2]);
  d /= w2 * h2 * 3; say(d > 0.25, 'part ' + part + ' shows: without its moves the frame at 70% of the piece differs by ' + d.toFixed(2) + ' levels on average (must pass 0.25)');
}
// stills
try {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', outDir + '/f%02d.ppm', '-vf', 'scale=480:270,tile=4x3:padding=4', '-frames:v', '1', outDir + '/sheet.png']);
  for (const i of [3, 6, 9]) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', outDir + '/f' + String(i).padStart(2, '0') + '.ppm', outDir + '/still' + i + '.png']);
  for (let i = 0; i < 12; i++) fs.unlinkSync(outDir + '/f' + String(i).padStart(2, '0') + '.ppm');
  console.log('stills: ' + outDir + '/sheet.png (12 frames from start to end, left to right, top to bottom) and still3.png, still6.png, still9.png at full size');
} catch (e) { console.log('could not write stills: ' + e.message); }
console.log(fails ? fails + ' CHECK(S) FAILED' : 'ALL CHECKS PASS');
