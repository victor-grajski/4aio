// Live room experiment (research thread, Dec 2026). NOT the proof's room: a sketch of what changes
// when the clock never waits. It reuses the proof-02 protocol and sound engine unmodified (./snap).
//
//   node liveroom.js <port> <phrases> <startDelaySec> <guardSec> <outDir> [timeScale]
//
// Differences from room.js (protocol 0.2):
//  - The clock is the wall clock. Phrase r starts sounding at T0 + r * phraseSec, whoever has answered.
//  - A move carries no phrase number. It is queued and lands at the next phrase top that is still
//    open (cutoff = top minus guard) and at which the part is free. The answer says where it lands.
//  - Queued moves are visible to everyone in the sitrep before they sound (intent, one phrase ahead).
//  - At the cutoff the room renders the whole next phrase (the engine is ~35x faster than real time),
//    so "heard" for phrase r is known before phrase r starts sounding.
//  - Seats: an agent joins a part and holds a key; a seat lapses after 3 phrases without contact.
//  - /say: listeners' chat. Rate limited, capped, stored, shown to players as quoted data only.
//  - /events (SSE): every closed phrase (moves, glides, hash of its audio, when it sounds).
//  - /stream: raw PCM s16le stereo 48k, each phrase sent as soon as it is rendered.
const http = require('http'), fs = require('fs'), crypto = require('crypto');
const P = require('./snap/protocol.js');
const { Engine } = require('./snap/audio.js');
const PORT = +(process.argv[2] || 7400), TOTAL = +(process.argv[3] || 16), START_DELAY = +(process.argv[4] || 30), GUARD = +(process.argv[5] || 1.5);
const OUT = process.argv[6] || './run', SCALE = +(process.argv[7] || 1), SR = 48000;
fs.mkdirSync(OUT, { recursive: true });
const c = P.SPEC.clock, phraseSec = 60 / c.bpm * c.beatsPerBar * c.barsPerPhrase;
const phraseMs = phraseSec * 1000 / SCALE, guardMs = GUARD * 1000;
const T0 = Date.now() + START_DELAY * 1000;
const top = r => T0 + r * phraseMs, cutoff = r => top(r) - guardMs;
let state = P.initialState();
const score = { version: 'live-experiment on ' + P.SPEC.version, clock: Object.assign({}, c, { phrases: TOTAL }), key: P.SPEC.key, initial: P.cloneState(state), events: [], heard: [], started: new Date().toISOString(), t0: T0 };
const eng = new Engine(SR); eng.totalPhrases = TOTAL; eng.setGlides([]);
eng.meters = new Float32Array(Math.ceil((eng.totalSamples() + SR) / Engine.METER_HOP) * Engine.NM); eng.reset(0);
let closed = 0;                       // phrases closed and rendered so far; the next to close is `closed`
const queued = {}, busy = {}, seats = {}, lastSeen = {}, says = [], sayCount = {};
let waiters = [], sse = [], streams = [], pcmChunks = [];
const logf = fs.createWriteStream(OUT + '/timing.jsonl');
const log = o => logf.write(JSON.stringify(Object.assign({ t: Date.now() - T0 }, o)) + '\n');
const done = () => closed >= TOTAL;
const heardLine = (h, p) => 'p' + p + ': kick ' + h.kick + ' bass ' + h.bass + ' hats ' + h.hats + ' perc ' + h.perc + ' line ' + h.line + ' pad ' + h.pad + ' | low ' + h.low + ' mid ' + h.mid + ' high ' + h.high + ' | master ' + h.master + ' softClip ' + h.softClippedShare;
const landsAt = part => Math.max(closed, busy[part] || 0);

