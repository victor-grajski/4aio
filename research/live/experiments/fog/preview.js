// Plays the code players offline and writes, for a few moments of the set, the fog uniforms (with the page's own
// followers run at 30 frames a second) and the liquid frame, so both pictures and the dissolve can be looked at.
var fs = require('fs'), P = require('../page2/protocol.js'), LV = require('../page2/live.js'), PL = require('../page2/players.js').Players, Fog = require('../page2/fog.js');
var seed = 7; function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
var set = new LV.LiveSet(48000), pl = new PL.Code(rnd), N = 40;
pl.prepare(set); set.collect = function (r) { return r < N ? pl.collect(r, set) : null; }; set.onClose = function (r, ev) { if (ev) pl.afterClose(r, set); };
var TIMES = [1, 40, 100, 180, 260, 330, 420, 500], W = 480, H = 270, painter = new LV.LivePainter(W, H, set); painter.prep();
function valsAt(t) { var G = set.score.glides, ps = set.phraseSec, ph = Math.floor(t / ps), fr = t / ps - ph, vals = {}; if (ph >= G.length) { ph = G.length - 1; fr = 1; }
  P.PART_NAMES.forEach(function (p) { var g = G[ph][p], e = g.g0 >= 1 ? 1 : P.ease(g.g0 + (g.g1 - g.g0) * fr), o = {}, k; for (k in g.to) if (typeof g.to[k] === 'number') o[k] = g.from[k] + (g.to[k] - g.from[k]) * e; vals[p] = o; }); return vals; }
var out = [], st = null, tf = 0, curveLog = [];
TIMES.forEach(function (T, i) {
  while (set.head() < (T + 2) * 48000 && !set.done()) set.renderTo(set.head() + 48000, function () {});
  for (; tf <= T; tf += 1 / 30) { var c = Fog.curvesFromState(valsAt(tf)); st = Fog.follow(st, c, 1 / 30); if (Math.abs(tf % 14.5454) < 1 / 30) curveLog.push(tf.toFixed(0) + ': low ' + c.low.toFixed(2) + ' top ' + c.top.toFixed(2) + ' tex ' + c.tex.toFixed(2) + ' ten ' + c.tension.toFixed(2)); }
  var img = new Uint8ClampedArray(W * H * 4); painter.draw(img, T, 1); fs.writeFileSync('out/liq_' + i + '.rgba', Buffer.from(img.buffer));
  out.push({ t: T, st: Object.assign({}, st), U: Fog.uniforms(T, st), mask: [(0.0031 * T) % 1, (0.0017 * T) % 1] });
});
fs.writeFileSync('out/preview.json', JSON.stringify({ VERT: Fog.VERT, FRAG: Fog.FRAG, PAL: Fog.PALETTE, frames: out }));
console.log(curveLog.join('\n'));
