// Builds the mix page into mixpage/out/.   cd /home/user/swarm3 && node mixpage/build.js [--nosound]
//   out/:  index.html protocol.js blend.js paint-a.js .. paint-d.js data.json mix.mp3
//   work/: mix.wav mix-report.json (beside the page, not in it), kept bakes
// --nosound skips the mixing, the voice and the mp3 (for working on the page and the blend). The page data is
// then written from the last mix-report.json in work/, or from the clock alone if there is none.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const T = require('./tracks.js');
const ROOT = T.ROOT, HERE = __dirname, OUT = path.join(HERE, 'out'), WORK = T.WORK, SR = 48000;
const P = require(path.join(ROOT, 'src/protocol.js'));
const NOSOUND = process.argv.includes('--nosound');
const warnings = [], t00 = Date.now();
const say = s => console.log(s);
const warn = s => { warnings.push(s); console.log('\n!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!\n!!! ' + s + '\n!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!\n'); };
const r1 = x => Math.round(x * 10) / 10, r3 = x => Math.round(x * 1000) / 1000;
const kb = f => (fs.statSync(f).size / 1024).toFixed(0) + ' kB', mb = f => (fs.statSync(f).size / 1048576).toFixed(2) + ' MB';
const fmt = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(WORK, { recursive: true });
const config = T.readJson(path.join(HERE, 'config.json'), {});
const PPT = 20, OVERLAP = 6;

// ---------- tracks ----------
const tracks = T.loadTracks();
tracks.forEach(t => t.warnings.forEach(warn));
say('tracks: ' + tracks.map(t => t.id + ' = ' + t.scoreFile + ' (' + t.score.events.length + ' events)').join(', '));

// ---------- page scripts: copies, each checked the way a plain script tag would load it ----------
fs.copyFileSync(path.join(ROOT, 'src/protocol.js'), path.join(OUT, 'protocol.js'));
fs.copyFileSync(path.join(HERE, 'blend.js'), path.join(OUT, 'blend.js'));
tracks.forEach(t => fs.copyFileSync(path.join(ROOT, t.painterFile), path.join(OUT, 'paint-' + t.id + '.js')));
(function checkScripts() {
  const self = {}, sb = vm.createContext({ self, Math, Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int8Array, Int16Array, Int32Array, Uint16Array, Uint32Array, Array, Object, JSON, Number, String, Boolean, isFinite, isNaN, parseInt, parseFloat, console: { log() {} } });
  const run = f => vm.runInContext(fs.readFileSync(path.join(OUT, f), 'utf8'), sb, { filename: f });
  run('protocol.js'); run('blend.js');
  if (!self.SW || typeof self.SW.glidesFromScore !== 'function') throw new Error('protocol.js did not set self.SW when loaded without a module system');
  if (typeof self.SWBlend !== 'function') throw new Error('blend.js did not set self.SWBlend when loaded without a module system');
  const seen = [];
  tracks.forEach(t => {
    self.SWPaint = undefined; run('paint-' + t.id + '.js');   // throws here if the file calls require outside Node
    const Pn = self.SWPaint;
    if (typeof Pn !== 'function' || typeof Pn.dataFrom !== 'function' || typeof Pn.prototype.draw !== 'function') throw new Error('paint-' + t.id + '.js did not set self.SWPaint to a painter when loaded by a plain script tag');
    if (seen.indexOf(Pn) >= 0) throw new Error('paint-' + t.id + '.js gave the same painter as another file');
    seen.push(Pn);
  });
  say('script check: protocol.js, blend.js and the four painters load with no module and no require (self.SW, self.SWBlend, self.SWPaint)');
})();

// ---------- sound ----------
let report = null, voice = [], voiceNote = '', finalPeak = null, finalNonFinite = null, soundMade = false;
const baked = [];
const lines = T.readJson(path.join(ROOT, 'voice/lines.json'), []);
// testing only: SW_SCHEDULE, SW_VOICEMIX and SW_PAGETEXT point the build at other files than the real three
const schedFile = process.env.SW_SCHEDULE || path.join(HERE, 'voice-schedule.json'), voicemixFile = process.env.SW_VOICEMIX || path.join(ROOT, 'voicemix.js');
const textFile = process.env.SW_PAGETEXT || path.join(HERE, 'pagetext.json');
['SW_SCHEDULE', 'SW_VOICEMIX', 'SW_PAGETEXT', 'SW_STANDIN'].forEach(k => { if (process.env[k]) warn('TEST HOOK ' + k + '=' + process.env[k] + ' is set: this is not a real build'); });

