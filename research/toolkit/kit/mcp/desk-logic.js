// The desk's logic, with no page in it, so it can be run and checked without a browser.
// It talks to its host the way the MCP Apps specification (2026-01-26) describes: JSON-RPC messages, posted.
//   var desk = SWDesk.create({ post, instrument, clock, onChange });   then feed it every message with desk.receive(data)
// post(msg) sends one message to the host. clock() gives seconds. instrument = { spec, Engine, Painter }.
(function (root) {
  'use strict';
  function create(env) {
    var Core = env.Core || root.SWCore, inst = env.instrument, proto = Core.make(inst.spec);
    var nextId = 1, waiting = {}, d = {
      ready: false, host: null, snap: null, score: null, have: 0, error: null, lessons: 0, sentLessons: -1,
      sound: null, engine: null, nextP: 0, firstP: 0, nextWhen: 0, when: {}, dur: {}, playing: [], cutNext: false, tailDone: false, seenAt: {}, asked: {}, cuts: [], gaps: []
    };
    function changed() { if (env.onChange) env.onChange(d); }
    function request(method, params) { return new Promise(function (ok, bad) { var id = nextId++; waiting[id] = [ok, bad]; env.post({ jsonrpc: '2.0', id: id, method: method, params: params || {} }); }); }
    function notify(method, params) { env.post({ jsonrpc: '2.0', method: method, params: params || {} }); }
    function tool(name, args) {
      return request('tools/call', { name: name, arguments: args || {} }).then(function (r) {
        if (r && r.isError) throw new Error(r.content && r.content[0] ? r.content[0].text : 'the tool failed');
        return r;
      });
    }
    // every message from the host comes through here
    function receive(m) {
      if (!m || m.jsonrpc !== '2.0') return;
      if (m.id != null && !m.method) { var w = waiting[m.id]; if (!w) return; delete waiting[m.id]; if (m.error) w[1](new Error(m.error.message || 'refused')); else w[0](m.result); return; }
      if (m.method === 'ui/notifications/tool-result') { if (m.params && m.params.structuredContent && m.params.structuredContent.score) take(m.params.structuredContent); return; }
      if (m.method === 'ui/notifications/host-context-changed') { for (var k in m.params) d.host.hostContext[k] = m.params[k]; changed(); return; }
      if (m.method === 'ui/resource-teardown') { stop(); env.post({ jsonrpc: '2.0', id: m.id, result: {} }); return; }
      if (m.method === 'ping') { env.post({ jsonrpc: '2.0', id: m.id, result: {} }); return; }
      if (m.id != null) env.post({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'the desk does not answer ' + m.method } });
    }
    // a reading of the room arrived: fold the new events into the score we hold
    function take(s) {
      if (!d.score) d.score = Object.assign({}, s.score, { events: [] });
      var from = s.events_from | 0;
      d.score.events = d.score.events.filter(function (e) { return e.phrase < from; }).concat(s.score.events);
      d.score.moments = s.score.moments;
      var decided = s.done ? s.phrases_total : s.deciding_phrase;
      for (var p = d.have; p < decided; p++) d.seenAt[p] = env.clock();
      d.have = decided; d.snap = s; d.lessons = s.lessons | 0; d.error = null;
      if (d.sound) syncSound();
      if (d.lessons !== d.sentLessons && d.host && d.lessons > 0) {     // tell the conversation what the person did, so the next player can read it
        d.sentLessons = d.lessons;
        request('ui/update-model-context', { content: [{ type: 'text', text: 'What the person did at the desk so far. Nothing here is a complaint unless they say so; a person often takes a part because they like where it is.\n' + s.lessons_text }] }).catch(function () {});
      }
      changed();
    }
    function poll() { return tool('desk_poll', { have: d.have }).then(function (r) { take(r.structuredContent); }).catch(function (e) { d.error = e.message; changed(); }); }
    var timer = null;
    function start() {
      return request('ui/initialize', { appInfo: { name: 'swarm-score desk', version: '0.1.0' }, appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] }, protocolVersion: '2026-01-26' }).then(function (res) {
        d.host = res || {}; if (!d.host.hostContext) d.host.hostContext = {};
        notify('ui/notifications/initialized'); d.ready = true; changed();
        if (env.every) timer = env.every(poll, env.pollMs || 400);
        return poll();
      });
    }
    function stop() { if (timer && env.cancel) env.cancel(timer); timer = null; d.playing.forEach(function (h) { if (h.stop) h.stop(0, 0.05); }); d.playing = []; }

    // ---- sound: each decided phrase is rendered here, by the same engine a replay uses, and queued end to end
    function startSound(audio) {
      d.sound = audio; d.engine = new inst.Engine(audio.sampleRate, d.score); d.nextP = 0; d.firstP = Math.max(0, d.have - 1); d.nextWhen = 0;
      // The page times itself before it starts: one phrase with everything on and every setting at its top, on a spare
      // engine. A phrase must be ready before the one in the air ends, so the first phrase starts late by the time
      // between two looks at the room plus one and a half such renders. A slow machine gets more slack, a fast one less.
      var st = {}, gl = {}, t0 = env.clock();
      Object.keys(inst.spec.parts).forEach(function (part) { var ps = inst.spec.parts[part], o = {}; Object.keys(ps.params).forEach(function (k) { o[k] = ps.params[k].max; }); if (ps.steps) o.steps = ps.steps.init.slice(); st[part] = o; gl[part] = { from: o, to: o, g0: 1, g1: 1 }; });
      var spare = new inst.Engine(audio.sampleRate, d.score), n = spare.phraseStart(1) - spare.phraseStart(0); spare.addPhrase(gl); spare.render(new Float32Array(n), new Float32Array(n), n);
      d.renderSec = env.clock() - t0; d.lead = ((env.lead || 0.5) + (env.pollMs || 400) / 1000 + 1.5 * d.renderSec) * (env.rate || 1);
      syncSound(); changed();
    }
    function queue(L, R) {
      var now = d.sound.now(), when;
      if (d.cutNext) { d.playing.forEach(function (h) { if (h.stop) h.stop(now, 0.25); }); d.playing = []; when = now + 0.25; d.cutNext = false; d.cuts.push(d.nextP); }   // "move on": the phrase in the air fades and the next begins
      else when = d.nextWhen > 0 ? Math.max(now + 0.05, d.nextWhen) : now + d.lead;   // the first phrase starts a little late, so the next is always here before this one ends
      if (d.nextWhen > 0 && when > d.nextWhen + 0.001 && !d.cuts.length) d.gaps.push({ phrase: d.nextP, seconds: when - d.nextWhen });
      else if (d.nextWhen > 0 && when > d.nextWhen + 0.001 && d.cuts[d.cuts.length - 1] !== d.nextP) d.gaps.push({ phrase: d.nextP, seconds: when - d.nextWhen });
      var h = d.sound.play(L, R, when) || {}; h.end = when + L.length / d.sound.sampleRate; d.playing.push(h);
      d.playing = d.playing.filter(function (x) { return x.end > now; });
      d.nextWhen = h.end; return when;
    }
    function syncSound() {
      var e = d.engine, total = d.score.clock.phrases;
      while (d.nextP < d.have) {
        var p = d.nextP, n = e.phraseStart(p + 1) - e.phraseStart(p), L = new Float32Array(n), R = new Float32Array(n);
        e.addPhrase(proto.glidesFromScore(d.score, p + 1)[p]); e.render(L, R, n);
        if (p >= d.firstP) { d.when[p] = queue(L, R); d.dur[p] = n / d.sound.sampleRate; if (env.onPhrase) env.onPhrase(p, L, R); }
        d.nextP++;
      }
      if (d.have >= total && !d.tailDone && e.tail) { d.tailDone = true; var tl = new Float32Array(e.tail), tr = new Float32Array(e.tail); e.render(tl, tr, e.tail); d.when[total] = queue(tl, tr); d.dur[total] = e.tail / d.sound.sampleRate; }
    }
    // where in the piece the listener is now, in seconds of the piece (for the picture)
    function pieceTime() {
      var ps = proto.phraseSeconds(d.score.clock), p;
      if (d.sound) {
        var now = d.sound.now(), best = null;
        for (p in d.when) if (d.when[p] <= now && now < d.when[p] + d.dur[p] && (best === null || d.when[p] > d.when[best])) best = p;
        if (best !== null) return { phrase: +best, time: best * ps + (now - d.when[best]), fraction: (now - d.when[best]) / d.dur[best] };
        return { phrase: Math.max(0, d.nextP - 1), time: Math.max(0, d.nextP) * ps, fraction: 1 };
      }
      p = Math.max(0, d.have - 1); var el = Math.min(ps, (env.clock() - (d.seenAt[p] || env.clock())) * ((d.snap && d.snap.speed) || 1));
      return { phrase: p, time: p * ps + el, fraction: el / ps };
    }
    // ---- the person's hands
    function act(what, args) { args = args || {}; args.what = what; return tool('desk_act', args).then(function (r) { return poll().then(function () { return r; }); }).catch(function (e) { d.error = e.message; changed(); throw e; }); }
    function move(part, mv) { var a = { part: part, op: mv.op, param: mv.param, index: mv.index, by: mv.by, over: mv.over }; return tool('desk_move', a).then(function (r) { d.asked[part] = { phrase: r.structuredContent ? r.structuredContent.phrase : null, move: mv }; changed(); return r; }).catch(function (e) { d.error = e.message; changed(); throw e; }); }
    return {
      d: d, proto: proto, receive: receive, start: start, stop: stop, poll: poll, startSound: startSound, pieceTime: pieceTime,
      take: function (part, why, words) { return act('take', { part: part, why: why, words: words }); },
      release: function (part, why, words) { return act('release', { part: part, why: why, words: words }); },
      linger: function (phrases, words) { return act('linger', { phrases: phrases, words: words }); },
      skip: function (why, words) { var at = d.score ? pieceTime().fraction : 0; d.cutNext = !!d.sound; return act('skip', { why: why, words: words, at: Math.max(0, Math.min(1, at)) }); },
      move: move,
      fullscreen: function () { var c = d.host && d.host.hostContext; if (!c || !c.availableDisplayModes || c.availableDisplayModes.indexOf('fullscreen') < 0) return Promise.resolve(null); return request('ui/request-display-mode', { mode: c.displayMode === 'fullscreen' ? 'inline' : 'fullscreen' }).then(function (r) { c.displayMode = r.mode; changed(); return r.mode; }); },
      sized: function (w, h) { notify('ui/notifications/size-changed', { width: w, height: h }); }
    };
  }
  var api = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SWDesk = api;
})(typeof self !== 'undefined' ? self : this);
