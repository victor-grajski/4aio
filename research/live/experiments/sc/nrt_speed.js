// Experiment A (speed): long NRT score: clicks on the grid plus N sustained "voice" synths.
// usage: node nrt_speed.js <voices> <seconds> <out.osc>
'use strict';
const fs = require('fs'); const path = require('path'); const osc = require('./osc');
const voices = Number(process.argv[2] || 0), dur = Number(process.argv[3] || 600), outFile = process.argv[4];
const period = 60 / 132; const parts = [];
const rd = (n) => fs.readFileSync(path.join(__dirname, 'defs', n + '.scsyndef'));
parts.push(osc.scoreBundle(0, [osc.message('/d_recv', rd('kick')), osc.message('/d_recv', rd('voice'))]));
const v = []; for (let i = 0; i < voices; i++) v.push(osc.message('/s_new', 'voice', 2000 + i, 0, 0, 'freq', { f: 55 * (1 + i % 8) }));
if (v.length) for (let i = 0; i < v.length; i += 20) parts.push(osc.scoreBundle(0, v.slice(i, i + 20)));
let id = 10000;
for (let k = 0; k * period < dur; k++) parts.push(osc.scoreBundle(k * period, [osc.message('/s_new', 'kick', id++, 0, 0)]));
parts.push(osc.scoreBundle(dur, [osc.message('/c_set', 0, 0)]));
fs.writeFileSync(outFile, Buffer.concat(parts));
