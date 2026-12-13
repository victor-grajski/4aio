// Smoke test of the page script with a stub DOM (no browser here).
const fs = require('fs'), vm = require('vm');
const html = fs.readFileSync('dist/index.html', 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const ids = [...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]);
const used = [...scripts[0].matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]);
for (const u of used) if (!ids.includes(u)) throw new Error('missing id ' + u);
let created = 0;
function fake(tag) {
  const h = {}; created++;
  const e = { tag, children: [], handlers: h, classList: { add() {}, remove() {} }, style: {}, width: 640, height: 360, textContent: '', paused: true, currentTime: 0, duration: 299.95,
    appendChild(c) { this.children.push(c); return c; }, setAttribute() {}, addEventListener(n, f) { (h[n] = h[n] || []).push(f); },
    fire(n) { (h[n] || []).forEach(f => f({})); },
    getContext() { return { createImageData: (w, hh) => ({ data: new Uint8ClampedArray(w * hh * 4) }), putImageData(img) { e.lastImg = img; } }; },
    play() { this.paused = false; this.fire('play'); return Promise.resolve(); }, pause() { this.paused = true; this.fire('pause'); } };
  return e;
}
const els = {}; const rafQ = [];
const sandbox = { console, atob: s => Buffer.from(s, 'base64').toString('binary'), Uint8Array, Float32Array, Math, isFinite, String, Object, Promise, Error,
  document: { getElementById: id => els[id] || (els[id] = fake(id)), createElement: t => fake(t), querySelector: () => els.tb || (els.tb = fake('tbody')) },
  window: { matchMedia: () => ({ matches: false }) }, requestAnimationFrame: f => { rafQ.push(f); return rafQ.length; },
  fetch: async p => ({ ok: true, json: async () => JSON.parse(fs.readFileSync('dist/' + p, 'utf8')) }) };
sandbox.self = sandbox; vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('dist/protocol.js', 'utf8'), sandbox);
vm.runInContext(fs.readFileSync('dist/paint.js', 'utf8'), sandbox);
vm.runInContext(scripts[0], sandbox);
setTimeout(() => {
  if (els.msg.textContent) throw new Error('msg: ' + els.msg.textContent);
  console.log('grid children', els.grid.children.length, '(expect 168) all-moves rows', els.all.children.length, 'now rows', els.now.children.length, 'parts rows', els.tb.children.length, 'play disabled', els.play.disabled);
  els.play.fire('click');
  const au = els.au; let frames = 0;
  for (let t = 0; t < 12; t += 1 / 60) { au.currentTime = t; const q = rafQ.splice(0); q.forEach(f => f()); frames += q.length; }
  let s = 0; const d = els.cv.lastImg.data; for (let i = 0; i < d.length; i += 4) s += d[i];
  console.log('frames', frames, 'mean red at 12 s', (s / (d.length / 4)).toFixed(1), 'clock', els.clock.textContent, '|', els.where.textContent, '| button', els.play.textContent);
  // seek by clicking phrase 12, then the tail
  els.grid.children[13].fire('click');
  au.currentTime += 0.02; rafQ.splice(0).forEach(f => f());
  console.log('after jump:', els.clock.textContent, '|', els.where.textContent, '| heading', els.nowN.textContent);
  au.currentTime = 295; rafQ.splice(0).forEach(f => f()); console.log('tail:', els.where.textContent);
}, 300);
