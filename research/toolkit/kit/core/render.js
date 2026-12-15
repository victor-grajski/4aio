// Score to sound, for any instrument.  node core/render.js <instrument dir> <score.json> [out.wav]
// Also gives what a painter needs: slow meters at 30 frames a second (bake).
const fs = require('fs');
const { load } = require('./instrument.js');

function renderScore(inst, score, sr) {
  sr = sr || 48000;
  const glides = inst.proto.glidesFromScore(score), eng = inst.createEngine(sr, score), n = score.clock.phrases;
  const total = eng.phraseStart(n) + (eng.tail || 0), L = new Float32Array(total), R = new Float32Array(total), reports = [];
  let pos = 0;
  for (let p = 0; p <= n; p++) {
    if (p < n) eng.addPhrase(glides[p]);
    const end = p < n ? eng.phraseStart(p + 1) : total;
    if (end > pos) { eng.render(L.subarray(pos, end), R.subarray(pos, end), end - pos); reports.push(eng.report()); }
    pos = end;
  }
  return { L, R, sr, reports, meters: eng.takeMeters(), meterNames: eng.meterNames, meterHop: eng.meterHop };
}

// meters at the engine's own rate -> bytes at 30 frames a second, each channel scaled to its own largest value
function bake(r) {
  const NM = r.meterNames.length, HOP = r.meterHop, fps = 30, sr = r.sr, src = r.meters, srcFrames = src.length / NM;
  const frames = Math.ceil(r.L.length / sr * fps), vals = new Float32Array(frames * NM), scale = new Array(NM).fill(1e-6);
  for (let f = 0; f < frames; f++) {
    const a = Math.floor(f / fps * sr / HOP), b = Math.max(a + 1, Math.floor((f + 1) / fps * sr / HOP));
    for (let c = 0; c < NM; c++) {
      let s = 0, k;
      for (k = a; k < b; k++) if (k < srcFrames) s += Math.abs(src[k * NM + c]);
      const v = s / (b - a); vals[f * NM + c] = v; if (v > scale[c]) scale[c] = v;
    }
  }
  const m = new Uint8Array(frames * NM);
  for (let i = 0; i < vals.length; i++) m[i] = Math.round(255 * Math.min(1, vals[i] / scale[i % NM]));
  return { fps, nm: NM, names: r.meterNames, scale: scale.map(x => +x.toPrecision(5)), meters: m };
}

function writeWav(file, L, R, sr) {
  const n = L.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28);
  buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
}
function hashOf(L, R) { const h = require('crypto').createHash('sha256'); h.update(Buffer.from(L.buffer, L.byteOffset, L.byteLength)); h.update(Buffer.from(R.buffer, R.byteOffset, R.byteLength)); return h.digest('hex').slice(0, 16); }

module.exports = { renderScore, bake, writeWav, hashOf };
if (require.main === module) {
  const [dir, sfile, out] = process.argv.slice(2);
  if (!dir || !sfile) { console.log('usage: node core/render.js <instrument dir> <score.json> [out.wav]'); process.exit(1); }
  const inst = load(dir), score = JSON.parse(fs.readFileSync(sfile, 'utf8')), t0 = Date.now();
  const r = renderScore(inst, score);
  const secs = r.L.length / r.sr; let bad = 0, peak = 0;
  for (let i = 0; i < r.L.length; i++) { if (!isFinite(r.L[i]) || !isFinite(r.R[i])) bad++; const a = Math.max(Math.abs(r.L[i]), Math.abs(r.R[i])); if (a > peak) peak = a; }
  console.log('rendered ' + secs.toFixed(1) + ' s of sound in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s. Bad samples: ' + bad + '. Peak: ' + peak.toFixed(3) + '. Fingerprint: ' + hashOf(r.L, r.R));
  r.reports.forEach((x, i) => console.log('phrase ' + String(i).padStart(2) + '  ' + Object.keys(x).map(k => k + ' ' + x[k]).join('  ')));
  if (out) { writeWav(out, r.L, r.R, r.sr); console.log('wrote ' + out); }
}
