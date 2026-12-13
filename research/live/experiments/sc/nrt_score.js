// Experiment A: write a binary OSC score for scsynth -N.
// usage: node nrt_score.js <defName kick|kickBlk> <out.osc> [seconds=30]
'use strict';
const fs = require('fs'); const path = require('path'); const osc = require('./osc');
const def = process.argv[2] || 'kick';
const outFile = process.argv[3] || 'out/score.osc';
const dur = Number(process.argv[4] || 30);
const period = 60 / 132; // 0.454545.. s, 132 BPM quarter notes
const parts = [];
parts.push(osc.scoreBundle(0, [osc.message('/d_recv', fs.readFileSync(path.join(__dirname, 'defs', def + '.scsyndef')))]));
let id = 1000, n = 0;
for (let k = 0; k * period < dur; k++) {
  // /s_new name id addAction(0=head) target(0=root) ...controls
  parts.push(osc.scoreBundle(k * period, [osc.message('/s_new', def, id++, 0, 0, 'amp', { f: 0.5 })]));
  n++;
}
parts.push(osc.scoreBundle(dur, [osc.message('/c_set', 0, 0)])); // end marker: sets render length
fs.writeFileSync(outFile, Buffer.concat(parts));
console.log(`wrote ${outFile}: ${n} clicks, period ${period.toFixed(6)} s, ${dur} s`);
