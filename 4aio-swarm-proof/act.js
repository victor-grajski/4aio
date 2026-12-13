#!/usr/bin/env node
// Client for one agent. Usage:
//   node act.js <part> look
//   node act.js <part> hold "why"
//   node act.js <part> nudge <param> <+1|-1> "why"
//   node act.js <part> step <index> <+1|-1> "why"
//   node act.js <part> wait            (if a previous call said the room was still waiting)
const http = require('http');
const PORT = process.env.ROOM_PORT || 7333;
const [part, cmd, a, b, c] = process.argv.slice(2);
function req(method, path, body) {
  return new Promise((ok, bad) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json' } }, res => {
      let d = ''; res.on('data', x => d += x); res.on('end', () => ok({ code: res.statusCode, body: JSON.parse(d) }));
    });
    r.on('error', bad); r.setTimeout(100000, () => { r.destroy(new Error('STILL_WAITING')); });
    if (body) r.write(JSON.stringify(body)); r.end();
  });
}
function show(s) {
  if (s.done) { console.log('THE PIECE IS OVER. All ' + s.phrases_total + ' phrases are decided. Last phrase heard: ' + JSON.stringify(s.heard_last_phrase)); return; }
  console.log('NOW DECIDING phrase ' + s.deciding_phrase + ' of 0..' + (s.phrases_total - 1) + ' (' + s.phrases_left_after_this + ' more after this one)');
  console.log('YOUR PART ' + s.your_part + ': ' + JSON.stringify(s.your_state));
  const others = Object.keys(s.state).filter(k => k !== s.your_part).map(k => k + ' ' + JSON.stringify(s.state[k]).replace(/"/g, '')).join('\n  ');
  console.log('OTHER PARTS:\n  ' + others);
  console.log('HEARD in the phrase just played (dB, -120 = silent): ' + (s.heard_last_phrase ? JSON.stringify(s.heard_last_phrase).replace(/"/g, '') : 'nothing yet, the piece has not started'));
  console.log('MOVES in that phrase:\n  ' + (s.moves_last_phrase.length ? s.moves_last_phrase.join('\n  ') : '(none yet)'));
}
(async () => {
  try {
    if (cmd === 'look') { show((await req('GET', '/sitrep?part=' + part)).body); return; }
    const cur = (await req('GET', '/sitrep?part=' + part)).body;
    if (cmd === 'wait') {
      const r = await req('GET', '/wait?part=' + part + '&round=' + (cur.waiting_for.includes(part) ? cur.deciding_phrase - 1 : cur.deciding_phrase));
      show(r.body); return;
    }
    if (cur.done) { show(cur); return; }
    let move, note;
    if (cmd === 'hold') { move = { op: 'hold' }; note = a; }
    else if (cmd === 'nudge') { move = { op: 'nudge', param: a, dir: parseInt(b, 10) }; note = c; }
    else if (cmd === 'step') { move = { op: 'step', index: parseInt(a, 10), dir: parseInt(b, 10) }; note = c; }
    else { console.log('unknown command. Use look | hold | nudge | step | wait'); return; }
    const r = await req('POST', '/move', { agent: part, part, phrase: cur.deciding_phrase, move, note: note || '' });
    if (r.code !== 200) { console.log('REFUSED: ' + r.body.error + (r.body.your_state ? '\nYOUR PART: ' + JSON.stringify(r.body.your_state) : '') + '\nNothing was changed. You can still send one legal move for this phrase.'); return; }
    console.log('ACCEPTED for phrase ' + cur.deciding_phrase + '. The phrase has now played.\n');
    show(r.body);
  } catch (e) {
    if (String(e.message).includes('STILL_WAITING')) console.log('Your move is in (if you sent one). The room is still waiting for other players. Run: node /home/user/swarm/act.js ' + part + ' wait');
    else console.log('ERROR ' + e.message);
  }
})();
