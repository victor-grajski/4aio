// What a person did in a room, turned into things a swarm can learn from.
//   node core/moments.js <instrument dir> <score.json> [out.json]
// A takeover is not a complaint. People take a part because they like where it is and want to play, as often as
// because they want it different. So nothing here guesses a reason: `why` is only ever what the person chose to say.
const fs = require('fs');
const { load } = require('./instrument.js');

function lessons(inst, score) {
  const P = inst.proto, out = [], moments = score.moments || [], shadows = score.shadows || [];
  const WHY = { like: 'liked it and wanted to play', change: 'wanted it different' };
  const text = e => e.move.op === 'hold' ? 'hold' : P.moveText(e);
  const same = (a, b) => a.op === b.op && (a.op === 'hold' || (a.param === b.param && a.index === b.index && Math.sign(a.by) === Math.sign(b.by)));
  moments.forEach((m, i) => {
    if (m.kind === 'take') {
      const rel = moments.slice(i + 1).find(x => x.kind === 'release' && x.part === m.part), end = rel ? rel.phrase : score.clock.phrases;
      const mine = score.events.filter(e => e.part === m.part && e.phrase >= m.phrase && e.phrase < end && !e.auto);
      const theirs = shadows.filter(e => e.part === m.part && e.phrase >= m.phrase && e.phrase < end);
      const rows = []; let both = 0, agree = 0;
      for (let p = m.phrase; p < end; p++) {
        const a = mine.find(e => e.phrase === p), b = theirs.find(e => e.phrase === p); if (!a && !b) continue;
        if (a && b) { both++; if (same(a.move, b.move)) agree++; }
        rows.push({ phrase: p, person: a ? text(a) : null, player_would_have: b ? text(b) : null, player_said: b && b.note ? b.note : null });
      }
      out.push({
        kind: 'takeover', part: m.part, from: m.phrase, to: end, phrases_held: end - m.phrase,
        why_taken: WHY[m.why] || null, words_taken: m.words || null, why_released: rel ? (WHY[rel.why] || null) : null, words_released: rel && rel.words ? rel.words : null,
        before: { settings: m.state[m.part], heard: m.heard, recent_moves: score.events.filter(e => e.part === m.part && e.phrase < m.phrase && e.move.op !== 'hold').slice(-3).map(e => 'p' + e.phrase + ' ' + text(e)) },
        phrases: rows, after: rel ? { settings: rel.state[m.part] } : null,
        same_direction: both ? agree + ' of ' + both + ' phrases where both answered' : null
      });
    }
    if (m.kind === 'linger') out.push({ kind: 'stay', phrase: m.phrase, phrases: m.phrases, words: m.words || null, settings: m.state, heard: m.heard, held_back: shadows.filter(e => e.why === 'the person asked everyone to stay' && e.phrase >= m.phrase && e.phrase < m.phrase + m.phrases).map(e => 'p' + e.phrase + ' ' + e.part + ' would have: ' + text(e)) });
    if (m.kind === 'skip') out.push({ kind: 'move-on', phrase: m.phrase, at: m.at == null ? null : m.at, why: WHY[m.why] || null, words: m.words || null, settings: m.state, heard: m.heard });
  });
  return out;
}
// the same thing as a few plain lines, for the brief of the player who holds that part next time
function asText(ls) {
  return ls.map(l => {
    if (l.kind === 'takeover') return 'Phrases ' + l.from + ' to ' + (l.to - 1) + ': a person played ' + l.part + ' themselves' + (l.why_taken || l.why_released ? ' (they said: ' + (l.why_taken || l.why_released) + ')' : ' (no reason given; do not assume it was a complaint)') + '.' + (l.words_taken || l.words_released ? ' Their words: "' + [l.words_taken, l.words_released].filter(Boolean).join('" / "') + '".' : '') + ' It stood at ' + JSON.stringify(l.before.settings).replace(/"/g, '') + '.\n' +
      l.phrases.map(r => '  p' + r.phrase + ' person: ' + (r.person || '(nothing)') + ' | the player would have: ' + (r.player_would_have || '(no answer)')).join('\n') + (l.after ? '\n  left at ' + JSON.stringify(l.after.settings).replace(/"/g, '') : '');
    if (l.kind === 'stay') return 'Phrase ' + l.phrase + ': the person asked everyone to stay for ' + l.phrases + (l.phrases === 1 ? ' phrase' : ' phrases') + '. This is the clearest sign of something they wanted more of.' + (l.words ? ' Their words: "' + l.words + '".' : '') + ' The room stood at ' + JSON.stringify(l.settings).replace(/"/g, '') + '.';
    return 'Phrase ' + l.phrase + ': the person moved on' + (l.why ? ' (they said: ' + l.why + ')' : ' (no reason given)') + '.' + (l.words ? ' Their words: "' + l.words + '".' : '') + ' The room stood at ' + JSON.stringify(l.settings).replace(/"/g, '') + '.';
  }).join('\n');
}
module.exports = { lessons, asText };
if (require.main === module) {
  const [dir, sfile, outFile] = process.argv.slice(2);
  if (!sfile) { console.error('usage: node core/moments.js <instrument dir> <score.json> [out.json]'); process.exit(1); }
  const ls = lessons(load(dir), JSON.parse(fs.readFileSync(sfile, 'utf8')));
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(ls, null, 1));
  console.log(ls.length ? asText(ls) : 'No person touched this piece.');
}
