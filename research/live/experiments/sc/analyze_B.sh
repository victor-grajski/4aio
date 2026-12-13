#!/bin/bash
# usage: ./analyze_B.sh p64_rt   -> onset spacing stats for every recording of that run
cd "$(dirname "$0")"
for f in out/B_$1_*.wav; do python3 onsets.py $f 60/132 spacing; done
