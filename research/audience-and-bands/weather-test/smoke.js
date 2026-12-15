// Smoke test: seven bot loops; bass and kick try to tip "heavier" whenever free. Checks the budget and refusals.
const http = require('http'); const P = require('./src/protocol.js'); const PORT = +process.argv[2];
function req(method, path, body) { return new Promise((res, rej) => { const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json' } }, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => res({ status: x.statusCode, body: JSON.parse(d || '{}') })); }); r.on('error', rej); if (body) r.write(JSON.stringify(body)); r.end(); }); }
let acc = 0, ref = 0;
async function loop(part) {
  let s = (await req('GET', '/sitrep?part=' + part)).body;
  while (!s.done) {
    const ph = s.deciding_phrase;
    if (part === 'pad' && ph % 4 === 0) console.log('p' + ph, 'ROOM:', s.room);
    const hold = { agent: 'bot', part, phrase: ph, move: { op: 'hold' }, note: '' };
    let body = hold;
    if ((part === 'kick' || part === 'bass') && s.your_state.level < 8) body = { agent: 'bot', part, phrase: ph, move: { op: 'nudge', param: s.your_state.on ? 'level' : 'on', by: 1, over: 2 }, note: 'tip try', tipped_by: 'heavier' };
    let r = await req('POST', '/move', body);
    if (r.status === 422 && body.tipped_by) { ref++; r = await req('POST', '/move', hold); } else if (body.tipped_by && r.status === 200) acc++;
    if (r.status !== 200) { console.log('unexpected', part, ph, r.status, JSON.stringify(r.body).slice(0, 200)); r = await req('GET', '/sitrep?part=' + part); }
    s = r.body;
  }
}
Promise.all(P.PART_NAMES.map(loop)).then(() => console.log('accepted tips', acc, 'refused', ref));
