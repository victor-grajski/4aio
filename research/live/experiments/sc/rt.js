// Real-time helper: start jackd (dummy driver) + scsynth as children, talk OSC over UDP, stop both by pid.
'use strict';
const { spawn } = require('child_process'); const dgram = require('dgram'); const fs = require('fs'); const path = require('path');
const osc = require('./osc');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wallNow = () => (performance.timeOrigin + performance.now()) / 1000; // unix seconds, sub-ms resolution

class Server {
  constructor(opts = {}) {
    this.period = opts.period || 64; this.realtime = !!opts.realtime; this.port = opts.port || 57110; this.tag = opts.tag || 'rt';
    this.jackName = opts.jackName || ('scx' + process.pid);
    this.waiters = []; this.log = []; this.nextSync = 1;
  }
  async start() {
    const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
    const env = { ...process.env, JACK_NO_START_SERVER: '1', JACK_DEFAULT_SERVER: this.jackName, SC_JACK_DEFAULT_INPUTS: '', SC_JACK_DEFAULT_OUTPUTS: '' };
    this.jackLog = path.join(out, `jackd_${this.tag}.log`); this.scLog = path.join(out, `scsynth_${this.tag}.log`);
    const jl = fs.openSync(this.jackLog, 'w'), sl = fs.openSync(this.scLog, 'w');
    // -r: no real-time scheduling (not available in this container); dummy driver = no sound card
    // realtime=true: SCHED_FIFO for jackd and its clients (root may do this here)
    this.jackArgs = ['-n', this.jackName, ...(this.realtime ? ['-R', '-P', '60'] : ['-r']), '-d', 'dummy', '-r', '48000', '-p', String(this.period)];
    this.jack = spawn('jackd', this.jackArgs, { env, stdio: ['ignore', jl, jl] });
    await sleep(1500);
    if (this.jack.exitCode !== null) throw new Error('jackd exited: ' + fs.readFileSync(this.jackLog, 'utf8'));
    // -u udp port, -D 0 don't load default synthdefs, -i/-o channels, -R 0 no rendezvous, -l 1 one login
    this.scArgs = ['-u', String(this.port), '-D', '0', '-i', '2', '-o', '2', '-R', '0', '-l', '4', '-n', '4096', '-m', '65536'];
    this.sc = spawn('scsynth', this.scArgs, { env, stdio: ['ignore', sl, sl] });
    this.sock = dgram.createSocket('udp4');
    this.sock.on('message', (buf) => {
      let m; try { m = osc.decode(buf); } catch (e) { return; }
      const list = m.bundle || [m];
      for (const x of list) { for (let i = this.waiters.length - 1; i >= 0; i--) { const w = this.waiters[i]; if (w.test(x)) { this.waiters.splice(i, 1); w.resolve(x); } } }
    });
    await new Promise((r) => this.sock.bind(0, '127.0.0.1', r));
    // wait until the server answers /status
    for (let i = 0; i < 50; i++) {
      if (this.sc.exitCode !== null) throw new Error('scsynth exited: ' + fs.readFileSync(this.scLog, 'utf8'));
      try { const st = await this.status(300); return st; } catch (e) { /* retry */ }
    }
    throw new Error('scsynth did not answer /status: ' + fs.readFileSync(this.scLog, 'utf8'));
  }
  send(buf) { this.sock.send(buf, this.port, '127.0.0.1'); }
  msg(addr, ...args) { this.send(osc.message(addr, ...args)); }
  waitFor(test, ms = 3000) {
    return new Promise((resolve, reject) => {
      const w = { test, resolve }; this.waiters.push(w);
      setTimeout(() => { const i = this.waiters.indexOf(w); if (i >= 0) { this.waiters.splice(i, 1); reject(new Error('timeout')); } }, ms);
    });
  }
  async sync(ms = 5000) { const id = this.nextSync++; const p = this.waitFor((m) => m.addr === '/synced' && m.args[0] === id, ms); this.msg('/sync', id); return p; }
  async status(ms = 2000) {
    const p = this.waitFor((m) => m.addr === '/status.reply', ms); this.msg('/status');
    const a = (await p).args; // [1, ugens, synths, groups, defs, avgCPU, peakCPU, nominalSR, actualSR]
    return { ugens: a[1], synths: a[2], groups: a[3], defs: a[4], avgCPU: a[5], peakCPU: a[6], nominalSR: a[7], actualSR: a[8] };
  }
  async loadDefs(names) { for (const n of names) this.msg('/d_recv', fs.readFileSync(path.join(__dirname, 'defs', n + '.scsyndef'))); await this.sync(); }
  // record output buses 0,1 to a float WAV from inside the server (DiskOut synth at the tail of the root group)
  async recStart(file, buf = 0, node = 900) {
    this.msg('/b_alloc', buf, 65536, 2); await this.sync();
    this.msg('/b_write', buf, file, 'WAV', 'float', 0, 0, 1); await this.sync();
    this.msg('/s_new', 'rec2', node, 1, 0, 'bufnum', buf); await this.sync();
  }
  async recStop(buf = 0, node = 900) { this.msg('/n_free', node); await this.sync(); this.msg('/b_close', buf); await this.sync(); this.msg('/b_free', buf); await this.sync(); }
  async stop() {
    try { this.msg('/quit'); await sleep(300); } catch (e) {}
    try { this.sock.close(); } catch (e) {}
    for (const p of [this.sc, this.jack]) { if (p && p.exitCode === null) { try { process.kill(p.pid, 'SIGTERM'); } catch (e) {} } }
    await sleep(500);
    for (const p of [this.sc, this.jack]) { if (p && p.exitCode === null) { try { process.kill(p.pid, 'SIGKILL'); } catch (e) {} } }
    await sleep(200);
    return { scExit: this.sc && this.sc.exitCode, jackExit: this.jack && this.jack.exitCode, scPid: this.sc && this.sc.pid, jackPid: this.jack && this.jack.pid };
  }
  xruns() { const t = fs.readFileSync(this.jackLog, 'utf8'); return { driver: (t.match(/JackTimedDriver::Process XRun/g) || []).length, client: (t.match(/JackEngine::XRun/g) || []).length }; }
  lateCount() { const t = fs.readFileSync(this.scLog, 'utf8'); return (t.match(/^late /gm) || []).length; }
}
module.exports = { Server, sleep, wallNow, osc };
