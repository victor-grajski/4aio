// The room (protocol 0.4): holds the clock and the shared state, accepts moves over HTTP, renders
// each phrase as soon as it is decided and tells every agent what was heard. A part that is
// gliding holds automatically, and its agent is called back when the glide has arrived.
// node room.js <port> <runDir>     runDir may hold direction.json { name, line, dialect, sees }; the score is written there
const http = require('http'), fs = require('fs');
const P = require('./src/protocol.js');
const { Engine } = require('./src/audio.js');
const PORT = +(process.argv[2] || 7334), DIR = process.argv[3] || '.', OUT = DIR + '/score.json';
let direction = {}; try { direction = JSON.parse(fs.readFileSync(DIR + '/direction.json', 'utf8')); } catch (e) {}
const dialect = P.normDialect(direction.dialect);
const spec = JSON.parse(JSON.stringify(P.SPEC)); spec.clock = P.clockFor(dialect, direction.phrases); spec.key = P.keyFor(dialect); spec.dialect = dialect; spec.direction = { name: direction.name || '', line: direction.line || '', sound: direction.sound || '' };
if (direction.sees) P.PART_NAMES.forEach(p => { if (typeof direction.sees[p] === 'string') spec.parts[p].sees = direction.sees[p].slice(0, 400); });
const timing = { decisions: [], rounds: [] }; const offeredAt = {}; let roundStart = Date.now();
const ROUND_TIMEOUT_MS = 240000, FIRST_ROUND_TIMEOUT_MS = 600000, SR = 48000;
const mixNote = direction.mix && typeof direction.mix.note === 'string' ? direction.mix.note.slice(0, 900) : ''; spec.mix_note = mixNote;
const clock = spec.clock, TOTAL = clock.phrases, MIN_OVER = Math.min.apply(null, P.SPEC.overChoices);
let state = P.initialState();
// 0.4 rules, from the listener's notes on mix 01: a texture visits a track once, briefly, in the stretch
// where the track is heard alone; a line's pattern is fixed before the line is first heard.
const RULES = direction.rules || {}, TR = RULES.texture || null, LR = RULES.line || null, NOISE_KINDS = [0, 3, 5];
if (TR && Array.isArray(TR.kinds) && TR.kinds.length) state.texture.kind = TR.kinds[0];
let texStart = -1, texUsed = false, lineStarted = false;
function ruleCheck(part, move, ph) {
  if (move.op === 'hold') return null;
  if (part === 'texture' && TR) {
    const t = state.texture, isOn = t.on === 1;
    if (move.op === 'nudge' && move.param === 'on' && move.by > 0) {
      if (texUsed) return 'the texture has had its one visit in this track and stays out now';
      if (ph < TR.onFrom || ph > TR.onTo) return 'the texture may start its one visit only in phrases ' + TR.onFrom + ' to ' + TR.onTo + ' (the track comes in and goes out without it)';
      if (move.over !== 2) return 'the texture fades in over 2 phrases';
      return null;
    }
    if (isOn && move.over !== 2) return 'while the texture is sounding its moves take 2 phrases';
    if (move.op === 'nudge' && move.param === 'kind') {
      const k = t.kind + move.by;
      if (TR.kinds.indexOf(k) < 0) return 'this track may use only these kinds: ' + TR.kinds.join(', ') + ' (kind is at ' + t.kind + ')';
      if (isOn && (NOISE_KINDS.indexOf(k) >= 0 || NOISE_KINDS.indexOf(t.kind) >= 0)) return 'a noise kind (air, tide, swell) cannot be crossed into or out of while the texture is sounding';
    }
    if (move.op === 'nudge' && move.param === 'level' && t.level + move.by > TR.maxLevel) return 'texture level may not go above ' + TR.maxLevel;
  }
  if (part === 'line' && LR) {
    if (move.op === 'step' || (move.op === 'nudge' && move.param === 'length')) { if (lineStarted) return 'the pattern (steps and length) is fixed once the line has started to fade in; only its tone, echo and level may move now'; }
    if (move.op === 'nudge' && move.param === 'on' && move.by > 0 && ph < LR.onFrom) return 'the line may start to fade in from phrase ' + LR.onFrom + ' on (before that the previous track\'s line is still sounding: one lead at a time)';
  }
  return null;
}
function ruleNote(part, move, ph) {
  if (part === 'texture' && move.op === 'nudge' && move.param === 'on') { if (move.by > 0) { texStart = ph; texUsed = true; } }
  if (part === 'line' && move.op === 'nudge' && move.param === 'on' && move.by > 0) lineStarted = true;
}
// A replay room: the parts not listed as live play back their moves and words from an earlier score.
const REPLAY = direction.replay || null, OLD = REPLAY ? JSON.parse(fs.readFileSync(REPLAY.score, 'utf8')) : null;
const isLive = p => !REPLAY || REPLAY.live.indexOf(p) >= 0;
const score = { version: P.SPEC.version, clock, key: spec.key, dialect, direction: spec.direction, mix: direction.mix || null, sees: P.PART_NAMES.reduce((o, p) => (o[p] = spec.parts[p].sees, o), {}), initial: P.cloneState(state), events: [], heard: [], started: new Date().toISOString() };
let round = 0;                 // the phrase now being decided
let pending = {};              // part -> event for this round
let waiters = [];              // { part, fn }: long-polls waiting for the part's next free round
let timer = null; const misses = {}, gone = {}, busy = {}, lastSeen = {};
const eng = new Engine(SR, score); eng.totalPhrases = TOTAL; eng.setGlides([]); eng.reset(0);
const scratchL = new Float32Array(SR * 16), scratchR = new Float32Array(SR * 16);
const done = () => round >= TOTAL;
const isFree = part => !done() && (busy[part] || 0) <= round && round + MIN_OVER <= TOTAL;
const heardLine = (h, p) => 'p' + p + ': kick ' + h.kick + ' bass ' + h.bass + ' hats ' + h.hats + ' perc ' + h.perc + ' line ' + h.line + ' pad ' + h.pad + ' texture ' + h.texture + ' | low ' + h.low + ' mid ' + h.mid + ' high ' + h.high + ' | master ' + h.master + ' softClip ' + h.softClippedShare;

