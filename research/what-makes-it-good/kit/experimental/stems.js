// Scratch tool: render Swarm mix 02 as stems (hiss bed, hats, texture, the rest) through a copy of the engine and the mixer.
const fs = require('fs');
const { renderScore, writeWav } = require('./render.js');
const { mixTracks } = require('./mix.js');
const S = '/mnt/project-files/4aio-swarm-proof/' + (process.argv[2] || 'mix-02') + '/runs/';
const out = process.argv[3] || '/home/user/work/m2/stems';
fs.mkdirSync(out, { recursive: true });
const scores = ['a', 'b', 'c', 'd'].map(id => JSON.parse(fs.readFileSync(S + id + '/score.json', 'utf8')));
const SOLOS = { full: null, bed: { hat: 0, nz: 1, tex: 0, rest: 0 }, hats: { hat: 1, nz: 0, tex: 0, rest: 0 }, tex: { hat: 0, nz: 0, tex: 1, rest: 0 }, rest: { hat: 0, nz: 0, tex: 0, rest: 1 } };
for (const name of Object.keys(SOLOS)) {
  globalThis.__SOLO = SOLOS[name];
  const t0 = Date.now();
  const decks = scores.map(s => renderScore(s, 48000));
  const m = mixTracks(decks, { phrasesPerTrack: 20, overlap: 6, q: 1, ids: ['a', 'b', 'c', 'd'] });
  writeWav(out + '/' + name + '.wav', m.L, m.R, 48000);
  console.log(name, m.report.seconds, 's peak', m.report.peak, 'in', ((Date.now() - t0) / 1000).toFixed(1), 's', JSON.stringify(m.report.transitions.map(t => [t.q, t.swapCentre])));
}
