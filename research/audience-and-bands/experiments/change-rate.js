// Experiment C. Read the two proofs' scores (not changed) and measure how much changes per phrase, and how
// abruptly, as a first draft of a pass/fail check for "the right mix of novelty and sameness".
// Only two pieces exist and he liked both, so this draws no line yet. It shows which numbers moved between
// the piece whose changes he called "very noticeable" (01) and the one he called "awesome" (02).
// node change-rate.js <score.json> [<score.json> ...]
const fs = require('fs');
for (const f of process.argv.slice(2)) {
  const s = JSON.parse(fs.readFileSync(f, 'utf8')), n = s.clock.phrases, ev = s.events, mv = ev.filter(e => e.move.op !== 'hold');
  const perPhrase = Array.from({ length: n }, (_, p) => mv.filter(e => e.phrase === p).length);
  const overs = mv.map(e => e.move.over || 0), phraseSec = s.clock.barsPerPhrase * s.clock.beatsPerBar * 60 / s.clock.bpm;
  // how many parts are in motion in each phrase (a glide keeps a part in motion until it arrives)
  const inMotion = Array.from({ length: n }, (_, p) => mv.filter(e => e.phrase <= p && p < e.phrase + Math.max(1, e.move.over || 0)).length);
  const step = k => { let b = 0, at = -1; for (let p = 4; p < n - 3; p++) { const a = s.heard[p - 1][k], c = s.heard[p][k]; if (a < -60 && c < -60) continue; const d = Math.abs(Math.max(c, -60) - Math.max(a, -60)); if (d > b) { b = d; at = p; } } return b.toFixed(1) + ' dB at phrase ' + at; };
  console.log('\n' + f + '  (' + s.version + ', ' + n + ' phrases of ' + phraseSec.toFixed(1) + ' s)');
  console.log('  turns ' + ev.length + ', moves ' + mv.length + ' (' + (100 * mv.length / ev.length).toFixed(0) + '% of turns), moves started per phrase: mean ' + (mv.length / n).toFixed(2) + ', most ' + Math.max(...perPhrase) + ', phrases with none ' + perPhrase.filter(x => x === 0).length);
  console.log('  time a change takes to arrive: ' + (overs.every(o => o === 0) ? 'at once (no glides in this protocol)' : 'mean ' + (overs.reduce((a, b) => a + b, 0) / overs.length * phraseSec).toFixed(0) + ' s, shortest ' + (Math.min(...overs) * phraseSec).toFixed(0) + ' s'));
  console.log('  parts in motion per phrase: mean ' + (inMotion.reduce((a, b) => a + b, 0) / n).toFixed(2) + ', most ' + Math.max(...inMotion) + ', phrases where nothing is moving ' + inMotion.filter(x => x === 0).length);
  console.log('  biggest loudness step between neighbouring phrases, leaving out the first and last three (the fade in and out): master ' + step('master') + '; low ' + step('low') + '; mid ' + step('mid') + '; high ' + step('high') + '; line ' + step('line'));
}
