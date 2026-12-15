// What one part's settings mean in one room. Usage: ROOM_PORT=7401 node partdoc.js bass
const http = require('http'); const PORT = process.env.ROOM_PORT || 7334, part = process.argv[2];
http.get({ host: '127.0.0.1', port: PORT, path: '/protocol' }, res => { let x = ''; res.on('data', y => x += y); res.on('end', () => {
  const S = JSON.parse(x), d = S.parts[part];
  if (!d) { console.log('unknown part. Parts: ' + Object.keys(S.parts).join(', ')); return; }
  if (S.direction && S.direction.name) console.log('THIS ROOM: "' + S.direction.name + '". Picture: ' + S.direction.line + (S.direction.sound ? '\nSound of this room: ' + S.direction.sound : ''));
  console.log('PART ' + part + '\nSound: ' + d.hears + '\nPicture in this room: ' + d.sees + '\nParameters (sound / picture in the home room; this room\'s picture is the line above):');
  for (const k in d.params) console.log('  ' + k + ' [' + d.params[k].min + '..' + d.params[k].max + ', starts at ' + d.params[k].init + ']  ' + d.params[k].doc);
  if (d.steps) console.log('  steps[0..15] (use the step command): ' + d.steps.doc);
  const c = S.clock, sec = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase * 60 / c.bpm / c.stepsPerBeat;
  console.log('Clock: ' + c.bpm + ' BPM, ' + c.barsPerPhrase + ' bars to a phrase (' + sec.toFixed(1) + ' seconds), ' + c.phrases + ' phrases.  Key: ' + S.key);
  if (S.mix_note) console.log('Where this track sits in the mix: ' + S.mix_note);
  console.log('What the other players hold: ' + Object.keys(S.parts).filter(p => p !== part).map(p => p + ' = ' + S.parts[p].hears).join(' | '));
}); }).on('error', e => console.log('ERROR ' + e.message));
