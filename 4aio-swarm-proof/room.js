// The room: holds the clock and the shared state, accepts moves over HTTP, renders each
// phrase as soon as it is decided and tells every agent what was heard.
// node room.js [port] [scoreOut]
const http = require('http'), fs = require('fs');
const P = require('./src/protocol.js');
const { Engine } = require('./src/audio.js');
const PORT = +(process.argv[2] || 7333), OUT = process.argv[3] || 'score.json';
const ROUND_TIMEOUT_MS = 170000, SR = 24000 * 2;
const clock = P.SPEC.clock;
let state = P.initialState();
const score = { version: P.SPEC.version, clock, key: P.SPEC.key, initial: P.cloneState(state), events: [], heard: [], started: new Date().toISOString() };
let round = 0;                       // the phrase now being decided
let pending = {};                    // part -> event for this round
let waiters = [];                    // long-polls waiting for the round to advance
let lastMoves = [], lastHeard = null, timer = null, misses = {}, gone = {};
const eng = new Engine(SR); eng.setStates([]); eng.reset(0);
const scratchL = new Float32Array(SR * 16), scratchR = new Float32Array(SR * 16);

function sitrep(part) {
  const done = round >= clock.phrases;
  return {
    done, deciding_phrase: done ? null : round, phrases_total: clock.phrases,
    phrases_left_after_this: done ? 0 : clock.phrases - 1 - round,
    your_part: part, your_state: state[part], state,
    heard_last_phrase: lastHeard,
    moves_last_phrase: lastMoves.map(e => e.part + ': ' + P.moveText(e) + (e.note ? ' — ' + e.note : '')),
    history: score.events.filter(e => e.move.op !== 'hold').map(e => 'p' + e.phrase + ' ' + e.part + ' ' + P.moveText(e)),
    waiting_for: P.PART_NAMES.filter(p => !pending[p] && !gone[p])
  };
}
function advance() {
  clearTimeout(timer); timer = null;
  P.PART_NAMES.forEach(p => {
    if (!pending[p]) { misses[p] = (misses[p] || 0) + 1; if (misses[p] >= 2) gone[p] = true; pending[p] = { phrase: round, agent: p, part: p, move: { op: 'hold' }, note: '(no answer in time)', absent: true }; }
    else misses[p] = 0;
  });
  lastMoves = P.PART_NAMES.map(p => pending[p]);
  lastMoves.forEach(e => { if (e.move.op !== 'hold') { const r = P.applyMove(state, e.part, e.move); if (r.ok) state = r.next; } score.events.push(e); });
  // render the phrase that was just decided and listen to it
  eng.states.push(P.cloneState(state));
  const n = eng.phraseStartSample(round + 1) - eng.phraseStartSample(round);
  eng.resetReport(); eng.render(scratchL, scratchR, n);
  lastHeard = eng.report(); score.heard.push(lastHeard);
  console.log('phrase', round, lastMoves.filter(e => e.move.op !== 'hold').map(e => e.part + ' ' + P.moveText(e)).join(' | ') || '(all hold)', '| master', lastHeard.master);
  round++; pending = {};
  fs.writeFileSync(OUT, JSON.stringify(score, null, 1));
  const ws = waiters; waiters = [];
  ws.forEach(w => w());
}
function maybeAdvance() {
  if (round >= clock.phrases) return;
  if (P.PART_NAMES.every(p => pending[p] || gone[p])) advance();
  else if (!timer && Object.keys(pending).length) timer = setTimeout(advance, ROUND_TIMEOUT_MS);
}
function send(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); }
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/protocol') return send(res, 200, P.SPEC);
  if (req.method === 'GET' && url.pathname === '/sitrep') return send(res, 200, sitrep(url.searchParams.get('part')));
  if (req.method === 'GET' && url.pathname === '/wait') {     // block until the given round is over
    const r = +url.searchParams.get('round'), part = url.searchParams.get('part');
    if (round > r) return send(res, 200, sitrep(part));
    return waiters.push(() => send(res, 200, sitrep(part)));
  }
  if (req.method === 'POST' && url.pathname === '/move') {
    let body = ''; req.on('data', d => body += d); req.on('end', () => {
      let m; try { m = JSON.parse(body); } catch (e) { return send(res, 400, { error: 'body must be JSON' }); }
      const part = m.part;
      if (!P.SPEC.parts[part]) return send(res, 400, { error: 'unknown part' });
      if (round >= clock.phrases) return send(res, 200, sitrep(part));
      if (m.phrase !== round) return send(res, 409, { error: 'the room is deciding phrase ' + round + ', not ' + m.phrase, sitrep: sitrep(part) });
      if (pending[part]) return send(res, 409, { error: 'part ' + part + ' already moved for phrase ' + round + '. One move per phrase.' });
      const r = P.applyMove(state, part, m.move);
      if (!r.ok) return send(res, 422, { error: r.error, your_state: state[part] });
      gone[part] = false;
      pending[part] = { phrase: round, agent: String(m.agent || part).slice(0, 40), part, move: m.move, before: r.before, after: r.after, note: String(m.note || '').slice(0, 160) };
      const myRound = round;
      waiters.push(() => send(res, 200, sitrep(part)));
      maybeAdvance();
      void myRound;
    });
    return;
  }
  send(res, 404, { error: 'not found' });
}).listen(PORT, '127.0.0.1', () => console.log('room on', PORT));
