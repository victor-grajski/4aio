// Three plain code players for the loom, each reading its moves from a small timetable. Adapted from examples/hello.
//   node examples/loom/players.js [port]         (start the room first; see examples/loom/run.sh)
const http = require('http');
const PORT = +(process.argv[2] || 7462);
function req(method, path, body) {
  return new Promise((ok, bad) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json' } }, res => { let x = ''; res.on('data', y => x += y); res.on('end', () => ok({ code: res.statusCode, body: JSON.parse(x) })); });
    r.on('error', bad); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
const nudge = (param, by, over, note) => ({ move: { op: 'nudge', param, by, over }, note });
// what each player does at which phrase; at every other phrase it holds
const PLAN = {
  weft: { 0: nudge('on', 1, 2, 'laying the first bands, red'), 3: nudge('sheen', 1, 2, 'a little brighter'), 5: nudge('chord', 1, 2, 'turning to yellow'), 7: nudge('sway', 1, 1, 'waves a bit faster'),
    8: nudge('chord', 1, 2, 'turning to blue'), 10: nudge('sheen', 2, 2, 'glassy for the high point'), 12: nudge('chord', -2, 2, 'home to red'), 14: nudge('on', -1, 2, 'letting the bands go') },
  warp: { 1: nudge('on', 1, 2, 'threads in, five plucks'), 4: nudge('pace', 1, 1, 'eight plucks'), 6: nudge('tone', 2, 2, 'brighter strings'), 8: { move: { op: 'step', index: 1, by: 2, over: 1 }, note: 'second note up to the high D' },
    9: nudge('pace', 1, 1, 'eleven plucks, busiest'), 11: nudge('tone', -2, 2, 'duller again'), 12: nudge('pace', -2, 1, 'thinning out'), 13: nudge('on', -1, 2, 'threads out') },
  treadle: { 2: nudge('on', 1, 1, 'two thumps a phrase'), 5: nudge('count', 1, 1, 'three thumps'), 7: nudge('weight', 1, 2, 'heavier'), 9: nudge('count', 2, 1, 'five thumps'),
    11: nudge('count', -2, 1, 'back to three'), 12: nudge('weight', -2, 1, 'lighter'), 13: nudge('on', -1, 2, 'stopping') }
};
async function player(part) {
  for (;;) {
    const s = (await req('GET', '/sitrep?part=' + part)).body; if (s.done) return;
    const want = PLAN[part][s.deciding_phrase] || { move: { op: 'hold' }, note: '' };
    let r = await req('POST', '/move', { part, phrase: s.deciding_phrase, move: want.move, agent: part, note: want.note });
    if (r.code === 422) { console.log(part, 'phrase', s.deciding_phrase, 'refused:', r.body.error, '-> hold'); r = await req('POST', '/move', { part, phrase: s.deciding_phrase, move: { op: 'hold' }, agent: part, note: '' }); }
    if (r.code !== 200 && r.code !== 409) throw new Error(part + ': ' + JSON.stringify(r.body));
  }
}
(async () => {
  await Promise.all(Object.keys(PLAN).map(player));
  console.log('players done');
})().catch(e => { console.error(e); process.exit(1); });
