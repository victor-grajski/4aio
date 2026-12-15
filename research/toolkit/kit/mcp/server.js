#!/usr/bin/env node
// A room as an MCP server, so that any agent host can seat a player without custom code, and so that a host
// which shows MCP Apps can put a desk for a person inside the conversation.
//   ROOM_PORT=7400 node mcp/server.js <instrument dir>
// Speaks JSON-RPC over stdin and stdout, one message per line. No dependencies. It holds no state of its own:
// every call goes to the room, which stays the one place where the piece lives.
const http = require('http'), fs = require('fs'), path = require('path'), readline = require('readline');
const { load } = require('../core/instrument.js'), Moments = require('../core/moments.js');
const instDir = process.argv[2]; if (!instDir) { console.error('usage: node mcp/server.js <instrument dir>'); process.exit(1); }
const PORT = +(process.env.ROOM_PORT || 7400), inst = load(instDir);
const UI = 'ui://swarm-score/desk.html', MIME = 'text/html;profile=mcp-app', EXT = 'io.modelcontextprotocol/ui';
const KNOWN = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

function room(method, p, body) {
  return new Promise((ok, bad) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: { 'content-type': 'application/json' } }, res => { let x = ''; res.on('data', y => x += y); res.on('end', () => { try { ok({ code: res.statusCode, body: JSON.parse(x) }); } catch (e) { bad(e); } }); });
    r.on('error', e => bad(new Error(e.code === 'ECONNREFUSED' ? 'no room is answering on port ' + PORT : e.message))); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
// the page: one file, everything inlined, because a sandboxed page may load nothing from outside
function deskHtml() {
  const rd = f => fs.readFileSync(f, 'utf8'), b = inst.browser;
  if (!b) throw new Error('this instrument does not say how a page loads it (exports.browser)');
  const scripts = [path.join(__dirname, '../core/score.js'), path.join(__dirname, '../core/painter-base.js')].concat(b.files.map(f => path.join(inst.dir, f))).concat([path.join(__dirname, 'desk-logic.js')]).map(rd);
  const bind = 'var DESK_INSTRUMENT = { spec: ' + b.spec + ', Engine: ' + b.engine + ', Painter: ' + (b.painter || 'null') + ' };';
  return rd(path.join(__dirname, 'desk-page.html')).replace('/*SCRIPTS*/', () => scripts.concat([bind]).join('\n;\n').replace(/<\/script/g, '<\\/script'));
}
const partNames = Object.keys(inst.spec.parts), moveProps = {
  part: { type: 'string', enum: partNames }, op: { type: 'string', enum: ['hold', 'nudge', 'step'] },
  param: { type: 'string', description: 'for nudge: the setting to change' }, index: { type: 'integer', description: 'for step: which entry of the steps list' },
  by: { type: 'integer', description: 'how many steps up (positive) or down' }, over: { type: 'integer', enum: inst.spec.overChoices, description: 'phrases the change takes to arrive' },
  note: { type: 'string', description: 'a few words to the other players (optional)' }
};
const appOnly = { ui: { resourceUri: UI, visibility: ['app'] } };
const TOOLS = [
  { name: 'room_rules', description: 'The rules of the room and what each part is. Read once before playing.', inputSchema: { type: 'object', properties: {} } },
  { name: 'room_look', description: 'The situation for one part: the phrase being decided, every part\'s settings, what was heard, what the others did and said, and anything a person did.', inputSchema: { type: 'object', properties: { part: moveProps.part }, required: ['part'] } },
  { name: 'room_move', description: 'One move for one part for the phrase being decided: hold, nudge one setting, or step one entry of a steps list.', inputSchema: { type: 'object', properties: moveProps, required: ['part', 'op'] } },
  { name: 'open_desk', description: 'Open the desk: a page where the person hears and sees the piece, takes one part into their own hands, gives it back, asks everyone to stay, or moves on.', inputSchema: { type: 'object', properties: {} }, _meta: { ui: { resourceUri: UI } } },
  { name: 'desk_poll', description: 'The desk reads the room.', inputSchema: { type: 'object', properties: { have: { type: 'integer' } } }, _meta: appOnly },
  { name: 'desk_act', description: 'The person takes a part, gives it back, asks everyone to stay, or moves on.', inputSchema: { type: 'object', properties: { what: { type: 'string', enum: ['take', 'release', 'linger', 'skip'] }, part: moveProps.part, why: { type: 'string', enum: ['like', 'change'] }, words: { type: 'string' }, phrases: { type: 'integer' }, at: { type: 'number' } }, required: ['what'] }, _meta: appOnly },
  { name: 'desk_move', description: 'The person\'s own move on a part they hold.', inputSchema: { type: 'object', properties: moveProps, required: ['part', 'op'] }, _meta: appOnly }
];
const text = (t, extra) => Object.assign({ content: [{ type: 'text', text: t }] }, extra || {});
const fail = t => ({ content: [{ type: 'text', text: t }], isError: true });
const moveOf = a => a.op === 'hold' ? { op: 'hold' } : a.op === 'step' ? { op: 'step', index: a.index, by: a.by, over: a.over } : { op: 'nudge', param: a.param, by: a.by, over: a.over };

