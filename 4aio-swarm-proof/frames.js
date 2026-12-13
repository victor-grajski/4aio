// Run the painter offline and write frames as PPM. Usage: node frames.js score.json outDir t1 t2 ...  (seconds)
const fs = require('fs');
const P = require('./src/protocol.js');
const Painter = require('./src/paint.js');
const { bake } = require('./bake.js');
const score = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const outDir = process.argv[3], times = process.argv.slice(4).map(Number).sort((a, b) => a - b);
const { baked } = bake(score, 48000);
const c = score.clock, stepSec = 60 / c.bpm / c.stepsPerBeat;
const data = Painter.dataFrom(baked, P.statesFromScore(score), stepSec, c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase);
const W = 640, H = 360, p = new Painter(W, H, data), out = new Uint8Array(W * H * 4);
fs.mkdirSync(outDir, { recursive: true });
const t0 = Date.now(); let steps = 0;
for (const T of times) {
  while (p.t + 1 / 60 <= T) { p.step(1 / 60); steps++; }
  p.draw(out);
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) { rgb[i * 3] = out[i * 4]; rgb[i * 3 + 1] = out[i * 4 + 1]; rgb[i * 3 + 2] = out[i * 4 + 2]; }
  const name = outDir + '/f' + String(Math.round(T * 10)).padStart(5, '0') + '.ppm';
  fs.writeFileSync(name, Buffer.concat([Buffer.from('P6\n' + W + ' ' + H + '\n255\n'), rgb]));
  let s = 0; for (let i = 0; i < rgb.length; i++) s += rgb[i];
  console.log(T.toFixed(1), 'mean', (s / rgb.length).toFixed(1));
}
console.log('steps', steps, 'ms/step', ((Date.now() - t0) / steps).toFixed(2));
