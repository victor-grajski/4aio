// voicemix.js: lays the spoken lines over the finished mix.
// The voice is a ninth, mix-level part: its score is a schedule of lines, each with words about why it is there.
// addVoice(L, R, sr, schedule) -> { L, R, placed, stats }
// schedule: { lines: [{ id, mode: 'v' | 'w' | 'both', phrase, bar, level: 'low' | 'mid' | 'up', echo: 0..3, note, by }] }
'use strict';
const fs = require('fs');
const path = require('path');
const VOICE_DIR = path.join(__dirname, 'voice');
const BPM = 132, STEP = 60 / BPM / 4, BAR = 16 * STEP, PHRASE = 8 * BAR;
const LEVEL_DB = { low: -25, mid: -22, up: -19 };      // RMS of the dry voice over its sounding part
const ECHO_WET = [0, 0.28, 0.42, 0.56];

function readWavMono(file) {
  const b = fs.readFileSync(file);
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), len = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') { data = b.subarray(p + 8, p + 8 + len); break; }
    p += 8 + len + (len & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error('voicemix: cannot read ' + file);
  const n = (data.length / 2 / fmt.ch) | 0, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = data.readInt16LE(i * 2 * fmt.ch) / 32768;
  return { x, sr: fmt.sr };
}
// RBJ biquads, in place
function biquad(x, sr, kind, f, q) {
  const w = 2 * Math.PI * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
  let b0, b1, b2; const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (kind === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}
function rmsActive(x) { // RMS over the samples above -45 dB of the peak
  let pk = 0; for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i]));
  const th = pk * 0.0056; let s = 0, n = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > th) { s += x[i] * x[i]; n++; }
  return n ? Math.sqrt(s / n) : 0;
}
// a small stereo room: four combs and two allpasses a side, slightly different lengths left and right
function room(x, sr, side) {
  const combs = [1557, 1617, 1491, 1422].map(n => Math.round((n + side * 23) * sr / 44100));
  const alls = [225, 556].map(n => Math.round((n + side * 11) * sr / 44100));
  const out = new Float32Array(x.length);
  for (const n of combs) {
    const buf = new Float32Array(n); let k = 0, lp = 0;
    for (let i = 0; i < x.length; i++) {
      const y = buf[k]; lp = y * 0.6 + lp * 0.4; buf[k] = x[i] + lp * 0.82; if (++k >= n) k = 0; out[i] += y * 0.25;
    }
  }
  for (const n of alls) {
    const buf = new Float32Array(n); let k = 0;
    for (let i = 0; i < out.length; i++) {
      const b = buf[k], v = out[i] + b * 0.5; buf[k] = v; out[i] = b - v * 0.5; if (++k >= n) k = 0;
    }
  }
  return out;
}

