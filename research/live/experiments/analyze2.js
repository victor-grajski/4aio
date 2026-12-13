const fs = require('fs'); const dir = process.argv[2];
const L = fs.readFileSync(dir + '/timing.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const model = { kick: 'A', pad: 'A', hats: 'A', line: 'A', bass: 'B', space: 'B', perc: 'B' };
const closeT = L.filter(x => x.kind === 'close').map(x => x.t);
const st = a => { a = a.slice().sort((x, y) => x - y); const q = p => a[Math.min(a.length - 1, Math.floor(a.length * p))]; return 'n ' + a.length + ' min ' + a[0].toFixed(1) + ' median ' + q(.5).toFixed(1) + ' p90 ' + q(.9).toFixed(1) + ' max ' + a[a.length - 1].toFixed(1); };
const lastWake = {}, think = {}, byModel = { A: [], B: [] };
for (const e of L) {
  if (e.kind === 'join') lastWake[e.part] = e.t;
  if (e.kind === 'sitrep_sent' && closeT.some(c => e.t >= c - 5 && e.t <= c + 60)) lastWake[e.part] = e.t;   // a long-poll answered at a close
  if (e.kind === 'move_recv' && lastWake[e.part] != null) { const s = (e.t - lastWake[e.part]) / 1000; (think[e.part] = think[e.part] || []).push(s); byModel[model[e.part]].push(s); lastWake[e.part] = null; }
}
for (const p in think) console.log(p.padEnd(6), model[p].padEnd(6), 'seconds from being shown the situation to its next command arriving:', st(think[p]));
console.log('model A', st(byModel.A)); console.log('model B', st(byModel.B));
const all = byModel.A.concat(byModel.B); console.log('all    ', st(all), '| over one phrase (14.5 s):', all.filter(x => x > 14.5).length, '| over 10 s:', all.filter(x => x > 10).length);
