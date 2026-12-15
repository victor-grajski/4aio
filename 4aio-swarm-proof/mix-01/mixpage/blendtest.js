// Tests the picture blend with the real painters and the real baked meters, at 480x270.
//   cd /home/user/swarm3 && node mixpage/blendtest.js
// (a) a contact sheet of each of the three overlaps: mixpage/work/blend-1.png .. blend-3.png
//     (one still before the overlap, 12 through it, one after; left to right, top to bottom)
// (b) every frame at 30 a second for 20 s around the middle of each overlap and across both of its ends:
//     largest frame-to-frame change of mean brightness (limit 3% of full scale), average ms a frame (limit 40)
// (c) the mask is exactly 0 everywhere at u = 0 and exactly 1 everywhere at u = 1
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const T = require('./tracks.js'), Blend = require('./blend.js');
const ROOT = T.ROOT, WORK = T.WORK, W = 480, H = 270, SR = 48000;
const P = require(path.join(ROOT, 'src/protocol.js'));
let fails = 0; const say = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
fs.mkdirSync(WORK, { recursive: true });

// ---------- tracks, bakes, mix times ----------
const tracks = T.loadTracks();
tracks.forEach(t => t.warnings.forEach(w => console.log('!!! ' + w)));
const report = T.readJson(path.join(WORK, 'mix-report.json'), null);
const phraseSec = report ? report.phraseSamples / report.sr : P.phraseSeconds(tracks[0].score.clock);
const PPT = 20, STEP = 14;
console.log('mix times from ' + (report ? 'work/mix-report.json' : 'the clock (no mix report yet)') + '; a phrase is ' + phraseSec.toFixed(4) + ' s');
const decks = tracks.map(function (t, k) {
  const t0 = Date.now(), b = T.bakeTrack(t, false), Painter = require(path.join(ROOT, t.painterFile));
  const start = report ? report.tracks[k].startSample / report.sr : k * STEP * phraseSec;
  const painter = new Painter(W, H, Painter.dataFrom(t.score, b.baked));
  console.log('track ' + t.id + ': ' + (t.standIn ? 'STAND-IN score ' + t.scoreFile : t.scoreFile) + ', painter ' + t.painterFile + ', ' + (b.cached ? 'kept bake' : 'baked in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s') + ', starts ' + start.toFixed(2) + ' s');
  return { painter: painter, start: start, end: k === tracks.length - 1 ? start + PPT * phraseSec + 60 : start + PPT * phraseSec, id: t.id };
});
const blend = new Blend(W, H, decks);
const out = new Uint8ClampedArray(W * H * 4);
const overlaps = [1, 2, 3].map(k => ({ n: k, from: decks[k - 1].id, to: decks[k].id, a: decks[k].start, b: decks[k - 1].end }));
function meanLuma(buf) { let s = 0; for (let i = 0; i < buf.length; i += 4) s += 0.3 * buf[i] + 0.6 * buf[i + 1] + 0.1 * buf[i + 2]; return s / (buf.length / 4); }

