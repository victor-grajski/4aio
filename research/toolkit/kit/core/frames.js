// Stills from a score, so a picture can be looked at without a browser.
//   node core/frames.js <instrument dir> <score.json> <out.png> [columns=4] [rows=3] [width=320]
// Writes one PNG sheet: frames spread evenly over the piece, left to right, top to bottom. No dependencies.
const fs = require('fs'), zlib = require('zlib');
const { load } = require('./instrument.js');

function crc32(buf) { let c, crc = ~0; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return ~crc >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function png(rgba, W, H) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) { const s = (y * W + x) * 4, d = y * (W * 3 + 1) + 1 + x * 3; raw[d] = rgba[s]; raw[d + 1] = rgba[s + 1]; raw[d + 2] = rgba[s + 2]; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function sheet(inst, score, baked, cols, rows, w) {
  const h = Math.round(w * 9 / 16), P = inst.Painter, p = new P(w, h, P.dataFrom(score, baked || null));
  const total = score.clock.phrases * inst.proto.phraseSeconds(score.clock), n = cols * rows, gap = 4;
  const W = cols * w + (cols + 1) * gap, H = rows * h + (rows + 1) * gap, out = new Uint8ClampedArray(W * H * 4).fill(255), fr = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < n; i++) {
    p.draw(fr, (i + 0.5) / n * total, 1);
    const ox = gap + (i % cols) * (w + gap), oy = gap + Math.floor(i / cols) * (h + gap);
    for (let y = 0; y < h; y++) out.set(fr.subarray(y * w * 4, (y + 1) * w * 4), ((oy + y) * W + ox) * 4);
  }
  return png(out, W, H);
}
module.exports = { png, sheet };
if (require.main === module) {
  const [dir, sfile, outFile, cols, rows, w] = process.argv.slice(2);
  if (!outFile) { console.error('usage: node core/frames.js <instrument dir> <score.json> <out.png> [columns] [rows] [width]'); process.exit(1); }
  const inst = load(dir); if (!inst.Painter) { console.error('this instrument has no painter'); process.exit(1); }
  fs.writeFileSync(outFile, sheet(inst, JSON.parse(fs.readFileSync(sfile, 'utf8')), null, +cols || 4, +rows || 3, +w || 320));
  console.log('wrote ' + outFile);
}
