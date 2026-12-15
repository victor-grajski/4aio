// Does this instrument keep the promises the toolkit rests on?  node core/check.js <instrument dir> [quick]
// Every line says PASS or FAIL. Nothing here judges whether it sounds or looks good: only whether a room,
// a replay and a picture can rely on it. Fix every FAIL before you invite players.
const { load, startScore } = require('./instrument.js'), Core = require('./score.js'), R = require('./render.js');
const [dir, quick] = process.argv.slice(2);
if (!dir) { console.error('usage: node core/check.js <instrument dir> [quick]'); process.exit(1); }
let fails = 0; const say = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); return ok; };
let inst; try { inst = load(dir); say(true, 'loads: instrument.js gives a spec and createEngine'); } catch (e) { say(false, 'loads: ' + e.message); process.exit(1); }
const P = inst.proto, spec = inst.spec, SR = 48000, parts = P.PART_NAMES;
// a repeatable source of chance, so a failure can be reproduced
function rng(seed) { let s = seed >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// a piece played by players who only know the rules: each free part picks a random legal move
function randomPiece(seed, phrases) {
  const rnd = rng(seed), score = startScore(inst, { phrases }); let state = P.initialState(), busy = {}, refused = 0, tried = 0;
  const N = score.clock.phrases, minOver = Math.min.apply(null, spec.overChoices);
  for (let p = 0; p < N; p++) for (const part of parts) {
    if ((busy[part] || 0) > p || p + minOver > N) continue;
    if (rnd() < 0.35) continue;
    const names = Object.keys(spec.parts[part].params), over = spec.overChoices[Math.floor(rnd() * spec.overChoices.length)];
    let move;
    if (spec.parts[part].steps && rnd() < 0.3) move = { op: 'step', index: Math.floor(rnd() * spec.parts[part].steps.count), by: rnd() < 0.5 ? 1 : -1, over };
    else { const param = p < 3 && 'on' in spec.parts[part].params && state[part].on === 0 ? 'on' : names[Math.floor(rnd() * names.length)]; move = { op: 'nudge', param, by: (rnd() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd() * spec.maxBy)), over }; }
    tried++;
    const r = P.applyMove(state, part, move), tm = r.ok ? P.checkTiming(move, p, busy[part] || 0, N) : r;
    if (!r.ok || !tm.ok) { refused++; continue; }       // a random player may ask for something off the ladder; the rules must say no cleanly
    state = r.next; busy[part] = p + move.over; score.events.push({ phrase: p, agent: part, part, move, before: r.before, after: r.after });
  }
  return { score, tried, refused };
}
const N = quick ? 6 : 10, A = randomPiece(7, N);
say(A.score.events.length >= (quick ? 1 : 3), 'the rules work: random players made ' + A.score.events.length + ' legal moves in ' + N + ' phrases (' + A.refused + ' of ' + A.tried + ' tries were off the ladder and were refused cleanly)');
// the same score gives the same sound
let r1, r2;
try { r1 = R.renderScore(inst, A.score, SR); r2 = R.renderScore(inst, JSON.parse(JSON.stringify(A.score)), SR); } catch (e) { say(false, 'the engine renders a random piece: ' + e.stack); process.exit(1); }
say(R.hashOf(r1.L, r1.R) === R.hashOf(r2.L, r2.R), 'same score in, same sound out: two renders are identical (' + R.hashOf(r1.L, r1.R) + ')');
// block size does not matter
(function () {
  const eng = inst.createEngine(SR, A.score), gl = P.glidesFromScore(A.score), total = r1.L.length, L = new Float32Array(total), Rr = new Float32Array(total);
  let pos = 0, p = 0; const sizes = [128, 1, 977, 2048, 64, 4096, 31]; let k = 0;
  while (pos < total) {
    while (p < A.score.clock.phrases && pos >= eng.phraseStart(p)) eng.addPhrase(gl[p++]);
    let n = Math.min(sizes[k++ % sizes.length], total - pos); if (p < A.score.clock.phrases) n = Math.min(n, eng.phraseStart(p) - pos);
    eng.render(L.subarray(pos, pos + n), Rr.subarray(pos, pos + n), n); pos += n;
  }
  let diff = 0; for (let i = 0; i < total; i++) if (L[i] !== r1.L[i] || Rr[i] !== r1.R[i]) diff++;
  say(diff === 0, 'any block size gives the same samples (' + diff + ' of ' + total + ' differ when rendered in odd-sized pieces)');
})();
// phrase by phrase, knowing only the past, gives the same as rendering the finished score (what a live room needs)
(function () {
  const eng = inst.createEngine(SR, A.score), total = r1.L.length, L = new Float32Array(total), Rr = new Float32Array(total), n = A.score.clock.phrases; let pos = 0;
  for (let p = 0; p <= n; p++) {
    if (p < n) { const part = JSON.parse(JSON.stringify(A.score)); part.events = part.events.filter(e => e.phrase <= p); eng.addPhrase(P.glidesFromScore(part, p + 1)[p]); }
    const end = p < n ? eng.phraseStart(p + 1) : total; eng.render(L.subarray(pos, end), Rr.subarray(pos, end), end - pos); pos = end;
  }
  let diff = 0; for (let i = 0; i < total; i++) if (L[i] !== r1.L[i] || Rr[i] !== r1.R[i]) diff++;
  say(diff === 0, 'nothing looks ahead: a room that only knows the moves so far hears the same piece (' + diff + ' samples differ)');
})();
(function () {
  let peak = 0, bad = 0; for (let i = 0; i < r1.L.length; i++) { const a = Math.abs(r1.L[i]), b = Math.abs(r1.R[i]); if (!(a <= 4) || !(b <= 4)) bad++; if (a > peak) peak = a; if (b > peak) peak = b; }
  say(bad === 0, 'every sample is a finite number'); say(peak < 1, 'never clips: the loudest sample is ' + peak.toFixed(3) + ' (must stay under 1)'); say(peak > 0.01, 'makes sound: the loudest sample is ' + peak.toFixed(3));
  const last = Math.max(1, Math.floor(SR * 0.25)); let tail = 0; for (let i = r1.L.length - last; i < r1.L.length; i++) tail = Math.max(tail, Math.abs(r1.L[i]), Math.abs(r1.R[i]));
  say(tail < 0.003, 'ends in silence: the last quarter second peaks at ' + tail.toFixed(5) + ' (the tail must be long enough for everything to ring out)');
  const rep = r1.reports[0]; say(rep && typeof rep === 'object' && Object.keys(rep).length > 0 && Object.values(rep).every(v => typeof v === 'number' && isFinite(v)), 'report() gives players plain numbers: ' + JSON.stringify(rep));
  say(Array.isArray(r1.meterNames) && r1.meters.length > 0 && r1.meters.length % r1.meterNames.length === 0, 'meters: ' + r1.meterNames.length + ' named channels (' + r1.meterNames.join(', ') + ')');
})();
// every setting can be heard
(function () {
  const base = startScore(inst, { phrases: 6 }), dead = [];
  parts.forEach(part => { if ('on' in spec.parts[part].params && spec.parts[part].params.on.init === 0) base.events.push({ phrase: 0, part, move: { op: 'nudge', param: 'on', by: 1, over: Math.min.apply(null, spec.overChoices) } }); });
  const ref = R.renderScore(inst, base, SR);
  for (const part of parts) for (const param of Object.keys(spec.parts[part].params)) {
    if (param === 'on') continue;
    const d = spec.parts[part].params[param], st = P.statesFromScore(base), cur = st[2][part][param], by = cur + 1 <= d.max ? 1 : -1;
    const sc = JSON.parse(JSON.stringify(base)); sc.events.push({ phrase: 2, part, move: { op: 'nudge', param, by, over: Math.min.apply(null, spec.overChoices) } });
    const r = R.renderScore(inst, sc, SR); let diff = 0; for (let i = 0; i < r.L.length; i += 7) if (r.L[i] !== ref.L[i] || r.R[i] !== ref.R[i]) { diff++; break; }
    if (!diff) dead.push(part + '.' + param);
  }
  say(dead.length === 0, 'every setting changes the sound' + (dead.length ? ' EXCEPT ' + dead.join(', ') + ' (a setting nobody can hear is a lie to the player who holds it)' : ''));
})();
// the picture
if (!inst.Painter) console.log('NOTE no painter in this instrument: sound only');
else (function () {
  const Pn = inst.Painter, baked = R.bake(r1), data = Pn.dataFrom(A.score, baked), W = 640, H = 360, total = A.score.clock.phrases * P.phraseSeconds(A.score.clock);
  let t0 = Date.now(); const p = new Pn(W, H, data), setup = Date.now() - t0, out = new Uint8ClampedArray(W * H * 4); let ms = 0, bad = 0; const means = [];
  for (let i = 0; i < 8; i++) { t0 = process.hrtime.bigint(); p.draw(out, (i + 0.6) / 8 * total, 1); ms += Number(process.hrtime.bigint() - t0) / 1e6; let s = 0; for (let j = 0; j < out.length; j += 4) { s += out[j] + out[j + 1] + out[j + 2]; if (out[j + 3] !== 255) bad++; } means.push(s / (W * H * 3)); }
  say(setup < 4000, 'painter: setup takes ' + setup + ' ms (limit 4000)');
  say(ms / 8 < 40, 'painter: a frame at 640x360 takes ' + (ms / 8).toFixed(1) + ' ms here (limit 40)');
  say(bad === 0, 'painter: every pixel is opaque');
  say(Math.max.apply(null, means) > 14 && Math.max.apply(null, means) < 150, 'painter: neither black nor glaring (mean light over the piece: ' + means.map(m => m.toFixed(0)).join(' ') + ')');
  const a = new Uint8ClampedArray(W * H * 4), b = new Uint8ClampedArray(W * H * 4), fresh = new Pn(W, H, Pn.dataFrom(A.score, baked));
  p.draw(a, total * 0.61, 1); p.draw(b, total * 0.2, 1); p.draw(b, total * 0.9, 1); fresh.draw(b, total * 0.61, 1);
  let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  say(diff === 0, 'painter: any second can be opened directly (a fresh painter asked only for that second draws the same frame; ' + diff + ' bytes differ)');
  let ok = true; try { const live = new Pn(W, H, Pn.dataFrom(A.score, null)); live.draw(b, total * 0.5, 1); } catch (e) { ok = false; }
  say(ok, 'painter: draws from the score alone, without finished sound (needed for a live picture)');
  // nothing flashes: no frame differs from the one before by more than a small share of the light
  const w2 = 320, h2 = 180, p2 = new Pn(w2, h2, Pn.dataFrom(A.score, baked)), o = new Uint8ClampedArray(w2 * h2 * 4), prev = new Uint8ClampedArray(w2 * h2 * 4); let worst = 0, worstAt = 0;
  for (const start of (quick ? [0.3] : [0.15, 0.45, 0.75])) for (let f = 0; f < 240; f++) {
    const t = start * total + f / 30; p2.draw(o, t, 1); let la = 0, lb = 0; for (let i = 0; i < o.length; i += 4) { la += o[i] + o[i + 1] + o[i + 2]; lb += prev[i] + prev[i + 1] + prev[i + 2]; }
    if (f) { const j = Math.abs(la - lb) / (lb + 4 * w2 * h2 * 3); if (j > worst) { worst = j; worstAt = t; } } prev.set(o);
  }
  say(worst < 0.06, 'painter: nothing flashes (the largest jump in light between two frames is ' + (worst * 100).toFixed(1) + '%, at ' + worstAt.toFixed(1) + ' s; limit 6%)');
  // every part shows
  const hidden = [];
  for (const part of parts) {
    if (!('on' in spec.parts[part].params)) continue;
    const sc = startScore(inst, { phrases: 4 }); sc.events.push({ phrase: 0, part, move: { op: 'nudge', param: 'on', by: 1, over: Math.min.apply(null, spec.overChoices) } });
    const off = startScore(inst, { phrases: 4 }), pa = new Pn(w2, h2, Pn.dataFrom(sc, null)), pb = new Pn(w2, h2, Pn.dataFrom(off, null)), fa = new Uint8ClampedArray(w2 * h2 * 4), fb = new Uint8ClampedArray(w2 * h2 * 4);
    let d = 0; for (const fr of [0.6, 0.8, 0.95]) { const t = fr * 4 * P.phraseSeconds(sc.clock); pa.draw(fa, t, 1); pb.draw(fb, t, 1); for (let i = 0; i < fa.length; i += 4) d += Math.abs(fa[i] - fb[i]) + Math.abs(fa[i + 1] - fb[i + 1]) + Math.abs(fa[i + 2] - fb[i + 2]); }
    if (d / (w2 * h2 * 9) < 0.3) hidden.push(part);
  }
  say(hidden.length === 0, 'painter: every part can be seen' + (hidden.length ? ' EXCEPT ' + hidden.join(', ') : ' (switching a part on changes the picture)'));
})();
console.log(fails ? '\n' + fails + ' check(s) failed.' : '\nAll checks passed. This says the instrument is dependable, not that it is good: listen and look.');
process.exit(fails ? 1 : 0);
