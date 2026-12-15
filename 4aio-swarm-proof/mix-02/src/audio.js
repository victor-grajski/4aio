// The sound half of the toolkit (protocol 0.4): a small deterministic techno engine in plain JS.
// Every change in the score is a glide: continuous values ease from the old setting to the new
// one across the whole glide, parts fade in and out, and patterns trade old steps for new ones
// a few at a time. Nothing switches at a bar line.
// The same code renders offline in Node (for checking) and in the browser (for playing).
(function (root) {
  'use strict';
  var P = (typeof module !== 'undefined' && module.exports) ? require('./protocol.js') : root;
  var SPEC = P.SPEC;
  var TAU = 6.283185307179586;
  var NM = 9;             // meter channels
  var METER_HOP = 256;    // samples per meter frame
  var TAIL_SECONDS = 9;

  function hash(n) {
    n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4;
    n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296;
  }
  function Svf() { this.ic1 = 0; this.ic2 = 0; this.a1 = 0; this.a2 = 0; this.a3 = 0; this.k = 1; }
  Svf.prototype.set = function (fc, q, sr) {
    if (fc > sr * 0.45) fc = sr * 0.45; if (fc < 10) fc = 10;
    var g = Math.tan(Math.PI * fc / sr); this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
  };
  Svf.prototype.reset = function () { this.ic1 = 0; this.ic2 = 0; };
  function polyblep(t, dt) {
    if (t < dt) { t /= dt; return t + t - t * t - 1; }
    if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
    return 0;
  }

  var KICK_DEC = [0.055, 0.075, 0.098, 0.125, 0.155];
  var KICK_F0 = [43.65, 46.25, 49.0, 51.91, 55.0];
  var KICK_DRV = [1.0, 1.6, 2.4, 3.4, 4.8];
  var LEVEL9 = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (i) { return 0.7 * Math.pow(10, (i - 4) * 1.5 / 20); });
  var BASS_DRIFT = [0, 0.3, 0.6, 1.0];
  var BASS_GRIT = [1.0, 1.6, 2.6, 4.2, 6.5];
  var BASS_FB = [0.6, 0.68, 0.74, 0.8, 0.85];
  var BASS_CUT = [58, 74, 95, 122, 160];
  var BASS_NOTE = [0, 1, -2, 3];
  var HAT_TONE = [5200, 6500, 7800, 9300, 11000];
  var HAT_OPEN = [0.03, 0.05, 0.085, 0.13, 0.19];
  var HAT_PAT = [
    [0, 0, 0, 0],
    [0, 0, 0.85, 0],
    [0.3, 0.16, 0.9, 0.24],
    [0.62, 0.36, 0.82, 0.46],
    [0.62, 0.36, 0.82, 0.46]
  ];
  var PERC_DEC = [0.04, 0.07, 0.12, 0.2];
  var PERC_TSCALE = [1.3, 1.0, 0.45, 1.0, 0.5];
  var PERC_PTAU = [0.02, 0.012, 0.004, 0.03, 0.01];
  var LINE_CUT = [150, 200, 270, 370, 500, 690, 950, 1300];
  var LINE_Q = [0.8, 1.6, 3.0, 5.0, 8.0];
  var LINE_DEC = [0.035, 0.06, 0.1, 0.16, 0.26];
  var LINE_SEND = [0, 0.28, 0.45, 0.62, 0.8];
  var SCALE = [0, 1, 3, 5, 7, 8, 10, 12];
  var PAD_CUT = [190, 300, 470, 750, 1200, 1900];
  var PAD_VOICE = [[0, 7, 12, 19], [0, 7, 15, 19], [0, 10, 15, 19], [0, 7, 13, 19], [0, 7, 14, 15]];
  var PAD_LFO = [0, 0.18, 0.34, 0.55];
  var REV_RT = [0.9, 1.6, 2.6, 4.2, 6.5];
  var REV_WET = [0.5, 0.65, 0.8, 0.95, 1.1];
  var DLY_G = [0.42, 0.56, 0.67, 0.76, 0.84];
  var LP_CUT = [350, 900, 2800, 19000];
  var HP_CUT = [20, 180, 420, 900];
  var DUCK = [0, 0.25, 0.45, 0.65, 0.82];
  var NOISE = [0, 0.035, 0.06, 0.1, 0.15];
  var FDN_LEN = [1423, 1637, 1877, 2137, 2411, 2707, 3001, 3331];
  var AP_LEN = [229, 173, 613];
  var TEX_SEND = [0, 0.2, 0.4, 0.65, 0.9];
  var TEX_NORM = [1.66, 1.6, 0.575, 0.95, 0.27, 1.7];
  var TEX_RATIO = [1, 1.483, 2.117, 2.76, 3.512];
  // which part owns each smoothed value, so each follows its own part's glide
  var KEYPART = {
    kAmp: 'kick', kLevel: 'kick', kDec: 'kick', kF0: 'kick', kDrv: 'kick', kNz: 'kick',
    bAmp: 'bass', bLevel: 'bass', bCut: 'bass', bDrift: 'bass', bGrit: 'bass', bFb: 'bass',
    hAmp: 'hats', hLevel: 'hats', hTone: 'hats', hShuf: 'hats',
    pAmp: 'perc', pLevel: 'perc',
    lAmp: 'line', lLevel: 'line', lCut: 'line', lQ: 'line', lDec: 'line', lSend: 'line',
    padAmp: 'pad', padLevel: 'pad', padCut: 'pad', padLfo: 'pad',
    revRT: 'space', revWet: 'space', dlyG: 'space', lpCut: 'space', hpCut: 'space', duck: 'space', noise: 'space',
    tAmp: 'texture', tLevel: 'texture', tTone: 'texture', tMotion: 'texture', tSend: 'texture'
  };
  var SLOWKEY = { lpCut: 1, hpCut: 1, lCut: 1, padCut: 1, bCut: 1 };

  // One texture voice (the third deck). Two of them run, so one kind can cross-fade into another.
  function Tex(sr) {
    this.f1L = new Svf(); this.f1R = new Svf(); this.f2 = new Svf();
    this.ph = new Float64Array(12); this.pw = new Float32Array(6);
    this.kind = -1; this.g = 0; this.aL = 0; this.aR = 0; this.dens = 0; this.fq = 100; this.L = 0; this.R = 0; this.nz = 0;
  }
  Tex.prototype.clear = function () { this.f1L.reset(); this.f1R.reset(); this.f2.reset(); this.ph.fill(0); this.aL = 0; this.aR = 0; this.L = 0; this.R = 0; };

  function Engine(sr, score) {
    this.sr = sr;
    var c = (score && score.clock) || SPEC.clock, D = P.normDialect(score && score.dialect);
    this.clock = c; this.dialect = D; this.rootMul = Math.pow(2, D.root / 12);
    // the sub stays in the bottom octave whatever the key, and the kick is retuned only for small shifts
    this.subMul = this.rootMul; while (43.65 * this.subMul < 38) this.subMul *= 2; while (43.65 * this.subMul > 66) this.subMul /= 2;
    this.kickMul = Math.abs(D.root) <= 2 ? this.rootMul : 1;
    this.stepLen = sr * 60 / c.bpm / c.stepsPerBeat;
    this.stepsPerPhrase = c.stepsPerBeat * c.beatsPerBar * c.barsPerPhrase;
    this.glides = [];
    this.totalPhrases = c.phrases;
    this.events = [];
    this.meters = new Float32Array(Math.ceil((this.totalSamples() + sr) / METER_HOP) * NM);
    var k = sr / 48000, i;
    this.rComb = []; this.rCombLen = [1427, 1783, 1973, 2099];
    for (i = 0; i < 4; i++) this.rComb.push(new Float32Array(Math.round(this.rCombLen[i] * k * D.rumble)));
    this.dLen = Math.round(this.stepLen * D.delaySteps);
    this.tex = [new Tex(sr), new Tex(sr)];
    this.dL = new Float32Array(this.dLen); this.dR = new Float32Array(this.dLen);
    this.fdn = []; this.ap = [];
    for (i = 0; i < 8; i++) this.fdn.push(new Float32Array(Math.round(FDN_LEN[i] * k)));
    for (i = 0; i < 6; i++) this.ap.push(new Float32Array(Math.round(AP_LEN[i % 3] * k * (i < 3 ? 1 : 1.07))));
    this.fRum1 = new Svf(); this.fRum2 = new Svf(); this.fHat = new Svf(); this.fLine = new Svf();
    this.fPadL = new Svf(); this.fPadR = new Svf(); this.fNzL = new Svf(); this.fNzR = new Svf();
    this.fLpL = new Svf(); this.fLpR = new Svf(); this.fHpL = new Svf(); this.fHpR = new Svf();
    this.cur = {}; this.tgt = {}; this.tA = {}; this.tB = {}; this.e = {};
    this.reset(0);
  }
  Engine.NM = NM; Engine.METER_HOP = METER_HOP;

  Engine.prototype.totalSamples = function () {
    return Math.round(this.totalPhrases * this.stepsPerPhrase * this.stepLen) + Math.round(TAIL_SECONDS * this.sr);
  };
  Engine.prototype.phraseStartSample = function (p) { return Math.round(p * this.stepsPerPhrase * this.stepLen); };
  Engine.prototype.setGlides = function (glides) { this.glides = glides; };

  Engine.prototype.reset = function (phrase) {
    var i;
    this.n = this.phraseStartSample(phrase);
    this.stepIdx = phrase * this.stepsPerPhrase;
    this.nextStepAt = this.n;
    this.st = null; this.G = null; this.ending = false; this.phStart = this.n; this.phLen = 1;
    this.kG = 0; this.bG = 0; this.hG = 0; this.pG = 0; this.lG = 0; this.padGain = 0; this.bGn = 1; this.sFreq = 43.65 * this.subMul; this.hatOpenIdx = 0;
    this.tGn = 0; this.tEnv = 0; this.tex[0].clear(); this.tex[1].clear(); this.tex[0].kind = -1; this.tex[1].kind = -1; this.tex[0].g = 0; this.tex[1].g = 0;
    this.seed = 0x1234abcd ^ (phrase * 7919);
    this.kT = -1; this.kPrevW = 0; this.ghostAt = -1; this.hoc = 0.999; this.lineLfo = 1; this.kPh = 0; this.kPE1 = 0; this.kPE2 = 0; this.kAE = 0; this.kTail = 0; this.kLast = 0; this.kNz = 0;
    this.dkRaw = 0; this.dkSm = 0; this.dkHold = 0;
    this.sPh = 0; this.sE = 0; this.sA = 0; this.sVel = 0;
    for (i = 0; i < 4; i++) this.rComb[i].fill(0);
    this.rIdx = [0, 0, 0, 0]; this.rLp = [0, 0, 0, 0]; this.bEnv = 0;
    this.hcE = 0; this.hoE = 0; this.hLp = 0; this.m1 = 0; this.m2 = 0; this.hatAt = -1; this.hatVel = 0; this.hatOpenV = 0;
    this.pE = 0; this.pP = 0; this.pPh = 0; this.pPh2 = 0; this.pPan = 0; this.pTimbre = 2; this.pcE = 1; this.pcP = 1; this.pA = 0; this.pVel = 0;
    this.lPh = 0; this.lFreq = 174.61 * this.rootMul; this.lE = 0; this.lTgt = 0; this.lAtk = false; this.lFE = 0; this.lSemi = 0;
    this.padPh = new Float64Array(16); this.padNote = [-1, -1, -1, -1, -1, -1, -1, -1]; this.padF = [87.31, 130.8, 174.6, 261.6, 87.31, 130.8, 174.6, 261.6]; this.padG = [0, 0, 0, 0, 0, 0, 0, 0];
    for (i = 0; i < 16; i++) this.padPh[i] = hash(i * 31 + 5);
    this.dL.fill(0); this.dR.fill(0); this.dIdx = 0; this.dfL = 0; this.dfR = 0; this.dhL = 0; this.dhR = 0;
    for (i = 0; i < 8; i++) this.fdn[i].fill(0);
    for (i = 0; i < 6; i++) this.ap[i].fill(0);
    this.fdnIdx = [0, 0, 0, 0, 0, 0, 0, 0]; this.fdnLp = [0, 0, 0, 0, 0, 0, 0, 0]; this.fdnG = [0, 0, 0, 0, 0, 0, 0, 0];
    this.apIdx = [0, 0, 0, 0, 0, 0]; this.rvHpL = 0; this.rvHpR = 0; this.lastRT = -1;
    [this.fRum1, this.fRum2, this.fHat, this.fLine, this.fPadL, this.fPadR, this.fNzL, this.fNzR, this.fLpL, this.fLpR, this.fHpL, this.fHpR].forEach(function (f) { f.reset(); });
    this.ctl = 0; this.rmsAcc = 0; this.mRms = 0; this.first = true;
    this.events.length = 0;
    this.resetReport();
  };

  Engine.prototype.resetReport = function () {
    this.rep = { n: 0, kick: 0, bass: 0, hats: 0, perc: 0, line: 0, pad: 0, texture: 0, noise: 0, delay: 0, reverb: 0, master: 0, peak: 0, low: 0, mid: 0, high: 0, clipped: 0 };
    this.bandLp1 = this.bandLp1 || 0; this.bandLp2 = this.bandLp2 || 0;
  };
  Engine.prototype.report = function () {
    var r = this.rep, out = {}, n = Math.max(1, r.n);
    function db(x) { return x <= 1e-12 ? -120 : Math.round(100 * Math.log10(x)) / 10; }
    ['kick', 'bass', 'hats', 'perc', 'line', 'pad', 'texture', 'noise', 'delay', 'reverb', 'master', 'low', 'mid', 'high'].forEach(function (k) { out[k] = db(r[k] / n); });
    out.peak = Math.round(200 * Math.log10(Math.max(r.peak, 1e-6))) / 10;
    out.softClippedShare = Math.round(1000 * r.clipped / n) / 1000;
    return out;
  };

  function rnd(s) { s.seed ^= s.seed << 13; s.seed ^= s.seed >>> 17; s.seed ^= s.seed << 5; return (s.seed | 0) / 2147483648; }

  function targetsOf(st, t) {
    t.kAmp = st.kick.on; t.kLevel = LEVEL9[st.kick.level] / 0.7; t.kDec = KICK_DEC[st.kick.weight]; t.kF0 = KICK_F0[st.kick.tone]; t.kDrv = KICK_DRV[st.kick.drive]; t.kNz = 0.22 + 0.06 * st.kick.drive;
    t.bAmp = st.bass.on; t.bLevel = LEVEL9[st.bass.level]; t.bCut = Math.log(BASS_CUT[st.bass.depth]);
    t.bDrift = BASS_DRIFT[st.bass.drift]; t.bGrit = BASS_GRIT[st.bass.grit]; t.bFb = BASS_FB[st.bass.tail];
    t.hAmp = st.hats.on; t.hLevel = LEVEL9[st.hats.level] * 0.7; t.hTone = HAT_TONE[st.hats.tone]; t.hShuf = st.hats.shuffle;
    t.pAmp = st.perc.on; t.pLevel = LEVEL9[st.perc.level] * 0.75;
    t.lAmp = st.line.on; t.lLevel = LEVEL9[st.line.level] * 0.45; t.lCut = Math.log(LINE_CUT[st.line.cutoff]); t.lQ = LINE_Q[st.line.reso];
    t.lDec = LINE_DEC[st.line.decay]; t.lSend = LINE_SEND[st.line.delay];
    t.padAmp = st.pad.on; t.padLevel = LEVEL9[st.pad.level] * 0.11; t.padCut = Math.log(PAD_CUT[st.pad.bright]); t.padLfo = PAD_LFO[st.pad.motion];
    t.revRT = REV_RT[st.space.reverb]; t.revWet = REV_WET[st.space.reverb]; t.dlyG = DLY_G[st.space.delay];
    t.lpCut = Math.log(st.space.filter < 3 ? LP_CUT[st.space.filter] : LP_CUT[3]);
    t.hpCut = Math.log(st.space.filter > 3 ? HP_CUT[st.space.filter - 3] : HP_CUT[0]);
    t.duck = DUCK[st.space.duck]; t.noise = NOISE[st.space.noise];
    var tx = st.texture; t.tAmp = tx.on; t.tLevel = LEVEL9[tx.level] * 0.07;   /* 0.4: about 9 dB lower than 0.3 */ t.tTone = tx.tone; t.tMotion = tx.motion; t.tSend = TEX_SEND[tx.depth];
    return t;
  }

  // Called at the top of every phrase: take that phrase's glides and prepare both ends.
  Engine.prototype.setPhrase = function (ph) {
    var G = this.glides[ph], from = {}, to = {}, j, tmp;
    P.PART_NAMES.forEach(function (p) { from[p] = G[p].from; to[p] = G[p].to; });
    this.G = G; this.st = to; this.stFrom = from;
    targetsOf(from, this.tA); targetsOf(to, this.tB);
    this.phStart = this.phraseStartSample(ph); this.phLen = this.phraseStartSample(ph + 1) - this.phStart;
    // pad: bank A holds the old voicing, bank B the new one. A note that is already sounding in
    // the other bank is carried over with its phase, so nothing jumps.
    var va = PAD_VOICE[from.pad.voicing], vb = PAD_VOICE[to.pad.voicing];
    for (j = 0; j < 4; j++) {
      if (this.padNote[j] !== va[j] && this.padNote[4 + j] === va[j]) {
        tmp = this.padPh[j * 2]; this.padPh[j * 2] = this.padPh[8 + j * 2]; this.padPh[8 + j * 2] = tmp;
        tmp = this.padPh[j * 2 + 1]; this.padPh[j * 2 + 1] = this.padPh[9 + j * 2]; this.padPh[9 + j * 2] = tmp;
        tmp = this.padG[j]; this.padG[j] = this.padG[4 + j]; this.padG[4 + j] = tmp;
      }
      this.padNote[j] = va[j]; this.padNote[4 + j] = vb[j];
      this.padF[j] = 87.31 * this.rootMul * Math.pow(2, va[j] / 12); this.padF[4 + j] = 87.31 * this.rootMul * Math.pow(2, vb[j] / 12);
    }
    // texture: voice 0 plays the old kind, voice 1 the new one. A kind that is already sounding
    // in the other voice is carried over, so nothing restarts.
    var ka = from.texture.kind, kb = to.texture.kind, T = this.tex;
    if (T[0].kind !== ka && T[1].kind === ka) { tmp = T[0]; T[0] = T[1]; T[1] = tmp; }
    if (T[0].kind !== ka) { T[0].clear(); T[0].kind = ka; T[0].g = T[1].kind === -1 ? 1 : 0; }
    if (T[1].kind !== kb) { T[1].clear(); T[1].kind = kb; T[1].g = 0; }
    this.easeNow();
    if (this.first) { this.mixTargets(); for (var key in this.tgt) this.cur[key] = this.tgt[key]; this.first = false; }
  };
  Engine.prototype.mixTargets = function () {
    var t = this.tgt, tA = this.tA, tB = this.tB, e = this.e, key;
    for (key in KEYPART) t[key] = tA[key] + (tB[key] - tA[key]) * e[KEYPART[key]];
    if (this.ending) { t.padAmp = 0; t.noise = 0; t.bAmp = 0; t.tAmp = 0; }
  };
  Engine.prototype.easeNow = function () {
    var fr = (this.n - this.phStart) / this.phLen, G = this.G, e = this.e, names = P.PART_NAMES, i, g;
    if (fr < 0) fr = 0; else if (fr > 1) fr = 1;
    for (i = 0; i < names.length; i++) { g = G[names[i]]; e[names[i]] = g.g0 >= 1 ? 1 : P.ease(g.g0 + (g.g1 - g.g0) * fr); }
  };
  // Pattern settings cannot be interpolated, so during a glide each trigger takes either the old
  // or the new setting, the new one more and more often as the glide goes on.
  Engine.prototype.pick = function (part, idx, salt) {
    var g = this.G[part];
    if (g.from === g.to) return g.to;
    return hash(idx * 31 + salt) < this.e[part] ? g.to : g.from;
  };

  Engine.prototype.ev = function (type, v, a, b) { this.events.push([this.n / this.sr, type, v, a || 0, b || 0]); };

  Engine.prototype.trigStep = function () {
    var sp = this.stepsPerPhrase, idx = this.stepIdx, sr = this.sr;
    if (idx % sp === 0) {
      var ph = idx / sp;
      if (ph < this.totalPhrases && this.glides[ph]) { this.setPhrase(ph); this.ev(9, ph); }
      else if (!this.ending) { this.ending = true; this.ev(9, -1); }
    }
    if (this.ending || !this.st) return;
    var G = this.G, q = idx % 4, c = this.cur, vel, S;
    // kick: its loudness is fixed per hit, so a fade is a row of hits each a little louder
    if ((G.kick.from.on || G.kick.to.on) && q === 0) {
      var ka = c.kAmp, kg = ka * ka * c.kLevel;
      if (kg > 0.002) {
        this.kG = kg;
        this.kTail = this.kLast; this.kT = 0; this.kPh = 0; this.kPE1 = 3.2; this.kPE2 = 0.85; this.kAE = 1;
        this.kc1 = Math.exp(-1 / (0.007 * sr)); this.kc2 = Math.exp(-1 / (0.045 * sr)); this.kca = Math.exp(-1 / (c.kDec * sr));
        this.dkRaw = Math.min(1, ka * ka); this.dkHold = Math.round(0.03 * sr);
        this.ev(0, kg, c.kDec, c.kDrv);
      }
    }
    // bass sub pulse
    if (G.bass.from.on || G.bass.to.on) {
      S = this.pick('bass', idx, 1);
      var m = S.motion, hit = false;
      if (m === 1) hit = q === 2; else if (m === 2) hit = q >= 2; else if (m === 3) hit = q >= 1; else if (m === 4) hit = (idx % 3 === 1) && q !== 0;
      if (hit) {
        vel = 0.75 + 0.25 * hash(idx * 13 + 1);
        if (q === 2) vel = 1;
        this.sVel = vel; this.sE = 1; this.sA = 0; this.sPh = 0; this.sce = Math.exp(-1 / (0.075 * sr));
        this.sFreq = 43.65 * this.subMul * Math.pow(2, BASS_NOTE[this.pick('bass', idx >> 4, 2).note] / 12);
        this.ev(1, vel, S.note, S.depth);
      }
    }
    // hats (swing delays the in-between sixteenths)
    if (G.hats.from.on || G.hats.to.on) {
      S = this.pick('hats', idx, 3);
      var hv = HAT_PAT[S.density][q] * (0.82 + 0.36 * hash(idx * 7 + 3));
      var ov = (S.open > 0 && q === 2) ? 1 : 0;
      if (S.density === 4 && (idx % 8) === 7) this.ghostAt = this.n + Math.round(this.stepLen * 0.5);
      if (hv > 0 || ov > 0) {
        var sw = (q === 1 || q === 3) ? Math.round(this.stepLen * 0.085 * c.hShuf) : 0;
        this.hatAt = this.n + sw; this.hatVel = hv; this.hatOpenV = ov; this.hatOpenIdx = S.open;
      }
    }
    // perc (euclidean)
    if (G.perc.from.on || G.perc.to.on) {
      S = this.pick('perc', idx, 4);
      var len = P.PERC_LENGTHS[S.length], hits = Math.min(S.hits, len), pos = idx % len;
      var rp = ((pos - S.rotate) % len + len) % len;
      if ((rp * hits) % len < hits) {
        var tb = S.timbre;
        this.pTimbre = tb; this.pVel = 0.65 + 0.35 * hash(idx * 5 + 11); if (rp === 0) this.pVel = 1;
        this.pE = 1; this.pA = 0; this.pP = 1; this.pPh = 0; this.pPh2 = 0;
        this.pcE = Math.exp(-1 / (PERC_DEC[S.decay] * PERC_TSCALE[tb] * sr)); this.pcP = Math.exp(-1 / (PERC_PTAU[tb] * sr));
        this.pPan = (hash(pos * 17 + 2) - 0.5) * 0.9;
        this.ev(4, this.pVel, pos / len, tb);
      }
    }
    // line
    if (G.line.from.on || G.line.to.on) {
      S = this.pick('line', idx, 5);
      var ll = P.LINE_LENGTHS[S.length], lp = idx % ll, d = S.steps[lp];
      if (d >= 0) {
        this.lSemi = SCALE[d]; this.lFreq = 174.61 * this.rootMul * Math.pow(2, this.lSemi / 12);
        this.lTgt = (lp === 0 ? 1 : 0.8) * (0.9 + 0.2 * hash(idx * 3 + 7)); this.lAtk = true; this.lFE = 1;
        this.ev(5, this.lTgt, this.lSemi / 12, S.cutoff);
      }
    }
  };

  Engine.prototype.control = function () {
    var c = this.cur, t = this.tgt, e = this.e, sr = this.sr, i, key;
    var k1 = 1 - Math.exp(-64 / (0.35 * sr)), k2 = 1 - Math.exp(-64 / (1.6 * sr)), kf = 1 - Math.exp(-64 / (1.1 * sr));
    this.easeNow();
    this.mixTargets();
    for (key in t) c[key] += (t[key] - c[key]) * (this.ending ? k2 : SLOWKEY[key] ? kf : k1);
    var time = this.n / sr, bar = this.stepLen * 16 / sr;
    var lfoA = Math.sin(TAU * 0.043 * time), lfoB = Math.sin(TAU * 0.071 * time + 1.3), lfoC = Math.sin(TAU * 0.0191 * time + 0.4);
    // the low end breathes: a four bar sweep of the rumble filter, with a slower one under it
    var drift = 0.8 * Math.sin(TAU * time / (4 * bar) - 1.5708) + 0.2 * Math.sin(TAU * time / (11 * bar));
    var bc = Math.exp(c.bCut) * Math.pow(2, c.bDrift * drift);
    this.fRum1.set(bc, 0.7, sr); this.fRum2.set(bc * 1.1, 0.9 + 0.5 * c.bDrift, sr);
    this.bGn = Math.pow(1.6 / c.bGrit, 0.55);
    this.fHat.set(c.hTone * this.dialect.hatMetal, 0.9, sr);
    var pc = Math.exp(c.padCut) * Math.pow(2, c.padLfo * (0.9 * lfoA + 0.6 * lfoB));
    this.fPadL.set(pc, 0.8, sr); this.fPadR.set(pc * 1.07, 0.8, sr);
    var nc = 2400 * Math.pow(2, 0.9 * lfoC + 0.3 * lfoB);
    this.fNzL.set(nc, 0.6, sr); this.fNzR.set(nc * 1.3, 0.6, sr);
    var lpc = Math.exp(c.lpCut), hpc = Math.exp(c.hpCut);
    this.fLpL.set(lpc, 0.9, sr); this.fLpR.set(lpc, 0.9, sr);
    this.fHpL.set(hpc, hpc > 60 ? 1.1 : 0.71, sr); this.fHpR.set(hpc, hpc > 60 ? 1.1 : 0.71, sr);
    if (Math.abs(c.revRT - this.lastRT) > 0.005) {
      for (i = 0; i < 8; i++) this.fdnG[i] = Math.pow(10, -3 * this.fdn[i].length / (c.revRT * sr));
      this.lastRT = c.revRT;
    }
    this.lineLfo = 1 + 0.3 * Math.sin(TAU * time / (13 * bar)) + 0.08 * lfoB;
    this.bG = c.bAmp * c.bAmp * c.bLevel; this.hG = c.hAmp * c.hAmp * c.hLevel; this.pG = c.pAmp * c.pAmp * c.pLevel;
    this.lG = c.lAmp * c.lAmp * c.lLevel; this.padGain = c.padAmp * c.padAmp * c.padLevel;
    // pad: notes that differ between the two voicings cross-fade at equal power, shared notes stay
    var ep = e.pad, ga = Math.cos(ep * 1.5708), gb = Math.sin(ep * 1.5708);
    for (i = 0; i < 4; i++) {
      var same = this.padNote[i] === this.padNote[4 + i];
      this.padG[i] += ((same ? 1 : ga) - this.padG[i]) * k1;
      this.padG[4 + i] += ((same ? 0 : gb) - this.padG[4 + i]) * k1;
    }
    // texture: gains of the two voices, then each voice's slow movement
    this.tGn = c.tAmp * c.tAmp * c.tLevel;
    var T = this.tex, et = e.texture, sameK = T[0].kind === T[1].kind;
    T[0].g += ((sameK ? 1 : Math.cos(et * 1.5708)) - T[0].g) * k1;
    T[1].g += ((sameK ? 0 : Math.sin(et * 1.5708)) - T[1].g) * k1;
    if (this.tGn > 1e-6) for (i = 0; i < 2; i++) if (T[i].g > 1e-4) this.texControl(T[i], c.tTone, c.tMotion, time, bar);
  };

  Engine.prototype.texControl = function (v, tone, motion, time, bar) {
    var sr = this.sr, k = v.kind, r, fc, pos, j, mi = Math.round(motion);
    if (k === 0) {            // air: a band of noise that breathes
      r = 0.011 * Math.pow(1.66, motion);
      fc = 420 * Math.pow(2, tone * 0.55 + 0.7 * Math.sin(TAU * time * r));
      v.f1L.set(fc, 1.8, sr); v.f1R.set(fc * 1.19, 1.8, sr);
      v.aL = 0.55 + 0.45 * Math.sin(TAU * time * r * 1.7 + 0.5); v.aR = 0.55 + 0.45 * Math.sin(TAU * time * r * 1.7 + 2.1);
    } else if (k === 1) {     // dust: sparse crackle through a resonator
      fc = 1500 * Math.pow(2, (tone - 2) * 0.5);
      v.f1L.set(fc, 7, sr); v.f1R.set(fc * 1.13, 7, sr);
      v.dens = 7.5 * Math.pow(2.2, motion) / sr; v.aL = 12 * Math.pow(2.2, -0.35 * (motion - 1));
    } else if (k === 2) {     // metal: inharmonic partials, each swelling at its own slow rate
      r = 0.02 * Math.pow(1.8, motion);
      for (j = 0; j < 5; j++) v.pw[j] = Math.exp(-j * (1.1 - 0.22 * tone)) * (0.5 + 0.5 * Math.sin(TAU * time * r * (0.7 + 0.31 * j) + j * 1.7));
    } else if (k === 3) {     // tide: a band that climbs and falls
      pos = time / ((32 >> mi) * bar); pos -= Math.floor(pos); pos = pos < 0.5 ? pos * 2 : 2 - pos * 2; pos = pos * pos * (3 - 2 * pos);
      fc = 180 * Math.pow(2, (2.6 + 0.45 * tone) * pos);
      v.f1L.set(fc, 3.5, sr); v.f1R.set(fc * 1.06, 3.5, sr);
      v.aL = v.aR = 0.35 + 0.65 * pos;
    } else if (k === 4) {     // choir: a voiceless vowel that turns slowly
      r = 0.008 * Math.pow(1.9, motion);
      var m = 0.5 + 0.5 * Math.sin(TAU * time * r), sh = Math.pow(2, (tone - 2) * 0.12), F1, F2;
      if (m < 0.5) { F1 = 700 + (360 - 700) * m * 2; F2 = 1150 + (800 - 1150) * m * 2; } else { F1 = 360 + (300 - 360) * (m - 0.5) * 2; F2 = 800 + (2100 - 800) * (m - 0.5) * 2; }
      v.f1L.set(F1 * sh, 9, sr); v.f2.set(F2 * sh, 11, sr);
      v.fq = 174.61 * this.rootMul;
    } else {                  // swell: rises toward a bar line and lets go
      pos = time / ((16 >> mi) * bar); pos -= Math.floor(pos);
      var rel = pos > 0.97 ? 1 - (pos - 0.97) / 0.03 : 1;
      fc = 300 * Math.pow(2, tone * 0.4 + 2.5 * pos);
      v.f1L.set(fc, 2.2, sr); v.f1R.set(fc * 1.1, 2.2, sr);
      v.aL = v.aR = pos * pos * pos * rel;
    }
  };

  // one sample of one texture voice into v.L, v.R
  Engine.prototype.texSample = function (v) {
    var k = v.kind, sr = this.sr, f, v1, v2, v3, a, b, j, x;
    if (k === 0 || k === 3 || k === 5) {
      a = rnd(this); b = rnd(this);
      f = v.f1L; v3 = a - f.ic2; v1 = f.a1 * f.ic1 + f.a2 * v3; v2 = f.ic2 + f.a2 * f.ic1 + f.a3 * v3; f.ic1 = 2 * v1 - f.ic1; f.ic2 = 2 * v2 - f.ic2; v.L = v1 * v.aL;
      f = v.f1R; v3 = b - f.ic2; v1 = f.a1 * f.ic1 + f.a2 * v3; v2 = f.ic2 + f.a2 * f.ic1 + f.a3 * v3; f.ic1 = 2 * v1 - f.ic1; f.ic2 = 2 * v2 - f.ic2; v.R = v1 * v.aR;
    } else if (k === 1) {
      a = 0; b = 0; x = rnd(this);
      if (x > 0 && x < v.dens * 2) { var amp = (0.4 + 0.6 * Math.abs(rnd(this))) * (rnd(this) < 0 ? -1 : 1), pn = 0.5 + 0.45 * rnd(this); a = amp * pn * v.aL; b = amp * (1 - pn) * v.aL; }
      f = v.f1L; v3 = a - f.ic2; v1 = f.a1 * f.ic1 + f.a2 * v3; v2 = f.ic2 + f.a2 * f.ic1 + f.a3 * v3; f.ic1 = 2 * v1 - f.ic1; f.ic2 = 2 * v2 - f.ic2; v.L = v1;
      f = v.f1R; v3 = b - f.ic2; v1 = f.a1 * f.ic1 + f.a2 * v3; v2 = f.ic2 + f.a2 * f.ic1 + f.a3 * v3; f.ic1 = 2 * v1 - f.ic1; f.ic2 = 2 * v2 - f.ic2; v.R = v1;
    } else if (k === 2) {
      a = 0; b = 0; var base = 174.61 * this.rootMul / sr;
      for (j = 0; j < 5; j++) {
        var w = v.pw[j]; if (w < 1e-3) continue;
        x = v.ph[j] + base * TEX_RATIO[j]; if (x >= 1) x -= 1; v.ph[j] = x; a += Math.sin(TAU * x) * w;
        x = v.ph[6 + j] + base * TEX_RATIO[j] * (1.0009 + 0.0004 * j); if (x >= 1) x -= 1; v.ph[6 + j] = x; b += Math.sin(TAU * x) * w;
      }
      v.L = a * 0.7 + b * 0.3; v.R = b * 0.7 + a * 0.3;
    } else {
      var dt = v.fq / sr, pa = v.ph[0] + dt, pb = v.ph[1] + dt * 1.006; if (pa >= 1) pa -= 1; if (pb >= 1) pb -= 1; v.ph[0] = pa; v.ph[1] = pb;
      x = (2 * pa - 1 - polyblep(pa, dt)) * 0.5 + (2 * pb - 1 - polyblep(pb, dt * 1.006)) * 0.5 + rnd(this) * 0.25;
      f = v.f1L; v3 = x - f.ic2; v1 = f.a1 * f.ic1 + f.a2 * v3; v2 = f.ic2 + f.a2 * f.ic1 + f.a3 * v3; f.ic1 = 2 * v1 - f.ic1; f.ic2 = 2 * v2 - f.ic2; a = v1;
      f = v.f2; v3 = x - f.ic2; v1 = f.a1 * f.ic1 + f.a2 * v3; v2 = f.ic2 + f.a2 * f.ic1 + f.a3 * v3; f.ic1 = 2 * v1 - f.ic1; f.ic2 = 2 * v2 - f.ic2; b = v1;
      v.L = a + 0.6 * b; v.R = 0.6 * a + b;
    }
  };

  Engine.prototype.render = function (L, R, N) {
    var sr = this.sr, c = this.cur, i, j;
    var f1 = this.fRum1, f2 = this.fRum2, fh = this.fHat, fl = this.fLine, fpl = this.fPadL, fpr = this.fPadR;
    var fnl = this.fNzL, fnr = this.fNzR, flpl = this.fLpL, flpr = this.fLpR, fhpl = this.fHpL, fhpr = this.fHpR;
    var dkc = Math.exp(-1 / (0.115 * sr)), dka = 1 - Math.exp(-1 / (0.003 * sr));
    var hcc = Math.exp(-1 / (0.011 * sr)), lineAtk = 1 - Math.exp(-1 / (0.005 * sr));
    var dlp = 1 - Math.exp(-TAU * 3200 / sr), dhp = 1 - Math.exp(-TAU * 260 / sr);
    var rdamp = 1 - Math.exp(-TAU * 4800 / sr), rhp = 1 - Math.exp(-TAU * 220 / sr);
    var hlp = 1 - Math.exp(-TAU * 10500 / sr);
    var b1 = 1 - Math.exp(-TAU * 150 / sr), b2 = 1 - Math.exp(-TAU * 3000 / sr);
    var rep = this.rep, meters = this.meters, pan4 = [-0.55, 0.55, -0.25, 0.3];
    var hm = this.dialect.hatMetal, det = this.dialect.padDetune, T0 = this.tex[0], T1 = this.tex[1], rm = this.rootMul;
    var v1, v2, v3, o, s;
    for (i = 0; i < N; i++) {
      var n = this.n;
      if (n >= this.nextStepAt) { this.trigStep(); this.stepIdx++; this.nextStepAt = Math.round(this.stepIdx * this.stepLen); }
      if (this.ctl === 0) { if (this.st) this.control(); }
      // line filter is refreshed more often because its envelope is fast
      if ((this.ctl & 15) === 0 && this.st) {
        var lfc = Math.exp(c.lCut) * (1 + 1.1 * this.lFE) * (this.lineLfo || 1);
        fl.set(lfc, c.lQ, sr);
        this.lFE *= Math.exp(-16 / ((0.03 + c.lDec * 0.9) * sr));
      }
      this.ctl = (this.ctl + 1) & 63;
      if (!this.st) { L[i] = 0; R[i] = 0; this.n++; continue; }

      // ---- kick
      var kick = 0;
      if (this.kT >= 0) {
        var kf = c.kF0 * this.kickMul * (1 + this.kPE1 + this.kPE2);
        this.kPh += kf / sr;
        var body = Math.sin(TAU * this.kPh) * this.kAE;
        var w = rnd(this);
        kick = (Math.tanh(body * c.kDrv) / Math.tanh(c.kDrv) * 0.95 + (w + this.kPrevW) * 0.5 * c.kNz * (this.kT < 0.004 * sr ? 1 - this.kT / (0.004 * sr) : 0)) * this.kG;
        this.kPrevW = w;
        this.kPE1 *= this.kc1; this.kPE2 *= this.kc2; this.kAE *= this.kca; this.kT++;
        if (this.kAE < 2e-4) this.kT = -1;
      }
      kick += this.kTail; this.kTail *= 0.992; this.kLast = kick;
      if (this.dkHold > 0) this.dkHold--; else this.dkRaw *= dkc;
      this.dkSm += (this.dkRaw - this.dkSm) * dka;
      var dk = this.dkSm;

      // ---- bass: sub pulse + rumble room
      var sub = 0;
      if (this.sE > 1e-4) {
        this.sPh += this.sFreq / sr; this.sA += (1 - this.sA) * 0.01;
        sub = Math.sin(TAU * this.sPh) * this.sE * this.sA * this.sVel; this.sE *= this.sce;
      }
      var rin = kick * 0.42 + sub * 0.75, rsum = 0;
      for (j = 0; j < 4; j++) {
        var rb = this.rComb[j], ri = this.rIdx[j];
        o = rb[ri]; this.rLp[j] += (o - this.rLp[j]) * 0.35; rb[ri] = rin + this.rLp[j] * c.bFb;
        if (++ri >= rb.length) ri = 0; this.rIdx[j] = ri; rsum += o;
      }
      rsum *= 0.3 * Math.sqrt((1 - c.bFb) / 0.26);
      v3 = rsum - f1.ic2; v1 = f1.a1 * f1.ic1 + f1.a2 * v3; v2 = f1.ic2 + f1.a2 * f1.ic1 + f1.a3 * v3; f1.ic1 = 2 * v1 - f1.ic1; f1.ic2 = 2 * v2 - f1.ic2;
      v3 = v2 - f2.ic2; v1 = f2.a1 * f2.ic1 + f2.a2 * v3; v2 = f2.ic2 + f2.a2 * f2.ic1 + f2.a3 * v3; f2.ic1 = 2 * v1 - f2.ic1; f2.ic2 = 2 * v2 - f2.ic2;
      var bass = (Math.tanh(v2 * c.bGrit) * 0.85 * this.bGn * (1 - 0.93 * dk) + sub * 0.5 * (1 - 0.5 * dk)) * this.bG;
      this.bEnv += (Math.abs(bass) - this.bEnv) * 0.002;

      // ---- hats
      if (this.hatAt >= 0 && n >= this.hatAt) {
        if (this.hatVel > 0) { this.hcE = this.hatVel; this.hoE *= 0.25; this.ev(2, this.hatVel, this.st.hats.tone); }
        if (this.hatOpenV > 0) { this.hoE = 0.75; this.hoc = Math.exp(-1 / (HAT_OPEN[this.hatOpenIdx] * sr)); this.ev(3, 0.75, this.hatOpenIdx, this.st.hats.tone); }
        this.hatAt = -1;
      }
      if (this.ghostAt >= 0 && n >= this.ghostAt) { if (this.hG > 1e-4) { this.hcE = 0.3; this.ev(2, 0.3, this.st.hats.tone); } this.ghostAt = -1; }
      var hat = 0, he = this.hcE + this.hoE;
      if (he > 1e-4) {
        this.m1 += 5237 * hm / sr; if (this.m1 >= 1) this.m1 -= 1; this.m2 += 7919 * hm / sr; if (this.m2 >= 1) this.m2 -= 1;
        var hs = (rnd(this) * 0.75 + ((this.m1 < 0.5) === (this.m2 < 0.5) ? 0.3 : -0.3)) * he;
        v3 = hs - fh.ic2; v1 = fh.a1 * fh.ic1 + fh.a2 * v3; v2 = fh.ic2 + fh.a2 * fh.ic1 + fh.a3 * v3; fh.ic1 = 2 * v1 - fh.ic1; fh.ic2 = 2 * v2 - fh.ic2;
        this.hLp += ((hs - fh.k * v1 - v2) - this.hLp) * hlp; hat = this.hLp * this.hG;
        this.hcE *= hcc; this.hoE *= (this.hoc || 0.999);
      }

      // ---- perc
      var perc = 0;
      if (this.pE > 1e-4) {
        var tb = this.pTimbre, pp = this.pP, po;
        this.pA += (1 - this.pA) * 0.03;
        if (tb === 0) { this.pPh += 92 * (1 + 1.2 * pp) / sr; po = Math.sin(TAU * this.pPh); }
        else if (tb === 1) { this.pPh += 208 * (1 + 0.6 * pp) / sr; po = Math.sin(TAU * this.pPh) + 0.2 * rnd(this) * pp; }
        else if (tb === 2) { this.pPh += 1760 / sr; this.pPh2 += 470 / sr; po = 0.45 * Math.sin(TAU * this.pPh) + 0.6 * Math.sin(TAU * this.pPh2) + 0.3 * rnd(this) * pp; }
        else if (tb === 3) { this.pPh += 620 / sr; this.pPh2 += 620 * 2.76 / sr; po = Math.sin(TAU * this.pPh + 3.2 * pp * Math.sin(TAU * this.pPh2)) * 0.8; }
        else { this.pPh += 1400 * (1 + 2.5 * pp) / sr; po = Math.sin(TAU * this.pPh) * 0.7; }
        perc = po * this.pE * this.pA * this.pVel * this.pG;
        this.pE *= this.pcE; this.pP *= this.pcP;
      }
      var percL = perc * (0.5 - this.pPan * 0.5) * 1.4, percR = perc * (0.5 + this.pPan * 0.5) * 1.4;

      // ---- line
      var line = 0;
      if (this.lAtk) { this.lE += (this.lTgt - this.lE) * lineAtk; if (this.lE > this.lTgt * 0.97) this.lAtk = false; }
      else this.lE *= Math.exp(-1 / (c.lDec * sr));
      if (this.lE > 1e-4) {
        var dt = this.lFreq / sr; this.lPh += dt; if (this.lPh >= 1) this.lPh -= 1;
        var ph = this.lPh, ph2 = ph + 0.5; if (ph2 >= 1) ph2 -= 1;
        var saw = 2 * ph - 1 - polyblep(ph, dt);
        var sq = (ph < 0.5 ? 1 : -1) + polyblep(ph, dt) - polyblep(ph2, dt);
        var src = saw * 0.7 + sq * 0.3;
        v3 = src - fl.ic2; v1 = fl.a1 * fl.ic1 + fl.a2 * v3; v2 = fl.ic2 + fl.a2 * fl.ic1 + fl.a3 * v3; fl.ic1 = 2 * v1 - fl.ic1; fl.ic2 = 2 * v2 - fl.ic2;
        line = Math.tanh(v2 * this.lE * 1.4) * 0.72 * this.lG;
      }

      // ---- pad
      var padL = 0, padR = 0;
      if (this.padGain > 1e-6) {
        var pph = this.padPh;
        for (j = 0; j < 8; j++) {
          var g = this.padG[j]; if (g < 1e-4) continue;
          var fa = this.padF[j] * (1 + 0.0035 * det) / sr, fb = this.padF[j] * (1 - 0.0038 * det) / sr;
          var pa = pph[j * 2] + fa; if (pa >= 1) pa -= 1; pph[j * 2] = pa;
          var pb = pph[j * 2 + 1] + fb; if (pb >= 1) pb -= 1; pph[j * 2 + 1] = pb;
          var sa = 2 * pa - 1 - polyblep(pa, fa), sb = 2 * pb - 1 - polyblep(pb, fb);
          var pn = pan4[j & 3];
          padL += (sa * (0.5 - pn * 0.5) + sb * (0.5 + pn * 0.3)) * g;
          padR += (sa * (0.5 + pn * 0.5) + sb * (0.5 - pn * 0.3)) * g;
        }
        v3 = padL - fpl.ic2; v1 = fpl.a1 * fpl.ic1 + fpl.a2 * v3; v2 = fpl.ic2 + fpl.a2 * fpl.ic1 + fpl.a3 * v3; fpl.ic1 = 2 * v1 - fpl.ic1; fpl.ic2 = 2 * v2 - fpl.ic2; padL = v2 * this.padGain;
        v3 = padR - fpr.ic2; v1 = fpr.a1 * fpr.ic1 + fpr.a2 * v3; v2 = fpr.ic2 + fpr.a2 * fpr.ic1 + fpr.a3 * v3; fpr.ic1 = 2 * v1 - fpr.ic1; fpr.ic2 = 2 * v2 - fpr.ic2; padR = v2 * this.padGain;
      }

      // ---- texture (the third deck)
      var texL = 0, texR = 0;
      if (this.tGn > 1e-6) {
        if (T0.g > 1e-4) { this.texSample(T0); o = T0.g * TEX_NORM[T0.kind]; texL += T0.L * o; texR += T0.R * o; }
        if (T1.g > 1e-4) { this.texSample(T1); o = T1.g * TEX_NORM[T1.kind]; texL += T1.L * o; texR += T1.R * o; }
        texL *= this.tGn; texR *= this.tGn;
      }
      this.tEnv += ((texL < 0 ? -texL : texL) + (texR < 0 ? -texR : texR) - this.tEnv) * 0.0005;

      // ---- noise bed
      var nzL = 0, nzR = 0;
      if (c.noise > 1e-5) {
        var wl = rnd(this), wr = rnd(this);
        v3 = wl - fnl.ic2; v1 = fnl.a1 * fnl.ic1 + fnl.a2 * v3; v2 = fnl.ic2 + fnl.a2 * fnl.ic1 + fnl.a3 * v3; fnl.ic1 = 2 * v1 - fnl.ic1; fnl.ic2 = 2 * v2 - fnl.ic2; nzL = v1 * c.noise * (1 - 0.6 * dk);
        v3 = wr - fnr.ic2; v1 = fnr.a1 * fnr.ic1 + fnr.a2 * v3; v2 = fnr.ic2 + fnr.a2 * fnr.ic1 + fnr.a3 * v3; fnr.ic1 = 2 * v1 - fnr.ic1; fnr.ic2 = 2 * v2 - fnr.ic2; nzR = v1 * c.noise * (1 - 0.6 * dk);
      }

      // ---- delay (dotted eighth, ping-pong)
      var di = this.dIdx, rl = this.dL[di], rr = this.dR[di];
      this.dfL += (rl - this.dfL) * dlp; this.dhL += (this.dfL - this.dhL) * dhp; var dOutL = this.dfL - this.dhL;
      this.dfR += (rr - this.dfR) * dlp; this.dhR += (this.dfR - this.dhR) * dhp; var dOutR = this.dfR - this.dhR;
      this.dL[di] = line * c.lSend + perc * 0.22 + dOutR * c.dlyG; this.dR[di] = dOutL * c.dlyG;
      if (++di >= this.dLen) di = 0; this.dIdx = di;

      // ---- reverb (diffusers into an 8-line feedback delay network)
      var rinL = line * 0.4 + percL * 0.32 + hat * 0.1 + padL * 0.6 + nzL * 0.35 + dOutL * 0.3 + texL * c.tSend;
      var rinR = line * 0.4 + percR * 0.32 + hat * 0.12 + padR * 0.6 + nzR * 0.35 + dOutR * 0.3 + texR * c.tSend;
      this.rvHpL += (rinL - this.rvHpL) * rhp; rinL -= this.rvHpL; this.rvHpR += (rinR - this.rvHpR) * rhp; rinR -= this.rvHpR;
      for (j = 0; j < 3; j++) {
        var ab = this.ap[j], ai = this.apIdx[j], az = ab[ai]; var ay = az - 0.6 * rinL; ab[ai] = rinL + 0.6 * ay; rinL = ay; if (++ai >= ab.length) ai = 0; this.apIdx[j] = ai;
        ab = this.ap[j + 3]; ai = this.apIdx[j + 3]; az = ab[ai]; ay = az - 0.6 * rinR; ab[ai] = rinR + 0.6 * ay; rinR = ay; if (++ai >= ab.length) ai = 0; this.apIdx[j + 3] = ai;
      }
      var fo0 = this.fdn[0][this.fdnIdx[0]], fo1 = this.fdn[1][this.fdnIdx[1]], fo2 = this.fdn[2][this.fdnIdx[2]], fo3 = this.fdn[3][this.fdnIdx[3]];
      var fo4 = this.fdn[4][this.fdnIdx[4]], fo5 = this.fdn[5][this.fdnIdx[5]], fo6 = this.fdn[6][this.fdnIdx[6]], fo7 = this.fdn[7][this.fdnIdx[7]];
      s = (fo0 + fo1 + fo2 + fo3 + fo4 + fo5 + fo6 + fo7) * 0.25;
      var fos = [fo0, fo1, fo2, fo3, fo4, fo5, fo6, fo7];
      for (j = 0; j < 8; j++) {
        var fv = (fos[j] - s) * this.fdnG[j];
        this.fdnLp[j] += (fv - this.fdnLp[j]) * rdamp;
        var fbuf = this.fdn[j], fi = this.fdnIdx[j];
        fbuf[fi] = ((j & 1) ? rinR : rinL) + this.fdnLp[j];
        if (++fi >= fbuf.length) fi = 0; this.fdnIdx[j] = fi;
      }
      var revL = (fo0 - fo2 + fo4 - fo6) * 0.3 * c.revWet, revR = (fo1 - fo3 + fo5 - fo7) * 0.3 * c.revWet;

      // ---- bus
      var mL = hat * 0.9 + percL + line + padL + nzL + dOutL * 0.75 + revL + texL;
      var mR = hat * 1.0 + percR + line + padR + nzR + dOutR * 0.75 + revR + texR;
      v3 = mL - flpl.ic2; v1 = flpl.a1 * flpl.ic1 + flpl.a2 * v3; v2 = flpl.ic2 + flpl.a2 * flpl.ic1 + flpl.a3 * v3; flpl.ic1 = 2 * v1 - flpl.ic1; flpl.ic2 = 2 * v2 - flpl.ic2; mL = v2;
      v3 = mR - flpr.ic2; v1 = flpr.a1 * flpr.ic1 + flpr.a2 * v3; v2 = flpr.ic2 + flpr.a2 * flpr.ic1 + flpr.a3 * v3; flpr.ic1 = 2 * v1 - flpr.ic1; flpr.ic2 = 2 * v2 - flpr.ic2; mR = v2;
      var dg = 1 - c.duck * dk;
      var low = kick * 0.64 + bass * 0.7;
      var xL = low + mL * dg, xR = low + mR * dg;
      v3 = xL - fhpl.ic2; v1 = fhpl.a1 * fhpl.ic1 + fhpl.a2 * v3; v2 = fhpl.ic2 + fhpl.a2 * fhpl.ic1 + fhpl.a3 * v3; fhpl.ic1 = 2 * v1 - fhpl.ic1; fhpl.ic2 = 2 * v2 - fhpl.ic2; xL = xL - fhpl.k * v1 - v2;
      v3 = xR - fhpr.ic2; v1 = fhpr.a1 * fhpr.ic1 + fhpr.a2 * v3; v2 = fhpr.ic2 + fhpr.a2 * fhpr.ic1 + fhpr.a3 * v3; fhpr.ic1 = 2 * v1 - fhpr.ic1; fhpr.ic2 = 2 * v2 - fhpr.ic2; xR = xR - fhpr.k * v1 - v2;
      // soft clip, then a fixed ceiling of -1 dBFS
      var aL = xL < 0 ? -xL : xL, aR = xR < 0 ? -xR : xR;
      if (aL > 0.6) { xL = (xL < 0 ? -1 : 1) * (0.6 + 0.4 * Math.tanh((aL - 0.6) * 2.5)); rep.clipped += 0.5; }
      if (aR > 0.6) { xR = (xR < 0 ? -1 : 1) * (0.6 + 0.4 * Math.tanh((aR - 0.6) * 2.5)); rep.clipped += 0.5; }
      xL *= 0.8; xR *= 0.8;
      L[i] = xL; R[i] = xR;

      // ---- meters and the listening report
      var mono = (xL + xR) * 0.5;
      this.rmsAcc += mono * mono;
      this.bandLp1 += (mono - this.bandLp1) * b1; this.bandLp2 += (mono - this.bandLp2) * b2;
      var lo = this.bandLp1, hi = mono - this.bandLp2, mid = this.bandLp2 - this.bandLp1;
      rep.n++; rep.kick += kick * kick * 0.518; rep.bass += bass * bass * 0.462; rep.hats += hat * hat; rep.perc += perc * perc; rep.line += line * line;
      rep.pad += (padL * padL + padR * padR) * 0.5; rep.texture += (texL * texL + texR * texR) * 0.5; rep.noise += (nzL * nzL + nzR * nzR) * 0.5; rep.delay += (dOutL * dOutL + dOutR * dOutR) * 0.28; rep.reverb += (revL * revL + revR * revR) * 0.5;
      rep.master += mono * mono; rep.low += lo * lo; rep.mid += mid * mid; rep.high += hi * hi;
      if (Math.abs(xL) > rep.peak) rep.peak = Math.abs(xL); if (Math.abs(xR) > rep.peak) rep.peak = Math.abs(xR);
      if (n % METER_HOP === 0) {
        var mi = (n / METER_HOP) * NM;
        if (mi + NM <= meters.length) {
          this.mRms = Math.sqrt(this.rmsAcc / METER_HOP); this.rmsAcc = 0;
          meters[mi] = dk; meters[mi + 1] = this.bEnv; meters[mi + 2] = (this.hcE + this.hoE) * this.hG; meters[mi + 3] = this.pE * this.pVel * this.pG;
          meters[mi + 4] = this.lE * this.lG; meters[mi + 5] = this.lSemi / 12; meters[mi + 6] = this.mRms; meters[mi + 7] = dg; meters[mi + 8] = this.tEnv;
        }
      }
      this.n++;
    }
  };

  // Smoothed values the picture reads, so both halves follow the same glides.
  Engine.prototype.smooth = function () { return this.cur; };

  root.Engine = Engine;
  root.SCALE = SCALE;
})(typeof module !== 'undefined' && module.exports ? module.exports : (self.SW = self.SW || {}));
