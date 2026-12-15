// The page around the live set: starts the audio, keeps the engine a little ahead of the speakers,
// paints the picture for the sound that is leaving the speakers now, and shows what the players do.
(function () {
  'use strict';
  var SW = self.SW, PARTS = SW.PART_NAMES;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmt(t) { t = Math.max(0, t); var h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t % 60); return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s; }

  var SIZES = [[640, 360], [480, 270], [320, 180]];
  var AHEAD = 1.5, AHEAD_HIDDEN = 4;            // seconds the engine stays ahead of the speakers
  var cv = $('cv'), g2 = cv.getContext('2d'), msg = $('msg'), startBtn = $('start');
  var ac = null, out = null, set = null, players = null, painter = null, img = null, sizeI = 1;
  var state = 'idle';                            // idle | preparing | playing | ending
  var raf = 0, timer = 0, lastDraw = 0, ema = 0, drawn = 0, fpsCount = 0, fpsT = 0, fpsNow = 0, calm = false;
  var loadMs = 0, loadSamples = 0, loadNow = 0, log = [], sample = null, wake = null, runId = 0;

  // ---------- sound out: a worklet that plays what it is sent; an older kind of node if worklets are refused
  function makeOut(ctx) {
    var o = { pos: 0, frame: 0, buf: 0, under: 0, gaps: 0, kind: '', push: null, fin: null, close: null, onTick: null };
    function viaWorklet(url) {
      return ctx.audioWorklet.addModule(url).then(function () {
        var node = new AudioWorkletNode(ctx, 'sw-out', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        node.port.onmessage = function (e) { var d = e.data; o.pos = d.pos; o.frame = d.frame; o.buf = d.buf; o.under = d.under; o.gaps = d.gaps; if (o.onTick) o.onTick(); };
        node.connect(ctx.destination);
        o.kind = 'audio worklet';
        o.push = function (L, R) { o.buf += L.length; node.port.postMessage({ L: L, R: R }, [L.buffer, R.buffer]); };
        o.fin = function () { node.port.postMessage({ fin: true }); };
        o.close = function () { try { node.disconnect(); } catch (e) {} };
        return o;
      });
    }
    function viaScript() {
      var q = [], off = 0, started = false, fin = false, inGap = false;
      var node = ctx.createScriptProcessor(2048, 0, 2);
      node.onaudioprocess = function (e) {
        var L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1), n = L.length, i = 0;
        while (i < n && q.length) {
          var c = q[0], m = Math.min(n - i, c.L.length - off);
          L.set(c.L.subarray(off, off + m), i); R.set(c.R.subarray(off, off + m), i);
          i += m; off += m; if (off >= c.L.length) { q.shift(); off = 0; }
        }
        for (var k = i; k < n; k++) { L[k] = 0; R[k] = 0; }
        o.pos += i; o.buf -= i; if (i > 0) started = true;
        var gap = i < n && started && !fin; if (gap) { o.under += n - i; if (!inGap) o.gaps++; } inGap = gap;
        o.frame = Math.round(e.playbackTime * ctx.sampleRate) + n;
        if (o.onTick) o.onTick();
      };
      node.connect(ctx.destination);
      o.kind = 'script processor (fallback)';
      o.push = function (L, R) { o.buf += L.length; q.push({ L: L, R: R }); };
      o.fin = function () { fin = true; };
      o.close = function () { try { node.disconnect(); } catch (e) {} node.onaudioprocess = null; };
      return o;
    }
    if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return Promise.resolve(viaScript());
    return viaWorklet('worklet.js').catch(function () { return viaScript(); });
  }
  // the engine sample that is leaving the speakers now
  function heardSample() {
    if (!ac || !out) return 0;
    var lat = (ac.outputLatency || 0) + (ac.baseLatency || 0);
    var p = out.pos + (ac.currentTime * ac.sampleRate - out.frame) - lat * ac.sampleRate;
    if (p > out.pos + out.buf) p = out.pos + out.buf;
    return p < 0 ? 0 : p;
  }

  // ---------- keep the engine ahead of the speakers. A phrase closes inside renderTo when the head reaches its top.
  function pump() {
    if (state !== 'playing' && state !== 'ending') return;
    var sr = set.sr, ahead = (document.hidden ? AHEAD_HIDDEN : AHEAD) * sr, target = out.pos + ahead;
    if (target > set.head() + sr) target = set.head() + sr;       // at most a second of sound per turn, so the page stays responsive
    if (set.head() < target && !set.done() && (target - set.head() >= 1024 || set.ended)) {
      var m0 = set.renderMs, s0 = set.renderedSamples;
      set.renderTo(target, out.push);
      loadMs += set.renderMs - m0; loadSamples += set.renderedSamples - s0;
      if (set.done()) out.fin();
    }
    if (set.done() && out.pos >= set.endSample - 64) finish();
  }

  // ---------- picture
  function setSize(i) {
    sizeI = i; cv.width = SIZES[i][0]; cv.height = SIZES[i][1];
    img = g2.createImageData(cv.width, cv.height);
    if (set) { painter = new SW.LivePainter(cv.width, cv.height, set); painter.prep(); painter.calm = calm; }
    ema = 0; drawn = 0; $('size').value = String(i);
  }
  function paint() {
    if (!painter || !set.score.glides.length) return;
    var now = performance.now();
    if (now - lastDraw < 31) return;
    lastDraw = now;
    var t = heardSample() / set.sr, fade = 1;
    if (set.ended) { var endT = set.phraseStart(set.closed) / set.sr; if (t > endT) fade = Math.max(0, 1 - (t - endT) / 8.5); }
    painter.draw(img.data, t, fade);
    g2.putImageData(img, 0, 0);
    var ms = performance.now() - now;
    ema = drawn ? ema * 0.9 + ms * 0.1 : ms; drawn++; fpsCount++;
    if (now - fpsT >= 1000) { fpsNow = fpsCount * 1000 / (now - fpsT); fpsCount = 0; fpsT = now; }
    if (drawn > 30 && ema > 27 && sizeI < SIZES.length - 1) { setSize(sizeI + 1); note('The picture was taking too long to paint, so it dropped to ' + SIZES[sizeI].join(' by ') + '.'); }
  }

  // ---------- what the page says
  function note(text) { msg.textContent = text; }
  function shortState(part) {
    var s = set.score.s[part], out = [];
    Object.keys(s).forEach(function (k) { if (k === 'on' || k === 'steps') return; out.push(k + ' ' + s[k]); });
    if (s.steps) out.push('steps ' + s.steps.map(function (x) { return x < 0 ? '.' : x; }).join(''));
    return out.join(', ');
  }
  function buildSeats() {
    var tb = $('seats'); tb.textContent = '';
    PARTS.forEach(function (part) {
      var tr = el('tr'); tr.id = 'seat-' + part;
      tr.appendChild(el('th', null, part)); tr.appendChild(el('td', 'on')); tr.appendChild(el('td', 'st')); tr.appendChild(el('td', 'gl')); tr.appendChild(el('td', 'nx'));
      tb.appendChild(tr);
    });
  }
  function showSeats() {
    if (!set) return;
    var r = set.closed, heardPhrase = Math.floor(heardSample() / set.sr / set.phraseSec);
    PARTS.forEach(function (part) {
      var tr = $('seat-' + part); if (!tr) return;
      var s = set.score.s[part], a = set.score.act[part], c = tr.children, busy = set.score.busyUntil(part) > r - 1 && a;
      c[1].textContent = s.on === undefined ? 'always' : (busy && a.from.on !== a.to.on ? (s.on ? 'fading in' : 'fading out') : (s.on ? 'playing' : 'silent'));
      c[1].className = 'on' + (s.on === 0 ? ' off' : '');
      c[2].textContent = shortState(part);
      var gl = '';
      if (a && heardPhrase < a.start + a.over) { var done = Math.max(0, Math.min(a.over, heardPhrase - a.start + 1)); gl = 'gliding, phrase ' + done + ' of ' + a.over; }
      c[3].textContent = gl; tr.className = gl ? 'gliding' : '';
      var q = players && players.queue[part], nx = '';
      if (players && players.pending && players.pending[part] != null) nx = 'deciding';
      else if (q && q.move && q.move.op !== 'hold') nx = 'queued: ' + (q.move.op === 'step' ? 'step ' + q.move.index : q.move.param) + (q.move.by > 0 ? ' +' : ' ') + q.move.by + ' over ' + q.move.over;
      c[4].textContent = nx;
    });
  }
  function addLog(r, events) {
    (events || []).forEach(function (e) {
      if (e.refused) log.unshift({ r: r, part: e.part, text: 'refused: ' + String(e.refused).slice(0, 120), note: e.note, bad: true });
      else if (e.move && e.move.op !== 'hold') log.unshift({ r: r, part: e.part, text: SW.moveText(e), note: e.note, who: e.agent });
    });
    if (log.length > 60) log.length = 60;
    var ol = $('log'); ol.textContent = '';
    if (!log.length) { ol.appendChild(el('li', 'empty', 'No moves yet.')); return; }
    log.forEach(function (x) {
      var li = el('li', x.bad ? 'bad' : null);
      li.appendChild(el('span', 'ph', 'phrase ' + x.r)); li.appendChild(el('span', 'pt', x.part)); li.appendChild(el('span', 'mv', x.text));
      if (x.note) li.appendChild(el('span', 'nt', String(x.note).slice(0, 140)));
      ol.appendChild(li);
    });
  }
  function tick() {
    if (!set) return;
    var sr = set.sr, t = heardSample() / sr, ps = set.phraseSec, p = Math.floor(t / ps), bar = Math.floor((t - p * ps) / (ps / 8)) + 1;
    $('clock').textContent = fmt(t);
    if (state === 'preparing') $('where').textContent = 'waiting for the first moves';
    else if (set.ended && t >= set.phraseStart(set.closed) / sr) $('where').textContent = 'fading out';
    else $('where').textContent = 'phrase ' + p + ', bar ' + bar + (set.wantEnd && !set.ended ? ', ending at the next phrase' : '');
    var toClose = (set.phraseStart(set.closed) - out.pos) / sr - AHEAD;
    $('next').textContent = set.ended ? '' : 'moves for phrase ' + set.closed + ' close in ' + Math.max(0, toClose).toFixed(0) + ' s';
    showSeats();
  }
  function health() {
    if (!set || !ac) return;
    if (loadSamples > 0) { loadNow = loadMs / (loadSamples / set.sr * 1000) * 100; loadMs = 0; loadSamples = 0; }
    var parts = [
      'sound engine ' + loadNow.toFixed(1) + '% of one core',
      'picture ' + SIZES[sizeI].join('x') + ', ' + fpsNow.toFixed(0) + ' frames a second, ' + ema.toFixed(1) + ' ms a frame',
      'dropouts ' + out.gaps + ' (' + (out.under / set.sr * 1000).toFixed(0) + ' ms)',
      'ahead of the speakers ' + Math.max(0, (set.head() - heardSample()) / set.sr).toFixed(2) + ' s',
      ac.sampleRate + ' Hz, ' + out.kind
    ];
    if (players && players.kind === 'agents') {
      var ts = players.times.slice(-40).sort(function (a, b) { return a - b; }), med = ts.length ? ts[Math.floor(ts.length / 2)] : 0;
      parts.push('agent calls ' + players.calls + ', median ' + med.toFixed(1) + ' s, too late ' + players.late + ', unreadable or failed ' + players.failed + ', refused by the rules ' + players.refused);
      if (players.off) note(players.off);
    }
    $('health').textContent = parts.join(' · ');
  }
  function frame() {
    raf = 0;
    if (state === 'idle') return;
    if (state !== 'preparing') paint();
    tick();
    raf = requestAnimationFrame(frame);
  }

  // ---------- start and end
  function mode() { var r = document.querySelector('input[name="mode"]:checked'); return r ? r.value : 'code'; }
  function lock(on) { var rs = document.querySelectorAll('input[name="mode"]'); for (var i = 0; i < rs.length; i++) rs[i].disabled = on; }
  function start() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { note('This browser has no Web Audio, so the page cannot make sound here.'); return; }
    note(''); state = 'preparing'; startBtn.textContent = 'Starting'; startBtn.disabled = true; lock(true);
    var my = ++runId, m = mode();
    try { ac = new AC({ sampleRate: 48000, latencyHint: 'playback' }); } catch (e) { ac = new AC(); }
    var resumed = ac.resume ? ac.resume() : Promise.resolve();
    Promise.resolve(resumed).catch(function () {}).then(function () { return makeOut(ac); }).then(function (o) {
      if (my !== runId) return;
      out = o; out.onTick = pump;
      set = new SW.LiveSet(ac.sampleRate);
      players = m === 'recorded' ? new SW.Players.Recorded(SW.RUN_A) : m === 'agents' ? new SW.Players.Agents(sample, 2) : new SW.Players.Code();
      set.collect = function (r) { return players.collect(r, set); };
      set.onClose = function (r, events) { if (events) { players.afterClose(r, set, events); addLog(r, events); } };
      log = []; addLog(0, []); buildSeats(); setSize(sizeI);
      loadMs = 0; loadSamples = 0; fpsT = performance.now(); fpsCount = 0;
      if (!raf) raf = requestAnimationFrame(frame);
      if (m === 'agents') note('Asking the first three players how to open. The clock starts when they answer.');
      return players.prepare(set).then(function () {
        if (my !== runId) return;
        if (m === 'agents') note(players.off || '');
        state = 'playing'; startBtn.textContent = 'End set'; startBtn.disabled = false;
        clearInterval(timer); timer = setInterval(function () { pump(); health(); }, 250);
        pump();
        if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(function (w) { wake = w; }).catch(function () {});
      });
    }).catch(function (e) {
      if (my !== runId) return;
      note('The sound did not start: ' + (e && e.message ? e.message : 'the browser refused') + '. Press Start once more, or open the page in a browser tab of its own.');
      teardown();
    });
  }
  function end() {
    if (state !== 'playing') return;
    set.wantEnd = true; state = 'ending'; startBtn.textContent = 'Ending'; startBtn.disabled = true;
  }
  function teardown() {
    runId++; state = 'idle'; clearInterval(timer); timer = 0;
    if (out && out.close) out.close();
    if (ac && ac.close) { try { ac.close(); } catch (e) {} }
    if (wake && wake.release) { try { wake.release(); } catch (e) {} } wake = null;
    out = null; ac = null;
    startBtn.textContent = 'Start'; startBtn.disabled = false; lock(false);
    $('next').textContent = '';
  }
  function finish() {
    var mins = fmt(set.endSample / set.sr), n = set.closed, who = players.kind === 'recorded' ? 'the recorded session' : players.kind === 'agents' ? 'agent players' : 'code players';
    health(); teardown();
    $('where').textContent = 'ended';
    note('The set ended after ' + n + ' phrases (' + mins + ') with ' + who + '. Start makes a new one.');
  }

  startBtn.addEventListener('click', function () { if (state === 'idle') start(); else if (state === 'playing') end(); });
  $('size').addEventListener('change', function () { setSize(+this.value); });
  $('full').addEventListener('click', function () {
    var f = cv.requestFullscreen || cv.webkitRequestFullscreen;
    if (!f) { note('This browser will not show the picture full screen.'); return; }
    try { var p = f.call(cv); if (p && p.catch) p.catch(function () { note('The browser refused full screen here. It works in a browser tab of its own.'); }); } catch (e) { note('The browser refused full screen here.'); }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pump(); });

  calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (calm) $('calm').hidden = false;
  cv.width = SIZES[sizeI][0]; cv.height = SIZES[sizeI][1]; img = g2.createImageData(cv.width, cv.height);
  buildSeatsIdle();
  function buildSeatsIdle() { var tb = $('seats'); tb.textContent = ''; var tr = el('tr'); var td = el('td', 'empty', 'The seven seats show here once the set starts.'); td.colSpan = 5; tr.appendChild(td); tb.appendChild(tr); addLogIdle(); }
  function addLogIdle() { var ol = $('log'); ol.textContent = ''; ol.appendChild(el('li', 'empty', 'No moves yet.')); }

  // agent players are offered only where the page is allowed to ask the model
  var agentsRow = $('mode-agents');
  if (window.claude && typeof window.claude.use === 'function') {
    Promise.resolve().then(function () { return window.claude.use('sample'); }).then(function (fn) {
      if (typeof fn === 'function') { sample = fn; agentsRow.hidden = false; }
    }).catch(function () {});
  }
})();
