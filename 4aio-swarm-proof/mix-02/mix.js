// Blend rendered tracks into one continuous mix: tops cross slowly, the low end is handed over.
// Usage: node mix.js <config.json> <outDir>
//   config: { "phrasesPerTrack": 20, "overlap": 6, "tracks": [ { "id": "a", "score": "runs/a/score.json" }, ... ] }
//   writes <outDir>/mix.wav, mix.mp3, mix-report.json
// Module: mixTracks(scores, { phrasesPerTrack, overlap }) -> { L, R, report }
'use strict';
const fs = require('fs'), path = require('path');
const { renderScore, writeWav } = require('./render.js');

const SR = 48000;
const XOVER_HZ = 200;            // low / high split of every deck
const KNEE = 0.7;                // mix bus soft knee
const Q_CHOICES = [1, 1.25, 1.5, 2];
const LOW_MATCH_DB = 6;          // low bands "matched" when within this many dB
const DB_FLOOR = -120;
const HALF_PI = Math.PI / 2;

// ---------- crossover: 4th order Linkwitz-Riley = two cascaded 2nd order Butterworth sections ----------
function butter2(kind, fc, sr) {
  const w = 2 * Math.PI * fc / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2), a0 = 1 + al;
  const b = kind === 'low' ? [(1 - cs) / 2, 1 - cs, (1 - cs) / 2] : [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2];
  return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: -2 * cs / a0, a2: (1 - al) / a0 };
}
function lr4(kind, x, sr, fc) {
  const c = butter2(kind, fc == null ? XOVER_HZ : fc, sr), b0 = c.b0, b1 = c.b1, b2 = c.b2, a1 = c.a1, a2 = c.a2;
  const n = x.length, out = new Float32Array(n);
  let s1 = 0, s2 = 0, t1 = 0, t2 = 0;
  for (let i = 0; i < n; i++) {
    const x0 = x[i];
    const y1 = b0 * x0 + s1; s1 = b1 * x0 - a1 * y1 + s2; s2 = b2 * x0 - a2 * y1;
    const y2 = b0 * y1 + t1; t1 = b1 * y1 - a1 * y2 + t2; t2 = b2 * y1 - a2 * y2;
    out[i] = y2;
  }
  return out;
}
function splitBands(x, sr, fc) { return { low: lr4('low', x, sr, fc), high: lr4('high', x, sr, fc) }; }

// ---------- gains ----------
function smoothstep(x) { return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); }
function powq(x, q) { return q === 1 ? x : q === 2 ? x * x : Math.pow(x, q); }
// Gains of one deck at mix sample n: out[0] = low band, out[1] = high band.
// deck.inTr / deck.outTr are the transitions in which the deck comes in / goes out (or null):
// { start, end (mix samples), overlap (phrases), q, swapCentre }.
function deckGains(deck, n, out) {
  let gl = 1, gh = 1;
  const a = deck.inTr, b = deck.outTr;
  if (a && n < a.end) {
    const u = (n - a.start) / (a.end - a.start) * a.overlap;
    gh *= powq(Math.sin(HALF_PI * smoothstep(u / a.overlap)), a.q);
    gl *= smoothstep(u - (a.swapCentre - 0.5));
  }
  if (b && n >= b.start) {
    if (n >= b.end) { gl = 0; gh = 0; }
    else {
      const u = (n - b.start) / (b.end - b.start) * b.overlap;
      gh *= powq(Math.cos(HALF_PI * smoothstep(u / b.overlap)), b.q);
      gl *= 1 - smoothstep(u - (b.swapCentre - 0.5));
    }
  }
  out[0] = gl; out[1] = gh;
}

function db(meanSquare) { return meanSquare > 1e-12 ? Math.max(DB_FLOOR, 10 * Math.log10(meanSquare)) : DB_FLOOR; }
function r2(x) { return Math.round(x * 100) / 100; }
function isRendered(x) { return x && x.L instanceof Float32Array && x.R instanceof Float32Array && x.eng; }

