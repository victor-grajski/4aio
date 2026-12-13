# sc: headless SuperCollider (scsynth 3.13) driven from Node 22

Nobody can hear any of this (no sound card). Every number comes from files the server wrote and the scripts below measured.
All paths are relative to /home/user/live/sc. Outputs and logs go to out/ (WAV files are large; safe to delete, every one can be regenerated).

## Files
- defs.scd            synth definitions (kick with OffsetOut, kickBlk with Out, glide, glideExp, voice, voiceFixed, rec2, meter6)
- compile_defs.sh     compile them to defs/*.scsyndef with sclang, headless. The only step that needs sclang.
- osc.js              hand-written OSC encoder/decoder (messages, bundles, NTP time tags, NRT score framing). No packages.
- rt.js               starts jackd (dummy driver) + scsynth as child processes, UDP OSC, recording helper, stops both by pid.
- onsets.py, wavio.py click-onset finder and WAV reader (numpy only). analyze_C.py for the glide.

## Rerun
0. Definitions:     ./compile_defs.sh
     = QT_QPA_PLATFORM=offscreen QTWEBENGINE_DISABLE_SANDBOX=1 sclang defs.scd
     (plain sclang aborts: no display. offscreen alone aborts: Chromium sandbox refuses root.)
A. Non-real-time:   ./run_A.sh
     = node nrt_score.js kick out/scoreA_kick.osc 30 ; scsynth -N out/scoreA_kick.osc _ out/A_kick.wav 48000 WAV float -o 2 ; python3 onsets.py out/A_kick.wav
     speed: node nrt_speed.js <voices> 600 out/speed.osc ; time scsynth -N out/speed.osc _ out/speed.wav 48000 WAV int16 -o 2
B. Real-time:       node run_B.js 512 all rt ; ./analyze_B.sh p512_rt        (also: 64 all rt, 64 all nort, 512 <modes> nort, 128/256)
     starts: jackd -n NAME -R -P 60 -d dummy -r 48000 -p 512        (nort: jackd -n NAME -r -d dummy ...)
             JACK_NO_START_SERVER=1 JACK_DEFAULT_SERVER=NAME scsynth -u 57110 -D 0 -i 2 -o 2 -R 0 -l 4 -n 4096 -m 65536
     modes: bundle (stamped 0.5 s ahead), now (plain message from setTimeout), *_busy (Node thread also burns random 0-40 ms chunks),
            bundle_lead50 / bundle_lead10 (stamped 50 / 10 ms ahead). About 35 s per mode.
C. Glide:           ./run_C.sh      (offline reference + real-time take at period 512, linear VarLag and exponential Lag)
D. CPU + meters:    node run_D.js 512 rt ; node run_D.js 64 rt
Smoke test:         node rt_smoke.js 64

Each real-time script stops its own jackd and scsynth (SIGTERM by pid, then SIGKILL if needed) and prints their pids and exit codes.
Check nothing is left: ps aux | grep -E "jackd|scsynth|sclang"

## Results (13 Dec 2026, 4-core cloud x86, see /home/user/live/board/sc.md for the full notes)
A. 66/66 onsets on round(k*21818.18) samples with OffsetOut; with Out they snap down to the 64-sample block (up to 58 samples early).
   Render speed: clicks only ~1900x real time; +20 voices 76x; +100 voices 16x. Samples repeat exactly between renders unless a random UGen is used (unseeded).
B. Period 512 or 256: time-stamped bundles land with spacing sd 0.2-1.3 samples even when the sender's own timing sd is 15 ms. Plain messages: sd 5 ms idle, 15 ms busy.
   Stamp 10 ms ahead at period 512 = "late" bundles. Period 64: the dummy driver stalls in this container (xruns), 0.6-1.4 ms sd, steps up to 19 ms.
C. One stamped /n_set: cutoff starts moving within one 64-sample control block of the stamp (-40..+50 samples), ramp 4.00000 s, max 0.002 Hz off a straight line, largest per-sample change 0.02 Hz.
D. /status avg CPU (period 512): 0 voices 1.2 %, 1: 1.4 %, 20: 3.0 %, 100: 9.4 % (peak 10.7 %); process CPU 0.5 / 0.6 / 2.5 / 8.7 % of one core.
   6 amplitude followers come back at exactly 30.00 messages a second (SendReply), arrival sd 0.3-3.6 ms, each carrying the audio-clock time.
