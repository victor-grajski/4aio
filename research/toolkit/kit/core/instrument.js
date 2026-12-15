// Loads an instrument folder and checks that it has the shape the tools need.
// An instrument is a folder with instrument.js that exports { spec, createEngine, Painter?, setup?, prepare? }.
const path = require('path');
const Core = require('./score.js');
function load(dir) {
  const inst = require(path.resolve(dir, 'instrument.js'));
  const bad = Core.checkSpec(inst.spec);
  if (typeof inst.createEngine !== 'function') bad.push('instrument.js must export createEngine(sr, score)');
  if (bad.length) throw new Error('This instrument cannot be loaded:\n  ' + bad.join('\n  '));
  inst.proto = Core.make(inst.spec);
  inst.dir = path.resolve(dir);
  return inst;
}
// A fresh score for an instrument, with a direction applied (name, words, anything the instrument's prepare() accepts).
function startScore(inst, direction) {
  direction = direction || {};
  const prep = inst.prepare ? inst.prepare(direction) : { clock: Object.assign({}, inst.spec.clock, direction.phrases ? { phrases: direction.phrases } : {}), fields: {} };
  const score = inst.proto.newScore(Object.assign({ direction: { name: direction.name || '', line: direction.line || '', sound: direction.sound || '' } }, prep.fields));
  score.clock = prep.clock;
  return score;
}
module.exports = { load, startScore };
