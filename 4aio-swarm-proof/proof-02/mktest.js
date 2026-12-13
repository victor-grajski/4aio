// A hand-made score that exercises glides, for checking the engine. node mktest.js out.json
const P = require('./src/protocol.js'), fs = require('fs');
const score = { version: P.SPEC.version, clock: P.SPEC.clock, key: P.SPEC.key, initial: P.initialState(), events: [] };
let state = P.initialState(); const busy = {};
function mv(phrase, part, move) {
  const t = P.checkTiming(move, phrase, busy[part] || 0, P.SPEC.clock.phrases); if (!t.ok) throw new Error(phrase + ' ' + part + ' ' + t.error);
  const r = P.applyMove(state, part, move); if (!r.ok) throw new Error(phrase + ' ' + part + ' ' + r.error);
  state = r.next; busy[part] = phrase + move.over;
  score.events.push({ phrase, agent: 'test', part, move, before: r.before, after: r.after, note: '' });
}
const N = (param, by, over) => ({ op: 'nudge', param, by, over });
mv(0, 'pad', N('on', 1, 2)); mv(0, 'kick', N('on', 1, 4));
mv(2, 'bass', N('on', 1, 4)); mv(2, 'pad', N('bright', 1, 4));
mv(4, 'hats', N('on', 1, 4)); mv(4, 'kick', N('weight', 1, 4));
mv(5, 'line', N('on', 1, 8));
mv(6, 'bass', N('depth', 2, 4)); mv(6, 'pad', N('voicing', 1, 4)); mv(6, 'space', N('reverb', 1, 4));
mv(8, 'perc', N('on', 1, 4)); mv(8, 'hats', N('density', 2, 4));
mv(10, 'bass', N('drift', 2, 4)); mv(10, 'pad', N('level', 2, 2)); mv(10, 'space', N('filter', -2, 4));
mv(12, 'kick', N('on', -1, 2)); mv(12, 'perc', N('hits', 2, 4)); mv(12, 'hats', N('open', 2, 4));
mv(13, 'line', { op: 'step', index: 9, by: 2, over: 4 });
mv(14, 'kick', N('on', 1, 2)); mv(14, 'space', N('filter', 2, 2)); mv(14, 'bass', N('grit', 2, 4)); mv(14, 'pad', N('voicing', 2, 4));
mv(16, 'perc', N('length', 2, 4)); mv(16, 'hats', N('level', 2, 2));
mv(17, 'line', N('cutoff', 3, 8));
mv(18, 'bass', N('motion', 2, 4)); mv(18, 'pad', N('bright', 2, 4)); mv(18, 'kick', N('drive', 2, 4));
mv(22, 'bass', N('note', 1, 2)); mv(22, 'pad', N('voicing', 1, 4));
mv(24, 'bass', N('note', -1, 2)); mv(24, 'hats', N('on', -1, 4)); mv(24, 'perc', N('on', -1, 4));
mv(26, 'line', N('on', -1, 4)); mv(26, 'kick', N('level', -2, 2)); mv(26, 'space', N('filter', -3, 4)); mv(26, 'bass', N('depth', -2, 4));
mv(28, 'kick', N('on', -1, 4)); mv(30, 'bass', N('on', -1, 2)); mv(28, 'pad', N('bright', -2, 4));
fs.writeFileSync(process.argv[2] || 'test-score.json', JSON.stringify(score));
console.log('events', score.events.length);