if (NOSOUND) {
  warn('--nosound: no mixing, no voice, no mp3. mix.mp3 in out/ is ' + (fs.existsSync(path.join(OUT, 'mix.mp3')) ? 'left from an earlier build' : 'MISSING') + '.');
  tracks.forEach(t => { const t0 = Date.now(), b = T.bakeTrack(t, false); baked.push(b); say('bake ' + t.id + ': ' + (b.cached ? 'kept bake reused' : 'rendered in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s')); });
  report = T.readJson(path.join(WORK, 'mix-report.json'), null);
  if (report) say('mix report: reused from work/mix-report.json (an earlier build)');
  voice = (T.readJson(path.join(OUT, 'data.json'), {}).voice) || [];
  voiceNote = 'voice: not mixed in this run (--nosound); ' + voice.length + ' line(s) carried over from the last data.json';
} else {
  const { mixTracks } = require(path.join(ROOT, 'mix.js')), { writeWav } = require(path.join(ROOT, 'render.js'));
  const rendered = tracks.map(t => { const t0 = Date.now(), b = T.bakeTrack(t, true); baked.push({ baked: b.baked, reports: b.reports }); say('bake ' + t.id + ': rendered ' + (b.L.length / SR).toFixed(1) + ' s in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); return { L: b.L, R: b.R, eng: b.eng }; });
  const q = config.q == null ? 1 : config.q;
  let t0 = Date.now();
  let mix = mixTracks(rendered, { phrasesPerTrack: PPT, overlap: OVERLAP, q: q, ids: tracks.map(t => t.id) });
  rendered.length = 0;
  report = mix.report;
  say('mix: ' + report.seconds + ' s in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s (q = ' + JSON.stringify(q) + (fs.existsSync(path.join(HERE, 'config.json')) ? ' from mixpage/config.json' : ', the default; no mixpage/config.json') + ')');
  let L = mix.L, R = mix.R; mix = null;
  // the voice
  const haveSched = fs.existsSync(schedFile), haveMixer = fs.existsSync(voicemixFile);
  if (haveSched && haveMixer) {
    const schedule = JSON.parse(fs.readFileSync(schedFile, 'utf8'));
    const res = require(voicemixFile).addVoice(L, R, SR, schedule);
    L = res.L || L; R = res.R || R;
    voice = voiceList(schedule, res.placed, report);
    const nPlaced = Array.isArray(res.placed) ? res.placed.length : 0;
    voiceNote = 'voice: ' + voice.length + ' line(s) on the page; the voice mixer placed ' + nPlaced + ' from ' + path.relative(ROOT, schedFile) + (nPlaced ? ' (fields of a placed line: ' + Object.keys(res.placed[0]).join(', ') + ')' : ' (it returned no list of placed lines, so the page reads the schedule itself)');
    say(voiceNote);
  } else {
    voiceNote = 'voice: SKIPPED, ' + [haveSched ? '' : 'mixpage/voice-schedule.json is missing', haveMixer ? '' : 'voicemix.js is missing'].filter(Boolean).join(' and ') + '. The mix has no spoken lines and the page has no captions.';
    warn(voiceNote);
  }
  finalPeak = 0; finalNonFinite = 0;
  for (let i = 0; i < L.length; i++) {
    const x = L[i], y = R[i];
    if (x - x !== 0) finalNonFinite++; else if (x > finalPeak) finalPeak = x; else if (-x > finalPeak) finalPeak = -x;
    if (y - y !== 0) finalNonFinite++; else if (y > finalPeak) finalPeak = y; else if (-y > finalPeak) finalPeak = -y;
  }
  report.afterVoice = { peak: Math.round(finalPeak * 1e5) / 1e5, nonFinite: finalNonFinite, lines: voice.length };
  t0 = Date.now();
  writeWav(path.join(WORK, 'mix.wav'), L, R, SR);
  fs.writeFileSync(path.join(WORK, 'mix-report.json'), JSON.stringify(report));
  L = null; R = null;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(WORK, 'mix.wav'), '-af', 'volume=-1.5dB', '-codec:a', 'libmp3lame', '-b:a', '192k', path.join(OUT, 'mix.mp3')], { stdio: 'inherit' });
  say('wav and mp3 written in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  soundMade = true;
}

// One list of spoken lines for the page from what the voice mixer says it placed (or, failing that, the schedule).
function voiceList(schedule, placed, rep) {
  const phraseSec = rep.phraseSamples / rep.sr, barSec = phraseSec / (rep.barsPerPhrase || 8);
  const byId = {}; lines.forEach(l => { byId[l.id] = l; });
  const num = x => (typeof x === 'number' && isFinite(x) ? x : null);
  const first = function () { for (let i = 0; i < arguments.length; i++) if (arguments[i] != null) return arguments[i]; return null; };
  const src = Array.isArray(placed) && placed.length ? placed : Array.isArray(schedule) ? schedule : (schedule && (schedule.lines || schedule.items || schedule.schedule || schedule.voice)) || [];
  const out = []; let dropped = 0;
  src.forEach(function (it) {
    if (!it || typeof it !== 'object') { dropped++; return; }
    const line = byId[it.id] || byId[it.line] || {};
    const mode = String(first(it.mode, it.kind, 'v'));
    let t = first(num(it.t), num(it.at), num(it.tSeconds), num(it.time), num(it.startSeconds));
    if (t == null && num(first(it.sample, it.startSample)) != null) t = first(it.sample, it.startSample) / rep.sr;
    if (t == null && num(first(it.mixPhrase, it.phrase)) != null) t = first(it.mixPhrase, it.phrase) * phraseSec + (num(it.bar) || 0) * barSec + (num(it.offset) || 0);
    const text = first(it.text, line.text), whisper = /^w/i.test(mode);
    const seconds = first(num(it.seconds), num(it.duration), num(whisper ? line.seconds_whispered : line.seconds_voiced), num(line.seconds_voiced), 3);
    if (t == null || !text) { dropped++; return; }
    let track = first(it.track, null);
    if (track == null) { let k = 0; rep.tracks.forEach(function (tr, i) { if (t >= tr.startSample / rep.sr) k = i; }); track = rep.tracks[k].id; }
    out.push({ t: r3(t), seconds: r3(seconds), text: String(text), mode: mode, track: track, note: String(first(it.note, '')) });
  });
  if (dropped) warn('voice: ' + dropped + ' scheduled line(s) had no time or no text that this build could read, and are missing from the page captions');
  out.sort((a, b) => a.t - b.t);
  return out;
}

// ---------- data.json ----------
if (!report) {     // --nosound with no earlier mix: the times follow from the clock alone
  const c = tracks[0].score.clock, phraseSamples = P.phraseSeconds(c) * SR, step = PPT - OVERLAP;
  report = { sr: SR, phraseSamples: phraseSamples, seconds: Math.round(((3 * step + PPT) * phraseSamples / SR + 9) * 100) / 100, totalPhrases: 3 * step + PPT, barsPerPhrase: c.barsPerPhrase,
    tracks: tracks.map((t, k) => ({ id: t.id, startPhrase: k * step, startSample: Math.round(k * step * phraseSamples) })), transitions: [], bars: [], synthetic: true };
  warn('no mix report yet: data.json has the times from the clock, no transitions and no level strip');
}
const clock0 = tracks[0].score.clock;
const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const data = {
  clock: { bpm: clock0.bpm, stepsPerBeat: clock0.stepsPerBeat, beatsPerBar: clock0.beatsPerBar, barsPerPhrase: clock0.barsPerPhrase },
  phraseSeconds: Math.round(report.phraseSamples / report.sr * 1e6) / 1e6,
  phrasesPerTrack: PPT, overlap: OVERLAP, totalPhrases: report.totalPhrases || 62, seconds: report.seconds,
  tracks: tracks.map(function (t, k) {
    const s = t.score, d = t.direction || {}, sd = s.direction || {}, rt = report.tracks[k], bk = baked[k].baked;
    const rounds = t.timing && Array.isArray(t.timing.rounds) && !t.standIn ? t.timing.rounds.map(r => r.ms).filter(x => typeof x === 'number') : [];
    const heardSrc = Array.isArray(s.heard) && s.heard.length ? s.heard : (baked[k].reports || []);
    const score = { version: s.version, clock: s.clock, key: s.key, dialect: s.dialect, initial: s.initial, events: s.events };
    return {
      id: t.id, name: d.name || sd.name || 'Track ' + (k + 1), line: d.line || sd.line || '', sound: d.sound || sd.sound || '',
      key: s.key || '', dialect: s.dialect || d.dialect || {}, dialectWhy: d.dialectWhy || s.dialectWhy || '', sees: s.sees || d.sees || {},
      startPhrase: rt.startPhrase, startSeconds: Math.round(rt.startSample / report.sr * 1e4) / 1e4,
      standIn: t.standIn ? t.scoreFile : undefined,
      score: score,
      heard: heardSrc.map(function (h) { const o = {}; for (const key in h) if (typeof h[key] === 'number' && key !== 'softClippedShare' && key !== 'peak') o[key] = r1(h[key]); return o; }),
      timing: { roundMedianMs: rounds.length ? median(rounds) : null, roundMaxMs: rounds.length ? Math.max.apply(null, rounds) : null },
      baked: { fps: bk.fps, nm: bk.nm, scale: bk.scale, meters: Buffer.from(bk.meters.buffer, bk.meters.byteOffset, bk.meters.length).toString('base64') }
    };
  }),
  transitions: (report.transitions || []).map(tr => ({ from: tr.from, to: tr.to, startPhrase: tr.startPhrase, endPhrase: tr.endPhrase, q: tr.q, swapCentre: tr.swapCentre, lowRmsDb: tr.lowRmsDb })),
  mixBars: { full: (report.bars || []).map(b => r1(b.full)), low: (report.bars || []).map(b => r1(b.low)), high: (report.bars || []).map(b => r1(b.high)) },
  voice: voice,
  text: T.readJson(textFile, {})
};
if (!fs.existsSync(textFile)) warn('mixpage/pagetext.json is missing: the page has its title, player, timeline and tracks, but no written sections');
fs.writeFileSync(path.join(OUT, 'data.json'), JSON.stringify(data));

// ---------- index.html ----------
const html = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8').split('{{TOTAL}}').join(fmt(data.seconds)).split('{{PHRASES}}').join(String(data.totalPhrases));
fs.writeFileSync(path.join(OUT, 'index.html'), html);

// ---------- words the page must not carry ----------
(function wordCheck() {
  const words = /\b(claude|anthropic|openai|chatgpt|gpt[-\s]?\d\w*|gemini|deepmind|mistral|llama|deepseek|grok|copilot|sonnet|opus|haiku|fable)\b/gi;
  let hits = 0, fatal = false;
  ['index.html', 'data.json', 'blend.js', 'protocol.js'].concat(tracks.map(t => 'paint-' + t.id + '.js')).forEach(function (f) {
    const txt = fs.readFileSync(path.join(OUT, f), 'utf8'); let m;
    while ((m = words.exec(txt))) { hits++; if (f === 'index.html') fatal = true; warn('WORD CHECK: "' + m[0] + '" in out/' + f + ' near: ' + txt.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, ' ')); }
  });
  if (!hits) say('word check: no AI model or company name in index.html, data.json or the scripts');
  if (fatal) process.exitCode = 2;
})();

// ---------- summary ----------
say('\n================ mix page build ================');
say('length          ' + report.seconds + ' s (' + fmt(report.seconds) + '), ' + data.totalPhrases + ' phrases of ' + data.phraseSeconds.toFixed(4) + ' s');
if (report.synthetic) say('sound           none (no mix has been made yet)');
else {
  say('peak            ' + report.peak + ' (mixer bus)' + (report.afterVoice ? ', ' + report.afterVoice.peak + ' after the voice step' : ''));
  say('kneeShare       ' + report.kneeShare + ' (share of samples above the ' + report.knee + ' knee)');
  say('nonFinite       ' + report.nonFinite + (report.afterVoice ? ' (mixer), ' + report.afterVoice.nonFinite + ' in the written file' : ''));
  const lb = report.largestBarStepDb;
  say('largest bar step full ' + lb.full + ' dB at bar ' + lb.atBar.full + ', low ' + lb.low + ' dB at bar ' + lb.atBar.low + ', high ' + lb.high + ' dB at bar ' + lb.atBar.high + ' (first 8 and last 16 bars left out)');
  report.transitions.forEach(tr => say('transition ' + tr.from + ' > ' + tr.to + '   phrases ' + tr.startPhrase + ' to ' + tr.endPhrase + ', q ' + tr.q + ', low end swap centred on overlap phrase ' + tr.swapCentre + ' (mix phrase ' + (tr.startPhrase + tr.swapCentre) + ')'));
  if (!soundMade) say('                (these sound numbers are from an earlier build: this run was --nosound)');
}
say(voiceNote);
data.tracks.forEach((t, k) => say('track ' + t.id + '         "' + t.name + '", ' + t.key + ', starts at phrase ' + t.startPhrase + ' = ' + t.startSeconds + ' s, ' + tracks[k].score.events.filter(e => e.move.op !== 'hold').length + ' moves' + (t.standIn ? '   << STAND-IN SCORE ' + t.standIn : '')));
say('files           ' + ['index.html', 'data.json', 'protocol.js', 'blend.js'].concat(tracks.map(t => 'paint-' + t.id + '.js')).map(f => f + ' ' + kb(path.join(OUT, f))).join(', '));
const mp3 = path.join(OUT, 'mix.mp3'), wav = path.join(WORK, 'mix.wav');
say('                mix.mp3 ' + (fs.existsSync(mp3) ? mb(mp3) + (soundMade ? '' : ' (from an earlier build)') : 'MISSING') + ', work/mix.wav ' + (fs.existsSync(wav) ? mb(wav) : 'missing'));
if (fs.existsSync(mp3) && fs.statSync(mp3).size >= 30 * 1048576) { warn('mix.mp3 is over the 30 MB limit for a page file'); process.exitCode = 2; }
say('build time      ' + ((Date.now() - t00) / 1000).toFixed(1) + ' s');
if (warnings.length) { say('\nWARNINGS (' + warnings.length + '):'); warnings.forEach(w => say('  !!! ' + w)); } else say('\nno warnings');