// ---------- (c) the mask ----------
(function () {
  for (const [w, h] of [[640, 360], [480, 270], [320, 180]]) {
    const b = w === W ? blend : new Blend(w, h, []);
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < b.noise.length; i++) { if (b.noise[i] < lo) lo = b.noise[i]; if (b.noise[i] > hi) hi = b.noise[i]; }
    const m0 = b.mask(0), m1 = b.mask(1); let max0 = 0, min1 = 1;
    for (let i = 0; i < m0.length; i++) { if (m0[i] > max0) max0 = m0[i]; if (m1[i] < min1) min1 = m1[i]; }
    say(max0 === 0 && min1 === 1 && lo === 0 && hi === 1, 'mask at ' + w + 'x' + h + ': exactly 0 everywhere at u = 0 (largest ' + max0 + '), exactly 1 everywhere at u = 1 (smallest ' + min1 + '); noise spans ' + lo + ' to ' + hi);
  }
  const cover = [], part = []; let mono = true, prev = -1;
  for (let i = 0; i <= 10; i++) {
    const m = blend.mask(i / 10); let s = 0, p = 0; for (let j = 0; j < m.length; j++) { s += m[j]; if (m[j] > 0 && m[j] < 1) p++; }
    cover.push((100 * s / m.length).toFixed(0)); part.push((100 * p / m.length).toFixed(0)); if (s < prev) mono = false; prev = s;
  }
  say(mono, 'the incoming picture only ever grows: share of the picture it covers at u = 0, 0.1 .. 1: ' + cover.join(' ') + ' %');
  console.log('     share of the picture inside the soft edge (neither picture alone) at the same places: ' + part.join(' ') + ' %');
  // through the real draw: at the first instant of an overlap the output is the outgoing painter's frame, untouched
  const o = overlaps[0], ref = new Uint8ClampedArray(W * H * 4);
  blend.draw(out, o.a, 0, 1); decks[0].painter.draw(ref, o.a - decks[0].start, 1);
  let d = 0; for (let i = 0; i < out.length; i++) if (out[i] !== ref[i]) d++;
  say(d === 0, 'drawn at the first instant of overlap 1 (u = 0) the frame is the outgoing picture exactly (' + d + ' bytes differ)');
  // two flat pictures: the blend at u = 1 must be the incoming one exactly, and halfway must lie between
  const flat = v => ({ draw(buf) { for (let i = 0; i < buf.length; i += 4) { buf[i] = buf[i + 1] = buf[i + 2] = v; buf[i + 3] = 255; } } });
  const fb = new Blend(64, 36, [{ painter: flat(10), start: 0, end: 10 }, { painter: flat(200), start: 4, end: 20 }]), fo = new Uint8ClampedArray(64 * 36 * 4);
  fb.draw(fo, 4, 0, 1); let allA = true; for (let i = 0; i < fo.length; i += 4) if (fo[i] !== 10) allA = false;
  fb.draw(fo, 10, 1, 1); let allB = true; for (let i = 0; i < fo.length; i += 4) if (fo[i] !== 200) allB = false;
  fb.draw(fo, 7, 2, 1); let lo2 = 255, hi2 = 0; for (let i = 0; i < fo.length; i += 4) { if (fo[i] < lo2) lo2 = fo[i]; if (fo[i] > hi2) hi2 = fo[i]; }
  say(allA && allB && lo2 >= 10 && hi2 <= 200, 'two flat pictures (10 and 200): all 10 at u = 0, all 200 once the overlap is over, between ' + lo2 + ' and ' + hi2 + ' halfway');
  // the same file as a plain script: the browser's noise must be the Node noise
  const self = {}, sb = vm.createContext({ self, Math, Float32Array, Float64Array, Uint8ClampedArray, Uint16Array, Uint32Array });
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'blend.js'), 'utf8'), sb);
  const nb = self.SWBlend ? self.SWBlend.makeNoise(W, H) : null; let same = !!nb;
  if (nb) for (let i = 0; i < nb.length; i++) if (nb[i] !== blend.noise[i]) { same = false; break; }
  say(same, 'loaded with no module system the file sets self.SWBlend and makes the same noise, value for value');
})();

// ---------- seeking ----------
(function () {
  const o = overlaps[1], t = o.a + 0.37 * (o.b - o.a), fresh = new Blend(W, H, decks), ref = new Uint8ClampedArray(W * H * 4);
  blend.draw(out, overlaps[0].a + 30, 6, 1); blend.draw(out, overlaps[0].a + 30.033, 7, 1);      // somewhere else first
  blend.draw(out, t, 8, 1); const n1 = blend.redrawn;
  fresh.draw(ref, t, 8, 1);
  let d = 0; for (let i = 0; i < out.length; i++) if (out[i] !== ref[i]) d++;
  blend.draw(out, t + 1 / 30, 9, 1); const n2 = blend.redrawn;
  say(n1 === 2 && d === 0 && n2 === 1, 'after a seek into an overlap the first frame repaints both pictures (' + n1 + ' painted, ' + d + ' bytes differ from a fresh blend at that time); the next frame paints ' + n2);
  blend.draw(out, decks[2].start + 8 * phraseSec, 10, 1);
  say(blend.redrawn === 1, 'outside overlaps one painter paints straight to the output');
})();