// ---------- the mix ----------
// scores: array of score objects (or already rendered { L, R, eng }, which are left untouched).
// opts: { phrasesPerTrack = 20, overlap = 6, ids, log,
//         q (optional: force q, one number or one per transition, instead of choosing it),
//         solo (debug: only this deck reaches the bus) }
function mixTracks(scores, opts) {
  opts = opts || {};
  const sr = SR, ppt = opts.phrasesPerTrack == null ? 20 : opts.phrasesPerTrack, ov = opts.overlap == null ? 6 : opts.overlap;
  const log = opts.log || function () {}, solo = opts.solo == null ? -1 : opts.solo;
  if (!Array.isArray(scores) || !scores.length) throw new Error('mixTracks: no tracks');
  if (!(Number.isInteger(ppt) && Number.isInteger(ov) && ov >= 3 && ppt >= 2 * ov)) {
    throw new Error('mixTracks: need whole numbers with overlap >= 3 and phrasesPerTrack >= 2 * overlap');
  }
  const N = scores.length, step = ppt - ov, cMax = Math.min(5, ov - 1), cDefault = Math.min(4, cMax);
  const ids = scores.map(function (s, k) { return String((opts.ids && opts.ids[k] != null) ? opts.ids[k] : (s && s.id != null ? s.id : k)); });

  let clock = null;   // { stepLen, stepsPerPhrase, barsPerPhrase } shared by every deck
  function pStart(p) { return Math.round(p * clock.stepsPerPhrase * clock.stepLen); }
  function barStart(b) { return Math.round(b * clock.stepsPerPhrase / clock.barsPerPhrase * clock.stepLen); }

  function prepareDeck(k) {
    const t0 = Date.now();
    let r = isRendered(scores[k]) ? scores[k] : renderScore(scores[k], sr);
    const eng = r.eng, c = { stepLen: eng.stepLen, stepsPerPhrase: eng.stepsPerPhrase, barsPerPhrase: eng.clock.barsPerPhrase };
    if (eng.sr !== sr) throw new Error('track ' + ids[k] + ': rendered at ' + eng.sr + ' Hz, need ' + sr);
    if (eng.totalPhrases !== ppt) throw new Error('track ' + ids[k] + ': has ' + eng.totalPhrases + ' phrases, config says ' + ppt);
    if (!clock) clock = c;
    else if (Math.abs(c.stepLen - clock.stepLen) > 1e-9 || c.stepsPerPhrase !== clock.stepsPerPhrase || c.barsPerPhrase !== clock.barsPerPhrase) {
      throw new Error('track ' + ids[k] + ': clock differs from the first track (tempo or phrase length)');
    }
    const len = r.L.length, bl = splitBands(r.L, sr), br = splitBands(r.R, sr);
    r = null;                                    // the full band render is no longer needed
    log('deck ' + k + ' (' + ids[k] + ') ready in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    return { k: k, id: ids[k], start: pStart(k * step), len: len, lowL: bl.low, lowR: br.low, highL: bl.high, highR: br.high, inTr: null, outTr: null };
  }

  // Decide q and the low swap centre for the transition prev -> cur, from the audio itself.
  function decide(prev, cur) {
    const S = cur.k * step, t0 = pStart(S), t1 = pStart(S + ov), span = t1 - t0;
    // low band RMS (mono sum) of each deck, ungained, for every phrase of the overlap
    const outDb = [], inDb = [];
    for (let j = 0; j < ov; j++) {
      const a = pStart(S + j), b = pStart(S + j + 1);
      let so = 0, si = 0;
      for (let n = a; n < b; n++) {
        const io = n - prev.start, ii = n - cur.start;
        const o = 0.5 * (prev.lowL[io] + prev.lowR[io]), c = 0.5 * (cur.lowL[ii] + cur.lowR[ii]);
        so += o * o; si += c * c;
      }
      outDb.push(db(so / (b - a))); inDb.push(db(si / (b - a)));
    }
    let c = cDefault;
    for (let j = 2; j <= cMax; j++) if (Math.abs(inDb[j] - outDb[j]) <= LOW_MATCH_DB) { c = j; break; }

    // q: bar levels of the summed high band from the bar before the overlap to the bar after it
    const bpp = clock.barsPerPhrase, b0 = S * bpp - 1, nb = ov * bpp + 2, nq = Q_CHOICES.length;
    const sums = []; for (let i = 0; i < nq; i++) sums.push(new Float64Array(nb));
    const g = new Float64Array(2);
    for (let bi = 0; bi < nb; bi++) {
      const a = barStart(b0 + bi), b = barStart(b0 + bi + 1);
      for (let n = a; n < b; n++) {
        const io = n - prev.start, ii = n - cur.start;
        if (n < t0) {                             // outgoing deck alone (prev.outTr is not set yet)
          deckGains(prev, n, g);
          const m = 0.5 * g[1] * (prev.highL[io] + prev.highR[io]), mm = m * m;
          for (let i = 0; i < nq; i++) sums[i][bi] += mm;
        } else if (n >= t1) {                     // incoming deck alone
          const m = 0.5 * (cur.highL[ii] + cur.highR[ii]), mm = m * m;
          for (let i = 0; i < nq; i++) sums[i][bi] += mm;
        } else {
          const s = HALF_PI * smoothstep((n - t0) / span), sn = Math.sin(s), cs = Math.cos(s);
          const o = 0.5 * (prev.highL[io] + prev.highR[io]), c2 = 0.5 * (cur.highL[ii] + cur.highR[ii]);
          for (let i = 0; i < nq; i++) {
            const q = Q_CHOICES[i], m = powq(cs, q) * o + powq(sn, q) * c2;
            sums[i][bi] += m * m;
          }
        }
      }
      for (let i = 0; i < nq; i++) sums[i][bi] = db(sums[i][bi] / (b - a));
    }
    const cand = [];
    let best = 0;
    for (let i = 0; i < nq; i++) {
      let mx = 0, at = 0;
      for (let bi = 1; bi < nb; bi++) { const d = Math.abs(sums[i][bi] - sums[i][bi - 1]); if (d > mx) { mx = d; at = b0 + bi; } }
      // deepest sag of the bar levels below the straight line from the bar before to the bar after
      let sag = 0;
      for (let bi = 1; bi < nb - 1; bi++) {
        const d = sums[i][0] + (sums[i][nb - 1] - sums[i][0]) * bi / (nb - 1) - sums[i][bi];
        if (d > sag) sag = d;
      }
      cand.push({ q: Q_CHOICES[i], largestStepDb: r2(mx), atBar: at, sagDb: r2(sag), raw: mx });
      if (mx < cand[best].raw) best = i;
    }
    const forced = Array.isArray(opts.q) ? opts.q[cur.k - 1] : opts.q;
    if (forced != null && !(forced > 0 && isFinite(forced))) throw new Error('mixTracks: q must be a positive number');
    const tr = { start: t0, end: t1, overlap: ov, q: forced != null ? forced : Q_CHOICES[best], swapCentre: c };
    const rep = {
      from: prev.id, to: cur.id, startPhrase: S, q: tr.q, swapCentre: c,
      lowRmsDb: { outgoing: outDb.map(r2), incoming: inDb.map(r2) },
      endPhrase: S + ov, startSample: t0, endSample: t1,
      qCandidates: cand.map(function (x) { return { q: x.q, largestStepDb: x.largestStepDb, atBar: x.atBar, sagDb: x.sagDb }; })
    };
    if (forced != null) rep.qForced = true;
    return { tr: tr, rep: rep };
  }

  // Add one deck to the bus with its per sample gains. Returns the largest gain used after its overlap ended.
  function addDeck(deck, mixL, mixR) {
    const a = deck.inTr, b = deck.outTr, g = new Float64Array(2), start = deck.start;
    const len = Math.min(deck.len, mixL.length - start), silentFrom = b ? b.end : Infinity;
    const lowL = deck.lowL, lowR = deck.lowR, highL = deck.highL, highR = deck.highR;
    let maxAfter = 0;
    for (let i = 0; i < len; i++) {
      const n = start + i;
      if ((!a || n >= a.end) && (!b || n < b.start)) {       // outside overlaps: gain 1
        mixL[n] += lowL[i] + highL[i]; mixR[n] += lowR[i] + highR[i];
        continue;
      }
      deckGains(deck, n, g);
      const gl = g[0], gh = g[1];
      if (n >= silentFrom) { if (gl > maxAfter) maxAfter = gl; if (gh > maxAfter) maxAfter = gh; }
      if (gl === 0 && gh === 0) continue;
      mixL[n] += gl * lowL[i] + gh * highL[i]; mixR[n] += gl * lowR[i] + gh * highR[i];
    }
    return maxAfter;
  }

  const tracksRep = [], transRep = [];
  let prev = prepareDeck(0);
  const deckLen = prev.len, total = pStart((N - 1) * step) + deckLen;
  const L = new Float32Array(total), R = new Float32Array(total);
  function finish(deck) {
    const maxAfter = (solo < 0 || solo === deck.k) ? addDeck(deck, L, R) : 0;
    tracksRep.push({
      id: deck.id, startPhrase: deck.k * step, startSample: deck.start,
      silentFromPhrase: deck.outTr ? deck.k * step + ppt : null, silentFromSample: deck.outTr ? deck.outTr.end : null,
      largestGainAfterOverlap: maxAfter
    });
  }
  for (let k = 1; k < N; k++) {
    const cur = prepareDeck(k);
    if (cur.len !== deckLen) throw new Error('track ' + ids[k] + ': length differs from the first track');
    const d = decide(prev, cur);
    prev.outTr = d.tr; cur.inTr = d.tr; transRep.push(d.rep);
    log('transition ' + prev.id + ' -> ' + cur.id + ': q ' + d.tr.q + ', low swap at phrase ' + d.tr.swapCentre);
    finish(prev);
    prev = cur;                                   // the outgoing deck's bands are freed here
  }
  finish(prev); prev = null;

  // mix bus: soft knee limiter, then measure the finished mix bar by bar (mono sum, full / low / high)
  const lp = butter2('low', XOVER_HZ, sr), hp = butter2('high', XOVER_HZ, sr);
  let ls1 = 0, ls2 = 0, lt1 = 0, lt2 = 0, hs1 = 0, hs2 = 0, ht1 = 0, ht2 = 0;
  let peak = 0, above = 0, nonFinite = 0;
  const bars = [];
  for (let b = 0; barStart(b) < total; b++) {
    const a = barStart(b), e = Math.min(total, barStart(b + 1));
    let sf = 0, sl = 0, sh = 0;
    for (let n = a; n < e; n++) {
      let x = L[n], y = R[n];
      if (x - x !== 0 || y - y !== 0) { nonFinite += (x - x !== 0 ? 1 : 0) + (y - y !== 0 ? 1 : 0); continue; }   // NaN or infinite: counted, left as is
      let ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
      if (ax > KNEE) { above++; ax = KNEE + (1 - KNEE) * Math.tanh((ax - KNEE) / (1 - KNEE)); x = x < 0 ? -ax : ax; L[n] = x; }
      if (ay > KNEE) { above++; ay = KNEE + (1 - KNEE) * Math.tanh((ay - KNEE) / (1 - KNEE)); y = y < 0 ? -ay : ay; R[n] = y; }
      if (ax > peak) peak = ax;
      if (ay > peak) peak = ay;
      const m = 0.5 * (L[n] + R[n]);
      let y1 = lp.b0 * m + ls1; ls1 = lp.b1 * m - lp.a1 * y1 + ls2; ls2 = lp.b2 * m - lp.a2 * y1;
      const lo = lp.b0 * y1 + lt1; lt1 = lp.b1 * y1 - lp.a1 * lo + lt2; lt2 = lp.b2 * y1 - lp.a2 * lo;
      y1 = hp.b0 * m + hs1; hs1 = hp.b1 * m - hp.a1 * y1 + hs2; hs2 = hp.b2 * m - hp.a2 * y1;
      const hi = hp.b0 * y1 + ht1; ht1 = hp.b1 * y1 - hp.a1 * hi + ht2; ht2 = hp.b2 * y1 - hp.a2 * hi;
      sf += m * m; sl += lo * lo; sh += hi * hi;
    }
    bars.push({ full: r2(db(sf / (e - a))), low: r2(db(sl / (e - a))), high: r2(db(sh / (e - a))) });
  }
  const largest = { full: 0, low: 0, high: 0, atBar: { full: null, low: null, high: null } };
  for (let b = 9; b < bars.length - 16; b++) {     // ignoring the first 8 bars and the last 16
    for (const band of ['full', 'low', 'high']) {
      const d = Math.abs(bars[b][band] - bars[b - 1][band]);
      if (d > largest[band]) { largest[band] = r2(d); largest.atBar[band] = b; }
    }
  }
  const report = {
    sr: sr, phraseSamples: clock.stepsPerPhrase * clock.stepLen, totalSamples: total, seconds: r2(total / sr),
    tracks: tracksRep, transitions: transRep, bars: bars, largestBarStepDb: largest,
    peak: Math.round(peak * 1e5) / 1e5, kneeShare: Math.round(above / (2 * total) * 1e6) / 1e6, nonFinite: nonFinite,
    barSamples: clock.stepsPerPhrase / clock.barsPerPhrase * clock.stepLen, barsPerPhrase: clock.barsPerPhrase,
    phrasesPerTrack: ppt, overlap: ov, totalPhrases: (N - 1) * step + ppt, crossoverHz: XOVER_HZ, knee: KNEE
  };
  if (solo >= 0) report.solo = solo;
  return { L: L, R: R, report: report };
}

module.exports = { mixTracks, splitBands, lr4, butter2, deckGains, smoothstep };

if (require.main === module) {
  const cfgPath = process.argv[2], outDir = process.argv[3];
  if (!cfgPath || !outDir) { console.error('usage: node mix.js <config.json> <outDir>'); process.exit(2); }
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  // score paths: absolute, else relative to the working directory, the config's folder, or this script's folder
  function find(p) {
    const tries = path.isAbsolute(p) ? [p] : [path.resolve(p), path.resolve(path.dirname(cfgPath), p), path.resolve(__dirname, p)];
    for (const t of tries) if (fs.existsSync(t)) return t;
    throw new Error('score not found: ' + p);
  }
  const t0 = Date.now();
  const scores = cfg.tracks.map(function (t) { return JSON.parse(fs.readFileSync(find(t.score), 'utf8')); });
  const out = mixTracks(scores, {
    phrasesPerTrack: cfg.phrasesPerTrack, overlap: cfg.overlap, q: cfg.q,
    ids: cfg.tracks.map(function (t, k) { return t.id == null ? k : t.id; }), log: function (s) { console.log(s); }
  });
  fs.mkdirSync(outDir, { recursive: true });
  writeWav(path.join(outDir, 'mix.wav'), out.L, out.R, out.report.sr);
  out.L = null; out.R = null;
  let failed = false;
  try {
    require('child_process').execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', 'mix.wav', '-codec:a', 'libmp3lame', '-b:a', '192k', 'mix.mp3'], { cwd: outDir, stdio: 'inherit' });
  } catch (e) { failed = true; out.report.mp3Error = String(e.message || e).slice(0, 200); console.error('mp3 encode failed'); }
  fs.writeFileSync(path.join(outDir, 'mix-report.json'), JSON.stringify(out.report));
  const r = out.report;
  console.log('mixed ' + r.tracks.length + ' tracks, ' + r.seconds + ' s, peak ' + r.peak + ', knee share ' + r.kneeShare +
    ', non-finite ' + r.nonFinite + ', in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  if (failed || r.nonFinite) process.exit(1);
}