function sitrep(part) {
  const now = Date.now(), since = lastSeen[part] == null ? Math.max(0, closed - 3) : lastSeen[part], from = Math.max(since, closed - 6);
  lastSeen[part] = closed;
  if (seats[part]) seats[part].lastContact = closed;
  const gl = P.PART_NAMES.filter(p => (busy[p] || 0) > closed).map(p => {
    const e = score.events.filter(x => x.part === p && x.move.op !== 'hold').pop();
    return p + ': ' + P.moveText(e) + ', began at phrase ' + e.phrase + ', arrives at phrase ' + busy[p];
  });
  return {
    done: done(), phrases_total: TOTAL, phrase_seconds: +(phraseMs / 1000).toFixed(2),
    sounding_now: Math.floor((now - T0) / phraseMs), next_to_close: done() ? null : closed, closed,
    seconds_to_cutoff: done() ? null : +((cutoff(closed) - now) / 1000).toFixed(1),
    your_part: part, your_state: state[part], you_are_free: (busy[part] || 0) <= closed, free_again_at: busy[part] || 0,
    your_queued: queued[part] ? queued[part].move : null, your_move_would_land_at: landsAt(part), state,
    gliding_now: gl,
    queued_by_others: P.PART_NAMES.filter(p => p !== part && queued[p]).map(p => p + ': ' + JSON.stringify(queued[p].move) + ' lands at phrase ' + landsAt(p) + (queued[p].note ? ' — ' + queued[p].note : '')),
    heard: score.heard.slice(from, closed).map((h, i) => heardLine(h, from + i)),
    moves: score.events.filter(e => e.phrase >= from && e.move.op !== 'hold').map(e => 'p' + e.phrase + ' ' + e.part + ' (' + e.agent + '): ' + P.moveText(e) + (e.note ? ' — ' + e.note : '')),
    seats: P.PART_NAMES.map(p => p + ': ' + (seats[p] ? seats[p].agent + ' [' + seats[p].swarm + ']' : '(empty)')),
    audience: says.filter(s => s.phrase >= from).map(s => ({ during_phrase: s.phrase, from: s.from, text: s.text }))
  };
}
function closePhrase() {
  const r = closed, tStart = Date.now(), lateMs = tStart - cutoff(r);
  const evs = P.PART_NAMES.map(part => {
    const q = queued[part];
    if (seats[part] && r - seats[part].lastContact > 3) { log({ kind: 'seat_lapsed', part, agent: seats[part].agent }); delete seats[part]; }
    if (!q || q.move.op === 'hold') { delete queued[part]; return { phrase: r, agent: seats[part] ? seats[part].agent : part, part, move: { op: 'hold' }, note: q ? q.note : (busy[part] || 0) > r ? '(gliding)' : '(nothing queued)' }; }
    if ((busy[part] || 0) > r) return { phrase: r, agent: q.agent, part, move: { op: 'hold' }, note: '(gliding; a move is queued)' };
    const ap = P.applyMove(state, part, q.move), tm = P.checkTiming(q.move, r, busy[part] || 0, TOTAL);
    delete queued[part];
    if (!ap.ok || !tm.ok) { log({ kind: 'move_dropped', part, phrase: r, why: ap.error || tm.error }); return { phrase: r, agent: q.agent, part, move: { op: 'hold' }, note: '(queued move no longer legal: ' + (ap.error || tm.error) + ')' }; }
    state = ap.next; busy[part] = r + q.move.over;
    log({ kind: 'move_landed', part, agent: q.agent, phrase: r, queued_ms_before_cutoff: Math.round(cutoff(r) - q.tRecv), first_open_when_sent: q.firstOpen, phrases_late: r - q.firstOpen });
    return { phrase: r, agent: q.agent, part, move: q.move, before: ap.before, after: ap.after, note: q.note };
  });
  evs.forEach(e => score.events.push(e));
  const glide = P.glidesFromScore(score, r + 1)[r];
  eng.glides.push(glide);
  const n = eng.phraseStartSample(r + 1) - eng.phraseStartSample(r), L = new Float32Array(n), R = new Float32Array(n);
  eng.resetReport(); eng.render(L, R, n);
  const h = eng.report(); score.heard.push(h);
  const pcm = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) { pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), i * 4); pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), i * 4 + 2); }
  const sha = crypto.createHash('sha256').update(pcm).digest('hex').slice(0, 16);
  const tDone = Date.now();
  closed++;
  log({ kind: 'close', phrase: r, close_late_ms: lateMs, render_ms: tDone - tStart, ready_ms_before_top: Math.round(top(r) - tDone), moves: evs.filter(e => e.move.op !== 'hold').length });
  console.log('closed', r, evs.filter(e => e.move.op !== 'hold').map(e => e.part + ' ' + P.moveText(e)).join(' | ') || '(all hold)', '| render', tDone - tStart, 'ms | ready', Math.round(top(r) - tDone), 'ms before top');
  const msg = 'data: ' + JSON.stringify({ phrase: r, sounds_at_wall_ms: top(r), events: evs, glide, heard: h, pcm_sha: sha, samples: n }) + '\n\n';
  sse.forEach(res => res.write(msg));
  streams.forEach(res => res.write(pcm));
  pcmChunks.push(pcm);
  fs.writeFileSync(OUT + '/score.json', JSON.stringify(score, null, 1));
  const ws = waiters; waiters = []; ws.forEach(w => w());
  if (!done()) setTimeout(closePhrase, Math.max(0, cutoff(closed) - Date.now()));
  else { fs.writeFileSync(OUT + '/take.pcm', Buffer.concat(pcmChunks)); sse.forEach(r2 => r2.write('data: {"done":true}\n\n')); streams.forEach(s => s.end()); console.log('set over'); setTimeout(() => process.exit(0), Math.max(5000, top(TOTAL) - Date.now() + 3000)); }
}
function send(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); }
function body(req, cb) { let b = ''; req.on('data', d => { b += d; if (b.length > 4000) req.destroy(); }); req.on('end', () => { let m; try { m = JSON.parse(b); } catch (e) { return cb(null); } cb(m); }); }
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/protocol') return send(res, 200, P.SPEC);
  if (req.method === 'GET' && url.pathname === '/sitrep') {
    const part = url.searchParams.get('part'), seen = url.searchParams.get('seen');
    if (!P.SPEC.parts[part]) return send(res, 400, { error: 'unknown part' });
    const go = () => { log({ kind: 'sitrep_sent', part, closed }); send(res, 200, sitrep(part)); };
    if (seen == null || done() || closed > +seen) return go();
    return waiters.push(go);
  }
  if (req.method === 'POST' && url.pathname === '/join') return body(req, m => {
    if (!m || !P.SPEC.parts[m.part]) return send(res, 400, { error: 'unknown part' });
    if (seats[m.part]) return send(res, 409, { error: 'part ' + m.part + ' is held by ' + seats[m.part].agent, empty_parts: P.PART_NAMES.filter(p => !seats[p]) });
    const key = crypto.randomBytes(6).toString('hex');
    seats[m.part] = { agent: String(m.agent || m.part).slice(0, 40), swarm: String(m.swarm || 'unnamed').slice(0, 30), key, lastContact: closed, joinedAt: closed };
    log({ kind: 'join', part: m.part, agent: seats[m.part].agent, swarm: seats[m.part].swarm, closed });
    send(res, 200, { ok: true, key, part: m.part });
  });
  if (req.method === 'POST' && url.pathname === '/move') return body(req, m => {
    if (!m || !P.SPEC.parts[m.part]) return send(res, 400, { error: 'unknown part' });
    const part = m.part, seat = seats[part];
    if (!seat || seat.key !== m.key) return send(res, 403, { error: 'you do not hold the seat for ' + part });
    if (done()) return send(res, 200, { ok: false, done: true });
    seat.lastContact = closed;
    const r = P.applyMove(state, part, m.move);
    if (!r.ok) return send(res, 422, { error: r.error, your_state: state[part] });
    const at = landsAt(part), tm = P.checkTiming(m.move, at, 0, TOTAL);
    if (!tm.ok) return send(res, 422, { error: tm.error, your_state: state[part] });
    const replaced = !!queued[part], now = Date.now();
    queued[part] = { move: m.move, agent: seat.agent, note: String(m.note || '').slice(0, 200), tRecv: now, firstOpen: closed };
    log({ kind: 'move_recv', part, agent: seat.agent, op: m.move.op, closed, lands_at: at, ms_to_cutoff: Math.round(cutoff(closed) - now), since_sitrep_phrases: closed - (lastSeen[part] == null ? closed : lastSeen[part]) });
    send(res, 200, { ok: true, lands_at_phrase: m.move.op === 'hold' ? null : at, starts_sounding_in_seconds: +((top(at) - now) / 1000).toFixed(1), replaced_your_earlier_queued_move: replaced });
  });
  if (req.method === 'POST' && url.pathname === '/say') return body(req, m => {
    if (!m || typeof m.text !== 'string') return send(res, 400, { error: 'need from and text' });
    const from = String(m.from || 'anon').replace(/[^\w .-]/g, '').slice(0, 24), k = from + '@' + closed;
    if (sayCount[k]) { log({ kind: 'say_refused', from }); return send(res, 429, { error: 'one message per phrase per listener' }); }
    sayCount[k] = 1;
    says.push({ phrase: closed, from, text: m.text.replace(/[\u0000-\u001f]/g, ' ').slice(0, 240) });
    log({ kind: 'say', from, closed });
    send(res, 200, { ok: true });
  });
  if (req.method === 'GET' && url.pathname === '/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write('data: ' + JSON.stringify({ hello: true, t0: T0, phrase_ms: phraseMs, sr: SR, initial: score.initial, total: TOTAL }) + '\n\n'); return sse.push(res); }
  if (req.method === 'GET' && url.pathname === '/stream') { res.writeHead(200, { 'content-type': 'application/octet-stream' }); pcmChunks.forEach(p => res.write(p)); return streams.push(res); }
  send(res, 404, { error: 'not found' });
}).listen(PORT, '127.0.0.1', () => {
  console.log('live room on', PORT, '| phrase', (phraseMs / 1000).toFixed(2), 's | phrase 0 sounds in', START_DELAY, 's | guard', GUARD, 's |', TOTAL, 'phrases');
  setTimeout(closePhrase, Math.max(0, cutoff(0) - Date.now()));
});
