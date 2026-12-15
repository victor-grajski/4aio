// The house instrument: the hypnotic techno engine and the "Liquid layers" painter from Swarm mix 01,
// wrapped to meet the instrument contract (docs/CONTRACTS.md). protocol.js, audio.js and paint.js in
// this folder are unchanged copies of the mix's own files.
const P = require('./protocol.js');
const { Engine } = require('./audio.js');
const Painter = require('./paint.js');
const NM = Engine.NM, HOP = Engine.METER_HOP;

exports.spec = { version: P.SPEC.version, clock: P.SPEC.clock, key: P.SPEC.key, rule: P.SPEC.rule, overChoices: P.SPEC.overChoices, maxBy: P.SPEC.maxBy, moves: P.SPEC.moves, parts: P.SPEC.parts };

// What a swarm may fix before it plays (the dialect), and how that changes clock and key.
exports.setup = P.DIALECT;
exports.prepare = function (direction) {
  direction = direction || {};
  const d = P.normDialect(direction.dialect);
  return { clock: P.clockFor(d, direction.phrases), fields: { key: P.keyFor(d), dialect: d } };
};

exports.createEngine = function (sr, score) {
  const eng = new Engine(sr, score);
  eng.totalPhrases = score.clock.phrases;
  eng.meters = new Float32Array(Math.ceil((eng.totalSamples() + sr) / HOP) * NM);
  eng.setGlides([]); eng.reset(0);
  let taken = 0;
  return {
    sr,
    phraseStart: p => eng.phraseStartSample(p),
    tail: eng.totalSamples() - eng.phraseStartSample(score.clock.phrases),
    addPhrase: g => { eng.glides.push(g); },
    render: (L, R, n) => eng.render(L, R, n),
    report: () => { const r = eng.report(); eng.resetReport(); return r; },
    meterNames: ['kick', 'bass', 'hats', 'perc', 'line', 'linePitch', 'all', 'duck', 'texture'],
    meterHop: HOP,
    takeMeters: () => { const upto = Math.ceil(eng.n / HOP); const out = eng.meters.slice(taken * NM, upto * NM); taken = upto; return out; }
  };
};
exports.Painter = Painter;
