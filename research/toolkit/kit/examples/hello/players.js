// Three plain code players and one scripted "person", all talking to a room over HTTP like anyone else would.
//   node examples/hello/players.js [port]         (start the room first; see examples/hello/run.sh)
// No model is involved. It shows the whole loop: look, decide, move, and a person taking a part over.
const http = require('http');
const PORT = +(process.argv[2] || 7400);
function req(method, path, body) {
  return new Promise((ok, bad) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json' } }, res => { let x = ''; res.on('data', y => x += y); res.on('end', () => ok({ code: res.statusCode, body: JSON.parse(x) })); });
    r.on('error', bad); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
// what each code player wants: [phrase from which it wants it, setting, target]. It walks there one legal move at a time.
const PLAN = {
  ground: [[0, 'on', 1], [3, 'beat', 2], [5, 'pitch', 2], [9, 'on', 0]],
  air: [[1, 'on', 1], [4, 'height', 4], [7, 'breath', 2], [10, 'on', 0]],
  bell: [[2, 'on', 1], [4, 'hits', 5], [6, 'ring', 3], [10, 'on', 0]]
};
// what the person does: at the phrase being decided, in this order
const PERSON = {
  4: [['take', { part: 'bell', why: 'like', words: 'I like these bells, let me play them' }]],
  7: [['release', { part: 'bell', why: 'like', words: 'yours again' }], ['linger', { phrases: 2, words: 'stay here a while' }]],
  10: [['skip', { why: 'change', words: 'enough of this, move on', at: 0.4 }]]
};
const PERSON_MOVES = { 4: { op: 'nudge', param: 'ring', by: 2, over: 1 }, 5: { op: 'nudge', param: 'hits', by: 2, over: 1 }, 6: { op: 'step', index: 2, by: 2, over: 1 } };

async function player(part, spec) {
  for (;;) {
    const s = (await req('GET', '/sitrep?part=' + part)).body; if (s.done) return;
    const want = PLAN[part].filter(w => w[0] <= s.deciding_phrase).find(w => s.your_state[w[1]] !== w[2]);
    let move = { op: 'hold' };
    if (want) { const d = want[2] - s.your_state[want[1]], by = Math.max(-spec.maxBy, Math.min(spec.maxBy, d)); move = { op: 'nudge', param: want[1], by, over: want[1] === 'on' ? 2 : 1 }; }
    let r = await req('POST', '/move', { part, phrase: s.deciding_phrase, move, note: want ? 'heading for ' + want[1] + ' ' + want[2] : '' });
    if (r.code === 422) r = await req('POST', '/move', { part, phrase: s.deciding_phrase, move: { op: 'hold' }, note: '' });   // too late for that glide: hold
    if (r.code !== 200 && r.code !== 409) throw new Error(part + ': ' + JSON.stringify(r.body));
  }
}
async function person() {
  let last = -1;
  for (;;) {
    const d = (await req('GET', '/desk')).body; if (d.done) return;
    const p = d.deciding_phrase;
    if (p !== last) {
      last = p;
      for (const [what, body] of PERSON[p] || []) console.log('person:', (await req('POST', '/' + what, body)).body.moment);
      if (PERSON_MOVES[p]) { const r = await req('POST', '/move', { part: 'bell', phrase: p, move: PERSON_MOVES[p], hand: true, note: '' }); if (r.code !== 200) console.log('person move refused:', r.body.error); }
    }
    await new Promise(r => setTimeout(r, 30));
  }
}
(async () => {
  const spec = (await req('GET', '/protocol')).body;
  await Promise.all([person()].concat(Object.keys(PLAN).map(p => player(p, spec))));
  console.log('players done');
})().catch(e => { console.error(e); process.exit(1); });
