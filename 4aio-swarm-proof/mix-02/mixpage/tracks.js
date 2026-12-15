// Shared by build.js and blendtest.js: which four tracks, their scores (with the stand-in rule), their bakes.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..'), WORK = path.join(__dirname, 'work');
const { bake } = require(path.join(ROOT, 'bake.js'));

const TRACKS = [
  { id: 'a', painter: 'src/paint.js' },
  { id: 'b', painter: 'runs/b/paint.js' },
  { id: 'c', painter: 'runs/c/paint.js' },
  { id: 'd', painter: 'runs/d/paint.js' }
];
const STAND_IN = 'test20.json';

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

// Returns [{ id, painterFile, score, scoreFile, standIn, direction, timing, warnings }].
// A track whose runs/<id>/score.json does not exist (or cannot be read yet) plays the stand-in score.
function loadTracks() {
  return TRACKS.map(function (t) {
    const dir = path.join(ROOT, 'runs', t.id), file = path.join(dir, 'score.json'), warnings = [];
    // SW_STANDIN=c,d (testing only) plays the stand-in for those tracks even though their scores exist
    const forced = (process.env.SW_STANDIN || '').split(',').indexOf(t.id) >= 0;
    let score = !forced && fs.existsSync(file) ? readJson(file, null) : null, standIn = false, scoreFile = 'runs/' + t.id + '/score.json';
    if (score && !(score.clock && Array.isArray(score.events))) score = null;
    if (!score) {
      standIn = true; scoreFile = STAND_IN;
      score = JSON.parse(fs.readFileSync(path.join(ROOT, STAND_IN), 'utf8'));
      warnings.push('STAND-IN: track ' + t.id + (forced ? ' is forced by SW_STANDIN, so ' : ' has no readable runs/' + t.id + '/score.json, so ') + STAND_IN + ' is playing in its place (with the real painter ' + t.painter + ')');
    } else {
      const heard = Array.isArray(score.heard) ? score.heard.length : 0;
      if (heard < score.clock.phrases) warnings.push('UNFINISHED: track ' + t.id + ' score has ' + heard + ' heard phrases of ' + score.clock.phrases + ' (' + score.events.length + ' events); it may still be being played');
    }
    return { id: t.id, painterFile: t.painter, score: score, scoreFile: scoreFile, standIn: standIn,
      direction: readJson(path.join(dir, 'direction.json'), {}), timing: readJson(path.join(dir, 'timing.json'), null), warnings: warnings };
  });
}

function cacheFile(track) {
  const h = crypto.createHash('sha1').update(JSON.stringify(track.score)).digest('hex').slice(0, 12);
  return path.join(WORK, 'bake-' + track.id + '-' + h + '.json');
}
// The baked meters of a track (what the painter needs). With needAudio the track is always rendered and the
// result carries L, R and eng for the mixer; without it a bake kept from an earlier run of the same score is reused.
function bakeTrack(track, needAudio) {
  const file = cacheFile(track);
  if (!needAudio && fs.existsSync(file)) {
    const c = readJson(file, null);
    if (c && c.meters) return { baked: { fps: c.fps, nm: c.nm, scale: c.scale, meters: new Uint8Array(Buffer.from(c.meters, 'base64')) }, reports: c.reports, cached: true };
  }
  const r = bake(track.score, 48000);
  fs.mkdirSync(WORK, { recursive: true });
  for (const f of fs.readdirSync(WORK)) if (f.indexOf('bake-' + track.id + '-') === 0) fs.unlinkSync(path.join(WORK, f));
  fs.writeFileSync(file, JSON.stringify({ fps: r.baked.fps, nm: r.baked.nm, scale: r.baked.scale, meters: Buffer.from(r.baked.meters.buffer, r.baked.meters.byteOffset, r.baked.meters.length).toString('base64'), reports: r.reports }));
  return r;
}

module.exports = { ROOT, WORK, TRACKS, STAND_IN, loadTracks, bakeTrack, readJson };
