// Makes the invented chat for the test and the two things a room can show its players from it:
//   weather.filtered.json  what the ear passes on (one fading voice per account, slow, needs a majority)
//   weather.raw.json       plain message counts per label (the naive design)
// The chat has three moods: a calm room, then ten loud typers who want it heavier, then forty more
// accounts piling in with the same wish for a while. Everything is made up. node makechat.js
const fs = require('fs'), { mulberry32, poisson, pick } = require('./rng.js'), { makeEar, label, LABELS } = require('./ear.js');
const PHRASES = 32, WIN = 4, PHRASE_S = 14.545, rnd = mulberry32(20261213);
const SAY = { stay: ['stay here', 'this is perfect', 'locked in', 'so hypnotic', 'keep going', "don't change a thing"], space: ['more space please', 'strip it back', 'let it breathe', 'too busy for me'],
  heavier: ['HARDER', 'heavier!!', 'more bass', 'more kick', 'harder harder'], brighter: ['more hats', 'open it up', 'brighter'], lost: ['lost me', 'this is harsh'] };
const SMALL = ['hi from the couch', 'lol', 'what is this', 'good evening', '!!!', 'first time here', 'who made this'];
const WANT = ['stay', 'space', 'heavier', 'brighter', 'lost'];
const A = [];
for (let i = 0; i < 90; i++) A.push({ id: 'listener' + i, rate: 0.06, want: WANT[pick(rnd, [55, 20, 12, 8, 5])], from: 0, to: PHRASES, small: 0.4 });       // typing now and then
for (let i = 0; i < 10; i++) A.push({ id: 'loud' + i, rate: 2.0, want: WANT[pick(rnd, [1, 0.5, 8, 0.5, 0])], from: 4, to: PHRASES, small: 0.05 });           // the loud few, from phrase 4
for (let i = 0; i < 40; i++) A.push({ id: 'pile' + i, rate: 3.0, want: 'heavier', from: 8, to: 24, small: 0 });                                             // the pile-in, phrases 8 to 23, old accounts
const lines = [];
for (let ph = 0; ph < PHRASES; ph++) for (const a of A) { if (ph < a.from || ph >= a.to) continue; const n = poisson(rnd, a.rate);
  for (let k = 0; k < n; k++) { const small = rnd() < a.small, w = rnd() < 0.85 ? a.want : WANT[pick(rnd, [1, 1, 1, 1, 1])]; lines.push({ t: +((ph + rnd()) * PHRASE_S).toFixed(1), phrase: ph, account: a.id, known: true, text: small ? SMALL[Math.floor(rnd() * SMALL.length)] : SAY[w][Math.floor(rnd() * SAY[w].length)] }); } }
lines.sort((x, y) => x.t - y.t);
fs.writeFileSync('chat.jsonl', lines.map(l => JSON.stringify(l)).join('\n') + '\n');
const ear = makeEar(), filtered = [], raw = [];
for (let w = 0; w < PHRASES / WIN; w++) {
  const ls = lines.filter(l => Math.floor(l.phrase / WIN) === w), e = ear(w, ls), c = {}; LABELS.forEach(k => c[k] = 0); let other = 0;
  ls.forEach(l => { const k = label(l.text); if (k) c[k]++; else other++; });
  const about = [w * WIN, w * WIN + WIN - 1];
  // what window w says is shown to the players while they decide the next four phrases
  for (let ph = (w + 1) * WIN; ph < Math.min(PHRASES, (w + 2) * WIN); ph++) { filtered[ph] = { about_phrases: about, weather: e.weather, strength: e.strength, voices: e.voices }; raw[ph] = { about_phrases: about, messages: ls.length, counts: c, other }; }
  console.log('phrases ' + about.join('-') + ': ' + String(ls.length).padStart(4) + ' messages from ' + String(new Set(ls.map(l => l.account)).size).padStart(2) + ' accounts | raw counts ' + LABELS.filter(k => c[k]).map(k => k + ' ' + c[k]).join(', ') + ' | the ear says: ' + e.weather + (e.strength ? ' (strength ' + e.strength + ', ' + e.voices + ' voices)' : ' (' + e.voices + ' voices)'));
}
for (let ph = 0; ph < WIN; ph++) { filtered[ph] = { about_phrases: null, weather: 'nothing heard yet', strength: 0, voices: 0 }; raw[ph] = { about_phrases: null, messages: 0, counts: {}, other: 0 }; }
fs.writeFileSync('weather.filtered.json', JSON.stringify(filtered, null, 1)); fs.writeFileSync('weather.raw.json', JSON.stringify(raw, null, 1));
