#!/usr/bin/env node
// A stand-in host, to try the whole chain without a real chat app or a browser:
//   room (wall clock, sped up)  <-  MCP server (stdio)  <-  this host  <-  the desk page (its real script, on a fake page)
// Three code players sit in the room through the MCP tools, like agents would. A scripted person presses the
// page's own buttons. Then the score, the sound the page made and the notes it sent are checked.
//   node mcp/test-host.js <instrument dir> <run dir> [port] [speed]
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), vm = require('vm'), readline = require('readline');
const { load } = require('../core/instrument.js'), Render = require('../core/render.js'), Moments = require('../core/moments.js');
const [instDir, runDir, portArg, speedArg] = process.argv.slice(2);
if (!instDir || !runDir) { console.log('usage: node mcp/test-host.js <instrument dir> <run dir> [port] [speed]'); process.exit(1); }
const PORT = +(portArg || 7431), SPEED = +(speedArg || 8), inst = load(instDir), spec = inst.spec, SR = 48000;
const KIT = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const say = (ok, t) => { console.log((ok ? 'PASS ' : 'FAIL ') + t); if (!ok) fails++; };

(async () => {
  fs.rmSync(runDir, { recursive: true, force: true }); fs.mkdirSync(runDir, { recursive: true });
  const roomP = spawn('node', [path.join(KIT, 'core/room.js'), instDir, runDir, String(PORT)], { env: Object.assign({}, process.env, { CLOCK: 'wall', SPEED: String(SPEED), LINGER_MS: '6000' }) });
  let roomLog = ''; roomP.stdout.on('data', d => roomLog += d); roomP.stderr.on('data', d => roomLog += d); roomP.on('exit', c => { if (c) console.log('THE ROOM STOPPED:\n' + roomLog.split('\n').slice(-14).join('\n')); });
  const srv = spawn('node', [path.join(KIT, 'mcp/server.js'), instDir], { env: Object.assign({}, process.env, { ROOM_PORT: String(PORT) }) });
  srv.stderr.on('data', d => process.stderr.write('server: ' + d));
  let nid = 1; const waiting = {};
  readline.createInterface({ input: srv.stdout }).on('line', l => { const m = JSON.parse(l); if (waiting[m.id]) { waiting[m.id](m); delete waiting[m.id]; } });
  const rpc = (method, params) => new Promise(ok => { const id = nid++; waiting[id] = ok; srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const T_ROOM = Date.now(); await sleep(250);

  // ---- 1. the server side, as a host sees it
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'stand-in host', version: '0' }, capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } });
  say(init.result && init.result.serverInfo && init.result.capabilities.tools, 'the server answers initialize (' + init.result.protocolVersion + ')');
  srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const tools = (await rpc('tools/list', {})).result.tools, vis = t => (t._meta && t._meta.ui && t._meta.ui.visibility) || ['model', 'app'];
  const forModel = tools.filter(t => vis(t).includes('model')).map(t => t.name), forApp = tools.filter(t => vis(t).includes('app')).map(t => t.name);
  say(forModel.join() === 'room_rules,room_look,room_move,open_desk', 'the model is offered: ' + forModel.join(', '));
  say(['desk_poll', 'desk_act', 'desk_move'].every(n => forApp.includes(n) && !forModel.includes(n)), 'the page alone may call: desk_poll, desk_act, desk_move');
  const opener = tools.find(t => t.name === 'open_desk'), uri = opener._meta.ui.resourceUri;
  const res = (await rpc('resources/read', { uri })).result.contents[0], html = res.text;
  say(res.mimeType === 'text/html;profile=mcp-app' && uri.startsWith('ui://'), 'open_desk points to a page: ' + uri + ', ' + Math.round(html.length / 1024) + ' KB');
  const outside = html.match(/(src|href)\s*=\s*["']?(https?:)?\/\//g), nets = html.match(/\b(fetch|XMLHttpRequest|WebSocket|importScripts|AudioWorklet)\b/g);
  say(!outside && !nets, 'the page is one file and asks for nothing from outside (so the strictest default page rules are enough)');
  const bad = await rpc('resources/read', { uri: 'ui://other' }); say(!!bad.error, 'an unknown page is refused');

  // ---- 2. three code players, seated through the MCP tools (what an agent host would do)
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
  const rules = JSON.parse((await call('room_rules', {})).content[0].text);
  say(Object.keys(rules.parts).length === Object.keys(spec.parts).length, 'room_rules gives the parts: ' + Object.keys(rules.parts).join(', '));
  const PLAN = { ground: [[0, 'on', 1], [3, 'beat', 2], [5, 'pitch', 2]], air: [[1, 'on', 1], [4, 'height', 4], [7, 'breath', 2]], bell: [[1, 'on', 1], [3, 'hits', 4], [6, 'ring', 3], [8, 'hits', 2]] };
  let over = false; const refused = [];
  async function player(part) {
    let last = -1;
    while (!over) {
      const lk = await call('room_look', { part }); if (lk.isError) return; const s = JSON.parse(lk.content[0].text); if (s.done) return;
      if (s.deciding_phrase !== last && s.you_are_free) {
        last = s.deciding_phrase;
        const want = (PLAN[part] || []).filter(w => w[0] <= last).find(w => s.your_state[w[1]] !== w[2]);
        const a = want ? { part, op: 'nudge', param: want[1], by: Math.max(-spec.maxBy, Math.min(spec.maxBy, want[2] - s.your_state[want[1]])), over: 1, note: 'heading for ' + want[1] + ' ' + want[2] } : { part, op: 'hold' };
        const r = await call('room_move', a); if (r.isError && !/too late|already answered|not \d+$|no room/.test(r.content[0].text)) refused.push(part + ' p' + last + ': ' + r.content[0].text);
      }
      await sleep(40);
    }
  }
  const players = Object.keys(spec.parts).map(player);

  // ---- 3. the page: its real script, on a fake page, with this host on the other side of postMessage
  const context = [], pageErrors = [], appCalls = {}, bufs = [], starts = [], stops = [];
  function El(tag) { this.tag = tag; this.children = []; this.style = { setProperty() {} }; this.className = ''; this.textContent = ''; this.hidden = false; this.disabled = false; this.value = ''; }
  El.prototype.appendChild = function (c) { this.children.push(c); c.parent = this; return c; };
  El.prototype.insertBefore = function (c) { this.children.push(c); return c; };
  El.prototype.getContext = function () { const self = this; return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: img => { self.last = img; self.frames = (self.frames || 0) + 1; } }; };
  const byId = {}; ['pic', 'sound', 'stay', 'on', 'full', 'where', 'parts', 'note', 'bar'].forEach(id => byId[id] = new El(id)); byId.pic.width = 240; byId.pic.height = 135;
  const audioNow = () => (Date.now() - T_ROOM) / 1000 * SPEED;                    // the fake sound clock runs as fast as the room
  function FakeAudio() { this.sampleRate = SR; this.destination = {}; }
  Object.defineProperty(FakeAudio.prototype, 'currentTime', { get: audioNow });
  FakeAudio.prototype.resume = function () {};
  FakeAudio.prototype.createBuffer = function (ch, n) { const c = [new Float32Array(n), new Float32Array(n)]; return { length: n, getChannelData: i => c[i] }; };
  FakeAudio.prototype.createGain = function () { return { connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime(v, t) { stops.push(t); } } }; };
  FakeAudio.prototype.createBufferSource = function () { const s = { connect() {}, start(when) { bufs.push(s.buffer); starts.push(when); }, stop() {} }; return s; };
  let listener = null, rafs = [];
  const hostContext = { theme: 'dark', displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'] };
  async function fromPage(m) {                                                    // what a host does with a message from the page
    const answer = (result, error) => listener({ source: win.parent, data: error ? { jsonrpc: '2.0', id: m.id, error } : { jsonrpc: '2.0', id: m.id, result } });
    if (m.method === 'ui/initialize') return answer({ protocolVersion: '2026-01-26', hostInfo: { name: 'stand-in host', version: '0' }, hostCapabilities: { serverTools: {}, updateModelContext: { text: {} } }, hostContext });
    if (m.method === 'ui/notifications/initialized') { const r = await call('open_desk', {}); return listener({ source: win.parent, data: { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: r } }); }
    if (m.method === 'ui/notifications/size-changed') return;
    if (m.method === 'tools/call') {
      appCalls[m.params.name] = (appCalls[m.params.name] || 0) + 1;
      if (!forApp.includes(m.params.name)) return answer(null, { code: -32000, message: 'the page may not call ' + m.params.name });
      return answer(await call(m.params.name, m.params.arguments));
    }
    if (m.method === 'ui/update-model-context') { context.push(m.params.content[0].text); return answer({}); }
    if (m.method === 'ui/request-display-mode') { hostContext.displayMode = m.params.mode; return answer({ mode: m.params.mode }); }
    if (m.id != null) answer(null, { code: -32601, message: 'not known: ' + m.method });
  }
  const win = { parent: { postMessage: m => { fromPage(JSON.parse(JSON.stringify(m))).catch(e => pageErrors.push('host: ' + e.message)); } }, addEventListener: (k, fn) => { listener = fn; }, AudioContext: FakeAudio };
  const sandbox = { window: win, document: { getElementById: id => byId[id], createElement: t => new El(t), documentElement: { scrollWidth: 760, scrollHeight: 900 } }, performance: { now: () => Date.now() }, requestAnimationFrame: fn => { rafs.push(fn); }, setInterval: (fn, ms) => setInterval(fn, Math.max(20, ms / SPEED)), clearInterval, setTimeout, Promise, console, Float32Array, Uint8ClampedArray, Uint8Array, Float64Array, Int32Array, Math, JSON, Object, Array, Error };
  sandbox.self = sandbox; win.addEventListener = (k, fn) => { listener = fn; }; sandbox.addEventListener = win.addEventListener; Object.assign(win, { postMessage() {} });
  sandbox.window = Object.assign(sandbox, win);                                   // in a page, window is the global
  sandbox.DESK_RATE = SPEED;                                                     // the pretend sound clock runs as fast as the room
  vm.createContext(sandbox);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  try { vm.runInContext(scripts[0], sandbox); vm.runInContext(scripts[1], sandbox); } catch (e) { pageErrors.push('script: ' + e.stack.split('\n').slice(0, 3).join(' ')); }
  const frames = setInterval(() => { const r = rafs; rafs = []; r.forEach(fn => { try { fn(); } catch (e) { pageErrors.push('frame: ' + e.message); } }); }, 80);
  const desk = vm.runInContext('typeof DESK_INSTRUMENT', sandbox);
  say(desk === 'object' && !pageErrors.length, 'the page\'s own script runs with no module system around it' + (pageErrors.length ? ': ' + pageErrors[0] : ''));
  await sleep(400);
  const cards = () => byId.parts.children, card = part => cards().find(c => c.children[0].children[0].textContent === part);
  const click = async el => { if (el.disabled) throw new Error('that control is switched off'); el.onclick(); await sleep(120); };
  say(cards().length === Object.keys(spec.parts).length, 'the page built a card for each part: ' + cards().map(c => c.children[0].children[0].textContent).join(', '));
  await click(byId.sound);
  say(byId.sound.textContent === 'Sound is on', 'sound starts on a press (pages may not start sound by themselves)');

  // the scripted person: what they press, at which phrase being decided
  const deciding = () => { const m = /phrase (\d+) of/.exec(byId.where.textContent); return m ? +m[1] - 1 : byId.where.textContent.includes('over') ? 1e9 : -1; };
  const until = async p => { while (deciding() < p) await sleep(25); };
  const log = [], part = 'bell', pressed = [];
  try {
    await until(4); const c = card(part), head = c.children[0], body = c.children[1];
    await click(head.children[2]); log.push('took ' + part + ' at ' + deciding()); pressed.push('take');
    say(c.className.includes('mine') && head.children[2].textContent === 'Give back', 'after "Take over" the card is marked as the person\'s');
    const grid = body.children.find(x => x.className === 'steps'), cellsOf = name => body.children.find(r => r.className === 'row' && r.children[0].textContent === name).children.filter(x => x.tag === 'button');
    const live = arr => arr.filter(x => !x.disabled);
    if (grid) { const b = live(grid.children)[0]; await click(b); log.push('pressed a step (' + b.title + ') at ' + deciding()); pressed.push('step'); }
    await until(5); const ring = live(cellsOf(Object.keys(spec.parts[part].params).pop())); if (ring.length) { await click(ring[ring.length - 1]); log.push('pressed a setting at ' + deciding()); pressed.push('nudge'); }
    await until(6); if (grid) { const b = live(grid.children).pop(); if (b) { await click(b); log.push('pressed a step (' + b.title + ') at ' + deciding()); } }
    await until(7); head.children[3].value = 'like'; await click(head.children[2]); log.push('gave it back, saying they liked it, at ' + deciding()); pressed.push('release');
    await click(byId.stay); log.push('asked everyone to stay at ' + deciding()); pressed.push('linger');
    await until(9); await sleep(1000 * 0.35 * inst.proto.phraseSeconds(spec.clock) / SPEED); await click(byId.on); log.push('pressed "Move on" while deciding ' + (deciding() - 1) + ' or ' + deciding()); pressed.push('skip');
    await click(byId.full);
  } catch (e) { pageErrors.push('person: ' + e.message); }
  while (deciding() < 1e9 && roomP.exitCode === null) await sleep(50);
  await sleep(600); over = true; clearInterval(frames); await Promise.all(players);
  console.log('     the person: ' + log.join('; '));
  say(!pageErrors.length, 'no error in the page from start to end' + (pageErrors.length ? ': ' + pageErrors.join(' | ') : ''));
  say(!refused.length, 'no player move was refused for a reason other than timing' + (refused.length ? ': ' + refused.join(' | ') : ''));
  say(hostContext.displayMode === 'fullscreen', 'the page asked for the full screen and got it');
  say(byId.pic.frames > 20 && byId.pic.last.data.some((v, i) => i % 4 < 3 && v > 40), 'the picture was drawn ' + byId.pic.frames + ' times and is not black');

  // ---- 4. what is left behind
  const score = JSON.parse(fs.readFileSync(path.join(runDir, 'score.json'), 'utf8')), kinds = score.moments.map(m => m.kind);
  say(['take', 'release', 'linger', 'skip'].every(k => kinds.includes(k)), 'the score keeps the moments: ' + score.moments.map(m => m.kind + '@' + m.phrase + (m.why ? '(' + m.why + ')' : '')).join(', '));
  const hand = score.events.filter(e => e.hand && e.move.op !== 'hold');
  say(hand.length >= 2, 'the person\'s own moves are in the score: ' + hand.map(e => 'p' + e.phrase + ' ' + inst.proto.moveText(e)).join(' | '));
  say(score.shadows.length >= 1, score.shadows.length + ' shadow answers kept (what the player or the others would have done)');
  const lingerM = score.moments.find(m => m.kind === 'linger'), during = score.events.filter(e => lingerM && e.phrase >= lingerM.phrase && e.phrase < lingerM.phrase + lingerM.phrases && e.move.op !== 'hold');
  say(lingerM && !during.length, 'while everyone stayed, nothing moved (phrases ' + (lingerM ? lingerM.phrase + ' to ' + (lingerM.phrase + lingerM.phrases - 1) : '?') + ')');
  const dt = score.decidedAt.map((t, i) => i ? t - score.decidedAt[i - 1] : t), full = 1000 * inst.proto.phraseSeconds(score.clock) / SPEED, short = dt.map((x, i) => [i, x]).filter(x => x[1] < full * 0.85);
  say(short.length === 1, '"Move on" closed one phrase early: phrase ' + short.map(x => x[0] + ' after ' + Math.round(100 * x[1] / full) + '% of its length').join(', ') + ' (a full phrase here is ' + Math.round(full) + ' ms)');
  say(score.events.length === score.clock.phrases * Object.keys(spec.parts).length, 'every part has one move for every phrase (' + score.events.length + ' events)');
  // the sound the page made, against a replay of the finished score
  const off = Render.renderScore(inst, score, SR), e2 = inst.createEngine(SR, score); let pos = 0, differ = 0, n = 0;
  for (let i = 0; i < bufs.length; i++) { const L = bufs[i].getChannelData(0), R = bufs[i].getChannelData(1); for (let k = 0; k < L.length; k++) { if (L[k] !== off.L[pos + k] || R[k] !== off.R[pos + k]) differ++; } pos += L.length; n += L.length; }
  say(bufs.length === score.clock.phrases + 1 && differ === 0 && pos === off.L.length, 'the page made ' + bufs.length + ' pieces of sound (' + (n / SR).toFixed(1) + ' s); against a replay of the finished score ' + differ + ' samples differ');
  const gaps = []; for (let i = 1; i < starts.length; i++) { const end = starts[i - 1] + bufs[i - 1].length / SR; if (starts[i] > end + 0.002) gaps.push('before piece ' + i + ': ' + (starts[i] - end).toFixed(2) + ' s'); }
  const cut = starts.map((s, i) => i && s < starts[i - 1] + bufs[i - 1].length / SR - 0.01 ? i : -1).filter(i => i > 0);
  console.log('     the page timed itself: one full phrase takes ' + (sandbox.__desk ? sandbox.__desk.d.renderSec.toFixed(2) + ' s to make here, so the first phrase starts ' + (sandbox.__desk.d.lead / SPEED).toFixed(2) + ' s late' : ''));
  say(gaps.length === 0, 'no silence between phrases' + (gaps.length ? ' EXCEPT ' + gaps.join(', ') : '') + (SPEED === 1 ? ' (at true tempo)' : ' (everything sped up ' + SPEED + ' times, which leaves less slack than a real page has)'));
  console.log('     sound pieces began at (s): ' + starts.map(x => x.toFixed(1)).join(' '));
  say(cut.length === 1 && stops.length >= 1, 'the phrase in the air was faded and the next began early once: piece ' + cut.join(', '));
  const ls = Moments.lessons(inst, score);
  say(context.length >= 2 && /took|took over|person/i.test(context[context.length - 1]), 'the page told the conversation what the person did, ' + context.length + ' times; the last note has ' + context[context.length - 1].split('\n').length + ' lines');
  say(Object.keys(appCalls).every(n => forApp.includes(n)), 'the page called only its own tools: ' + Object.keys(appCalls).map(n => n + ' x' + appCalls[n]).join(', '));
  fs.writeFileSync(path.join(runDir, 'lessons.json'), JSON.stringify(ls, null, 1)); fs.writeFileSync(path.join(runDir, 'room.log'), roomLog);
  fs.writeFileSync(path.join(runDir, 'model-context.txt'), context[context.length - 1] || ''); fs.writeFileSync(path.join(runDir, 'desk.html'), html);
  console.log('\n--- the last note the page sent to the conversation ---\n' + (context[context.length - 1] || '(none)'));
  console.log('\n' + (fails ? fails + ' CHECKS FAILED' : 'All checks passed') + '. Not checked here: a real browser, a real chat app, real sound.');
  srv.kill(); roomP.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
