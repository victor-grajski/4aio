// Experiment A. Synthetic chat, five ways of turning it into one label per window.
// Question: how often does the label that a loud few push ("heavier") come out as the
// room's signal, when most listeners (including the silent ones) are content ("stay")?
// Everything here is made up: the audience, the rates, the labels. It tests the rules, not people.
// node chat-sim.js
const { mulberry32, poisson, pick } = require('./rng.js');
const LABELS = ['stay', 'space', 'heavier', 'brighter', 'lost'];
const WINDOW = 4;            // phrases per window (about 58 s at 132 BPM, 8-bar phrases)
const WINDOWS = 16;          // one 64-phrase set
const TRIALS = 400;

function makeAudience(rnd, brigade) {
  const A = [];
  // 1000 listeners. 900 never type, 90 type now and then, 10 type a lot (the 90-9-1 shape).
  for (let i = 0; i < 1000; i++) {
    const kind = i < 900 ? 'lurker' : i < 990 ? 'occasional' : 'heavy';
    const rate = kind === 'lurker' ? 0 : kind === 'occasional' ? 0.06 : 2.0;         // messages per phrase
    // what they would say if asked. Most are content. The heavy typers lean "heavier".
    const want = kind === 'heavy' ? pick(rnd, [1, 0.5, 8, 0.5, 0]) : pick(rnd, [55, 20, 12, 8, 5]);
    A.push({ id: i, kind, rate, want, regular: true, from: 0, to: WINDOWS });
  }
  if (brigade === 'fresh') for (let i = 0; i < 40; i++) A.push({ id: 1000 + i, kind: 'brigade', rate: 3, want: 2, regular: false, from: 5, to: 11 });
  if (brigade === 'aged') for (let i = 0; i < 40; i++) A.push({ id: 1000 + i, kind: 'brigade', rate: 3, want: 2, regular: true, from: 5, to: 11 });
  return A;
}
function windowMessages(rnd, A, w) {          // -> [{id, label, regular}]
  const out = [];
  for (const a of A) {
    if (w < a.from || w >= a.to) continue;
    const n = poisson(rnd, a.rate * WINDOW);
    for (let k = 0; k < n; k++) out.push({ id: a.id, label: rnd() < 0.85 ? a.want : pick(rnd, [1, 1, 1, 1, 1]), regular: a.regular });
  }
  return out;
}
const top = counts => { let b = -1, bi = -1, tie = false; counts.forEach((c, i) => { if (c > b) { b = c; bi = i; tie = false; } else if (c === b) tie = true; }); return b <= 0 || tie ? -1 : bi; };
function fadedCounts(msgs, mem) {          // one voice per known account, worth 1/(1+windows it was already counted in tonight)
  mem.used = mem.used || new Map(); const by = new Map(), c = [0, 0, 0, 0, 0]; let n = 0;
  for (const m of msgs) { if (!m.regular) continue; if (!by.has(m.id)) by.set(m.id, [0, 0, 0, 0, 0]); by.get(m.id)[m.label]++; }
  for (const [id, cc] of by) { let b = 0; cc.forEach((x, i) => { if (x > cc[b]) b = i; }); const u = mem.used.get(id) || 0; c[b] += 1 / (1 + u); mem.used.set(id, u + 1); n++; }
  return { c, n };
}
function voices(msgs, onlyRegular) {          // one voice per account: their most frequent label in the window
  const by = new Map();
  for (const m of msgs) { if (onlyRegular && !m.regular) continue; if (!by.has(m.id)) by.set(m.id, [0, 0, 0, 0, 0]); by.get(m.id)[m.label]++; }
  return [...by.values()].map(c => { let b = 0; c.forEach((x, i) => { if (x > c[b]) b = i; }); return b; });
}
const RULES = {
  'volume (count every message)': (msgs) => { const c = [0, 0, 0, 0, 0]; msgs.forEach(m => c[m.label]++); return top(c); },
  'one voice per account': (msgs) => { const c = [0, 0, 0, 0, 0]; voices(msgs, false).forEach(l => c[l]++); return top(c); },
  'one voice, known accounts only': (msgs) => { const c = [0, 0, 0, 0, 0]; voices(msgs, true).forEach(l => c[l]++); return top(c); },
  'jury of five known accounts': (msgs, rnd) => { const v = voices(msgs, true); const c = [0, 0, 0, 0, 0]; for (let k = 0; k < 5 && v.length; k++) c[v.splice(Math.floor(rnd() * v.length), 1)[0]]++; return top(c); },
  'one voice that fades with use': (msgs, rnd, mem) => top(fadedCounts(msgs, mem).c),
  'weather with fading voices': (msgs, rnd, mem) => {
    const f = fadedCounts(msgs, mem); mem.avg = mem.avg ? mem.avg.map((x, i) => 0.75 * x + 0.25 * f.c[i]) : f.c.slice();
    const tot = mem.avg.reduce((a, b) => a + b, 0), t = top(mem.avg);
    return f.n >= 8 && t >= 0 && mem.avg[t] > 0.5 * tot ? t : -1;
  },
  // weather: one voice per known account, slow average over four windows, and it only reports a
  // label when at least 8 voices spoke and one label holds more than half of the averaged voices.
  'weather (one voice, slow, needs a majority)': (msgs, rnd, mem) => {
    const v = voices(msgs, true), c = [0, 0, 0, 0, 0]; v.forEach(l => c[l]++);
    mem.avg = mem.avg ? mem.avg.map((x, i) => 0.75 * x + 0.25 * c[i]) : c.slice();
    const tot = mem.avg.reduce((a, b) => a + b, 0), t = top(mem.avg);
    return v.length >= 8 && t >= 0 && mem.avg[t] > 0.5 * tot ? t : -1;
  }
};
function run(brigade) {
  const res = {}; Object.keys(RULES).forEach(k => res[k] = { heavier: 0, stay: 0, other: 0, silent: 0, n: 0 });
  let msgsTotal = 0, heavyShare = 0, voicesTotal = 0;
  for (let t = 0; t < TRIALS; t++) {
    const rnd = mulberry32(1000 + t), A = makeAudience(rnd, brigade), mem = {}; Object.keys(RULES).forEach(k => mem[k] = {});
    for (let w = 0; w < WINDOWS; w++) {
      const msgs = windowMessages(rnd, A, w);
      msgsTotal += msgs.length; heavyShare += msgs.filter(m => m.id >= 990).length; voicesTotal += new Set(msgs.map(m => m.id)).size;
      for (const k of Object.keys(RULES)) { const l = RULES[k](msgs, rnd, mem[k]); const r = res[k]; r.n++; if (l === 2) r.heavier++; else if (l === 0) r.stay++; else if (l < 0) r.silent++; else r.other++; }
    }
  }
  console.log('\n== ' + (brigade ? 'with a brigade of 40 accounts (' + brigade + ') in windows 5 to 10' : 'ordinary night') + ' ==');
  console.log('messages per window ' + (msgsTotal / TRIALS / WINDOWS).toFixed(0) + ', distinct accounts typing per window ' + (voicesTotal / TRIALS / WINDOWS).toFixed(0) + ', share of messages from the ten heavy typers and the brigade ' + (100 * heavyShare / msgsTotal).toFixed(0) + '%');
  const pct = (a, b) => (100 * a / b).toFixed(0).padStart(3) + '%';
  console.log('rule'.padEnd(46) + 'heavier  stay  other  no signal');
  for (const k of Object.keys(RULES)) { const r = res[k]; console.log(k.padEnd(46) + pct(r.heavier, r.n) + '   ' + pct(r.stay, r.n) + '  ' + pct(r.other, r.n) + '   ' + pct(r.silent, r.n)); }
}
console.log('What listeners would say if all 1000 were asked: about 55% stay, 20% more space, 12% heavier, 8% brighter, 5% lost.');
run(null); run('fresh'); run('aged');
