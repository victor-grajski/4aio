const fs = require('fs'); const dir = process.argv[2];
const L = fs.readFileSync(dir + '/timing.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const q = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : null;
const closes = L.filter(x => x.kind === 'close');
const st = (a) => { a = a.slice().sort((x, y) => x - y); return { n: a.length, min: a[0], median: q(a, .5), p90: q(a, .9), max: a[a.length - 1] }; };
console.log('close late ms', JSON.stringify(st(closes.map(c => c.close_late_ms))));
console.log('render ms', JSON.stringify(st(closes.map(c => c.render_ms))));
console.log('ready ms before top', JSON.stringify(st(closes.map(c => c.ready_ms_before_top))));
// decision time per part: from a sitrep being sent to that part's next move arriving
const parts = {}; let last = {};
for (const e of L) {
  if (e.kind === 'sitrep_sent') last[e.part] = e.t;
  if (e.kind === 'move_recv' && last[e.part] != null) { (parts[e.part] = parts[e.part] || []).push({ think: e.t - last[e.part], toCut: e.ms_to_cutoff, op: e.op, lag: e.since_sitrep_phrases }); }
}
const all = [];
for (const p in parts) { const a = parts[p].map(x => x.think / 1000); all.push(...a); const s = st(a); console.log(p.padEnd(6), 'turns', s.n, 'think s median', s.median.toFixed(1), 'p90', s.p90.toFixed(1), 'max', s.max.toFixed(1), '| sent with s to cutoff: min', (Math.min(...parts[p].map(x => x.toCut)) / 1000).toFixed(1), 'median', (q(parts[p].map(x => x.toCut).sort((x, y) => x - y), .5) / 1000).toFixed(1), '| answered a stale sitrep', parts[p].filter(x => x.lag > 0).length); }
const s = st(all); console.log('ALL    turns', s.n, 'think s min', s.min.toFixed(1), 'median', s.median.toFixed(1), 'p90', s.p90.toFixed(1), 'max', s.max.toFixed(1));
const landed = L.filter(x => x.kind === 'move_landed');
console.log('moves landed', landed.length, '| landed in the first phrase open when sent', landed.filter(x => x.phrases_late === 0).length, '| later (queued behind own glide or sent early)', landed.filter(x => x.phrases_late > 0).length);
console.log('dropped', L.filter(x => x.kind === 'move_dropped').length, '| seats lapsed', L.filter(x => x.kind === 'seat_lapsed').length, '| chat accepted', L.filter(x => x.kind === 'say').length, 'refused', L.filter(x => x.kind === 'say_refused').length);
console.log('joins', L.filter(x => x.kind === 'join').map(x => x.part + '@' + x.closed).join(' '));
// which phrases each part answered (did it miss any window between its join and the end?)
const recv = L.filter(x => x.kind === 'move_recv'); const by = {};
recv.forEach(r => { (by[r.part] = by[r.part] || new Set()).add(r.closed); });
for (const p in by) { const j = L.find(x => x.kind === 'join' && x.part === p).closed; const miss = []; for (let r = j; r < closes.length; r++) if (!by[p].has(r)) miss.push(r); console.log(p.padEnd(6), 'windows answered', by[p].size, 'of', closes.length - j, 'missed', miss.join(',') || 'none'); }
