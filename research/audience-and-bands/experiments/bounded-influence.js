// Experiment B. How far can an audience signal pull a set, under four ways of handing it to the players?
// Uses the proof's own rules (protocol 0.2: ladders, glides, one move per part per phrase), read from
// the proof folder and not changed. The seven players here are random stand-ins, not the real agents,
// and the audience says "heavier" all night (the worst case from experiment A).
// node bounded-influence.js /mnt/project-files/4aio-swarm-proof/proof-02/src/protocol.js
const P = require(require('path').resolve(process.argv[2]));
const { mulberry32 } = require('./rng.js');
const HEAVIER = { kick: ['level', 'weight', 'drive'], bass: ['level', 'depth', 'grit'] };   // what "heavier" means on the ladders
const TOTAL = P.SPEC.clock.phrases, RUNS = 600, P_MOVE = 0.25;   // the real swarm moved in about one turn in five
function heaviness(state) { let s = 0, n = 0; for (const part in HEAVIER) for (const k of HEAVIER[part]) { const d = P.SPEC.parts[part].params[k]; s += (state[part][k] - d.min) / (d.max - d.min); n++; } return s / n; }
function play(mode, seed) {
  const rnd = mulberry32(seed); let state = P.initialState(); const busy = {}; let used = 0, lastUse = -99, moves = 0, steered = 0;
  for (let ph = 0; ph < TOTAL; ph++) for (const part of P.PART_NAMES) {
    if ((busy[part] || 0) > ph) continue;
    const keys = Object.keys(P.SPEC.parts[part].params);
    let want = rnd() < P_MOVE, param = state[part].on === 0 ? 'on' : keys[Math.floor(rnd() * keys.length)], by = rnd() < 0.5 ? 1 : -1;
    if (param === 'on') by = state[part].on === 0 ? 1 : -1;
    const over = [2, 4, 8][Math.floor(rnd() * 3)], heavy = HEAVIER[part] || [];
    let touched = false;
    if (mode === 'command' && heavy.length && state[part].on === 1) { want = true; param = heavy[Math.floor(rnd() * heavy.length)]; by = 1; touched = true; }       // the crowd's label becomes the move
    if (mode === 'lean' && want && heavy.includes(param) && rnd() < 0.9) { by = 1; touched = true; }                                                                // players lean the way the crowd leans
    if (mode === 'tiebreak' && want && heavy.includes(param) && ph - lastUse >= 4) { by = 1; lastUse = ph; touched = true; }                                        // at most one audience tiebreak every 4 phrases
    if (!want) continue;
    const mv = { op: 'nudge', param, by, over };
    if (!P.checkTiming(mv, ph, busy[part] || 0, TOTAL).ok) continue;
    const r = P.applyMove(state, part, mv); if (!r.ok) continue;
    state = r.next; busy[part] = ph + over; moves++; if (touched) { steered++; used++; }
  }
  return { h: heaviness(state), moves, steered };
}
console.log('32 phrases, ' + RUNS + ' random sets per way. Heaviness is where six kick and bass ladders end up, 0 = bottom, 1 = top. They start at ' + heaviness(P.initialState()).toFixed(2) + '.');
console.log('way of handing over the signal'.padEnd(44) + 'end heaviness   moves per set   moves the audience touched');
for (const mode of ['none', 'tiebreak', 'lean', 'command']) {
  let h = 0, m = 0, s = 0; for (let i = 0; i < RUNS; i++) { const r = play(mode, 500 + i); h += r.h; m += r.moves; s += r.steered; }
  const name = { none: 'no audience signal', tiebreak: 'tiebreak, at most one every 4 phrases', lean: 'players lean with the crowd', command: 'the crowd label becomes the move' }[mode];
  console.log(name.padEnd(44) + (h / RUNS).toFixed(2).padStart(8) + (m / RUNS).toFixed(1).padStart(16) + (s / RUNS).toFixed(1).padStart(18));
}
