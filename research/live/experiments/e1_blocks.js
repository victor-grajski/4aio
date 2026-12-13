// E1: is the engine block-size independent, and how long does one block take?
// Renders the proof-02 score (a) phrase by phrase as the room does, (b) in 128-sample quanta
// (AudioWorklet size), (c) in 2048-sample blocks, compares the samples, and times every block.
const fs = require('fs');
const P = require('./snap/protocol.js');
const { Engine } = require('./snap/audio.js');
const score = JSON.parse(fs.readFileSync('./snap/score-02.json', 'utf8'));
const SR = 48000;
function mk() { const e = new Engine(SR); e.totalPhrases = score.clock.phrases; e.meters = new Float32Array(Math.ceil((e.totalSamples() + SR) / Engine.METER_HOP) * Engine.NM); e.setGlides(P.glidesFromScore(score)); e.reset(0); return e; }
function run(block) {
  const e = mk(), total = e.totalSamples(), L = new Float32Array(total), R = new Float32Array(total), times = [];
  let pos = 0, p = 1;
  while (pos < total) {
    let n = block;
    if (block === 'phrase') { const end = p <= score.clock.phrases ? e.phraseStartSample(p) : total; n = end - pos; p++; }
    n = Math.min(n, total - pos);
    const t0 = process.hrtime.bigint();
    e.render(L.subarray(pos, pos + n), R.subarray(pos, pos + n), n);
    times.push([n, Number(process.hrtime.bigint() - t0) / 1e6]);
    pos += n;
  }
  return { L, R, times, meters: e.meters };
}
function stats(times) {
  const per = times.map(([n, ms]) => ms / (n / SR * 1000)).sort((a, b) => a - b); // share of real time used
  const ms = times.map(x => x[1]).sort((a, b) => a - b);
  const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  return { blocks: times.length, load_median: +q(per, .5).toFixed(4), load_p99: +q(per, .99).toFixed(4), load_p999: +q(per, .999).toFixed(4), load_max: +per[per.length - 1].toFixed(4), ms_median: +q(ms, .5).toFixed(4), ms_p999: +q(ms, .999).toFixed(4), ms_max: +ms[ms.length - 1].toFixed(4), over_budget: per.filter(x => x > 1).length };
}
function diff(a, b) { let m = 0, c = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > m) m = d; if (d !== 0) c++; } return { maxAbs: m, differing: c, of: a.length }; }
const A = run('phrase'); console.log('phrase blocks', JSON.stringify(stats(A.times)));
const B = run(128); console.log('128 blocks   ', JSON.stringify(stats(B.times)));
const C = run(2048); console.log('2048 blocks  ', JSON.stringify(stats(C.times)));
const D = run(128);
console.log('128 vs phrase L', JSON.stringify(diff(A.L, B.L)), 'R', JSON.stringify(diff(A.R, B.R)));
console.log('2048 vs phrase L', JSON.stringify(diff(A.L, C.L)));
console.log('128 run twice  L', JSON.stringify(diff(B.L, D.L)), 'meters', JSON.stringify(diff(A.meters, B.meters)));
