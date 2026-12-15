// COPY of the proof-02 room for the audience test (research/audience-and-bands). Added: a ROOM line in the
// sitrep (what the audience is saying), an optional tipped_by mark on a move with a budget, and the weather kept
// in the score. Nothing else is changed. node room.js PORT scoreOut none|filtered|raw [weatherFile]
// The room (protocol 0.2): holds the clock and the shared state, accepts moves over HTTP, renders
// each phrase as soon as it is decided and tells every agent what was heard. A part that is
// gliding holds automatically, and its agent is called back when the glide has arrived.
// node room.js [port] [scoreOut]
const http = require('http'), fs = require('fs');
const P = require('./src/protocol.js');
const { Engine } = require('./src/audio.js');
const PORT = +(process.argv[2] || 7334), OUT = process.argv[3] || 'score.json';
const ROUND_TIMEOUT_MS = 170000, SR = 48000;
const MODE = process.argv[4] || 'none', WEATHER = MODE === 'none' ? null : JSON.parse(fs.readFileSync(process.argv[5], 'utf8'));
const TIP_EVERY = 4;           // at most one tipped move every 4 phrases, across all parts
let lastTip = -99, tipPending = false;
// What a label means on the ladders. A tip is only accepted for a move that goes the way the room leans.
const TIP_WAYS = {
  heavier: { kick: { on: 1, level: 1, weight: 1, drive: 1 }, bass: { on: 1, level: 1, depth: 1, grit: 1 } },
  space: { kick: { level: -1 }, bass: { level: -1 }, hats: { on: -1, level: -1, density: -1 }, perc: { on: -1, level: -1, hits: -1 }, line: { on: -1, level: -1 }, pad: { level: -1 }, space: { reverb: 1 } },
  brighter: { hats: { on: 1, level: 1, tone: 1, open: 1 }, pad: { bright: 1 }, line: { cutoff: 1 } },
  darker: { hats: { level: -1, tone: -1, open: -1 }, pad: { bright: -1 }, line: { cutoff: -1 } }
};
function roomNow() {
  if (MODE === 'none') return { mode: 'none', text: 'no audience tonight.' };
  const w = WEATHER[Math.min(round, WEATHER.length - 1)];
  if (!w.about_phrases) return { mode: MODE, text: 'the audience has only just arrived, nothing heard from them yet.' };
  const about = 'during phrases ' + w.about_phrases[0] + ' to ' + w.about_phrases[1];
  if (MODE === 'raw') return { mode: MODE, shown: w, text: 'chat messages ' + about + ': ' + (Object.keys(w.counts).filter(k => w.counts[k]).sort((a, b) => w.counts[b] - w.counts[a]).map(k => '"' + k + '" ' + w.counts[k]).join(', ') || 'none') + ', other chatter ' + w.other + '.' };
  const next = Math.max(round, lastTip + TIP_EVERY);
  return { mode: MODE, shown: w, text: 'listeners ' + about + ' (one voice per person): ' + (w.strength ? 'leaning "' + w.weather + '"' + (w.strength > 1 ? ', strongly' : '') : w.weather) + ', ' + w.voices + ' voices. ' +
    (!w.strength || !TIP_WAYS[w.weather] ? 'No tipped move is possible on this.' : 'A tipped move ("' + w.weather + '") is possible ' + (tipPending ? 'again from phrase ' + (round + TIP_EVERY) + ' (one is already in for this phrase)' : next <= round ? 'now' : 'again from phrase ' + next) + '.') };
}
function checkTip(part, move, label) {
  if (MODE !== 'filtered') return 'there is no tipping in this room';
  const w = WEATHER[Math.min(round, WEATHER.length - 1)];
  if (!w.strength || w.weather !== label) return 'the room is not leaning "' + label + '" right now';
  if (move.op !== 'nudge' || !TIP_WAYS[label] || !TIP_WAYS[label][part] || TIP_WAYS[label][part][move.param] !== Math.sign(move.by)) return 'this move does not go the way "' + label + '" points for your part';
  if (tipPending) return 'another player already used the tip for this phrase';
  if (round - lastTip < TIP_EVERY) return 'the last tipped move was in phrase ' + lastTip + '; the next is allowed from phrase ' + (lastTip + TIP_EVERY);
  return null;
}
const clock = P.SPEC.clock, TOTAL = clock.phrases, MIN_OVER = Math.min.apply(null, P.SPEC.overChoices);
let state = P.initialState();
const score = { version: P.SPEC.version, clock, key: P.SPEC.key, initial: P.cloneState(state), events: [], heard: [], weather: [], tips_refused: [], audience_mode: MODE, started: new Date().toISOString() };
let round = 0;                 // the phrase now being decided
let pending = {};              // part -> event for this round
let waiters = [];              // { part, fn }: long-polls waiting for the part's next free round
let timer = null; const misses = {}, gone = {}, busy = {}, lastSeen = {};
const eng = new Engine(SR); eng.totalPhrases = TOTAL; eng.setGlides([]); eng.reset(0);
const scratchL = new Float32Array(SR * 16), scratchR = new Float32Array(SR * 16);
const done = () => round >= TOTAL;
const isFree = part => !done() && (busy[part] || 0) <= round && round + MIN_OVER <= TOTAL;
const heardLine = (h, p) => 'p' + p + ': kick ' + h.kick + ' bass ' + h.bass + ' hats ' + h.hats + ' perc ' + h.perc + ' line ' + h.line + ' pad ' + h.pad + ' | low ' + h.low + ' mid ' + h.mid + ' high ' + h.high + ' | master ' + h.master + ' softClip ' + h.softClippedShare;

