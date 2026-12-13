// Render a score with the engine and bake what the picture needs: trigger events and meters at 60 per second.
// Usage: node bake.js score.json out.wav baked.json
const fs = require('fs');
const { Engine } = require('./src/audio.js');
const { renderScore, writeWav } = require('./render.js');
function bake(score, sr) {
  const { L, R, eng, reports } = renderScore(score, sr);
  const NM = Engine.NM, HOP = Engine.METER_HOP, fps = 60;
  const secs = L.length / sr, frames = Math.ceil(secs * fps), src = eng.meters, srcFrames = src.length / NM;
  const scale = new Array(NM).fill(1e-6);
  for (let i = 0; i < src.length; i++) { const v = Math.abs(src[i]); if (v > scale[i % NM]) scale[i % NM] = v; }
  const m = new Uint8Array(frames * NM);
  for (let f = 0; f < frames; f++) {
    const a = Math.floor(f / fps * sr / HOP), b = Math.max(a + 1, Math.floor((f + 1) / fps * sr / HOP));
    for (let c = 0; c < NM; c++) {
      let mx = 0; // peak over the frame, so short hits survive
      for (let k = a; k < b && k < srcFrames; k++) { const v = Math.abs(src[k * NM + c]); if (v > mx) mx = v; }
      if (c === 5 || c === 9) mx = a < srcFrames ? src[a * NM + c] : 0; // pitch and duck gain: sample, do not peak
      m[f * NM + c] = Math.round(255 * Math.min(1, Math.abs(mx) / scale[c]));
    }
  }
  const ev = eng.events.filter(e => e[1] !== 9);
  const e = new Float32Array(ev.length * 5);
  ev.forEach((x, i) => e.set(x, i * 5));
  return { L, R, reports, baked: { fps, nm: NM, scale: scale.map(x => +x.toPrecision(5)), meters: m, events: e } };
}
module.exports = { bake };
if (require.main === module) {
  const score = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const sr = 48000, { L, R, reports, baked } = bake(score, sr);
  writeWav(process.argv[3], L, R, sr);
  fs.writeFileSync(process.argv[4], JSON.stringify({
    fps: baked.fps, nm: baked.nm, scale: baked.scale,
    meters: Buffer.from(baked.meters.buffer).toString('base64'),
    events: Buffer.from(baked.events.buffer).toString('base64'),
    reports
  }));
  console.log('events', baked.events.length / 5, 'meter frames', baked.meters.length / baked.nm, 'scale', baked.scale.join(' '));
}
