// Checks the live page's logic against the proof's own offline code, using the run A score.
const fs = require('fs'), crypto = require('crypto');
const P = require('./snap/protocol.js');
const { Engine } = require('./snap/audio.js');           // unmodified proof engine
const Painter = require('./snap/paint.js');
const { bake } = require('/mnt/project-files/4aio-swarm-proof/proof-02/bake.js');
const Live = require('./page/live.js');
const score = JSON.parse(fs.readFileSync('./run-A/score.json', 'utf8'));
const SR = 48000, NP = score.clock.phrases;
const byPhrase = r => score.events.filter(e => e.phrase === r).map(e => ({ part: e.part, move: e.move, agent: e.agent, note: e.note }));

// T1: the one-phrase-at-a-time score walk equals the proof's walk
const ls = new Live.LiveScore(score.initial); for (let r = 0; r < NP; r++) ls.close(byPhrase(r));
const ref = P.glidesFromScore(score);
console.log('T1 glides equal:', JSON.stringify(ls.glides) === JSON.stringify(ref), '| refused in live walk:', ls.events.filter(e => e.refused).length);

// T2: live driver audio == offline engine audio
const e = new Engine(SR); e.totalPhrases = NP; e.meters = new Float32Array(Math.ceil((e.totalSamples() + SR) / Engine.METER_HOP) * Engine.NM); e.setGlides(ref);
const total = e.totalSamples(), RL = new Float32Array(total), RR = new Float32Array(total); e.render(RL, RR, total);
const set = new Live.LiveSet(SR); set.collect = r => r < NP ? byPhrase(r) : null;
const LL = new Float32Array(total + SR), LR = new Float32Array(total + SR); let w = 0, seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
let target = 0; const snaps = [];
const painter = new Live.LivePainter(320, 180, set), liveFrames = {}, wantT = [5, 20.3, 61, 100.7, 150, 200.2, 260, 300.5, 322];
while (!set.done()) {
  target += Math.floor(1000 + rnd() * 9000);                       // irregular top-ups, like a timer
  set.renderTo(target, (L, R) => { LL.set(L, w); LR.set(R, w); w += L.length; });
  // draw the picture the way the page does: a time 1.5 s behind the render head
  const tNow = set.head() / SR - 1.5;
  for (const T of wantT) if (!(T in liveFrames) && tNow >= T) { const out = new Uint8Array(320 * 180 * 4); painter.draw(out, T, 1); liveFrames[T] = out; }
}
let diff = 0; for (let i = 0; i < total; i++) if (LL[i] !== RL[i] || LR[i] !== RR[i]) diff++;
console.log('T2 samples rendered live', w, 'offline', total, '| differing samples:', diff, '| phrases closed', set.closed, '| ended', set.ended);
console.log('   render cost: ', (set.renderMs / (set.renderedSamples / SR * 1000) * 100).toFixed(1) + '% of real time');
console.log('   heard[5]', JSON.stringify(set.heard[5]));

// T3: live picture vs offline picture
const { baked } = bake(score, SR);
const op = new Painter(320, 180, Painter.dataFrom(score, baked));
for (const T of wantT) { if (!liveFrames[T]) { console.log('T3 no live frame at', T); continue; }
  const a = new Uint8Array(320 * 180 * 4); op.draw(a, T, 1); const b = liveFrames[T]; let s = 0, mx = 0, lum = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); s += d; if (d > mx) mx = d; lum += b[i]; }
  console.log('T3 t=' + T + ' s  mean abs pixel difference', (s / a.length).toFixed(3), 'of 255 | max', mx, '| mean live value', (lum / a.length).toFixed(1));
}
