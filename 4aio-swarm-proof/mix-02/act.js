#!/usr/bin/env node
// Client for one agent (protocol 0.4). The room is chosen by the ROOM_PORT environment variable. Usage:
//   node act.js <part> look
//   node act.js <part> hold "why"
//   node act.js <part> nudge <param> <by> <over> "why"      by: -3..3   over: 2, 4 or 8 phrases
//   node act.js <part> step <index> <by> <over> "why"
// Every command ends by showing the next phrase in which this part may move. While the part is
// gliding the room holds for it, so that can be several phrases later.
const http = require('http');
const PORT = process.env.ROOM_PORT || 7334;
const [part, cmd, a, b, c, d] = process.argv.slice(2);
function req(method, path, body) {
  return new Promise((ok, bad) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json' } }, res => {
      let x = ''; res.on('data', y => x += y); res.on('end', () => ok({ code: res.statusCode, body: JSON.parse(x) }));
    });
    r.on('error', bad); r.setTimeout(100000, () => { r.destroy(new Error('STILL_WAITING')); });
    if (body) r.write(JSON.stringify(body)); r.end();
  });
}
function show(s) {
  const heard = s.heard.length ? s.heard.join('\n  ') : 'nothing yet, the piece has not started';
  if (s.done) { console.log('THE PIECE IS OVER. All ' + s.phrases_total + ' phrases are decided.\nHEARD at the end (dB, -120 = silent):\n  ' + heard); return; }
  console.log('NOW DECIDING phrase ' + s.deciding_phrase + ' (phrases run 0..' + (s.phrases_total - 1) + '; the piece ends at ' + s.phrases_total + ' and a glide must have arrived by then)');
  if (s.mix_note) console.log('WHERE THIS TRACK SITS IN THE MIX: ' + s.mix_note);
  console.log('YOUR PART ' + s.your_part + ' is free to move. Its settings: ' + JSON.stringify(s.your_state).replace(/"/g, ''));
  console.log('OTHER PARTS (where each is heading):\n  ' + Object.keys(s.state).filter(k => k !== s.your_part).map(k => k + ' ' + JSON.stringify(s.state[k]).replace(/"/g, '')).join('\n  '));
  console.log('GLIDES IN PROGRESS:\n  ' + (s.gliding_now.length ? s.gliding_now.join('\n  ') : '(none)'));
  console.log('HEARD since you last looked (dB per phrase, -120 = silent; softClip is the share of samples the limiter touched):\n  ' + heard);
  console.log('MOVES AND WORDS of the other players since you last looked (the text after each move is what that player said):\n  ' + (s.moves.length ? s.moves.join('\n  ') : '(none)'));
}
(async () => {
  try {
    if (cmd === 'look') { show((await req('GET', '/sitrep?part=' + part)).body); return; }
    let move, note;
    if (cmd === 'hold') { move = { op: 'hold' }; note = a; }
    else if (cmd === 'nudge') { move = { op: 'nudge', param: a, by: parseInt(b, 10), over: parseInt(c, 10) }; note = d; }
    else if (cmd === 'step') { move = { op: 'step', index: parseInt(a, 10), by: parseInt(b, 10), over: parseInt(c, 10) }; note = d; }
    else { console.log('unknown command. Use look | hold | nudge | step'); return; }
    const cur = (await req('GET', '/protocol')).body && (await req('GET', '/sitrep?part=' + part)).body;
    if (cur.done) { show(cur); return; }
    const r = await req('POST', '/move', { agent: part, part, phrase: cur.deciding_phrase, move, note: note || '' });
    if (r.code !== 200) { console.log('REFUSED: ' + r.body.error + (r.body.your_state ? '\nYOUR PART: ' + JSON.stringify(r.body.your_state) : '') + '\nNothing was changed. You can still send one legal move (or hold) for this phrase.'); return; }
    console.log('ACCEPTED for phrase ' + cur.deciding_phrase + (move.op === 'hold' ? '.' : '. It arrives at phrase ' + (cur.deciding_phrase + move.over) + ' and your part holds until then.') + '\n');
    show(r.body);
  } catch (e) {
    if (String(e.message).includes('STILL_WAITING')) console.log('Your answer is in (if you sent one). The room is still playing or waiting for other players. Run the same look command again: ROOM_PORT=' + PORT + ' node /home/user/swarm4/act.js ' + part + ' look');
    else console.log('ERROR ' + e.message);
  }
})();