async function call(name, a) {
  a = a || {};
  if (name === 'room_rules') { const s = (await room('GET', '/protocol')).body; return text(JSON.stringify({ version: s.version, rule: s.rule, clock: s.clock, key: s.key, moves_arrive_over: s.overChoices, largest_step: s.maxBy, parts: s.parts })); }
  if (name === 'room_look') { const r = await room('GET', '/sitrep?now=1&part=' + encodeURIComponent(a.part)); return r.code === 200 ? text(JSON.stringify(r.body)) : fail(r.body.error); }
  if (name === 'room_move' || name === 'desk_move') {
    const hand = name === 'desk_move', cur = await room('GET', '/sitrep?now=1&part=' + encodeURIComponent(a.part) + (hand ? '&hand=1' : ''));
    if (cur.code !== 200) return fail(cur.body.error); if (cur.body.done) return text('The piece is over.');
    const r = await room('POST', '/move', { part: a.part, phrase: cur.body.deciding_phrase, move: moveOf(a), note: a.note || '', hand, wait: false });
    return r.code === 200 ? text((r.body.shadow ? 'Written down for phrase ' : 'Accepted for phrase ') + cur.body.deciding_phrase + '.', { structuredContent: { phrase: cur.body.deciding_phrase } }) : fail('Refused: ' + r.body.error);
  }
  if (name === 'open_desk' || name === 'desk_poll') {
    const d = (await room('GET', '/desk')).body, have = a.have | 0, ls = Moments.lessons(inst, d.score);
    // the page already has the first `have` phrases: send only what is new
    const sc = Object.assign({}, d.score, { events: d.score.events.filter(e => e.phrase >= have), heard: undefined, shadows: undefined });
    const out = Object.assign({}, d, { score: sc, events_from: have, lessons: ls.length, lessons_text: Moments.asText(ls) });
    return text(name === 'open_desk' ? 'The desk is open. The room is ' + (d.done ? 'finished' : 'deciding phrase ' + d.deciding_phrase + ' of ' + d.phrases_total) + '. The person can take a part there; what they do comes back as notes.' : 'ok', { structuredContent: out });
  }
  if (name === 'desk_act') { const r = await room('POST', '/' + a.what, a); return r.code === 200 ? text(r.body.moment, { structuredContent: r.body }) : fail('Refused: ' + r.body.error); }
  return fail('unknown tool ' + name);
}
let uiClient = false;
async function handle(m) {
  if (m.method === 'initialize') {
    const cap = m.params && m.params.capabilities && m.params.capabilities.extensions && m.params.capabilities.extensions[EXT];
    uiClient = !!(cap && cap.mimeTypes && cap.mimeTypes.includes(MIME));
    return { protocolVersion: KNOWN.includes(m.params && m.params.protocolVersion) ? m.params.protocolVersion : KNOWN[1], capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'swarm-score-room', version: '0.1.0' }, instructions: 'A room where each player holds one part of a piece of sound and picture and makes one small move per phrase. Call room_rules first.' };
  }
  if (m.method === 'ping') return {};
  if (m.method === 'tools/list') return { tools: TOOLS };
  if (m.method === 'tools/call') { try { return await call(m.params.name, m.params.arguments); } catch (e) { return fail(e.message); } }
  if (m.method === 'resources/list') return { resources: [{ uri: UI, name: 'desk', description: 'A desk for a person in the room', mimeType: MIME }] };
  if (m.method === 'resources/read') {
    if (!m.params || m.params.uri !== UI) throw Object.assign(new Error('unknown resource'), { code: -32002 });
    return { contents: [{ uri: UI, mimeType: MIME, text: deskHtml(), _meta: { ui: { prefersBorder: false } } }] };
  }
  throw Object.assign(new Error('method not found: ' + m.method), { code: -32601 });
}
readline.createInterface({ input: process.stdin }).on('line', async line => {
  if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch (e) { return; }
  if (m.id === undefined || m.id === null) return;                       // a notification: nothing to answer
  try { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: await handle(m) }) + '\n'); }
  catch (e) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: e.code || -32603, message: e.message } }) + '\n'); }
});
