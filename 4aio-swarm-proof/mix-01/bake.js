// Render a score with the engine and bake what the picture needs: slow meters, 30 a second.
// Usage: node bake.js score.json out.wav baked.json
const fs = require('fs');
const { Engine } = require('./src/audio.js');
const { renderScore, writeWav } = require('./render.js');
function bake(score, sr) {
  const { L, R, eng, reports } = renderScore(score, sr);
  const NM = Engine.NM, HOP = Engine.METER_HOP, fps = 30;
  const secs = L.length / sr, frames = Math.ceil(secs * fps), src = eng.meters, srcFrames = src.length / NM;
  const vals = new Float32Array(frames * NM), scale = new Array(NM).fill(1e-6);
  for (let f = 0; f < frames; f++) {
    const a = Math.floor(f / fps * sr / HOP), b = Math.max(a + 1, Math.floor((f + 1) / fps * sr / HOP));
    for (let c = 0; c < NM; c++) {
      let s = 0, n = 0; // mean over the frame: the picture wants the swell, not the hit
      for (let k = a; k < b && k < srcFrames; k++) { s += Math.abs(src[k * NM + c]); n++; }
      const v = n ? s / n : 0; vals[f * NM + c] = v; if (v > scale[c]) scale[c] = v;
    }
  }
  const m = new Uint8Array(frames * NM);
  for (let i = 0; i < vals.length; i++) m[i] = Math.round(255 * Math.min(1, vals[i] / scale[i % NM]));
  return { L, R, reports, eng, baked: { fps, nm: NM, scale: scale.map(x => +x.toPrecision(5)), meters: m } };
}
module.exports = { bake };
if (require.main === module) {
  const score = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const sr = 48000, { L, R, reports, baked } = bake(score, sr);
  writeWav(process.argv[3], L, R, sr);
  fs.writeFileSync(process.argv[4], JSON.stringify({ fps: baked.fps, nm: baked.nm, scale: baked.scale, meters: Buffer.from(baked.meters.buffer).toString('base64'), reports }));
  console.log('meter frames', baked.meters.length / baked.nm, 'scale', baked.scale.join(' '));
}
