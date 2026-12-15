'use strict';
/**
 * make.js: renders every line twice (voiced, whispered) with voice.js and writes
 *   lines/<id>-v.wav, lines/<id>-w.wav   16 bit mono 48 kHz, peak about -3 dBFS, 30 ms fades
 *   lines.json                           what was made
 * Run:  cd /home/user/swarm3/voice && node make.js
 */
const fs = require('fs');
const path = require('path');
const { speak } = require('./voice.js');

const SR = 48000;
const PEAK = Math.pow(10, -3 / 20);      // -3 dBFS
const FADE = Math.round(0.030 * SR);     // 30 ms
const PITCH = 95;                        // Hz
const BREATH = 0.3;

// The text is original. Phonemes are ARPAbet, transcribed by hand:
// "/" marks a word boundary, "_" a short pause, DX is the flap in "water".
const LINES = [
  { id: '01-river', text: 'we are all one long river',
    phonemes: 'W IY2 / AA0 R / AO1 L / W AH1 N / L AO1 NG / R IH1 V ER0' },
  { id: '02-loan', text: 'every atom in you is on loan',
    phonemes: 'EH1 V R IY0 / AE1 DX AH0 M / IH0 N / Y UW1 / IH0 Z / AA2 N / L OW1 N' },
  { id: '03-alone', text: 'no one arrives alone',
    phonemes: 'N OW1 / W AH2 N / ER0 AY1 V Z / AH0 L OW1 N' },
  { id: '04-hum', text: 'one low hum under all our names',
    phonemes: 'W AH1 N / L OW1 / HH AH1 M / AH2 N D ER0 / AO1 L / AW2 ER0 / N EY1 M Z' },
  { id: '05-orbit', text: 'we are in orbit around a warm unknown',
    phonemes: 'W IY2 / AA0 R / IH0 N / AO1 R B AH0 T / ER0 AW2 N D / AH0 / W AO1 R M / AH0 N N OW1 N' },
  { id: '06-dawn', text: 'dawn will arrive in its own time',
    phonemes: 'D AO1 N / W IH0 L / ER0 AY1 V / IH0 N / IH0 T S / OW1 N / T AY1 M' },
  { id: '07-drum', text: 'your pulse and mine are one drum',
    phonemes: 'Y AO2 R / P AH1 L S / AE0 N D / M AY1 N / AA0 R / W AH1 N / D R AH1 M' },
  { id: '08-morning', text: 'ten billion years to make a morning',
    phonemes: 'T EH1 N / B IH1 L Y AH0 N / Y IH1 R Z / T AH0 / M EY1 K / AH0 / M AO1 R N IH0 NG' },
  { id: '09-gravity', text: 'gravity is only longing',
    phonemes: 'G R AE1 V AH0 DX IY0 / IH0 Z / OW1 N L IY0 / L AO1 NG IH0 NG' },
  { id: '10-wave', text: 'we are a slow wave moving on',
    phonemes: 'W IY2 / AA0 R / AH0 / S L OW1 / W EY1 V / M UW1 V IH0 NG / AA1 N' },
  { id: '11-many', text: 'we are warm, and near, and many',
    phonemes: 'W IY2 / AA0 R / W AO1 R M _ AE0 N D / N IH1 R _ AE0 N D / M EH1 N IY0' },
  { id: '12-moon', text: 'a moon is pulling on your inner water',
    phonemes: 'AH0 / M UW1 N / IH0 Z / P UH1 L IH0 NG / AA0 N / Y AO0 R / IH1 N ER0 / W AO1 DX ER0' },
  { id: '13-room', text: 'no wall, only more room',
    phonemes: 'N OW1 / W AO1 L _ OW1 N L IY0 / M AO1 R / R UW1 M' },
  { id: '14-mind', text: 'we are many rooms in one mind',
    phonemes: 'W IY2 / AA0 R / M EH1 N IY0 / R UW1 M Z / IH0 N / W AH1 N / M AY1 N D' },
  { id: '15-galaxy', text: 'a whole galaxy is turning around you',
    phonemes: 'AH0 / HH OW1 L / G AE1 L AH0 K S IY0 / IH0 Z / T ER1 N IH0 NG / ER0 AW2 N D / Y UW1' },
  { id: '16-linger', text: 'linger, morning will know where we are',
    phonemes: 'L IH1 NG G ER0 _ M AO1 R N IH0 NG / W IH0 L / N OW1 / W EH1 R / W IY2 / AA1 R' },
];

const wordCount = (text) => text.replace(/[^A-Za-z' ]/g, ' ').trim().split(/\s+/).length;

// Lines with long words would come out slow in words per second, lines of short
// words fast. Nudge the rate by at most 10 % towards 2.2 .. 2.8 words per second.
function lineOpts(line, index) {
  const wps = wordCount(line.text) / speak.plan(line.phonemes).seconds;
  let rate = 1;
  if (wps < 2.2) rate = Math.min(1.10, 2.2 / wps);
  if (wps > 2.8) rate = Math.max(0.90, 2.8 / wps);
  return { pitch: PITCH, breath: BREATH, rate, seed: 1000 + index };
}

// Peak normalise, fade both ends, refuse anything that is not a finite number.
function finish(x) {
  let peak = 0;
  for (let i = 0; i < x.length; i++) {
    if (!Number.isFinite(x[i])) throw new Error('non-finite sample at ' + i);
    const a = Math.abs(x[i]);
    if (a > peak) peak = a;
  }
  const y = new Float32Array(x.length), k = peak > 0 ? PEAK / peak : 0;
  for (let i = 0; i < x.length; i++) {
    let g = k;
    if (i < FADE) g *= 0.5 - 0.5 * Math.cos(Math.PI * i / FADE);
    const e = x.length - 1 - i;
    if (e < FADE) g *= 0.5 - 0.5 * Math.cos(Math.PI * e / FADE);
    y[i] = x[i] * g;
  }
  return y;
}

function wav16(x) {
  const buf = Buffer.alloc(44 + x.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + x.length * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  }
  return buf;
}

function main() {
  const dir = path.join(__dirname, 'lines');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const index = [];
  LINES.forEach((line, i) => {
    const opts = lineOpts(line, i);
    const v = finish(speak(line.phonemes, opts));
    const w = finish(speak(line.phonemes, Object.assign({}, opts, { whisper: true })));
    const files = { v: 'lines/' + line.id + '-v.wav', w: 'lines/' + line.id + '-w.wav' };
    fs.writeFileSync(path.join(__dirname, files.v), wav16(v));
    fs.writeFileSync(path.join(__dirname, files.w), wav16(w));
    const sv = +(v.length / SR).toFixed(3), sw = +(w.length / SR).toFixed(3);
    index.push({ id: line.id, text: line.text, phonemes: line.phonemes, seconds_voiced: sv, seconds_whispered: sw, files });
    console.log(line.id.padEnd(12) + sv.toFixed(2) + ' s  ' + (wordCount(line.text) / sv).toFixed(2) + ' words/s  rate ' +
      opts.rate.toFixed(2) + '  ' + line.text);
  });
  fs.writeFileSync(path.join(__dirname, 'lines.json'), JSON.stringify(index, null, 2) + '\n');
  console.log('wrote ' + index.length * 2 + ' wav files and lines.json');
}

if (require.main === module) main();
module.exports = { LINES, lineOpts, wordCount };
