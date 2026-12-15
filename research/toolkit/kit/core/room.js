#!/usr/bin/env node
// The room, for any instrument. Holds the clock and the shared state, takes one move per part per phrase
// over plain HTTP, plays each phrase as soon as it is decided and tells every player what was heard.
//   node core/room.js <instrument dir> <run dir> [port]
// <run dir> may hold direction.json { name, line, sound, phrases, sees: { part: "..." }, ... }. The score is
// written to <run dir>/score.json after every phrase. This room waits for its players (turn based).
// With CLOCK=wall it never waits: a phrase is decided every phrase length (divided by SPEED, default 1),
// and a part that has not answered by then holds. That is the mode for a person listening along.
// A person can take a part over (POST /take), give it back (POST /release), ask everyone to stay where they
// are for a while (POST /linger) or say "move on" (POST /skip). Each of these is kept in the score as a moment.
// While a person holds a part, its player keeps answering; those answers are kept as shadows and not played.
const http = require('http'), fs = require('fs'), path = require('path');
const { load, startScore } = require('./instrument.js');
const [instDir, runDir, portArg] = process.argv.slice(2);
if (!instDir || !runDir) { console.log('usage: node core/room.js <instrument dir> <run dir> [port]'); process.exit(1); }
const PORT = +(portArg || 7400), OUT = path.join(runDir, 'score.json'), SR = 48000;
const ROUND_TIMEOUT_MS = +(process.env.ROUND_TIMEOUT_MS || 240000), FIRST_ROUND_TIMEOUT_MS = +(process.env.FIRST_ROUND_TIMEOUT_MS || 600000);
const WALL = process.env.CLOCK === 'wall', SPEED = +(process.env.SPEED || 1);
fs.mkdirSync(runDir, { recursive: true });
const inst = load(instDir), P = inst.proto;
let direction = {}; try { direction = JSON.parse(fs.readFileSync(path.join(runDir, 'direction.json'), 'utf8')); } catch (e) {}
const score = startScore(inst, direction);
const spec = JSON.parse(JSON.stringify(inst.spec)); spec.clock = score.clock; spec.direction = score.direction;
if (score.key) spec.key = score.key;
if (direction.sees) P.PART_NAMES.forEach(p => { if (typeof direction.sees[p] === 'string') spec.parts[p].sees = direction.sees[p].slice(0, 400); });
score.sees = P.PART_NAMES.reduce((o, p) => (o[p] = spec.parts[p].sees, o), {}); score.started = new Date().toISOString();
const PHRASE_MS = P.phraseSeconds(score.clock) * 1000 / SPEED; score.decidedAt = [];
const TOTAL = score.clock.phrases, MIN_OVER = Math.min.apply(null, spec.overChoices);
let state = P.initialState(), round = 0, pending = {}, waiters = [], timer = null;
const misses = {}, gone = {}, busy = {}, lastSeen = {}, offeredAt = {}, timing = { decisions: [], rounds: [] }; let roundStart = Date.now();
score.moments = []; score.shadows = [];
const hands = {}; let shadow = {}, lingerUntil = 0;            // hands[part] = { who, since } while a person plays that part
const WHY = { like: 'liked it and wanted to play', change: 'wanted it different' };
const clean = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
const settled = p => (pending[p] && (!hands[p] || pending[p].auto || shadow[p])) || gone[p];
const momentLine = m => 'p' + m.phrase + ': ' + (m.kind === 'take' ? 'a person took over ' + m.part + (m.why ? ' (' + WHY[m.why] + ')' : '') : m.kind === 'release' ? 'the person gave ' + m.part + ' back' + (m.why ? ' (' + WHY[m.why] + ')' : '') : m.kind === 'linger' ? 'the person asked everyone to stay where they are for ' + m.phrases + (m.phrases === 1 ? ' phrase' : ' phrases') + ' (phrase ' + m.phrase + (m.phrases > 1 ? ' to ' + (m.phrase + m.phrases - 1) : '') + ')' : 'the person said "move on"' + (m.why ? ' (' + WHY[m.why] + ')' : '')) + (m.words ? ' | says: ' + m.words : '');
const eng = inst.createEngine(SR, score), scratchL = new Float32Array(SR * 40), scratchR = new Float32Array(SR * 40);
const done = () => round >= TOTAL, T0 = Date.now();
let wallNext = Date.now() + PHRASE_MS;                         // when the phrase being decided closes (wall clock only)
const isFree = part => !done() && (busy[part] || 0) <= round && round + MIN_OVER <= TOTAL;
const heardLine = (h, p) => 'p' + p + ': ' + Object.keys(h).map(k => k + ' ' + h[k]).join('  ');