function sitrep(part) {
  const since = lastSeen[part] == null ? Math.max(0, round - 4) : lastSeen[part];
  const from = Math.max(since, round - 8);
  const gl = P.PART_NAMES.filter(p => (busy[p] || 0) > round).map(p => {
    const e = score.events.filter(x => x.part === p && x.move.op !== 'hold').pop();
    return p + ': ' + P.moveText(e) + ', began at phrase ' + e.phrase + ', arrives at phrase ' + busy[p];
  });
  return {
    done: done(), deciding_phrase: done() ? null : round, phrases_total: TOTAL,
    your_part: part, your_state: state[part], you_are_free: isFree(part), free_again_at: busy[part] || 0, state,
    gliding_now: gl,
    heard: score.heard.slice(from, round).map((h, i) => heardLine(h, from + i)),
    moves: score.events.filter(e => e.phrase >= from && e.move.op !== 'hold').map(e => 'p' + e.phrase + ' ' + e.part + ': ' + P.moveText(e) + (e.note ? ' — ' + e.note : '')),
    waiting_for: P.PART_NAMES.filter(p => !pending[p] && !gone[p]),
    room: roomNow().text
  };
}
function startRound() {
  while (!done()) {
    pending = {};
    P.PART_NAMES.forEach(p => { if (!isFree(p)) pending[p] = { phrase: round, agent: p, part: p, move: { op: 'hold' }, note: (busy[p] || 0) > round ? '(gliding)' : '(too late for a glide to arrive)', auto: true }; });
    if (P.PART_NAMES.every(p => pending[p] || gone[p])) { advance(true); continue; }
    clearTimeout(timer); timer = setTimeout(() => { advance(false); startRound(); }, round === 0 ? 1200000 : ROUND_TIMEOUT_MS);   // test copy: the first turn waits up to 20 minutes for the players to arrive
    break;
  }
  const ws = waiters; waiters = [];
  ws.forEach(w => { if (done() || (isFree(w.part) && !pending[w.part])) { lastSeenMark(w.part, w.fn); } else waiters.push(w); });
}
function lastSeenMark(part, fn) { const s = sitrep(part); lastSeen[part] = round; fn(s); }
function advance() {
  clearTimeout(timer); timer = null;
  P.PART_NAMES.forEach(p => {
    if (!pending[p]) { misses[p] = (misses[p] || 0) + 1; if (misses[p] >= 2) gone[p] = true; pending[p] = { phrase: round, agent: p, part: p, move: { op: 'hold' }, note: '(no answer in time)', absent: true }; }
    else if (!pending[p].auto) misses[p] = 0;
  });
  const evs = P.PART_NAMES.map(p => pending[p]);
  { const rn = roomNow(); score.weather.push(rn.shown ? Object.assign({ phrase: round }, rn.shown) : { phrase: round, text: rn.text }); }
  if (evs.some(e => e.tipped_by && e.move.op !== 'hold')) lastTip = round;
  tipPending = false;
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
  round++; pending = {};
  fs.writeFileSync(OUT, JSON.stringify(score, null, 1));
}
function send(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); }
function maybeAdvance() { if (!done() && P.PART_NAMES.every(p => pending[p] || gone[p])) { advance(); startRound(); } }
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/protocol') return send(res, 200, P.SPEC);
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
      let tipped = null;
      if (m.tipped_by && m.move.op !== 'hold') { const why = checkTip(part, m.move, String(m.tipped_by)); if (why) { score.tips_refused.push({ phrase: round, part, move: m.move, label: String(m.tipped_by).slice(0, 20), why }); return send(res, 422, { error: 'TIP refused: ' + why + '. You can send the same move without the tip, another move, or hold.', your_state: state[part] }); } tipped = String(m.tipped_by); tipPending = true; }
      gone[part] = false;
      pending[part] = { phrase: round, agent: String(m.agent || part).slice(0, 40), part, move: m.move, before: r.before, after: r.after, note: String(m.note || '').slice(0, 200) };
      if (tipped) pending[part].tipped_by = tipped;
      waiters.push({ part, fn: s => send(res, 200, s) });
      maybeAdvance();
    });
    return;
  }
  send(res, 404, { error: 'not found' });
}).listen(PORT, '127.0.0.1', () => { console.log('room on', PORT); startRound(); });
