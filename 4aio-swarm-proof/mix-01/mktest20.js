// A hand-written 20 phrase test score that exercises every part. node mktest20.js out.json [root]
const fs = require('fs'), P = require('./src/protocol.js');
const dialect = P.normDialect({ root: +(process.argv[3] || 0) }), clock = P.clockFor(dialect, 20);
let state = P.initialState(); const score = { version: P.SPEC.version, clock, key: P.keyFor(dialect), dialect, direction: { name: 'test', line: '' }, initial: P.cloneState(state), events: [], heard: [] };
const plan = [
  [0, 'kick', 'on', 1, 2], [0, 'pad', 'on', 1, 2], [0, 'texture', 'on', 1, 2], [1, 'bass', 'on', 1, 2], [1, 'space', 'noise', 1, 2], [2, 'hats', 'on', 1, 2], [3, 'line', 'on', 1, 2], [3, 'perc', 'on', 1, 2],
  [4, 'texture', 'kind', 2, 2], [4, 'pad', 'voicing', 1, 4], [5, 'hats', 'density', 2, 2], [5, 'bass', 'depth', 2, 4], [6, 'line', 'cutoff', 3, 4], [6, 'texture', 'kind', 2, 2], [7, 'space', 'filter', -2, 2], [8, 'pad', 'voicing', 2, 4],
  [8, 'texture', 'level', 2, 2], [9, 'space', 'filter', 2, 2], [9, 'hats', 'open', 2, 2], [10, 'texture', 'kind', -3, 2], [10, 'perc', 'hits', 2, 2], [11, 'kick', 'weight', 1, 2], [12, 'pad', 'bright', 3, 4], [12, 'texture', 'kind', 2, 2],
  [13, 'bass', 'motion', 2, 2], [14, 'texture', 'motion', 2, 2], [15, 'line', 'delay', 2, 2], [16, 'hats', 'on', -1, 2], [16, 'texture', 'tone', 2, 2], [17, 'perc', 'on', -1, 2], [18, 'line', 'on', -1, 2], [18, 'pad', 'on', -1, 2], [18, 'kick', 'on', -1, 2], [18, 'bass', 'on', -1, 2], [18, 'texture', 'on', -1, 2]
];
for (const [phrase, part, param, by, over] of plan) {
  const move = { op: 'nudge', param, by, over }, r = P.applyMove(state, part, move), tm = P.checkTiming(move, phrase, 0, 20);
  if (!r.ok || !tm.ok) { console.log('skip', phrase, part, param, r.error || tm.error); continue; }
  state = r.next; score.events.push({ phrase, agent: 'test', part, move, before: r.before, after: r.after, note: 'test' });
}
fs.writeFileSync(process.argv[2], JSON.stringify(score)); console.log('wrote', process.argv[2], score.events.length, 'moves');
