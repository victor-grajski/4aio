// The loom: what the toolkit's tools load.
const S = require('./spec.js'), Engine = require('./engine.js');
exports.spec = S.SPEC;
exports.createEngine = (sr, score) => new Engine(sr, score);
exports.Painter = require('./painter.js');
// How a page loads this instrument: these files in this order, then these names.
exports.browser = { files: ['spec.js', 'engine.js', 'painter.js'], spec: 'LoomSpec.SPEC', engine: 'LoomEngine', painter: 'LoomPainter' };
