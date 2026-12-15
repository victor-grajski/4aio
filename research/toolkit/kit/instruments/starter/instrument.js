// The starter instrument: what the toolkit's tools load. Copy this folder to make your own instrument.
const S = require('./spec.js'), Engine = require('./engine.js');
exports.spec = S.SPEC;
exports.createEngine = (sr, score) => new Engine(sr, score);
try { exports.Painter = require('./painter.js'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
// How a page loads this instrument: these files in this order, then these names.
exports.browser = { files: ['spec.js', 'engine.js', 'painter.js'], spec: 'StarterSpec.SPEC', engine: 'StarterEngine', painter: 'StarterPainter' };
