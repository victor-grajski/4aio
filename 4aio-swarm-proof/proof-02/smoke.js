// Smoke test of the proof 02 page script with a stub DOM (no browser here).
const fs = require('fs'), vm = require('vm');
const html = fs.readFileSync('page/index.html', 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const ids = [...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]);
const used = [...scripts[0].matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]);
for (const u of used) if (!ids.includes(u)) throw new Error('missing id ' + u);
let clock = 0;
function fake(tag) {
  const h = {};
  const e = { tag, children: [], handlers: h, cls: new Set(), style: {}, width: 640, height: 360, _t: '', paused: true, currentTime: 0, duration: 474.48,
    get textContent() { return this._t; }, set textContent(v) { this._t = v; if (v === '') this.children.length = 0; },
    set className(v) { this.cls = new Set(String(v).split(' ')); }, get className() { return [...this.cls].join(' '); },
    appendChild(c) { this.children.push(c); return c; }, setAttribute() {}, addEventListener(n, f) { (h[n] = h[n] || []).push(f); },
    fire(n) { (h[n] || []).forEach(f => f({})); },
    getContext() { return { createImageData: (w, hh) => ({ data: new Uint8ClampedArray(w * hh * 4), w }), putImageData(img) { e.lastImg = img; } }; },
    play() { this.paused = false; this.fire('play'); return Promise.resolve(); }, pause() { this.paused = true; this.fire('pause'); } };
  e.classList = { add: c => e.cls.add(c), remove: c => e.cls.delete(c) };
  return e;
}
const els = {}; const rafQ = [];
const sandbox = { console, atob: s => Buffer.from(s, 'base64').toString('binary'), Uint8Array, Uint8ClampedArray, Float32Array, Int8Array, Math, isFinite, String, Object, Promise, Error,
  performance: { now: () => clock },
  document: { getElementById: id => els[id] || (els[id] = fake(id)), createElement: t => fake(t), querySelector: () => els.tb || (els.tb = fake('tbody')) },
  window: { matchMedia: () => ({ matches: false }) }, requestAnimationFrame: f => { rafQ.push(f); return rafQ.length; },
  fetch: async p => ({ ok: true, json: async () => JSON.parse(fs.readFileSync('page/' + p, 'utf8')) }) };
sandbox.self = sandbox; vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('page/protocol.js', 'utf8'), sandbox);
vm.runInContext(fs.readFileSync('page/paint.js', 'utf8'), sandbox);
vm.runInContext(scripts[0], sandbox);
const txt = li => li.children.map(c => c.textContent).join(' | ');
setTimeout(() => {
  if (els.msg.textContent) throw new Error('msg: ' + els.msg.textContent);
  const g = els.grid.children;
  console.log('grid children', g.length, '(expect 264) all-moves rows', els.all.children.length, '(expect 44) now rows', els.now.children.length, 'parts rows', els.tb.children.length, 'play disabled', els.play.disabled);
  const cells = g.filter(c => c.cls.has('cell'));
  console.log('cells', cells.length, 'with glide bar', cells.filter(c => c.cls.has('gl')).length, '(expect 44 moves + 132 riding = 176) move dots', cells.filter(c => c.cls.has('moved')).length);
  // kick row shading across the fade in and out
  const kick = cells.slice(0, 32).map(c => c.style.background.match(/\d+/)[0]).join(' '); console.log('kick row red channel', kick);
  console.log('a title:', cells[32 + 6].title, '|', cells[32 + 7].title, '|', cells[3 * 32 + 20].title);
  els.play.fire('click');
  const au = els.au; let frames = 0;
  for (let t = 0; t < 100; t += 1 / 6) { au.currentTime = t; clock = t * 1000; const q = rafQ.splice(0); q.forEach(f => f()); frames += q.length; }
  let s = 0; const d = els.cv.lastImg.data; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
  console.log('raf calls', frames, 'canvas', els.cv.width + 'x' + els.cv.height, 'mean level at 100 s', (s / (d.length / 4) / 3).toFixed(1), 'clock', els.clock.textContent, '|', els.where.textContent, '| button', els.play.textContent);
  els.now.children.forEach(li => console.log('   ', txt(li).slice(0, 150)));
  g[21].fire('click'); // column button for phrase 20
  au.currentTime += 0.02; clock += 50; rafQ.splice(0).forEach(f => f());
  console.log('after jump:', els.clock.textContent, '|', els.where.textContent, '| heading', els.nowN.textContent, '| now rows', els.now.children.length);
  els.now.children.forEach(li => console.log('   ', txt(li).slice(0, 150)));
  au.currentTime = 470; clock += 50; rafQ.splice(0).forEach(f => f()); console.log('tail:', els.where.textContent, els.clock.textContent);
  let s2 = 0; const d2 = els.cv.lastImg.data; for (let i = 0; i < d2.length; i += 4) s2 += d2[i] + d2[i + 1] + d2[i + 2]; console.log('mean level in tail', (s2 / (d2.length / 4) / 3).toFixed(2));
}, 400);
