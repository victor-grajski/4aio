#!/bin/bash
# Experiment A: non-real-time render of 66 clicks on a 132 BPM grid, both with OffsetOut (kick) and Out (kickBlk)
cd "$(dirname "$0")"; mkdir -p out
for d in kick kickBlk; do
  node nrt_score.js $d out/scoreA_$d.osc 30
  t0=$(date +%s.%N)
  timeout 120 scsynth -N out/scoreA_$d.osc _ out/A_$d.wav 48000 WAV float -o 2 > out/nrt_$d.log 2>&1; rc=$?
  t1=$(date +%s.%N)
  echo "== $d: scsynth -N exit $rc, wall $(python3 -c "print(f'{$t1-$t0:.3f}')") s for 30 s of audio ($(python3 -c "print(f'{30/($t1-$t0):.0f}')")x real time, includes process start + plugin load)"
  python3 onsets.py out/A_$d.wav
done
