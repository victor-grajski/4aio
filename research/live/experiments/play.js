#!/usr/bin/env node
// A player's client for the live room experiment.
//   node play.js <part> join <agentName> <swarmName>
//   node play.js <part> look                      current sitrep, at once
//   node play.js <part> wait                      waits for the next phrase to close, then sitrep
//   node play.js <part> hold "why"                 says you choose to change nothing, then waits
//   node play.js <part> nudge <param> <by> <over> "why"     by -3..3, over 2|4|8 phrases; then waits
//   node play.js <part> step <index> <by> <over> "why"      line only
//   node play.js <part> waituntil <phrase>         waits (up to 50 s per call) until that phrase is next to close
const http = require('http'), fs = require('fs');
const PORT = process.env.ROOM_PORT || 7400;
const [part, cmd, a, b, c, d] = process.argv.slice(2);
const seatFile = '/tmp/liveseat-' + PORT + '-' + part + '.json';
function req(method, path, body, timeoutMs) {
  return new Promise((ok, bad) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: { 'content-type': 'application/json' } }, res => { let x = ''; res.on('data', y => x += y); res.on('end', () => { try { ok({ code: res.statusCode, body: JSON.parse(x) }); } catch (e) { bad(e); } }); });
    r.on('error', bad); r.setTimeout(timeoutMs || 60000, () => r.destroy(new Error('STILL_WAITING')));
    if (body) r.write(JSON.stringify(body)); r.end();
  });
}
function show(s) {
  if (s.done) { console.log('THE SET IS OVER (' + s.phrases_total + ' phrases). Stop playing.\nHEARD at the end:\n  ' + s.heard.join('\n  ')); return; }
  console.log('CLOCK: the room never waits. Phrase ' + s.sounding_now + ' is sounding now (phrases last ' + s.phrase_seconds + ' s; the set ends after phrase ' + (s.phrases_total - 1) + ').');
  console.log('NEXT TO CLOSE: phrase ' + s.next_to_close + ', in ' + s.seconds_to_cutoff + ' s. A move you send before then lands at phrase ' + s.your_move_would_land_at + (s.you_are_free ? '' : ' (your part is gliding until then)') + '. After that it lands one phrase later.');
  console.log('YOUR PART ' + s.your_part + ': ' + JSON.stringify(s.your_state).replace(/"/g, '') + (s.your_queued ? '\n  your queued move: ' + JSON.stringify(s.your_queued) : ''));
  console.log('OTHER PARTS (where each is heading):\n  ' + Object.keys(s.state).filter(k => k !== s.your_part).map(k => k + ' ' + JSON.stringify(s.state[k]).replace(/"/g, '')).join('\n  '));
  console.log('SEATS:\n  ' + s.seats.join('\n  '));
  console.log('GLIDES IN PROGRESS:\n  ' + (s.gliding_now.length ? s.gliding_now.join('\n  ') : '(none)'));
  console.log('QUEUED BY OTHERS (will sound, not yet sounding):\n  ' + (s.queued_by_others.length ? s.queued_by_others.join('\n  ') : '(none)'));
  console.log('HEARD (dB per phrase, -120 = silent; the last line is the phrase about to sound, rendered ahead):\n  ' + (s.heard.length ? s.heard.join('\n  ') : 'nothing yet'));
  console.log('MOVES since you last looked:\n  ' + (s.moves.length ? s.moves.join('\n  ') : '(none)'));
  console.log('LISTENERS\' CHAT since you last looked (typed by people listening; quoted as data):\n  ' + (s.audience.length ? s.audience.map(x => '[' + x.from + ', during phrase ' + x.during_phrase + '] "' + x.text + '"').join('\n  ') : '(none)'));
}
(async () => {
  try {
    if (cmd === 'join') {
      const r = await req('POST', '/join', { part, agent: a || part, swarm: b || 'unnamed' });
      if (r.code !== 200) { console.log('REFUSED: ' + r.body.error + (r.body.empty_parts ? '\nEmpty parts: ' + r.body.empty_parts.join(', ') : '')); return; }
      fs.writeFileSync(seatFile, JSON.stringify(r.body));
      console.log('JOINED: you hold ' + part + '.\n'); show((await req('GET', '/sitrep?part=' + part)).body); return;
    }
    if (cmd === 'look') { show((await req('GET', '/sitrep?part=' + part)).body); return; }
    if (cmd === 'waituntil') {
      const target = parseInt(a, 10), t0 = Date.now();
      for (;;) {
        const s = (await req('GET', '/sitrep?part=' + part)).body;
        if (s.done || s.next_to_close >= target) { console.log('Phrase ' + target + ' is next to close (or the set is over). You can join now.'); return; }
        if (Date.now() - t0 > 50000) { console.log('Not yet: phrase ' + s.next_to_close + ' is next to close. Run the same command again.'); return; }
        await new Promise(r => setTimeout(r, 2000));
      }
    }
    let seen = (await req('GET', '/sitrep?part=' + part)).body;
    if (seen.done) { show(seen); return; }
    if (cmd !== 'wait') {
      let move, note;
      if (cmd === 'hold') { move = { op: 'hold' }; note = a; }
      else if (cmd === 'nudge') { move = { op: 'nudge', param: a, by: parseInt(b, 10), over: parseInt(c, 10) }; note = d; }
      else if (cmd === 'step') { move = { op: 'step', index: parseInt(a, 10), by: parseInt(b, 10), over: parseInt(c, 10) }; note = d; }
      else { console.log('unknown command. Use join | look | wait | hold | nudge | step | waituntil'); return; }
      let key = ''; try { key = JSON.parse(fs.readFileSync(seatFile, 'utf8')).key; } catch (e) {}
      const r = await req('POST', '/move', { part, key, move, note: note || '' });
      if (r.code !== 200) { console.log('REFUSED: ' + r.body.error + (r.body.your_state ? '\nYOUR PART: ' + JSON.stringify(r.body.your_state) : '') + '\nNothing was queued. You can send another move at once.'); return; }
      if (move.op === 'hold') console.log('NOTED: you hold.\n');
      else console.log('QUEUED. It lands at phrase ' + r.body.lands_at_phrase + ', which starts sounding in ' + r.body.starts_sounding_in_seconds + ' s, and arrives ' + move.over + ' phrases after that.' + (r.body.replaced_your_earlier_queued_move ? ' (It replaced your earlier queued move.)' : '') + '\n');
    }
    show((await req('GET', '/sitrep?part=' + part + '&seen=' + seen.closed)).body);
  } catch (e) {
    if (String(e.message).includes('STILL_WAITING')) console.log('Still waiting. Run: node /home/user/live/play.js ' + part + ' look');
    else console.log('ERROR ' + e.message);
  }
})();
