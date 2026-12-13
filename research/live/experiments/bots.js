// Seven scripted players with model-like thinking times, to test the room's logic and timing.
// node bots.js <port> <medianThinkSec> <sigma> <seed>
const http = require('http'); const P = require('./snap/protocol.js');
const PORT = +process.argv[2], MED = +process.argv[3], SIG = +process.argv[4]; let seed = +(process.argv[5] || 1);
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const req = (method, path, body) => new Promise((ok, bad) => { const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json' } }, res => { let x = ''; res.on('data', y => x += y); res.on('end', () => ok({ code: res.statusCode, body: JSON.parse(x) })); }); r.on('error', bad); if (body) r.write(JSON.stringify(body)); r.end(); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function bot(part, scale) {
  const j = await req('POST', '/join', { part, agent: 'bot-' + part, swarm: 'bots' }); const key = j.body.key;
  let s = (await req('GET', '/sitrep?part=' + part)).body;
  while (!s.done) {
    await sleep(MED * Math.exp(SIG * gauss()) * 1000 / scale);       // "thinking"
    const def = P.SPEC.parts[part].params, names = Object.keys(def), st = s.state[part];
    let move = { op: 'hold' };
    if (rnd() < 0.6) { const k = !st.on && def.on ? 'on' : names[Math.floor(rnd() * names.length)]; const by = st[k] >= def[k].max ? -1 : st[k] <= def[k].min ? 1 : rnd() < 0.5 ? 1 : -1; move = { op: 'nudge', param: k, by, over: [2, 4, 8][Math.floor(rnd() * 3)] }; }
    await req('POST', '/move', { part, key, move, note: 'bot' });
    const cur = (await req('GET', '/sitrep?part=' + part)).body; if (cur.done) break;
    s = (await req('GET', '/sitrep?part=' + part + '&seen=' + cur.closed)).body;
  }
}
const scale = +(process.argv[6] || 1);
Promise.all(P.PART_NAMES.map(p => bot(p, scale))).then(() => console.log('bots done'));
