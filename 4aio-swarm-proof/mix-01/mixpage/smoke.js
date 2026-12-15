// Smoke test of the built mix page with a stub DOM (no browser here).
//   cd /home/user/swarm3 && node mixpage/smoke.js
// Loads the scripts of mixpage/out/index.html in document order into a vm context with a fake document, canvas,
// audio element and fetch, lets the page start up, then steps the fake audio clock across the whole mix.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const OUT = path.join(__dirname, 'out');
let fails = 0; const say = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
const data = JSON.parse(fs.readFileSync(path.join(OUT, 'data.json'), 'utf8'));

// ---------- the page as a text ----------
const scripts = [...html.matchAll(/<script(?:\s+src="([^"]+)")?\s*>([\s\S]*?)<\/script>/g)].map(m => ({ src: m[1] || null, code: m[2] }));
const main = scripts[scripts.length - 1].code;
const ids = [...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]);
const missing = [...main.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]).filter(u => !ids.includes(u));
say(!missing.length, 'every element the script asks for by id is in the page' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''));
say(/<title>Swarm mix 01<\/title>/.test(html) && /<audio id="au" src="mix\.mp3" preload="metadata">/.test(html) && /fetch\('data\.json'\)/.test(html), 'title "Swarm mix 01", <audio id="au" src="mix.mp3" preload="metadata">, fetch(\'data.json\')');
const order = scripts.map(s => s.src || 'inline').join(' ');
say(order === 'protocol.js blend.js inline paint-a.js inline paint-b.js inline paint-c.js inline paint-d.js inline inline', 'script order: ' + order);
const urls = [...html.matchAll(/https?:\/\/[^\s"')]+/g)].map(m => m[0]).filter(u => !/^https:\/\/fonts\.googleapis\.com/.test(u));
say(!urls.length, 'no external address in the page but the fonts' + (urls.length ? ' (found ' + urls.join(' ') + ')' : ''));
const banned = (html + JSON.stringify(data)).match(/\b(claude|anthropic|openai|chatgpt|gpt[-\s]?\d\w*|gemini|deepmind|mistral|llama|deepseek|grok|copilot)\b/gi);
say(!banned, 'no AI model or company name in index.html or data.json' + (banned ? ' (found ' + [...new Set(banned)].join(', ') + ')' : ''));
say(!/innerHTML|insertAdjacentHTML|document\.write/.test(main), 'the script never writes HTML from data (no innerHTML)');
data.tracks.forEach(t => { if (t.standIn) console.log('!!! track ' + t.id + ' in this build plays the STAND-IN score ' + t.standIn); });

// captions need spoken lines; if this build has none, two test lines stand in for this test only
let testVoice = false;
if (!data.voice || !data.voice.length) {
  testVoice = true;
  data.voice = [{ t: 131.2, seconds: 2.5, text: 'smoke test line one', mode: 'v', track: 'a', note: '' }, { t: 250.4, seconds: 3, text: 'smoke test line two', mode: 'w', track: 'b', note: '' }];
  console.log('note: data.json has no spoken lines, so the caption checks run on two test lines added in memory (the files are not changed)');
}

// ---------- stub DOM ----------
let clock = 0, slow = 0, puts = 0;
function fake(tag) {
  const h = {};
  const e = { tag, children: [], handlers: h, cls: new Set(), style: {}, width: 300, height: 150, _t: '', paused: true, ended: false, currentTime: 0, duration: NaN, value: '0', disabled: false,
    get textContent() { return this._t + this.children.map(c => c.textContent).join(' '); },
    set textContent(v) { this._t = String(v); this.children.length = 0; },
    set className(v) { this.cls = new Set(String(v).split(' ').filter(Boolean)); }, get className() { return [...this.cls].join(' '); },
    appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this[k] = v; }, addEventListener(n, f) { (h[n] = h[n] || []).push(f); },
    fire(n, ev) { (h[n] || []).forEach(f => f(ev || {})); },
    getBoundingClientRect() { return { left: 10, top: 0, width: 620, height: 200 }; },
    getContext() { return { fillStyle: '', clearRect() {}, fillRect() { e.rects = (e.rects || 0) + 1; }, createImageData: (w, hh) => ({ data: new Uint8ClampedArray(w * hh * 4), width: w, height: hh }), putImageData(img) { e.lastImg = img; puts++; } }; },
    play() { this.paused = false; this.fire('play'); return Promise.resolve(); }, pause() { this.paused = true; this.fire('pause'); } };
  e.classList = { add: c => e.cls.add(c), remove: c => e.cls.delete(c), contains: c => e.cls.has(c) };
  return e;
}
const els = {}, rafQ = [];
const sandbox = { console, atob: s => Buffer.from(s, 'base64').toString('binary'), setTimeout,
  performance: { now: () => { clock += slow; return clock; } },
  document: { getElementById: id => els[id] || (els[id] = fake(id)), createElement: t => fake(t) },
  window: { matchMedia: () => ({ matches: false }) }, requestAnimationFrame: f => { rafQ.push(f); return rafQ.length; },
  fetch: async p => ({ ok: p === 'data.json', json: async () => data }) };
sandbox.self = sandbox; vm.createContext(sandbox);
try {
  scripts.forEach(s => vm.runInContext(s.src ? fs.readFileSync(path.join(OUT, s.src), 'utf8') : s.code, sandbox, { filename: s.src || 'index.html (inline)' }));
  say(sandbox.SWPAINTERS.length === 4 && new Set(sandbox.SWPAINTERS).size === 4 && sandbox.SWPAINTERS.every(p => typeof p === 'function'), 'the scripts load with no module and no require, and leave four different painters in the list');
} catch (e) { say(false, 'a script threw while loading: ' + (e.stack || e)); }

const level = () => { const d = els.cv.lastImg.data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4) / 3; };
const sizeOk = () => els.cv.lastImg && els.cv.lastImg.data.length === els.cv.width * els.cv.height * 4;
const flat = e => [e].concat(...e.children.map(flat));

setTimeout(function () {
  try { run(); } catch (e) { say(false, 'exception: ' + (e.stack || e)); }
  console.log(fails ? fails + ' CHECK(S) FAILED' : 'ALL CHECKS PASS');
  process.exit(fails ? 1 : 0);
}, 600);

function run() {
  const au = els.au, N = data.tracks.length, ps = data.phraseSeconds, endSec = ps * data.totalPhrases, names = data.tracks.map(t => t.name);
  say(els.msg.textContent === '' && els.play.disabled === false, 'start-up: no error message, Play is enabled' + (els.msg.textContent ? ' (message: ' + els.msg.textContent + ')' : ''));
  say(sizeOk() && els.cv.width === 640 && els.cv.height === 360 && level() > 8, 'a poster frame is painted before Play: ' + els.cv.width + 'x' + els.cv.height + ', ' + (els.cv.lastImg ? els.cv.lastImg.data.length : 0) + ' bytes, mean level ' + (els.cv.lastImg ? level().toFixed(1) : 'none'));
  const fmt = t => Math.floor(t / 60) + ':' + String(Math.floor(t) % 60).padStart(2, '0');
  say(els.clock.textContent === '0:00 / ' + fmt(data.seconds) && els.title.textContent === names[0] && els.cap.textContent === '', 'before Play: clock "' + els.clock.textContent + '", title "' + els.title.textContent + '", caption empty');
  // timeline
  const tl = els.tl.children, bands = tl.filter(c => c.cls.has('band')), cells = bands.map(b => b.children.length), moved = bands.map(b => b.children.filter(c => c.cls.has('mv')).length);
  const wantMoves = data.tracks.map(t => t.score.events.filter(e => e.move.op !== 'hold').length), cols = bands.map(b => b.style.gridColumn);
  say(bands.length === N && cells.every(n => n === 160) && String(moved) === String(wantMoves) && String(cols) === String(data.tracks.map(t => (t.startPhrase + 1) + ' / span 20')),
    'timeline: ' + bands.length + ' bands of ' + cells.join('/') + ' cells at columns ' + cols.join(', ') + '; move cells ' + moved.join('/') + ' (scores have ' + wantMoves.join('/') + ' moves)');
  const ov = tl.filter(c => c.cls.has('ov')), vrow = tl.filter(c => c.cls.has('vrow'))[0], head = tl.filter(c => c.cls.has('playhead'))[0], lv = tl.filter(c => c.id === 'lv')[0];
  say(ov.length === N - 1 && vrow && vrow.children.length === data.voice.length && !!head && lv && lv.width === data.totalPhrases * 8 && (lv.rects > 0 || !data.mixBars.full.length) && /repeat\(62,/.test(els.tl.style.gridTemplateColumns),
    'timeline: ' + ov.length + ' tinted overlaps at ' + ov.map(o => o.style.gridColumn).join(', ') + ', ' + (vrow ? vrow.children.length : 0) + ' voice marks, a playhead, a level strip of ' + (lv ? lv.width : 0) + ' bars (' + (lv ? lv.rects || 0 : 0) + ' rectangles drawn), ' + els.tl.style.gridTemplateColumns);
  // tracks and written sections
  const det = els.tracks.children, moveRows = det.map(d => flat(d).filter(x => x.tag === 'li').length);
  say(det.length === N && String(moveRows) === String(wantMoves) && det.every((d, k) => d.textContent.indexOf(names[k]) >= 0 && d.textContent.indexOf(data.tracks[k].line) >= 0 && d.textContent.indexOf(data.tracks[k].sees.kick) >= 0),
    'tracks: ' + det.length + ' collapsible blocks with name, picture line, what each part looks like, and ' + moveRows.join('/') + ' move rows');
  const keys = ['how', 'talk', 'voice', 'checked', 'notHeard', 'weak', 'live'].filter(k => data.text && data.text[k] != null && [].concat(data.text[k]).length);
  say(els.sections.children.length === keys.length && els.lede.textContent.length > 10, 'written sections: ' + els.sections.children.length + ' on the page for ' + keys.length + ' in data.text (' + (keys.join(', ') || 'none: pagetext.json is not there yet') + '); head line "' + els.lede.textContent.slice(0, 70) + '"');

  // ---- play: step the audio clock across the mix ----
  els.play.fire('click');
  say(els.play.textContent === 'Pause' && rafQ.length === 1, 'Play starts the audio and asks for a frame');
  const step = function (t) { au.currentTime = t; clock += 50; const before = puts; const q = rafQ.splice(0); q.forEach(f => f()); return puts - before; };
  const soloMid = k => (data.tracks[k].startPhrase + (k === 0 ? 9.5 : k === N - 1 ? 12.5 : 10)) * ps;
  const ovl = k => { const a = data.tracks[k].startSeconds, b = data.tracks[k - 1].startSeconds + data.phrasesPerTrack * ps; return u => a + u * (b - a); };
  const plan = [{ t: 2, tr: [0], what: 'the very start' }];
  for (let k = 0; k < N; k++) {
    if (k > 0) [0.08, 0.5, 0.93].forEach(u => plan.push({ t: ovl(k)(u), tr: [k - 1, k], what: 'overlap ' + k + ' at ' + u }));
    plan.push({ t: soloMid(k), tr: [k], mid: true, what: 'the middle of track ' + (k + 1) });
  }
  plan.push({ t: endSec - 6, tr: [N - 1], what: 'the last phrase' }, { t: endSec + 3, tr: [N - 1], tail: true, what: 'the tail, 3 s in' }, { t: endSec + 8.6, tr: [N - 1], tail: true, dark: true, what: 'the end of the tail' });
  let bad = 0, shown = [], midLevels = [], ovLevels = [], tailLevels = [];
  plan.forEach(function (s) {
    const n1 = step(s.t), n2 = step(s.t + 1 / 30), lvl = level(), p = Math.min(data.totalPhrases - 1, Math.floor((s.t + 1 / 30) / ps));
    const title = s.tr.map(k => names[k]).join(' into '), now = els.now.textContent, where = els.where.textContent;
    const problems = [];
    if (n1 !== 1 || n2 !== 1) problems.push('painted ' + n1 + ' and ' + n2 + ' frames for two steps');
    if (!sizeOk()) problems.push('image data is not ' + els.cv.width + 'x' + els.cv.height);
    if (els.title.textContent !== title) problems.push('title "' + els.title.textContent + '", expected "' + title + '"');
    if (s.tail ? where !== 'tail' : where.indexOf('mix phrase ' + p + ' of ' + (data.totalPhrases - 1)) !== 0) problems.push('where "' + where + '"');
    if (els.nowN.textContent.indexOf(String(p)) !== 0) problems.push('now heading "' + els.nowN.textContent + '", expected phrase ' + p);
    data.tracks.forEach(function (t, k) {      // every sounding track is in "now" with its agents' own words; no silent track is
      const lp = p - t.startPhrase, sounding = lp >= 0 && lp < data.phrasesPerTrack, there = els.now.children.some(c => c.children[0] && c.children[0].textContent.indexOf(t.name) === 0);
      if (sounding !== there) problems.push('"now" ' + (there ? 'shows' : 'lacks') + ' ' + t.name);
      if (sounding) t.score.events.filter(e => e.phrase === lp && e.note && !e.auto).forEach(e => { if (now.indexOf(e.note) < 0) problems.push('"now" lacks the words of ' + t.name + ' ' + e.part); });
    });
    if (s.mid) { midLevels.push(lvl.toFixed(0)); if (lvl < 8) problems.push('the picture is black (mean ' + lvl.toFixed(1) + ')'); }
    else if (s.tr.length === 2) { ovLevels.push(lvl.toFixed(0)); if (lvl < 4) problems.push('the blended picture is black (mean ' + lvl.toFixed(1) + ')'); }
    if (s.tail) tailLevels.push(lvl.toFixed(1));
    if (s.dark && lvl > 1.5) problems.push('the picture has not faded out (mean ' + lvl.toFixed(1) + ')');
    if (problems.length) { bad++; say(false, s.what + ' (' + s.t.toFixed(1) + ' s): ' + problems.join('; ')); }
    shown.push(fmt(s.t));
  });
  say(bad === 0, plan.length + ' places across the mix, two frames each (' + shown.join(' ') + '): right image size, right title, right phrase, and "now" carries every sounding track with each agent\'s words');
  say(midLevels.every(x => +x >= 8), 'the picture is not black in the middle of each track: mean levels ' + midLevels.join(' ') + '; inside the overlaps ' + ovLevels.join(' ') + '; in the tail ' + tailLevels.join(' then '));
  // moves first, holds after
  const b = data.tracks[1], cnt = (lp, f) => b.score.events.filter(e => e.phrase === lp && f(e)).length;
  let lpB = 8; for (let lp = 6; lp < 14; lp++) if (cnt(lp, e => e.move.op !== 'hold') && cnt(lp, e => e.move.op === 'hold' && !e.auto) && cnt(lp, e => e.auto)) { lpB = lp; break; }
  step((b.startPhrase + lpB + 0.5) * ps); step((b.startPhrase + lpB + 0.5) * ps + 0.04);
  const rows = flat(els.now).filter(x => x.tag === 'li').map(li => li.cls.has('hold') ? 'h' : li.cls.has('ride') ? 'r' : 'm').join('');
  say(/^m+h*r*$/.test(rows) && rows.length === 8, '"now" in ' + b.name + ' phrase ' + lpB + ' lists moves first, then holds, then parts still gliding: ' + rows + ' (m move, h hold, r gliding)');
  console.log('     e.g. ' + flat(els.now).filter(x => x.tag === 'li').map(li => li.children.map(c => c.textContent).join(' | ').slice(0, 170)).join('\n          '));

  // ---- captions ----
  const v = data.voice[0], next = data.voice[1], capAt = t => { step(t); return els.cap.textContent; };
  const during = capAt(v.t + v.seconds / 2), onDuring = els.cap.cls.has('on');
  const after = capAt(v.t + v.seconds + 1.9), onAfter = els.cap.cls.has('on');
  const gone = !next || next.t > v.t + v.seconds + 2.6 ? capAt(v.t + v.seconds + 2.3) : '', pre = capAt(Math.max(0, v.t - 0.5));
  say(during === v.text && onDuring && after === v.text && !onAfter && gone === '' && (pre === '' || data.voice.some(o => o !== v && v.t - 0.5 >= o.t && v.t - 0.5 < o.t + o.seconds + 2)),
    'caption' + (testVoice ? ' (test line)' : '') + ': "' + during + '" while spoken at ' + v.t + ' s (shown: ' + onDuring + '), still there 1.9 s after and fading (shown: ' + onAfter + '), empty at 2.3 s after ("' + gone + '") and just before ("' + pre + '")');
  if (next) { const d2 = capAt(next.t + 0.2); say(d2 === next.text, 'second line "' + d2 + '" at ' + next.t + ' s'); }

  // ---- seeking ----
  const k = N - 1, ts = (data.tracks[k].startPhrase + 8.3) * ps;
  els.seek.value = String(ts); els.seek.fire('input'); els.seek.fire('change');
  say(Math.abs(au.currentTime - ts) < 0.01 && els.title.textContent === names[k] && els.now.textContent.indexOf(names[k]) === 0 && sizeOk(), 'seek bar to ' + ts.toFixed(1) + ' s: audio at ' + au.currentTime.toFixed(1) + ' s, title "' + els.title.textContent + '", ' + els.where.textContent);
  const before = puts; els.tl.fire('click', { clientX: 10 + 620 * 30.5 / 62 });
  say(Math.abs(au.currentTime - 30 * ps) < 0.01 && els.title.textContent === names[1] + ' into ' + names[2] && puts === before + 1 && head.style.left === (100 * au.currentTime / endSec).toFixed(3) + '%',
    'a click on timeline column 30: audio at ' + au.currentTime.toFixed(1) + ' s (' + (30 * ps).toFixed(1) + ' expected), title "' + els.title.textContent + '", one frame painted at once, playhead at ' + head.style.left);
  els.play.fire('click');
  say(au.paused && els.play.textContent === 'Play', 'Play again pauses');
  au.fire('seeked'); say(puts === before + 2, 'a seek while paused repaints the picture');

  // ---- a slow device: every clock reading comes 40 ms after the last, so a frame seems to take 40 ms ----
  els.play.fire('click'); slow = 40;
  let t = soloMid(2); for (let i = 0; i < 30; i++) { t += 1 / 30; step(t); }
  slow = 0; step(t + 1);
  say(els.cv.width === 480 && els.cv.height === 270 && sizeOk() && level() > 8, 'when frames are slow the canvas drops to ' + els.cv.width + 'x' + els.cv.height + ' and goes on painting (mean level ' + level().toFixed(1) + ')');
  const tb = ovl(3)(0.5); step(tb); step(tb + 1 / 30);
  say(sizeOk() && level() > 4 && els.title.textContent === names[2] + ' into ' + names[3], 'and blends at the smaller size: "' + els.title.textContent + '", mean level ' + level().toFixed(1));
}
