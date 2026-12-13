// E2: how fast is the proof-02 painter on a CPU, per frame, at three sizes?
const fs = require('fs');
const PROOF = '/mnt/project-files/4aio-swarm-proof/proof-02/';
const Painter = require('./snap/paint.js');
const { bake } = require(PROOF + 'bake.js');
const score = JSON.parse(fs.readFileSync('./snap/score-02.json', 'utf8'));
const t0 = Date.now(); const { baked } = bake(score, 48000); console.log('bake (full offline render + meters) ms', Date.now() - t0);
for (const [W, H] of [[320, 180], [640, 360], [1280, 720]]) {
  const tp = Date.now(); const p = new Painter(W, H, Painter.dataFrom(score, baked)); const prepMs = Date.now() - tp;
  const out = new Uint8Array(W * H * 4), ms = [];
  for (let i = 0; i < 90; i++) { const T = 20 + i * 4.9; const a = process.hrtime.bigint(); p.draw(out, T); ms.push(Number(process.hrtime.bigint() - a) / 1e6); }
  ms.sort((a, b) => a - b);
  console.log(W + 'x' + H, 'setup ms', prepMs, '| draw ms median', ms[45].toFixed(1), 'p90', ms[81].toFixed(1), 'max', ms[89].toFixed(1), '| frames per second at median', (1000 / ms[45]).toFixed(1));
}
