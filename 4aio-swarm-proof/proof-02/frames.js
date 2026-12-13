// Paint frames offline and write them as PPM. Usage: node frames.js score.json outDir t1 t2 ...  (seconds)
const fs = require('fs');
const Painter = require('./src/paint.js');
const { bake } = require('./bake.js');
const score = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const outDir = process.argv[3], times = process.argv.slice(4).map(Number);
const { baked } = bake(score, 48000);
const W = 640, H = 360, p = new Painter(W, H, Painter.dataFrom(score, baked)), out = new Uint8Array(W * H * 4);
fs.mkdirSync(outDir, { recursive: true });
let ms = 0;
for (const T of times) {
  const t0 = process.hrtime.bigint(); p.draw(out, T); ms += Number(process.hrtime.bigint() - t0) / 1e6;
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) { rgb[i * 3] = out[i * 4]; rgb[i * 3 + 1] = out[i * 4 + 1]; rgb[i * 3 + 2] = out[i * 4 + 2]; }
  fs.writeFileSync(outDir + '/f' + String(Math.round(T * 10)).padStart(5, '0') + '.ppm', Buffer.concat([Buffer.from('P6\n' + W + ' ' + H + '\n255\n'), rgb]));
  let s = 0; for (let i = 0; i < rgb.length; i++) s += rgb[i];
  console.log(T.toFixed(1), 'mean', (s / rgb.length).toFixed(1));
}
console.log('ms/frame', (ms / times.length).toFixed(1));
