// Experiment D: CPU load reported by scsynth (/status) with 0, 1, 20, 100 simple sustained voices; plus the process's own CPU time from /proc.
// Also (for "picture"): 6 amplitude followers reported back 30 times a second with SendReply.
// usage: node run_D.js <jackPeriod> [rt|nort]
'use strict';
const fs = require('fs'); const path = require('path');
const { Server, sleep, wallNow, osc } = require('./rt');
const jackPeriod = Number(process.argv[2] || 512), realtime = process.argv[3] !== 'nort';
const cpuTicks = (pid) => { const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); const a = f.slice(f.lastIndexOf(')') + 2).split(' '); return Number(a[11]) + Number(a[12]); }; // utime+stime, 100 ticks/s
(async () => {
  const s = new Server({ period: jackPeriod, tag: 'D_p' + jackPeriod, realtime });
  const rows = [];
  try {
    await s.start(); await s.loadDefs(['voiceFixed', 'meter6']);
    let have = 0, id = 30000;
    for (const want of [0, 1, 20, 100]) {
      const msgs = []; while (have < want) { msgs.push(osc.message('/s_new', 'voiceFixed', id++, 0, 0, 'freq', { f: 40 + 7 * have }, 'out', have % 2, 'phase', { f: have * 0.37 })); have++; }
      for (let i = 0; i < msgs.length; i += 20) s.send(osc.bundle(wallNow() + 0.2, msgs.slice(i, i + 20)));
      await sleep(4000);
      const c0 = cpuTicks(s.sc.pid), j0 = cpuTicks(s.jack.pid), t0 = performance.now(); const av = [], pk = []; let st;
      for (let i = 0; i < 8; i++) { await sleep(1000); st = await s.status(); av.push(st.avgCPU); pk.push(st.peakCPU); }
      const dt = (performance.now() - t0) / 1000; const proc = (cpuTicks(s.sc.pid) - c0) / 100 / dt * 100, jproc = (cpuTicks(s.jack.pid) - j0) / 100 / dt * 100;
      const row = { voices: want, synths: st.synths, ugens: st.ugens, statusAvg: av.reduce((a, b) => a + b) / av.length, statusPeakMax: Math.max(...pk), scsynthProcPctOfCore: proc, jackdProcPctOfCore: jproc };
      rows.push(row); console.log(JSON.stringify(row, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v));
    }
    console.log('xruns', JSON.stringify(s.xruns()), 'late', s.lateCount());
    // meters back to the client
    const got = []; let on = true;
    s.sock.on('message', (buf) => { if (!on) return; const t = wallNow(); let m; try { m = osc.decode(buf); } catch (e) { return; } if (m.addr === '/meter') got.push({ t, a: m.args }); });
    s.msg('/notify', 1); await s.sync();
    s.msg('/s_new', 'meter6', 40000, 1, 0, 'rate', { f: 30 }); await sleep(10500); on = false;
    const g = got.slice(5); const dts = []; for (let i = 1; i < g.length; i++) dts.push((g[i].t - g[i - 1].t) * 1000);
    const mean = dts.reduce((a, b) => a + b, 0) / dts.length, sd = Math.sqrt(dts.reduce((a, b) => a + (b - mean) ** 2, 0) / dts.length);
    // audio-time stamp (last arg) versus wall arrival: line fit residual
    const xs = g.map((m) => m.a[m.a.length - 1]), ys = g.map((m) => m.t - g[0].t); const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
    let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; } const b = sxy / sxx, a0 = my - b * mx; const res = xs.map((x, i) => (ys[i] - (a0 + b * x)) * 1000);
    const rsd = Math.sqrt(res.reduce((a, r) => a + r * r, 0) / n);
    const audioDts = []; for (let i = 1; i < xs.length; i++) audioDts.push((xs[i] - xs[i - 1]) * 1000);
    console.log(`meters: ${got.length} /meter messages in 10.5 s (${(got.length / 10.5).toFixed(2)} per s), args per message ${got[0].a.length} (node id, reply id, 6 amplitudes, audio time)`);
    console.log(`  arrival spacing at Node: mean ${mean.toFixed(2)} ms, sd ${sd.toFixed(2)} ms, max ${Math.max(...dts).toFixed(2)} ms; audio-time stamp spacing: min ${Math.min(...audioDts).toFixed(3)} max ${Math.max(...audioDts).toFixed(3)} ms`);
    console.log(`  arrival time vs audio-time stamp: residual sd ${rsd.toFixed(2)} ms, worst ${Math.max(...res.map(Math.abs)).toFixed(2)} ms; example amplitudes ${g[g.length - 1].a.slice(2, 8).map((v) => v.toFixed(4)).join(' ')}`);
    fs.writeFileSync(path.join(__dirname, 'out', `D_p${jackPeriod}_${realtime ? 'rt' : 'nort'}.json`), JSON.stringify({ jackPeriod, realtime, rows }, null, 1));
  } catch (e) { console.log('FAILED', e.stack); }
  console.log('stopped', JSON.stringify(await s.stop()));
})();