// ---------- (a) contact sheets ----------
overlaps.forEach(function (o) {
  const times = [o.a - 5]; for (let i = 0; i < 12; i++) times.push(o.a + (i + 0.5) / 12 * (o.b - o.a)); times.push(o.b + 5);
  const lum = [];
  times.forEach(function (t, i) {
    const b = new Blend(W, H, decks); b.noise = blend.noise; b.nq = blend.nq;     // a fresh blend: every still as after a seek
    b.draw(out, t, 0, 1); lum.push(meanLuma(out).toFixed(0));
    const rgb = Buffer.alloc(W * H * 3); for (let j = 0; j < W * H; j++) { rgb[j * 3] = out[j * 4]; rgb[j * 3 + 1] = out[j * 4 + 1]; rgb[j * 3 + 2] = out[j * 4 + 2]; }
    fs.writeFileSync(path.join(WORK, 'bf' + String(i).padStart(2, '0') + '.ppm'), Buffer.concat([Buffer.from('P6\n' + W + ' ' + H + '\n255\n'), rgb]));
  });
  const png = path.join(WORK, 'blend-' + o.n + '.png');
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', path.join(WORK, 'bf%02d.ppm'), '-vf', 'scale=384:216,tile=5x3:padding=4', '-frames:v', '1', png]);
    console.log('sheet ' + png + ': overlap ' + o.n + ' (' + o.from + ' into ' + o.to + ', ' + o.a.toFixed(1) + ' to ' + o.b.toFixed(1) + ' s). Mean level of the 14 stills: ' + lum.join(' '));
  } catch (e) { say(false, 'could not write ' + png + ': ' + e.message); }
  for (let i = 0; i < times.length; i++) fs.unlinkSync(path.join(WORK, 'bf' + String(i).padStart(2, '0') + '.ppm'));
});

// ---------- (b) every frame ----------
let worstAll = 0, msAll = 0, nAll = 0;
overlaps.forEach(function (o) {
  const mid = (o.a + o.b) / 2;
  const wins = [['its first 2 s', o.a - 0.5, o.a + 2], ['20 s around its middle', mid - 10, mid + 10], ['its last 2 s', o.b - 2, o.b + 0.5]];
  const parts = []; let worstO = 0, msO = 0, nO = 0;
  wins.forEach(function (w) {
    const n = Math.round((w[2] - w[1]) * 30); let prev = null, worst = 0, ms = 0, worstMs = 0;
    for (let f = 0; f < n; f++) {
      const t = w[1] + f / 30, t0 = process.hrtime.bigint();
      blend.draw(out, t, f, 1);
      const dt = Number(process.hrtime.bigint() - t0) / 1e6; ms += dt; if (f > 1 && dt > worstMs) worstMs = dt;
      const l = meanLuma(out);
      if (prev !== null) worst = Math.max(worst, Math.abs(l - prev) / 255 * 100);
      prev = l;
    }
    parts.push(w[0] + ': step ' + worst.toFixed(3) + '%, ' + (ms / n).toFixed(1) + ' ms a frame (slowest ' + worstMs.toFixed(0) + ')');
    worstO = Math.max(worstO, worst); msO += ms; nO += n;
  });
  worstAll = Math.max(worstAll, worstO); msAll += msO; nAll += nO;
  say(worstO < 3 && msO / nO < 40, 'overlap ' + o.n + ' (' + o.from + ' into ' + o.to + '): largest brightness step ' + worstO.toFixed(3) + '% (limit 3), ' + (msO / nO).toFixed(1) + ' ms a frame on average (limit 40) over ' + nO + ' frames');
  parts.forEach(p => console.log('     ' + p));
});
say(worstAll < 3 && msAll / nAll < 40, 'all overlaps: largest frame-to-frame change of mean brightness ' + worstAll.toFixed(3) + '% of full scale (limit 3%), average ' + (msAll / nAll).toFixed(1) + ' ms a frame at ' + W + 'x' + H + ' (limit 40) over ' + nAll + ' frames');
console.log(fails ? fails + ' CHECK(S) FAILED' : 'ALL CHECKS PASS');
process.exitCode = fails ? 1 : 0;
