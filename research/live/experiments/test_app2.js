// Runs the page's app.js and worklet.js outside a browser on a made-up clock, with stand-ins for the
// DOM, the canvas and Web Audio. Checks that the whole chain runs and that what reaches the "speakers"
// is the same sound as the proof's offline engine.
const fs = require('fs'), vm = require('vm'), path = require('path');
const MODE = process.argv[2] || 'recorded', MAXSEC = +process.argv[3] || 400, ENDAT = +process.argv[4] || 0;
let now = 0;                                   // made-up time in ms
const els = {}, rafQ = [], timers = []; let errors = [];
const GLON = process.env.GL === '1', glStat = { draws: 0, tex: 0, sub: 0, sizes: {}, mix: [1e9, -1e9], uniforms: {} };
function mkGL(canvas) {                          // a stand-in graphics chip: accepts every call, counts the draws
  const fns = { createShader: () => ({}), createProgram: () => ({}), createTexture: () => ({}), createVertexArray: () => ({}), createBuffer: () => ({}),
    getShaderParameter: () => true, getProgramParameter: () => true, getUniformLocation: (p, n) => n, getExtension: () => null, getParameter: () => 'stand-in chip',
    readPixels: (x, y, w, h, f, t, a) => a.fill(78), drawArrays: () => { glStat.draws++; glStat.sizes[canvas.width + 'x' + canvas.height] = (glStat.sizes[canvas.width + 'x' + canvas.height] || 0) + 1; },
    texImage2D: () => { glStat.tex++; }, texSubImage2D: () => { glStat.sub++; },
    uniform4f: (n, a, b, c, d) => { if (![a, b, c, d].every(Number.isFinite)) throw new Error('bad uniform ' + n); glStat.uniforms[n] = [a, b, c, d]; if (n === 'uMix') { glStat.mix[0] = Math.min(glStat.mix[0], a); glStat.mix[1] = Math.max(glStat.mix[1], a); } },
    uniform4fv: (n, a) => { for (const v of a) if (!Number.isFinite(v)) throw new Error('bad uniform ' + n); glStat.uniforms[n] = Array.from(a); } };
  return new Proxy({}, { get(t, p) { if (p in fns) return fns[p]; if (typeof p === 'string' && /^[A-Z0-9_]+$/.test(p)) return p; return () => {}; } });
}
function mkEl(id) {
  const e = { id, children: [], style: {}, hidden: false, disabled: false, value: '1', className: '', _t: '', listeners: {},
    appendChild(c) { this.children.push(c); if (c.id && c.id[0] !== '<') els[c.id] = c; return c; }, addEventListener(t, f) { this.listeners[t] = f; },
    getContext(type) { if (type === 'webgl2') return GLON ? mkGL(e) : null; return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData() { e.puts = (e.puts || 0) + 1; } }; },
    requestFullscreen() { return Promise.resolve(); } };
  Object.defineProperty(e, 'textContent', { get() { return this._t; }, set(v) { this._t = String(v); if (v === '') this.children = []; } });
  return e;
}
const document = { hidden: false, getElementById(id) { return els[id] || (els[id] = mkEl(id)); }, createElement(t) { return mkEl('<' + t + '>'); },
  querySelector() { return { value: MODE }; }, querySelectorAll() { return []; }, addEventListener() {} };
let proc = null, outL = [], outR = [], frame = 0;
function loadWorklet() {
  const ctx = { AudioWorkletProcessor: class { constructor() { this.port = { postMessage: d => toMain.push(d), onmessage: null }; } }, registerProcessor(n, C) { ctx.C = C; } };
  Object.defineProperty(ctx, 'currentFrame', { get: () => frame });
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, 'page2/worklet.js'), 'utf8'), ctx); return ctx.C;
}
const toMain = [], toProc = []; let node = null;
class AudioContext { constructor(o) { this.sampleRate = (o && o.sampleRate) || 44100; this.baseLatency = 0.005; this.outputLatency = 0.02; this.destination = {};
    this.audioWorklet = { addModule: async () => { AudioContext.C = loadWorklet(); } }; }
  get currentTime() { return frame / this.sampleRate; } resume() { return Promise.resolve(); } close() { this.closed = true; } }
