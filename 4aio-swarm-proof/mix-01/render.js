// Offline render of a score to WAV + analysis. Usage: node render.js score.json out.wav
const fs = require('fs');
const P = require('./src/protocol.js');
const { Engine } = require('./src/audio.js');
function renderScore(score, sr, onPhrase) {
  const eng = new Engine(sr, score);
  eng.totalPhrases = score.clock.phrases;
  eng.meters = new Float32Array(Math.ceil((eng.totalSamples() + sr) / Engine.METER_HOP) * Engine.NM);
  eng.setGlides(P.glidesFromScore(score));
  eng.reset(0);
  const total = eng.totalSamples();
  const L = new Float32Array(total), R = new Float32Array(total);
  const reports = [];
  let pos = 0;
  for (let p = 0; p <= score.clock.phrases; p++) {
    const end = p < score.clock.phrases ? eng.phraseStartSample(p + 1) : total;
    eng.resetReport();
    eng.render(L.subarray(pos, end), R.subarray(pos, end), end - pos);
    reports.push(eng.report());
    pos = end;
  }
  return { L, R, eng, reports };
}
function writeWav(path, L, R, sr) {
  const n = L.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28);
  buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4);
  }
  fs.writeFileSync(path, buf);
}
module.exports = { renderScore, writeWav };
if (require.main === module) {
  const score = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const sr = 48000, t0 = Date.now();
  const { L, R, reports } = renderScore(score, sr);
  const secs = L.length / sr;
  console.log('rendered', secs.toFixed(1), 's in', ((Date.now() - t0) / 1000).toFixed(1), 's =', (secs / ((Date.now() - t0) / 1000)).toFixed(1), 'x realtime');
  let bad = 0; for (let i = 0; i < L.length; i++) if (!isFinite(L[i]) || !isFinite(R[i])) bad++;
  console.log('non-finite samples:', bad);
  reports.forEach((r, i) => console.log(String(i).padStart(2), JSON.stringify(r)));
  if (process.argv[3]) writeWav(process.argv[3], L, R, sr);
}
