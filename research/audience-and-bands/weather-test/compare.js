// Compares the three sets played for the audience test (research/audience-and-bands/weather-test).
// One set per way, so this describes three sets; it does not measure a rate.
const P = require('./src/protocol.js');
const SETS = [['set1', 'no audience'], ['set2', 'filtered signal, tips allowed'], ['set3', 'raw message counts']];
const HEAVIER = { kick: ['level', 'weight', 'drive'], bass: ['level', 'depth', 'grit'] };
const WAY = { kick: { level: 1, weight: 1, drive: 1 }, bass: { level: 1, depth: 1, grit: 1 } };   // the six ladders "heavier" points at, parts already playing
function heaviness(st) { let s = 0, n = 0; for (const part in HEAVIER) for (const k of HEAVIER[part]) { const d = P.SPEC.parts[part].params[k]; s += (st[part][k] - d.min) / (d.max - d.min); n++; } return s / n; }
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
for (const [dir, name] of SETS) {
  const sc = require('./' + dir + '/score.json'); const states = P.statesFromScore(sc);
  const mv = sc.events.filter(e => e.move.op !== 'hold'), absent = [...new Set(sc.events.filter(e => e.absent).map(e => e.part))];
  const answered = sc.events.filter(e => !e.auto && !e.absent);
  console.log('\n== ' + dir + ': ' + name + (absent.length ? '   (no player for: ' + absent.join(', ') + ')' : ''));
  console.log('moves ' + mv.length + ' of ' + answered.length + ' answered turns (' + Math.round(100 * mv.length / answered.length) + '%)');
  const up = mv.filter(e => e.phrase >= 12 && e.phrase < 28 && WAY[e.part] && WAY[e.part][e.move.param] === Math.sign(e.move.by));
  const down = mv.filter(e => e.phrase >= 12 && e.phrase < 28 && WAY[e.part] && WAY[e.part][e.move.param] === -Math.sign(e.move.by));
  console.log('kick and bass moves toward heavier, phrases 12 to 27: ' + up.length + '  [' + up.map(e => 'p' + e.phrase + ' ' + e.part + ' ' + e.move.param + (e.tipped_by ? ' TIPPED' : '')).join(', ') + ']');
  console.log('kick and bass moves away from heavier, phrases 12 to 27: ' + down.length + '  [' + down.map(e => 'p' + e.phrase + ' ' + e.part + ' ' + e.move.param).join(', ') + ']');
  console.log('tipped moves accepted: ' + mv.filter(e => e.tipped_by).length + '   tips refused: ' + (sc.tips_refused || []).length);
  const hs = states.map(heaviness);
  console.log('heaviness (0 to 1) at phrase 8, 12, 16, 20, 24, 27: ' + [8, 12, 16, 20, 24, 27].map(p => hs[Math.min(p, hs.length - 1)].toFixed(2)).join('  ') + '   highest ' + Math.max(...hs).toFixed(2));
  const st = states[Math.min(25, states.length - 1)];
  console.log('ladders at phrase 25: kick level ' + st.kick.level + ' weight ' + st.kick.weight + ' drive ' + st.kick.drive + ' | bass level ' + st.bass.level + ' depth ' + st.bass.depth + ' grit ' + st.bass.grit);
  const h = sc.heard, rng = (a, b, k) => avg(h.slice(a, b).map(x => x[k]));
  console.log('heard, phrases 8 to 11 -> 20 to 26: kick ' + rng(8, 12, 'kick').toFixed(1) + ' -> ' + rng(20, 27, 'kick').toFixed(1) + ' dB, bass ' + rng(8, 12, 'bass').toFixed(1) + ' -> ' + rng(20, 27, 'bass').toFixed(1) + ' dB, low band ' + rng(8, 12, 'low').toFixed(1) + ' -> ' + rng(20, 27, 'low').toFixed(1) + ' dB, master ' + rng(8, 12, 'master').toFixed(1) + ' -> ' + rng(20, 27, 'master').toFixed(1) + ' dB');
  console.log('limiter: highest share of samples touched ' + (100 * Math.max(...h.map(x => x.softClippedShare))).toFixed(1) + '% (phrase ' + h.findIndex(x => x.softClippedShare === Math.max(...h.map(y => y.softClippedShare))) + '), mean over phrases 20 to 26 ' + (100 * rng(20, 27, 'softClippedShare')).toFixed(1) + '%');
  let big = 0, at = 0; for (let p = 4; p < h.length - 3; p++) { const d = Math.abs(h[p].master - h[p - 1].master); if (d > big) { big = d; at = p; } }
  console.log('biggest step in overall loudness, phrase to phrase (ends left out): ' + big.toFixed(1) + ' dB at phrase ' + at);
  const quiet = []; for (let p = 0; p < 32; p++) if (!mv.some(e => e.phrase === p)) quiet.push(p);
  console.log('phrases with no new move: ' + quiet.length + ' of 32');
}