function sitrep(part) {
  const since = lastSeen[part] == null ? Math.max(0, round - 4) : lastSeen[part];
  const from = Math.max(since, round - 8);
  const gl = P.PART_NAMES.filter(p => (busy[p] || 0) > round).map(p => {
    const e = score.events.filter(x => x.part === p && x.move.op !== 'hold').pop();
    return p + ': ' + P.moveText(e) + ', began at phrase ' + e.phrase + ', arrives at phrase ' + busy[p];
  });
  return {
    done: done(), deciding_phrase: done() ? null : round, phrases_total: TOTAL, mix_note: mixNote,
    your_part: part, your_state: state[part], you_are_free: isFree(part), free_again_at: busy[part] || 0, state,
    gliding_now: gl,
    heard: score.heard.slice(from, round).map((h, i) => heardLine(h, from + i)),
    moves: score.events.filter(e => e.phrase >= from && (e.move.op !== 'hold' || (e.note && !e.auto && !e.absent))).map(e => e.move.op === 'hold' ? 'p' + e.phrase + ' ' + e.part + ' holds and says: ' + e.note : 'p' + e.phrase + ' ' + e.part + ': ' + P.moveText(e) + (e.note ? ' — ' + e.note : '')),
    waiting_for: P.PART_NAMES.filter(p => !pending[p] && !gone[p])
  };
}
function startRound() {
  while (!done()) {
    pending = {};
    P.PART_NAMES.forEach(p => {
      if (!isLive(p)) { const o = OLD.events.find(e => e.part === p && e.phrase === round); pending[p] = o ? Object.assign({}, o, { replayed: true }) : { phrase: round, agent: p, part: p, move: { op: 'hold' }, note: '', auto: true, replayed: true }; return; }
      if (!isFree(p)) { pending[p] = { phrase: round, agent: p, part: p, move: { op: 'hold' }, note: (busy[p] || 0) > round ? '(gliding)' : '(too late for a glide to arrive)', auto: true }; return; }
      if (p === 'texture' && TR && state.texture.on === 1 && texStart >= 0 && round >= texStart + 4)
        pending[p] = { phrase: round, agent: 'room', part: p, move: { op: 'nudge', param: 'on', by: -1, over: 2 }, before: 1, after: 0, note: '(the room fades the texture out: one short visit per track)', auto: true };
    });
    if (P.PART_NAMES.every(p => pending[p] || gone[p])) { advance(true); continue; }
    clearTimeout(timer); timer = setTimeout(() => { advance(false); startRound(); }, round === 0 ? FIRST_ROUND_TIMEOUT_MS : ROUND_TIMEOUT_MS);
    break;
  }
  const ws = waiters; waiters = [];
  ws.forEach(w => { if (done() || (isFree(w.part) && !pending[w.part])) { lastSeenMark(w.part, w.fn); } else waiters.push(w); });
}
function lastSeenMark(part, fn) { const s = sitrep(part); lastSeen[part] = round; offeredAt[part] = Date.now(); fn(s); }
function advance() {
  clearTimeout(timer); timer = null;
  P.PART_NAMES.forEach(p => {
    if (!pending[p]) { misses[p] = (misses[p] || 0) + 1; if (misses[p] >= 2) gone[p] = true; pending[p] = { phrase: round, agent: p, part: p, move: { op: 'hold' }, note: '(no answer in time)', absent: true }; }
    else if (!pending[p].auto) misses[p] = 0;
  });
  const evs = P.PART_NAMES.map(p => pending[p]);
  evs.forEach(e => {
    if (e.move.op !== 'hold') { const r = P.applyMove(state, e.part, e.move); if (r.ok) { state = r.next; busy[e.part] = round + e.move.over; } }
    score.events.push(e);
  });
  // render the phrase that was just decided and listen to it
  eng.glides.push(P.glidesFromScore(score, round + 1)[round]);
  const n = eng.phraseStartSample(round + 1) - eng.phraseStartSample(round);
  eng.resetReport(); eng.render(scratchL, scratchR, n);
  const h = eng.report(); score.heard.push(h);
  console.log('phrase', round, evs.filter(e => e.move.op !== 'hold').map(e => e.part + ' ' + P.moveText(e)).join(' | ') || '(all hold)', '| master', h.master);
  timing.rounds.push({ phrase: round, ms: Date.now() - roundStart, movers: evs.filter(e => !e.auto && !e.absent).length }); roundStart = Date.now();
  round++; pending = {};
  fs.writeFileSync(OUT, JSON.stringify(score, null, 1)); fs.writeFileSync(DIR + '/timing.json', JSON.stringify(timing));
}
function send(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); }
function maybeAdvance() { if (!done() && P.PART_NAMES.every(p => pending[p] || gone[p])) { advance(); startRound(); } }
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/protocol') return send(res, 200, spec);
  if (req.method === 'GET' && url.pathname === '/sitrep') {   // answers at once if the part can move now, otherwise when it next can
    const part = url.searchParams.get('part');
    if (!P.SPEC.parts[part]) return send(res, 400, { error: 'unknown part' });
    if (done() || (isFree(part) && !pending[part])) return lastSeenMark(part, s => send(res, 200, s));
    return waiters.push({ part, fn: s => send(res, 200, s) });
  }
  if (req.method === 'POST' && url.pathname === '/move') {
    let body = ''; req.on('data', d => body += d); req.on('end', () => {
      let m; try { m = JSON.parse(body); } catch (e) { return send(res, 400, { error: 'body must be JSON' }); }
      const part = m.part;
      if (!P.SPEC.parts[part]) return send(res, 400, { error: 'unknown part' });
      if (done()) return send(res, 200, sitrep(part));
      if (m.phrase !== round) return send(res, 409, { error: 'the room is deciding phrase ' + round + ', not ' + m.phrase });
      if (pending[part]) return send(res, 409, { error: pending[part].auto ? 'part ' + part + ' cannot move in phrase ' + round + ': ' + pending[part].note : 'part ' + part + ' already answered for phrase ' + round });
      const r = P.applyMove(state, part, m.move);
      if (!r.ok) return send(res, 422, { error: r.error, your_state: state[part] });
      const tm = P.checkTiming(m.move, round, busy[part] || 0, TOTAL);
      if (!tm.ok) return send(res, 422, { error: tm.error, your_state: state[part] });
      if (!isLive(part)) return send(res, 409, { error: 'part ' + part + ' is played from a recording in this room' });
      const rc = ruleCheck(part, m.move, round);
      if (rc) return send(res, 422, { error: rc, your_state: state[part] });
      ruleNote(part, m.move, round);
      gone[part] = false;
      if (offeredAt[part]) timing.decisions.push({ phrase: round, part, ms: Date.now() - offeredAt[part] });
      pending[part] = { phrase: round, agent: String(m.agent || part).slice(0, 40), part, move: m.move, before: r.before, after: r.after, note: String(m.note || '').slice(0, 200) };
      waiters.push({ part, fn: s => send(res, 200, s) });
      maybeAdvance();
    });
    return;
  }
  send(res, 404, { error: 'not found' });
}).listen(PORT, '127.0.0.1', () => { console.log('room on', PORT); startRound(); });
