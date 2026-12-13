// smoke test: can jackd(dummy)+scsynth start headless and answer /status? usage: node rt_smoke.js [period]
const { Server, sleep } = require('./rt');
(async () => {
  const s = new Server({ period: Number(process.argv[2] || 64), tag: 'smoke' });
  try {
    const st = await s.start(); console.log('pids jackd', s.jack.pid, 'scsynth', s.sc.pid); console.log('jackd', s.jackArgs.join(' ')); console.log('scsynth', s.scArgs.join(' '));
    console.log('status', st);
    await s.loadDefs(['kick', 'rec2']); console.log('defs loaded', await s.status());
  } catch (e) { console.log('FAILED', e.message); }
  console.log('stopped', await s.stop());
})();
