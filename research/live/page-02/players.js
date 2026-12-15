// Who decides the moves. Three kinds of player share one small interface:
//   collect(r, set)        -> the moves for phrase r, asked at the moment phrase r closes; null ends the set
//   afterClose(r, set)     -> called once phrase r is closed; a player may start deciding for r + 1
//   queue                  -> what is waiting to land, by part (shown on the page a phrase ahead)
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var P = NODE ? require('./protocol.js') : root;
  var PARTS = P.PART_NAMES;

  // ---------- 1. the recorded session: the moves seven agent players made in the live room test
  function Recorded(score) { this.score = score; this.kind = 'recorded'; this.queue = {}; this.calls = 0; }
  Recorded.prototype.at = function (r) {
    return this.score.events.filter(function (e) { return e.phrase === r; }).map(function (e) { return { part: e.part, move: e.move, agent: e.agent, note: e.note }; });
  };
  Recorded.prototype.collect = function (r) { return r < this.score.clock.phrases ? this.at(r) : null; };
  Recorded.prototype.afterClose = function (r) {
    var q = {}; this.at(r + 1).forEach(function (m) { if (m.move && m.move.op !== 'hold') q[m.part] = { move: m.move, note: m.note, agent: m.agent }; });
    this.queue = q;
  };
  Recorded.prototype.prepare = function () { this.afterClose(-1); return Promise.resolve(); };

  // ---------- 2. code players: rules and dice, no model. Endless.
  function Code(rand) {
    this.kind = 'code'; this.queue = {}; this.calls = 0; this.rand = rand || Math.random;
    this.period = 22 + Math.floor(this.rand() * 14); this.phase = this.rand() * 6.283;
    this.intro = { kick: 0, bass: 1 + Math.floor(this.rand() * 2), pad: 2 + Math.floor(this.rand() * 2), hats: 4 + Math.floor(this.rand() * 2), perc: 6 + Math.floor(this.rand() * 3), line: 8 + Math.floor(this.rand() * 4) };
    this.introOver = { kick: 2, bass: 4, pad: 4, hats: 4, perc: 4, line: 8 };
  }
  // how much a setting wants to follow the slow rise and fall (1 up with tension, -1 down, 0 wander)
  var PULL = {
    kick: { level: 0.3, weight: 0.4, drive: 0.6, tone: 0 },
    bass: { level: 0.3, depth: 0.7, drift: 0.3, grit: 0.6, tail: 0.2, motion: 0, note: 0 },
    hats: { level: 0.5, density: 0.9, open: 0.7, tone: 0.5, shuffle: 0 },
    perc: { level: 0.4, hits: 0.6, rotate: 0, length: 0, timbre: 0, decay: 0.2 },
    line: { level: 0.4, cutoff: 0.9, reso: 0.4, decay: 0.3, length: 0, delay: 0.3 },
    pad: { level: -0.2, bright: 0.7, voicing: 0, motion: 0.4 },
    space: { reverb: -0.4, delay: 0.2, filter: 0, duck: 0.3, noise: 0.3 }
  };
  var LEVEL_RANGE = { kick: [4, 6], bass: [3, 6], hats: [2, 6], perc: [2, 5], line: [2, 5], pad: [3, 6] };
  Code.prototype.tension = function (r) { return 0.5 + 0.5 * Math.sin(this.phase + 6.283 * r / this.period); };
  Code.prototype.decide = function (r, set) {
    var self = this, rnd = this.rand, st = set.score.s, q = {}, T = this.tension(r), rising = this.tension(r + 2) > T;
    function over() { var x = rnd(); return x < 0.25 ? 2 : x < 0.75 ? 4 : 8; }
    PARTS.forEach(function (part) {
      if (set.score.busyUntil(part) > r) return;
      var s = st[part], def = P.SPEC.parts[part].params;
      if (def.on && !s.on) {
        var due = self.intro[part] != null && r >= self.intro[part];
        if (due && (r < 14 || T > 0.35)) q[part] = { move: { op: 'nudge', param: 'on', by: 1, over: r < 14 ? self.introOver[part] : over() }, note: (r < 14 ? 'coming in' : 'coming back') };
        return;
      }
      if (r < 10 && rnd() < 0.7) return;                       // leave the opening alone
      if (rnd() > 0.26) return;                                // most phrases a part holds
      // a thin-out: when tension is near its low point, hats or perc may leave for a while
      if ((part === 'hats' || part === 'perc') && T < 0.18 && !rising && rnd() < 0.5) { q[part] = { move: { op: 'nudge', param: 'on', by: -1, over: over() }, note: 'thinning out' }; return; }
      if (part === 'space' && rnd() < 0.3) {                   // the DJ filter leans with the tension
        var want = T < 0.25 ? 2 : T > 0.9 && rnd() < 0.3 ? 4 : 3;
        if (want !== s.filter) { q[part] = { move: { op: 'nudge', param: 'filter', by: want > s.filter ? 1 : -1, over: over() }, note: want < 3 ? 'closing the filter a little' : want > 3 ? 'thinning the low end for a moment' : 'opening the filter again' }; return; }
      }
      if (part === 'line' && rnd() < 0.3) {
        var i = Math.floor(rnd() * 16), cur = s.steps[i], by = cur < 0 ? (rnd() < 0.35 ? 1 + Math.floor(rnd() * 3) : 0) : (rnd() < 0.5 ? 1 : -1) * (1 + Math.floor(rnd() * 2));
        if (by && cur + by >= -1 && cur + by <= 7) { q[part] = { move: { op: 'step', index: i, by: by, over: over() }, note: 'one note of the sequence moves' }; return; }
      }
      var names = Object.keys(def).filter(function (k) { return k !== 'on' && !(part === 'space' && k === 'filter'); }), k = names[Math.floor(rnd() * names.length)];
      var pd = def[k], pull = (PULL[part] || {})[k] || 0, lo = pd.min, hi = pd.max, dir;
      if (k === 'level' && LEVEL_RANGE[part]) { lo = LEVEL_RANGE[part][0]; hi = LEVEL_RANGE[part][1]; }
      if (pull === 0 || rnd() < 0.2) dir = rnd() < 0.5 ? 1 : -1;
      else { var target = lo + (hi - lo) * (pull > 0 ? T : 1 - T) * Math.min(1, Math.abs(pull) + 0.3); dir = target > s[k] + 0.5 ? 1 : target < s[k] - 0.5 ? -1 : 0; }
      if (!dir) return;
      if (!pd.wrap && (s[k] + dir < lo || s[k] + dir > hi)) return;
      q[part] = { move: { op: 'nudge', param: k, by: dir, over: (k === 'voicing' ? 8 : over()) }, note: (dir > 0 ? 'a little more ' : 'a little less ') + k };
    });
    return q;
  };
  Code.prototype.prepare = function (set) { this.queue = this.decide(0, set); return Promise.resolve(); };
  Code.prototype.collect = function (r) {
    var q = this.queue; this.queue = {};
    return PARTS.map(function (p) { return q[p] ? { part: p, move: q[p].move, agent: 'code-' + p, note: q[p].note } : { part: p, move: { op: 'hold' }, agent: 'code-' + p, note: '' }; });
  };
  Code.prototype.afterClose = function (r, set) { this.queue = this.decide(r + 1, set); };

  // ---------- 3. agent players: one model call per seat per turn, made from the page. Endless.
  var BRIEF = 'The music is hypnotic techno at 132 BPM in the vein of long, dark, patient club sets: a sculpted low end, small changes that are eased in and blended like a DJ blend, the right mix of sameness and novelty. Nothing jumps and nothing shows off. Holding is often the best move.';
  function partDoc(part) {
    var d = P.SPEC.parts[part], out = 'PART ' + part + '. Heard as: ' + d.hears + '\nSettings (whole numbers on ladders):';
    Object.keys(d.params).forEach(function (k) { var x = d.params[k]; out += '\n  ' + k + ' ' + x.min + '..' + x.max + (x.wrap ? ' (wraps)' : '') + ': ' + x.doc; });
    if (d.steps) out += '\n  steps: 16 numbers, ' + d.steps.doc;
    return out;
  }
  function short(o) { return JSON.stringify(o).replace(/"/g, ''); }
  function agentPrompt(part, r, set, queue, memo) {
    var sc = set.score, st = sc.s, lines = [], i;
    lines.push('You hold one part in a live set played by seven players, one part each. You are the ' + part + ' player.');
    lines.push(BRIEF);
    lines.push('RULES: The clock never waits. One move per turn: hold, or nudge one setting by -3..3 steps (not 0), arriving as a glide over 2, 4 or 8 phrases (one phrase is 8 bars, 14.5 seconds). While your part glides you cannot move. Turning on or off is a fade of the same length. You cannot hear; the HEARD numbers are your ears.');
    lines.push(partDoc(part));
    lines.push('NOW: your move would land at the top of phrase ' + r + ' (the set is ' + Math.round(r * set.phraseSec / 60) + ' minutes in and has no fixed end).');
    if (r < 12) lines.push('OPENING: the set has only just begun and starts from silence. Parts come in one at a time over the first two or three minutes: usually the kick first, then bass and pad, hats and perc after a few phrases, the line last. If your part is still off and its turn has come, bring it in with a nudge of on by 1.');
    lines.push('YOUR SETTINGS (where they are heading): ' + short(st[part]));
    lines.push('OTHER PARTS: ' + PARTS.filter(function (p) { return p !== part; }).map(function (p) { var b = sc.busyUntil(p); return p + ' ' + short(st[p]) + (b > r ? ' (gliding until phrase ' + b + ')' : ''); }).join('\n  '));
    var qo = PARTS.filter(function (p) { return p !== part && queue[p]; }).map(function (p) { return p + ': ' + short(queue[p].move); });
    lines.push('QUEUED BY OTHERS (will land at the next phrase top): ' + (qo.length ? qo.join('; ') : 'nothing'));
    var h = []; for (i = Math.max(0, set.heard.length - 4); i < set.heard.length; i++) if (set.heard[i]) h.push('phrase ' + i + ': ' + ['kick', 'bass', 'hats', 'perc', 'line', 'pad', 'master'].map(function (k) { return k + ' ' + set.heard[i][k]; }).join(', '));
    lines.push('HEARD (average dB per phrase, -120 is silent):\n  ' + (h.length ? h.join('\n  ') : 'nothing yet, the set is starting from silence'));
    var mv = sc.events.filter(function (e) { return e.phrase >= r - 8 && e.move && e.move.op !== 'hold'; }).map(function (e) { return 'phrase ' + e.phrase + ' ' + e.part + ': ' + P.moveText(e) + (e.note ? ' ("' + String(e.note).slice(0, 80) + '")' : ''); });
    lines.push('MOVES IN THE LAST 8 PHRASES:\n  ' + (mv.length ? mv.join('\n  ') : 'none'));
    if (memo && memo.length) lines.push('YOUR OWN LAST NOTES: ' + memo.slice(-3).join(' | '));
    lines.push('Reply with one JSON object and nothing else. Either {"op":"hold","why":"a few words"} or {"op":"nudge","param":"<setting>","by":<-3..3>,"over":<2|4|8>,"why":"a few words"}' + (part === 'line' ? ' or {"op":"step","index":<0..15>,"by":<-3..3>,"over":<2|4|8>,"why":"a few words"}' : '') + '.');
    return lines.join('\n\n');
  }
  function parseMove(text) {
    var a = String(text).indexOf('{'), b = String(text).lastIndexOf('}'); if (a < 0 || b <= a) return null;
    var o; try { o = JSON.parse(String(text).slice(a, b + 1)); } catch (e) { return null; }
    if (!o || typeof o !== 'object') return null;
    var why = typeof o.why === 'string' ? o.why.replace(/\s+/g, ' ').slice(0, 140) : '';
    if (o.op === 'hold') return { move: { op: 'hold' }, note: why };
    if (o.op === 'nudge' && typeof o.param === 'string') return { move: { op: 'nudge', param: o.param, by: o.by, over: o.over }, note: why };
    if (o.op === 'step') return { move: { op: 'step', index: o.index, by: o.by, over: o.over }, note: why };
    return null;
  }
  // sample: the page's function that asks the model. perPhrase: how many seats are asked each phrase.
  function Agents(sample, perPhrase) {
    this.kind = 'agents'; this.sample = sample; this.perPhrase = perPhrase || 2; this.queue = {};
    this.calls = 0; this.late = 0; this.failed = 0; this.refused = 0; this.pending = {}; this.lastAsked = {}; this.memo = {}; this.times = [];
    this.pause = 0; this.off = null;      // off: a reason the model can no longer be asked
    this.onChange = null;
  }
  Agents.prototype.ask = function (part, r, set) {
    var self = this, t0 = Date.now(), ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ac) ac.abort(); }, Math.round(set.phraseSec * 1500));
    this.pending[part] = r; this.lastAsked[part] = r; this.calls++;
    var opts = { modelTier: 'quick', cache: false }; if (ac) opts.signal = ac.signal;
    return Promise.resolve().then(function () { return self.sample(agentPrompt(part, r, set, self.queue, self.memo[part]), opts); }).then(function (res) {
      var m = parseMove(res && res.text);
      self.times.push((Date.now() - t0) / 1000);
      if (!m) { self.failed++; return; }
      // a move knows which phrase it was decided for, and is dropped if it comes too late to still be true
      if (set.closed > r + 1) { self.late++; return; }
      (self.memo[part] = self.memo[part] || []).push('phrase ' + r + ': ' + (m.move.op === 'hold' ? 'held' : short(m.move)) + (m.note ? ' (' + m.note + ')' : ''));
      if (self.memo[part].length > 6) self.memo[part].shift();
      if (m.move.op !== 'hold') self.queue[part] = { move: m.move, note: m.note, agent: 'agent-' + part, decidedFor: r };
      else self.queue[part] = { move: m.move, note: m.note, agent: 'agent-' + part, decidedFor: r, hold: true };
    }).catch(function (err) {
      self.failed++;
      var code = err && err.code;
      if (code === 'not_granted') self.off = 'The page was not given permission to ask the model, so every seat holds.';
      else if (code === 'rate_limited') self.pause = set.closed + 6;
    }).then(function () { clearTimeout(timer); delete self.pending[part]; if (self.onChange) self.onChange(); });
  };
  Agents.prototype.round = function (r, set, parts) {
    var self = this;
    if (this.off || set.closed < this.pause) return Promise.resolve();
    var free = (parts || PARTS).filter(function (p) { return set.score.busyUntil(p) <= r && self.pending[p] == null && !(self.queue[p] && !self.queue[p].hold); });
    free.sort(function (a, b) { return (self.lastAsked[a] == null ? -1 : self.lastAsked[a]) - (self.lastAsked[b] == null ? -1 : self.lastAsked[b]); });
    return Promise.all(free.slice(0, parts ? parts.length : this.perPhrase).map(function (p) { return self.ask(p, r, set); }));
  };
  // before the clock starts: the three low parts decide how to open, so the first phrase is not empty
  Agents.prototype.prepare = function (set) {
    var self = this, wait = new Promise(function (ok) { setTimeout(ok, 60000); });
    return Promise.race([this.round(0, set, ['kick', 'bass', 'pad']), wait]).then(function () { return self; });
  };
  Agents.prototype.collect = function (r) {
    var q = this.queue, out = []; this.queue = {};
    PARTS.forEach(function (p) {
      var m = q[p];
      if (m && !m.hold && m.decidedFor >= r - 1) out.push({ part: p, move: m.move, agent: m.agent, note: m.note });
      else out.push({ part: p, move: { op: 'hold' }, agent: 'agent-' + p, note: m && m.hold ? m.note : '' });
    });
    return out;
  };
  Agents.prototype.afterClose = function (r, set, events) {
    var self = this;
    (events || []).forEach(function (e) { if (e.refused) self.refused++; });
    this.round(r + 1, set);
  };

  root.Players = { Recorded: Recorded, Code: Code, Agents: Agents, agentPrompt: agentPrompt, parseMove: parseMove };
})(typeof module !== 'undefined' && module.exports ? module.exports : (self.SW = self.SW || {}));
