// Experiment B: real-time scsynth on JACK dummy driver; same 66 clicks sent (1) as bundles stamped ahead, (2) as plain "now" messages from setTimeout.
// usage: node run_B.js <jackPeriod 64|512> [modes comma list | all] [rt|nort]   (rt = jackd -R -P 60, nort = jackd -r)
'use strict';
const fs = require('fs'); const path = require('path');
const { Server, sleep, wallNow, osc } = require('./rt');
const jackPeriod = Number(process.argv[2] || 64);
const MODES = {
  bundle:      { lead: 0.5, busy: false },   // time-stamped 0.5 s ahead, idle sender
  now:         { lead: 0,   busy: false },   // plain message sent at the target time
  bundle_busy: { lead: 0.5, busy: true },    // same, but the Node thread is also burning CPU in random 0-40 ms chunks
  now_busy:    { lead: 0,   busy: true },
  bundle_lead50: { lead: 0.05, busy: false }, // stamped only 50 ms ahead
  bundle_lead10: { lead: 0.01, busy: false }, // stamped only 10 ms ahead (should go late at period 512)
};
const ALL = 'bundle,now,bundle_busy,now_busy,bundle_lead50,bundle_lead10';
const modes = (!process.argv[3] || process.argv[3] === 'all' ? ALL : process.argv[3]).split(',');
const realtime = process.argv[4] === 'rt'; const TAG = `p${jackPeriod}_${realtime ? 'rt' : 'nort'}`;
const beat = 60 / 132, N = 66;

function runClicks(s, mode) {
  return new Promise((resolve) => {
    const { lead, busy } = MODES[mode];
    const T0 = wallNow() + 1.0; const sends = []; let k = 0, id = 20000 + Math.floor(Math.random() * 1e6), busyOn = busy;
    function burn() { // synthetic load on the sender's only thread
      if (!busyOn) return;
      const ms = Math.random() * 40; const t = performance.now(); while (performance.now() - t < ms) { /* spin */ }
      setTimeout(burn, 5 + Math.random() * 20);
    }
    if (busy) burn();
    function next() {
      if (k >= N) { busyOn = false; setTimeout(() => resolve({ T0, sends }), 800); return; }
      const target = T0 + k * beat; const wake = target - lead;
      setTimeout(() => {
        const m = osc.message('/s_new', 'kick', id++, 0, 0);
        const t = wallNow();
        if (lead > 0) s.send(osc.bundle(target, [m])); else s.send(m);
        sends.push({ k, lateMs: (t - wake) * 1000 }); // how late the sender itself fired
        k++; next();
      }, Math.max(0, (wake - wallNow()) * 1000));
    }
    next();
  });
}
function stats(a) { const n = a.length, m = a.reduce((x, y) => x + y, 0) / n; const sd = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / n); return { mean: m, sd, min: Math.min(...a), max: Math.max(...a) }; }

(async () => {
  const s = new Server({ period: jackPeriod, tag: 'B_' + TAG, realtime });
  const summary = { jackPeriod, realtime, modes: {} };
  try {
    const st = await s.start();
    console.log(`jackd pid ${s.jack.pid} (${s.jackArgs.join(' ')}), scsynth pid ${s.sc.pid}, idle status`, JSON.stringify(st));
    await s.loadDefs(['kick', 'rec2']);
    for (const mode of modes) {
      const wav = path.join(__dirname, 'out', `B_${TAG}_${mode}.wav`);
      const late0 = s.lateCount(); const x0 = s.xruns();
      await s.recStart(wav); await sleep(300);
      const r = await runClicks(s, mode);
      await s.recStop(); await sleep(200);
      const late = s.lateCount() - late0; const x1 = s.xruns(); const stt = await s.status();
      const sl = r.sends.map((x) => x.lateMs); const sp = []; for (let i = 1; i < sl.length; i++) sp.push(sl[i] - sl[i - 1]);
      summary.modes[mode] = { wav, lateBundles: late, xrunsDriver: x1.driver - x0.driver, xrunsClient: x1.client - x0.client, status: stt, senderLateMs: stats(sl), senderSpacingErrMs: stats(sp) };
      console.log(mode, 'sender lateness ms', JSON.stringify(stats(sl), (k, v) => typeof v === 'number' ? +v.toFixed(3) : v), 'sender spacing error ms sd', stats(sp).sd.toFixed(3), 'max|e|', Math.max(...sp.map(Math.abs)).toFixed(3), 'scsynth "late" lines', late, 'jack xruns driver/client', x1.driver - x0.driver, x1.client - x0.client, 'actualSR', stt.actualSR.toFixed(2), 'cpu avg/peak %', stt.avgCPU.toFixed(2), stt.peakCPU.toFixed(2));
    }
    summary.endStatus = await s.status();
  } catch (e) { console.log('FAILED', e.stack); }
  console.log('stopped', JSON.stringify(await s.stop()));
  fs.writeFileSync(path.join(__dirname, 'out', `B_${TAG}_summary.json`), JSON.stringify(summary, null, 1));
})();