function addVoice(L, R, sr, schedule) {
  const lines = JSON.parse(fs.readFileSync(path.join(VOICE_DIR, 'lines.json'), 'utf8'));
  const byId = {}; for (const l of lines) byId[l.id] = l;
  const items = (schedule && schedule.lines) || [];
  const placed = [], skipped = [];
  const vL = new Float32Array(L.length), vR = new Float32Array(R.length);
  for (const it of items) {
    const line = byId[it.id];
    const phrase = Math.round(Number(it.phrase)), bar = Math.round(Number(it.bar) || 0);
    if (!line || !(phrase >= 0) || bar < 0 || bar > 7) { skipped.push(it.id + ': unknown line or place'); continue; }
    const mode = it.mode === 'w' || it.mode === 'both' ? it.mode : 'v';
    const tStart = phrase * PHRASE + bar * BAR, i0 = Math.round(tStart * sr);
    // dry voice
    let dry = readWavMono(path.join(VOICE_DIR, line.files[mode === 'w' ? 'w' : 'v']));
    if (dry.sr !== sr) { skipped.push(it.id + ': sample rate'); continue; }
    let x = Float32Array.from(dry.x);
    if (mode === 'both') {
      const w = readWavMono(path.join(VOICE_DIR, line.files.w)).x;
      const gv = rmsActive(x), gw = rmsActive(w), k = gw > 0 ? gv / gw * 0.5 : 0;
      for (let i = 0; i < x.length && i < w.length; i++) x[i] += w[i] * k;
    }
    biquad(x, sr, 'hp', 150, 0.707); biquad(x, sr, 'hp', 150, 0.707);   // keep out of the kick and the bass
    biquad(x, sr, 'lp', 6500, 0.707);
    const target = Math.pow(10, (LEVEL_DB[it.level] !== undefined ? LEVEL_DB[it.level] : LEVEL_DB.mid) / 20);
    const r = rmsActive(x), g = r > 0 ? target / r : 0;
    for (let i = 0; i < x.length; i++) x[i] *= g;
    // echo on the dotted eighth, darker each time, alternating sides; then a small room
    const echo = Math.max(0, Math.min(3, Math.round(Number(it.echo) || 0)));
    const tail = Math.round(sr * (echo ? 5 : 2));
    const n = x.length + tail;
    const dL = new Float32Array(n), dR = new Float32Array(n);
    for (let i = 0; i < x.length; i++) { dL[i] = x[i] * 0.72; dR[i] = x[i] * 0.72; }
    if (echo) {
      const d = Math.round(3 * STEP * sr), wet = ECHO_WET[echo];
      let tap = Float32Array.from(x), gain = wet;
      for (let k = 1; k <= 8 && gain > 0.02; k++) {
        biquad(tap, sr, 'lp', 3200, 0.707); biquad(tap, sr, 'hp', 320, 0.707);
        const side = k % 2, off = k * d, a = gain * 0.8, b = gain * 0.35;
        for (let i = 0; i < tap.length && i + off < n; i++) {
          dL[i + off] += tap[i] * (side ? a : b); dR[i + off] += tap[i] * (side ? b : a);
        }
        gain *= 0.55;
      }
    }
    const send = new Float32Array(n); for (let i = 0; i < n; i++) send[i] = (dL[i] + dR[i]) * 0.5;
    const rl = room(send, sr, 0), rr = room(send, sr, 1), rv = 0.22 + 0.06 * echo;
    for (let i = 0; i < n && i0 + i < vL.length; i++) { vL[i0 + i] += dL[i] + rl[i] * rv; vR[i0 + i] += dR[i] + rr[i] * rv; }
    placed.push({ id: line.id, text: line.text, mode, phrase, bar, t: Math.round(tStart * 1000) / 1000,
      seconds: mode === 'w' ? line.seconds_whispered : line.seconds_voiced, level: it.level || 'mid', echo,
      note: String(it.note || '').slice(0, 240), by: it.by || 'voice' });
  }
  // sum, with a soft ceiling so the added voice can never clip the file
  let touched = 0, peak = 0, voicePeak = 0;
  const KNEE = 0.8, TOP = 0.92;
  const lim = v => { const a = Math.abs(v); if (a <= KNEE) return v; touched++; const o = (a - KNEE) / (TOP - KNEE); return Math.sign(v) * (KNEE + (TOP - KNEE) * Math.tanh(o)); };
  const oL = new Float32Array(L.length), oR = new Float32Array(R.length);
  for (let i = 0; i < L.length; i++) {
    voicePeak = Math.max(voicePeak, Math.abs(vL[i]), Math.abs(vR[i]));
    oL[i] = lim(L[i] + vL[i]); oR[i] = lim(R[i] + vR[i]);
    peak = Math.max(peak, Math.abs(oL[i]), Math.abs(oR[i]));
  }
  placed.sort((a, b) => a.t - b.t);
  return { L: oL, R: oR, placed, skipped,
    stats: { lines: placed.length, voicePeak: Math.round(voicePeak * 1e4) / 1e4, peak: Math.round(peak * 1e4) / 1e4, ceilingShare: touched / (2 * L.length) } };
}
module.exports = { addVoice, LEVEL_DB, PHRASE, BAR };
