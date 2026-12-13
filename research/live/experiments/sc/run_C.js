// Experiment C: one sustained synth, cutoff 400 -> 4000 Hz by ONE time-stamped /n_set, gliding 4 s inside the server.
// A reference click is stamped at T, the synth starts at T, the /n_set is stamped T + 2.0005 s (deliberately off the 64-sample block grid).
// usage: node run_C.js rt <jackPeriod> <glide|glideExp>     -> out/C_rt_<def>.wav  (recorded inside the live server)
//        node run_C.js nrt 0 <glide|glideExp>               -> out/C_nrt_<def>.osc (render with scsynth -N, see run_C.sh)
'use strict';
const fs = require('fs'); const path = require('path');
const { Server, sleep, wallNow, osc } = require('./rt');
const kind = process.argv[2] || 'rt', jackPeriod = Number(process.argv[3] || 512), def = process.argv[4] || 'glide';
const SET_AT = 2.0005, LAG = 4, END = 7.5;
const msgs = {
  start: [osc.message('/s_new', 'kick', 5000, 0, 0), osc.message('/s_new', def, 5001, 0, 0, 'cutoff', { f: 400 }, 'lagTime', { f: LAG })],
  set: [osc.message('/n_set', 5001, 'cutoff', { f: 4000 })],
  end: [osc.message('/n_set', 5001, 'gate', 0)],
};
(async () => {
  if (kind === 'nrt') {
    const rd = (n) => fs.readFileSync(path.join(__dirname, 'defs', n + '.scsyndef'));
    const parts = [osc.scoreBundle(0, [osc.message('/d_recv', rd('kick')), osc.message('/d_recv', rd(def))]), osc.scoreBundle(0, msgs.start),
      osc.scoreBundle(SET_AT, msgs.set), osc.scoreBundle(END, msgs.end), osc.scoreBundle(END + 0.5, [osc.message('/c_set', 0, 0)])];
    fs.writeFileSync(path.join(__dirname, 'out', `C_nrt_${def}.osc`), Buffer.concat(parts)); return;
  }
  const s = new Server({ period: jackPeriod, tag: 'C', realtime: true });
  try {
    await s.start(); await s.loadDefs(['kick', 'rec2', def]);
    await sleep(20000); // let the server's clock estimate settle (see result B)
    await s.recStart(path.join(__dirname, 'out', `C_rt_${def}.wav`)); await sleep(300);
    const T = wallNow() + 0.5;
    // all three bundles are sent NOW, in one go; the server holds them until their time
    s.send(osc.bundle(T, msgs.start)); s.send(osc.bundle(T + SET_AT, msgs.set)); s.send(osc.bundle(T + END, msgs.end));
    console.log('sent 3 bundles at once; /n_set is stamped', SET_AT, 's after the click');
    await sleep((END + 1.2) * 1000);
    await s.recStop(); console.log('late lines', s.lateCount(), 'xruns', JSON.stringify(s.xruns()), 'status', JSON.stringify(await s.status()));
  } catch (e) { console.log('FAILED', e.stack); }
  console.log('stopped', JSON.stringify(await s.stop()));
})();