class AudioWorkletNode { constructor() { proc = new AudioContext.C(); node = this; this.port = { postMessage: d => toProc.push(d), onmessage: null }; } connect() {} disconnect() { proc = null; } }
const win = { AudioContext, matchMedia: () => ({ matches: false }) };
const g = { self: null, window: win, document, AudioContext, AudioWorkletNode, navigator: {}, performance: { now: () => now }, console,
  requestAnimationFrame(f) { rafQ.push(f); return rafQ.length; }, setInterval(f, ms) { timers.push({ f, ms, next: now + ms }); return timers.length; }, clearInterval(i) { if (i && timers[i - 1]) timers[i - 1].dead = true; },
  setTimeout(f, ms) { timers.push({ f, ms, next: now + ms, once: true }); return timers.length; }, clearTimeout(i) { if (i && timers[i - 1]) timers[i - 1].dead = true; },
  fetch: async (u) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(__dirname, 'page2', u), 'utf8')) }), atob: s => Buffer.from(s, 'base64').toString('binary'), Int16Array,
  Float32Array, Float64Array, Uint8Array, Uint16Array, Uint8ClampedArray, Int32Array, Math, Promise, JSON, Object, String, Number, Array, Date, Error, isFinite, parseInt };
g.self = g; Object.assign(g, win);
if (MODE === 'agents') {                       // a stand-in model: answers after 1 to 4 s of made-up time, sometimes with rubbish
  let k = 0; g.window.claude = g.claude = { use: async () => (async (prompt) => { const my = ++k; await new Promise(ok => g.setTimeout(ok, 1000 + (my * 937) % 3000));
    const part = /You are the (\w+) player/.exec(prompt)[1], off = new RegExp('YOUR SETTINGS[^\\n]*\\{on:0').test(prompt);
    if (my % 11 === 0) return { text: 'I think I will hold.' };
    if (my % 13 === 0) { const e = new Error('x'); e.code = 'rate_limited'; throw e; }
    if (off) return { text: '```json\n{"op":"nudge","param":"on","by":1,"over":2,"why":"coming in <b>now</b>"}\n```' };
    return { text: my % 3 ? '{"op":"hold","why":"sitting"}' : '{"op":"nudge","param":"level","by":' + (my % 2 ? 1 : -1) + ',"over":4,"why":"small move"}' }; }) };
}
vm.createContext(g);
document.getElementById('pic').value = 'liquid';
for (const f of ['protocol.js', 'audio.js', 'paint.js', 'live.js', 'fog.js', 'picture.js', 'players.js', 'run-a.js', 'app.js']) {
  try { vm.runInContext(fs.readFileSync(path.join(__dirname, 'page2', f), 'utf8'), g, { filename: f }); } catch (e) { console.log('LOAD ERROR', f, e.stack.split('\n').slice(0, 4).join('\n')); process.exit(1); }
}
const flush = () => new Promise(ok => setImmediate(ok));
(async () => {
  await flush(); await flush();
  console.log('agents row hidden:', els['mode-agents'].hidden, '| chip canvas hidden:', document.getElementById('cvgl').hidden, '| plain canvas hidden:', document.getElementById('cv').hidden, '| picture choice:', document.getElementById('pic').value, 'disabled', document.getElementById('pic').disabled, '| sizes offered:', document.getElementById('size').children.map(c => c.textContent).join(', '), '| note:', document.getElementById('picnote').hidden ? '(hidden)' : document.getElementById('picnote').textContent);
  console.log('draws before start:', glStat.draws);
  if (process.env.PIC) document.getElementById('pic').value = process.env.PIC;
  document.getElementById("start").listeners.click();
  let lastRaf = 0, ended = false, pressedEnd = false; const t0 = Date.now();
  for (let i = 0; frame < MAXSEC * 48000; i++) {
    await flush();
    if (proc) {
      while (toProc.length) proc.port.onmessage({ data: toProc.shift() });
      const L = new Float32Array(128), R = new Float32Array(128); proc.process([], [[L, R]]); outL.push(L); outR.push(R);
    }
    frame += 128; now = frame / 48;
    while (toMain.length && node) { const d = toMain.shift(); try { node.port.onmessage({ data: d }); } catch (e) { errors.push(e.stack); break; } }
    for (const t of timers) if (!t.dead && now >= t.next) { if (t.once) t.dead = true; else t.next += t.ms; try { t.f(); } catch (e) { errors.push(e.stack); } }
    if (now - lastRaf >= 500) { lastRaf = now; const q = rafQ.splice(0); for (const f of q) try { f(); } catch (e) { errors.push(e.stack); } }
    if (process.env.LOSE && !g.lostDone && now >= +process.env.LOSE * 1000) { g.lostDone = true; console.log('taking the chip away at', process.env.LOSE, 's'); document.getElementById('cvgl').listeners.webglcontextlost({ preventDefault() {} }); }
    if (ENDAT && !pressedEnd && now >= ENDAT * 1000) { pressedEnd = true; console.log('pressing End at', ENDAT, 's; button says', document.getElementById("start").textContent); document.getElementById("start").listeners.click(); }
    if (errors.length) break;
    if (i % 40000 === 0) console.log((now / 1000).toFixed(0) + 's', '|', document.getElementById("clock").textContent, '|', document.getElementById("where").textContent, '|', document.getElementById("next").textContent, '|', document.getElementById("health").textContent.slice(0, 200));
    if (document.getElementById("where").textContent === 'ended') { ended = true; break; }
  }
  console.log('errors:', errors.length ? errors[0] : 'none');
  console.log('ended:', ended, '| msg:', document.getElementById("msg").textContent, '| button:', document.getElementById("start").textContent, '| wall s', ((Date.now() - t0) / 1000).toFixed(0));
  console.log('health:', document.getElementById("health").textContent);
  console.log('canvas frames put:', document.getElementById("cv").puts, '| log rows:', document.getElementById("log").children.length, '| first log row:', document.getElementById("log").children[0] && document.getElementById("log").children[0].children.map(c => c.textContent).join(' / '));
  console.log('chip draws:', glStat.draws, JSON.stringify(glStat.sizes), '| liquid uploads:', glStat.tex, glStat.sub, '| fog share seen min max:', glStat.mix.map(x => x.toFixed(3)).join(' '), '| last uAp', (glStat.uniforms.uAp || []).map(x => x.toFixed(3)).join(' '), '| last uFloor', (glStat.uniforms.uFloor || []).map(x => x.toFixed(3)).join(' '));
  console.log('seat rows:', document.getElementById("seats").children.length);
  // what reached the speakers
  const N = outL.length * 128, X = new Float32Array(N); let nz = -1, peak = 0; for (let b = 0; b < outL.length; b++) X.set(outL[b], b * 128);
  for (let i = 0; i < N; i++) { const a = Math.abs(X[i]); if (a > peak) peak = a; if (nz < 0 && a > 0) nz = i; }
  console.log('samples out', N, 'first nonzero at', nz, 'peak', peak.toFixed(3));
  if (MODE === 'recorded' && !ENDAT) {
    const P = require('./snap/protocol.js'), { Engine } = require('./snap/audio.js'), score = JSON.parse(fs.readFileSync('./run-A/score.json', 'utf8'));
    const e = new Engine(48000); e.totalPhrases = score.clock.phrases; e.meters = new Float32Array(Math.ceil((e.totalSamples() + 48000) / Engine.METER_HOP) * Engine.NM); e.setGlides(P.glidesFromScore(score));
    const total = e.totalSamples(), RL = new Float32Array(total), RR = new Float32Array(total); e.render(RL, RR, total);
    // the worklet starts playing at some block; find the offset by the first nonzero sample
    let rz = 0; while (rz < total && RL[rz] === 0) rz++;
    const off = nz - rz; let diff = 0, cmp = 0; for (let i = 0; i < total && i + off < N; i++) { cmp++; if (X[i + off] !== RL[i]) diff++; }
    console.log('offline reference: total', total, 'offset of the live output', off, 'compared', cmp, 'differing', diff);
  }
})();
