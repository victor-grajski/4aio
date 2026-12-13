#!/bin/bash
# Experiment C: NRT reference render and real-time take (JACK dummy, period 512) of the scheduled 4 s cutoff glide
cd "$(dirname "$0")"; mkdir -p out
for d in glide glideExp; do
  node run_C.js nrt 0 $d && timeout 60 scsynth -N out/C_nrt_$d.osc _ out/C_nrt_$d.wav 48000 WAV float -o 2 > /dev/null 2>&1
  python3 analyze_C.py out/C_nrt_$d.wav $d
  timeout 90 node run_C.js rt 512 $d
  python3 analyze_C.py out/C_rt_$d.wav $d
done
python3 - <<'PY'
import wavio, numpy as np
for d in ('glide', 'glideExp'):
    a = wavio.load(f'out/C_nrt_{d}.wav')[1]; b = wavio.load(f'out/C_rt_{d}.wav')[1]
    ia = int(np.flatnonzero(a[:, 0] >= 0.95)[0]); ib = int(np.flatnonzero(b[:, 0] >= 0.95)[0]); n = 7 * 48000
    df = np.abs(a[ia:ia + n] - b[ib:ib + n]); print(f"{d}: real-time take vs offline render, aligned on the click, 7 s: max abs difference ch0 {df[:,0].max():.6f}, ch1 {df[:,1].max():.6f} (block phase of the click differs between the two, so small differences are expected)")
PY
