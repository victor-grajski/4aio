// Seven random bots, to check the room. node testbots.js PORT
const http = require('http'), P = require('./src/protocol.js'); const PORT = +process.argv[2];
function req(method, path, body) { return new Promise((ok, bad) => { const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json' } }, res => { let x = ''; res.on('data', y => x += y); res.on('end', () => ok({ code: res.statusCode, body: JSON.parse(x) })); }); r.on('error', bad); if (body) r.write(JSON.stringify(body)); r.end(); }); }
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
async function bot(part) {
  let s = (await req('GET', '/sitrep?part=' + part)).body, n = 0, refused = 0;
  while (!s.done) {
    const keys = Object.keys(P.SPEC.parts[part].params);
    let move = { op: 'hold' };
    if (rnd() < 0.6) move = { op: 'nudge', param: s.your_state.on === 0 ? 'on' : keys[Math.floor(rnd() * keys.length)], by: rnd() < 0.5 ? 1 : -1, over: [2, 4, 8][Math.floor(rnd() * 3)] };
    if (move.param === 'on' && s.your_state.on === 0) move.by = 1;
    const r = await req('POST', '/move', { part, phrase: s.deciding_phrase, move, note: 'bot' });
    if (r.code !== 200) { refused++; const h = await req('POST', '/move', { part, phrase: s.deciding_phrase, move: { op: 'hold' }, note: 'bot' }); s = h.body; } else { s = r.body; n++; }
  }
  return part + ' answers ' + n + ' refused ' + refused;
}
Promise.all(P.PART_NAMES.map(bot)).then(r => { console.log(r.join(' | ')); process.exit(0); });