function sitrep(part) {
  const since = lastSeen[part] == null ? Math.max(0, round - 4) : Math.min(lastSeen[part], Math.max(0, round - 1)), from = Math.max(since, round - 8);   // always at least the last phrase
  const gl = P.PART_NAMES.filter(p => (busy[p] || 0) > round).map(p => {
    const e = score.events.filter(x => x.part === p && x.move.op !== 'hold').pop();
    return p + ': ' + P.moveText(e) + ', began at phrase ' + e.phrase + ', arrives at phrase ' + busy[p];
  });
  return {
    done: done(), deciding_phrase: done() ? null : round, phrases_total: TOTAL,
    your_part: part, your_state: state[part], you_are_free: isFree(part), free_again_at: busy[part] || 0, state, gliding_now: gl,
    heard: score.heard.slice(from, round).map((h, i) => heardLine(h, from + i)),
    moves: score.events.filter(e => e.phrase >= from && (e.move.op !== 'hold' || (e.note && !e.auto && !e.absent))).map(e => e.move.op === 'hold' ? 'p' + e.phrase + ' ' + e.part + ' holds and says: ' + e.note : 'p' + e.phrase + ' ' + e.part + (e.hand ? ' (played by a person)' : '') + ': ' + P.moveText(e) + (e.note ? ' | says: ' + e.note : '')),
    waiting_for: P.PART_NAMES.filter(p => !settled(p)),
    in_hands: hands[part] ? { since: hands[part].since } : null, lingering_until: lingerUntil > round ? lingerUntil : null,
    moments: score.moments.filter(m => m.phrase >= from).map(momentLine),
    not_played: score.shadows.filter(e => e.part === part && e.phrase >= from).map(e => 'p' + e.phrase + ': your ' + (e.move.op === 'hold' ? 'hold' : 'move (' + P.moveText(e) + ')') + ' was written down and not played, because ' + (e.why || 'a person was playing'))
  };
}
// can this caller (the part's player, or the person holding it) still answer for the phrase being decided?
function canAnswer(part, hand) { return isFree(part) && (hands[part] && !hand ? !shadow[part] : !pending[part]); }
function offer(part, fn) { const s = sitrep(part); lastSeen[part] = round; offeredAt[part] = Date.now(); fn(s); }
function startRound() {
  while (!done()) {
    pending = {};
    P.PART_NAMES.forEach(p => { if (!isFree(p)) pending[p] = { phrase: round, agent: p, part: p, move: { op: 'hold' }, note: (busy[p] || 0) > round ? '(gliding)' : '(too late for a glide to arrive)', auto: true }; });
    if (!WALL && P.PART_NAMES.every(settled)) { advance(); continue; }
    // on a wall clock every phrase has its own deadline, counted from the start (or from the last "move on"), so the
    // time this room spends playing and writing never makes a phrase longer than it sounds
    clearTimeout(timer); timer = setTimeout(() => { wallNext += PHRASE_MS; advance(); startRound(); }, WALL ? Math.max(0, wallNext - Date.now()) : round === 0 ? FIRST_ROUND_TIMEOUT_MS : ROUND_TIMEOUT_MS);
    break;
  }
  const ws = waiters; waiters = [];
  ws.forEach(w => { if (done() || canAnswer(w.part, w.hand)) offer(w.part, w.fn); else waiters.push(w); });
  if (done()) { console.log('the piece is over; score in ' + OUT); setTimeout(() => process.exit(0), +(process.env.LINGER_MS || 60000)).unref(); }
}
function advance() {
  clearTimeout(timer); timer = null;
  P.PART_NAMES.forEach(p => {
    const auto = pending[p] && pending[p].auto, playerAnswered = hands[p] ? !!shadow[p] : !!pending[p];
    if (!auto) { if (playerAnswered) misses[p] = 0; else { misses[p] = (misses[p] || 0) + 1; if (misses[p] >= 2) gone[p] = true; } }
    if (!pending[p]) pending[p] = { phrase: round, agent: hands[p] ? 'person' : p, part: p, move: { op: 'hold' }, note: '(no answer in time)', absent: true };
    if (hands[p]) pending[p].hand = true;
    if (shadow[p]) score.shadows.push(shadow[p]);
  });
  shadow = {};
  const evs = P.PART_NAMES.map(p => pending[p]);
  evs.forEach(e => {
    if (e.move.op !== 'hold') { const r = P.applyMove(state, e.part, e.move); if (r.ok) { state = r.next; busy[e.part] = round + e.move.over; } }
    score.events.push(e);
  });
  // play the phrase that was just decided and listen to it
  eng.addPhrase(P.glidesFromScore(score, round + 1)[round]);
  const n = eng.phraseStart(round + 1) - eng.phraseStart(round);
  eng.render(scratchL.subarray(0, n), scratchR.subarray(0, n), n);
  const h = eng.report(); score.heard.push(h);
  console.log('phrase', round, evs.filter(e => e.move.op !== 'hold').map(e => e.part + ' ' + P.moveText(e)).join(' | ') || '(all hold)');
  timing.rounds.push({ phrase: round, ms: Date.now() - roundStart, movers: evs.filter(e => !e.auto && !e.absent).length }); roundStart = Date.now();
  score.decidedAt.push(Date.now() - T0);
  round++; pending = {};
  fs.writeFileSync(OUT, JSON.stringify(score, null, 1)); fs.writeFileSync(path.join(runDir, 'timing.json'), JSON.stringify(timing));
}
function send(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); }
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/protocol') return send(res, 200, spec);
  if (req.method === 'GET' && url.pathname === '/sitrep') {   // answers at once if the part can move now, otherwise when it next can
    const part = url.searchParams.get('part');
    if (!spec.parts[part]) return send(res, 400, { error: 'unknown part. Parts: ' + P.PART_NAMES.join(', ') });
    const hand = url.searchParams.get('hand') === '1';
    if (url.searchParams.get('now') === '1') return send(res, 200, sitrep(part));     // answer at once, free or not (for callers that cannot wait)
    if (done() || canAnswer(part, hand)) return offer(part, s => send(res, 200, s));
    return waiters.push({ part, hand, fn: s => send(res, 200, s) });
  }
  if (req.method === 'POST' && url.pathname === '/move') {
    let body = ''; req.on('data', d => { body += d; if (body.length > 4000) req.destroy(); }); req.on('end', () => {
      let m; try { m = JSON.parse(body); } catch (e) { return send(res, 400, { error: 'body must be JSON' }); }
      const part = m.part;
      if (!spec.parts[part]) return send(res, 400, { error: 'unknown part. Parts: ' + P.PART_NAMES.join(', ') });
      if (done()) return send(res, 200, sitrep(part));
      if (m.phrase !== round) return send(res, 409, { error: 'the room is deciding phrase ' + round + ', not ' + m.phrase });
      const hand = !!m.hand;                                          // true when the person holding the part is the one moving
      if (hand && !hands[part]) return send(res, 409, { error: 'part ' + part + ' is not in a person\'s hands. POST /take first.' });
      if (pending[part] && pending[part].auto) return send(res, 409, { error: 'part ' + part + ' cannot move in phrase ' + round + ': ' + pending[part].note });
      if (hands[part] && !hand ? shadow[part] : pending[part]) return send(res, 409, { error: 'part ' + part + ' already answered for phrase ' + round });
      const r = P.applyMove(state, part, m.move);
      if (!r.ok) return send(res, 422, { error: r.error, your_state: state[part] });
      const tm = P.checkTiming(m.move, round, busy[part] || 0, TOTAL);
      if (!tm.ok) return send(res, 422, { error: tm.error, your_state: state[part] });
      if (!hand) gone[part] = false;
      if (offeredAt[part] && !hand) timing.decisions.push({ phrase: round, part, ms: Date.now() - offeredAt[part] });
      const ev = { phrase: round, agent: hand ? 'person' : clean(m.agent || part, 40), part, move: m.move, before: r.before, after: r.after, note: clean(m.note, 200) };
      if (hand) ev.hand = true;
      let kept = false;                                                // true when the move is written down but not played
      if (hands[part] && !hand) { shadow[part] = ev; ev.why = 'a person holds this part'; kept = true; }
      else if (!hand && lingerUntil > round && m.move.op !== 'hold') { shadow[part] = Object.assign({}, ev, { why: 'the person asked everyone to stay' }); pending[part] = { phrase: round, agent: ev.agent, part, move: { op: 'hold' }, note: '(staying, as the person asked)' }; kept = true; }
      else pending[part] = ev;
      if (m.wait === false) send(res, 200, { ok: true, shadow: kept });   // a caller that cannot wait for the next phrase
      else waiters.push({ part, hand, fn: s => send(res, 200, s) });
      if (!WALL && P.PART_NAMES.every(settled)) { advance(); startRound(); }
    });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/desk') {        // everything a person's desk needs, answered at once
    return send(res, 200, { clock_kind: WALL ? 'wall' : 'turns', speed: SPEED, room_ms: Date.now() - T0, done: done(), deciding_phrase: done() ? null : round, phrases_total: TOTAL, state, hands, lingering_until: lingerUntil > round ? lingerUntil : null,
      free: P.PART_NAMES.filter(p => isFree(p)), waiting_for: P.PART_NAMES.filter(p => !settled(p)), answered: P.PART_NAMES.filter(p => pending[p] && !pending[p].auto), score });
  }
  if (req.method === 'POST' && ['/take', '/release', '/linger', '/skip'].includes(url.pathname)) {
    let body = ''; req.on('data', d => { body += d; if (body.length > 4000) req.destroy(); }); req.on('end', () => {
      let m; try { m = JSON.parse(body || '{}'); } catch (e) { return send(res, 400, { error: 'body must be JSON' }); }
      const kind = url.pathname.slice(1), why = WHY[m.why] ? m.why : null, words = clean(m.words, 200);
      if (done()) return send(res, 409, { error: 'the piece is over' });
      const mom = { kind, phrase: round, why, words, state: JSON.parse(JSON.stringify(state)), heard: score.heard[round - 1] || null };
      if (kind === 'take' || kind === 'release') {
        const part = m.part; if (!spec.parts[part]) return send(res, 400, { error: 'unknown part. Parts: ' + P.PART_NAMES.join(', ') });
        if (kind === 'take') {
          if (hands[part]) return send(res, 409, { error: part + ' is already in a person\'s hands' });
          hands[part] = { since: round };
          if (pending[part] && !pending[part].auto) { shadow[part] = Object.assign(pending[part], { why: 'a person holds this part' }); delete pending[part]; }   // the player had already answered: that answer becomes the shadow
        } else {
          if (!hands[part]) return send(res, 409, { error: part + ' is not in a person\'s hands' });
          mom.since = hands[part].since;
          if (pending[part] && pending[part].auto) { /* gliding: nothing to settle */ }
          else if (shadow[part] && !pending[part]) { pending[part] = shadow[part]; delete pending[part].why; delete shadow[part]; }   // given back before the person moved: the player's answer is played after all
          delete hands[part];
        }
        mom.part = part;
      }
      if (kind === 'linger') {
        mom.phrases = Math.max(1, Math.min(8, parseInt(m.phrases, 10) || 2)); lingerUntil = round + mom.phrases;
        P.PART_NAMES.forEach(p => {                                      // moves already made for this phrase stay too: they become shadows
          const e = pending[p]; if (!e || e.auto || e.hand || e.move.op === 'hold') return;
          shadow[p] = Object.assign({}, e, { why: 'the person asked everyone to stay' }); pending[p] = { phrase: round, agent: e.agent, part: p, move: { op: 'hold' }, note: '(staying, as the person asked)' };
        });
      }
      if (kind === 'skip') { mom.phrase = Math.max(0, round - 1); if (typeof m.at === 'number' && m.at >= 0 && m.at <= 1) mom.at = Math.round(m.at * 1000) / 1000; }
      score.moments.push(mom); fs.writeFileSync(OUT, JSON.stringify(score, null, 1));
      console.log(momentLine(mom));
      send(res, 200, { ok: true, moment: momentLine(mom) });
      if (!done() && (WALL ? kind === 'skip' : P.PART_NAMES.every(settled))) { wallNext = Date.now() + PHRASE_MS; advance(); startRound(); }   // on a wall clock, "move on" closes the phrase now
      else { const ws = waiters; waiters = []; ws.forEach(w => { if (canAnswer(w.part, w.hand)) offer(w.part, w.fn); else waiters.push(w); }); }
    });
    return;
  }
  send(res, 404, { error: 'not found. Try GET /protocol, GET /sitrep?part=NAME, POST /move, GET /desk, POST /take /release /linger /skip' });
}).listen(PORT, '127.0.0.1', () => { wallNext = Date.now() + PHRASE_MS; console.log('room on port ' + PORT + ' playing ' + spec.version + ', ' + TOTAL + ' phrases, parts: ' + P.PART_NAMES.join(', ')); startRound(); });
