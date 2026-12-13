// Experiment D. A toy of bands that drift apart, with three ways of sharing. It tests the dial that the
// island-model literature describes (rare exchange keeps bands different, frequent exchange makes them one),
// with this project's shape: picture traits drift fast, sound traits drift slowly, and one pass/fail check
// (the sound must stay near home) applies to every band. Numbers are made up; only the comparison means anything.
// node bands-toy.js
const { mulberry32, gauss } = require('./rng.js');
const BANDS = 6, PIC = 10, SND = 4, SEASONS = 200, RUNS = 100, SND_RADIUS = 0.25;
const dist = (a, b, from, to) => { let s = 0; for (let i = from; i < to; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / (to - from)); };
const clamp = x => Math.max(0, Math.min(1, x));
function run(mode, seed) {
  const rnd = mulberry32(seed), home = Array.from({ length: PIC + SND }, () => 0.5);
  const taste = Array.from({ length: PIC + SND }, () => rnd());           // what "the crowd" happens to like, for the popular-commons case
  let bands = Array.from({ length: BANDS }, () => home.slice()), refused = 0, tried = 0, borrowed = 0;
  for (let t = 1; t <= SEASONS; t++) {
    bands = bands.map(b => {                                              // each band changes a little; the change stands only if the sound stays near home
      const c = b.map((x, i) => clamp(x + gauss(rnd) * (i < PIC ? 0.05 : 0.02)));
      tried++; if (dist(c, home, PIC, PIC + SND) > SND_RADIUS) { refused++; return b; } return c;
    });
    if (mode === 'ferry' && t % 8 === 0) bands = bands.map((b, k) => { const n = bands[(k + 1) % BANDS], i = Math.floor(rnd() * (PIC + SND)), c = b.slice(); c[i] = n[i]; borrowed++; return c; });  // one trait from one ring neighbour, every 8 seasons
    if (mode === 'open') bands = bands.map(b => { const o = bands[Math.floor(rnd() * BANDS)], c = b.slice(); for (let i = 0; i < PIC + SND; i++) if (rnd() < 0.2) { c[i] = o[i]; borrowed++; } return c; });   // every season, a fifth of the traits from any band
    if (mode === 'popular') { let best = bands[0]; bands.forEach(b => { if (dist(b, taste, 0, PIC + SND) < dist(best, taste, 0, PIC + SND)) best = b; }); bands = bands.map(b => { const c = b.slice(); for (let i = 0; i < PIC + SND; i++) if (rnd() < 0.2) { c[i] = best[i]; borrowed++; } return c; }); }  // every season, a fifth of the traits from the best-liked band
  }
  let dp = 0, ds = 0, n = 0; for (let a = 0; a < BANDS; a++) for (let b = a + 1; b < BANDS; b++) { dp += dist(bands[a], bands[b], 0, PIC); ds += dist(bands[a], bands[b], PIC, PIC + SND); n++; }
  return { dp: dp / n, ds: ds / n, refused: refused / tried, borrowed: borrowed / BANDS };
}
console.log('Six bands start identical. 200 seasons, ' + RUNS + ' runs. Distance is 0 when two bands are the same; about 0.41 is what two random bands would be.');
console.log('way of sharing'.padEnd(52) + 'picture distance   sound distance   changes refused   traits borrowed per band');
for (const [mode, name] of [['none', 'no sharing'], ['ferry', 'ferry: one trait from one neighbour, every 8 seasons'], ['open', 'open: a fifth of traits from any band, every season'], ['popular', 'popular: a fifth of traits from the best-liked band']]) {
  let a = { dp: 0, ds: 0, refused: 0, borrowed: 0 }; for (let i = 0; i < RUNS; i++) { const r = run(mode, 900 + i); for (const k in a) a[k] += r[k] / RUNS; }
  console.log(name.padEnd(52) + a.dp.toFixed(2).padStart(10) + a.ds.toFixed(2).padStart(18) + (100 * a.refused).toFixed(0).padStart(15) + '%' + a.borrowed.toFixed(0).padStart(18));
}
