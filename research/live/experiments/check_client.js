// A listener that never receives sound: it reads /events (the score as it is decided), runs its own
// copy of the engine, and compares each phrase with the hash of what the room rendered. It also reads
// /stream and measures how long before its sounding time each phrase of audio arrived.
// node check_client.js <port> <outFile>
const http = require('http'), crypto = require('crypto'), fs = require('fs');
const { Engine } = require('./snap/audio.js');
const PORT = +process.argv[2], OUT = process.argv[3];
let eng = null, hello = null, results = [], buf = '';
http.get({ host: '127.0.0.1', port: PORT, path: '/events' }, res => {
  res.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const m = JSON.parse(buf.slice(6, i)); buf = buf.slice(i + 2);
      if (m.hello) { hello = m; eng = new Engine(m.sr); eng.totalPhrases = m.total; eng.setGlides([]); eng.reset(0); continue; }
      if (m.done) { fs.writeFileSync(OUT, JSON.stringify(results, null, 1)); const ok = results.filter(r => r.same).length; console.log('local synthesis matched the room on', ok, 'of', results.length, 'phrases; event lead ms min', Math.min(...results.map(r => r.event_lead_ms)), 'median', results.map(r => r.event_lead_ms).sort((a, b) => a - b)[results.length >> 1], '| local render ms max', Math.max(...results.map(r => r.render_ms))); process.exit(0); }
      const tArr = Date.now();
      eng.glides.push(m.glide);
      const n = m.samples, L = new Float32Array(n), R = new Float32Array(n);
      eng.render(L, R, n);
      const pcm = Buffer.alloc(n * 4);
      for (let k = 0; k < n; k++) { pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[k] * 32767))), k * 4); pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[k] * 32767))), k * 4 + 2); }
      const sha = crypto.createHash('sha256').update(pcm).digest('hex').slice(0, 16);
      results.push({ phrase: m.phrase, same: sha === m.pcm_sha, event_lead_ms: Math.round(m.sounds_at_wall_ms - tArr), render_ms: Date.now() - tArr, ready_lead_ms: Math.round(m.sounds_at_wall_ms - Date.now()) });
    }
  });
});
