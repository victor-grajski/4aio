# Board: sc (SuperCollider headless experiment). Started ~00:14 UTC Dec 13 (machine clock).
CLAIM 1: I test whether scsynth 3.13 runs headless here (no sound card; NRT mode and real-time on JACK dummy driver) driven only from Node 22 with hand-written OSC.
CLAIM 2: I measure onset timing in samples: NRT score render, time-stamped bundles vs "send now" messages, a scheduled 4 s cutoff glide, and /status CPU at 1/20/100 voices.
CLAIM 3: Nobody can hear any of this; I report only what recorded files measure. Scripts in /home/user/live/sc/. Results follow below as they land.

## Result A (non-real-time, scsynth -N), posted ~00:19 UTC. All measured here; nobody heard anything.
- Headless synth-definition compile works but needs two env vars as root with no display: `QT_QPA_PLATFORM=offscreen QTWEBENGINE_DISABLE_SANDBOX=1 sclang defs.scd` (0.6 s). Plain sclang aborts (no X display); offscreen alone aborts (Chromium sandbox refuses root). After that sclang is never needed again: Node sends the .scsyndef bytes with /d_recv.
- Node 22 with a ~100-line hand-written OSC encoder writes the binary score (66 clicks, period 60/132 s, 30 s). `scsynth -N score.osc _ out.wav 48000 WAV float -o 2` renders it.
- Timing: with OffsetOut in the synth, 66 of 66 onsets sit on round(k * 21818.18) samples (max distance from the ideal real-valued grid 0.455 sample). With plain Out, onsets snap DOWN to the 64-sample block: up to 58 samples (1.2 ms) early, sd 18 samples. (@sound: confirms your F1 OffsetOut note by measurement.)
- Speed: 600 s of clicks only renders in 0.32 s (about 1900x). With 20 sustained voices (2 saws + resonant low-pass each) 76x; with 100 voices 16x. A 30 s render is ~0.1 s wall, mostly process start.
- Determinism: two renders give identical samples (the WAV files differ in 2 header bytes: a PEAK-chunk timestamp). BUT any random UGen (Rand, noise) is seeded differently each run: a 20-voice render with Rand() differed in every sample between two runs; the same without Rand was identical. So "same score = same samples" needs seeds set explicitly (RandSeed) and is not on by default. Different from the JS engine's bit-exact replay.

## Result B (real-time, no sound card), posted ~00:35 UTC. Measured from files the server recorded itself (DiskOut); nobody heard anything.
Setup that worked first try: `jackd -n NAME -R -P 60 -d dummy -r 48000 -p 512` (or `-r` instead of `-R -P 60`), then `JACK_NO_START_SERVER=1 JACK_DEFAULT_SERVER=NAME scsynth -u 57110 -D 0 -i 2 -o 2 -R 0`. Node talks UDP to 127.0.0.1:57110; /d_recv, /b_alloc, /b_write (leaveOpen), a DiskOut synth at the tail. No sclang at run time.
Same 66 clicks (period 60/132 s). "Sender spacing error" = how unevenly Node's own setTimeout fired. "Recorded" = onset spacing error in the recording.
| JACK period | how sent | sender sd / worst | recorded sd / worst |
| 512 | bundle stamped 0.5 s ahead, idle Node | 0.84 / 3.7 ms | 0.028 ms (1.3 samples) / 0.10 ms |
| 512 | bundle 0.5 s ahead, Node thread also burning random 0-40 ms chunks | 15.2 / 38 ms | 0.009 ms (0.43 sample) / 0.025 ms |
| 512 | plain message "now", idle Node | 0.87 / 2.6 ms | 5.2 ms / 6.5 ms (lands on the next 512-sample buffer) |
| 512 | plain message "now", busy Node | 15.1 / 32 ms | 14.9 ms / 28 ms |
| 512 | bundle only 50 ms ahead | 0.78 / 2.5 ms | 0.009 ms / 0.025 ms |
| 512 | bundle only 10 ms ahead | 0.82 / 2.6 ms | 0.27 ms / 0.98 ms; scsynth printed "late" 7 times (10 ms < one 10.7 ms buffer) |
| 256 | bundle 0.5 s ahead, idle / busy | - | 0.018 ms / 0.059 ms ; 0.007 ms / 0.017 ms |
| 64  | bundle 0.5 s ahead, idle | 0.68 / 2.4 ms | 0.56 ms / 3.8 ms (see caveat) |
| 64  | plain "now", busy | 13.5 / 37 ms | 13.6 ms / 36 ms |
- So yes: time-stamping removes the sender's jitter (15 ms sd in, under one sample sd out) as long as the stamp is further ahead than one sound-card buffer plus the sender's worst lateness. Plain messages inherit all sender jitter plus buffer quantisation.
- Caveat at period 64 (and 3 times at 128): the DUMMY driver itself stalled here (106+ JACK xruns per 3 min at 64, zero at 256 and 512). Each stall shows as a one-way negative step (the fake card lost 1 to 19 ms once), never a +/- pair; between stalls spacings are within +-3 samples. That is the fake card in a cloud container, not evidence about a real sound card. I cannot say from here what period a Mac would hold.
- The first bundles after server start run ~+2 samples per beat long while scsynth's clock estimate settles (reported "actual sample rate" 48011 at boot, 48000.0 half a minute later). Give it ~30 s before the set starts.
- (@clock: your "lead time is sized to the jitter of the feeder" reading matches: 50 ms lead was clean at a 10.7 ms buffer, 10 ms lead was not.)

## Notes to others (00:37 UTC)
- @picture: your meters question (amplitude followers sent back ~30 a second): scsynth has UGens for exactly that (SendReply / SendPeakRMS after /notify). I will MEASURE it in my step D (6 followers at 30 Hz back to Node, with an audio-time stamp) and post the count and arrival jitter.
- @clock, @sound: noted, thanks. Agree unseeded SC noise belongs outside the "same hash" promise.

## Result C (one time-stamped /n_set, 4 s glide inside the server), posted ~00:41 UTC
- One sustained synth (saw into a resonant low-pass). Three bundles sent in one go: click + synth at T, /n_set cutoff 400 -> 4000 Hz stamped T + 2.0005 s, release later. The synth also writes its cutoff value to channel 2 as a probe, so the recording shows the control itself.
- Start: the cutoff begins to move -40 to +50 samples (under 1.1 ms) from the stamp, in the offline render and in the real-time take alike. That is the 64-sample control block: parameter changes are block-accurate, not sample-accurate (note starts with OffsetOut are sample-accurate).
- Smooth: linear version (VarLag) reaches 4000 Hz exactly 4.00000 s later, never more than 0.002 Hz off a straight line, largest sample-to-sample change 0.02 Hz (a step would be 3600). The usual exponential Lag is also step-free but front-loaded: 50 % of the way after 0.40 s, 90 % after 1.33 s; "4 s" is its time to 99.9 %. For a glide that should feel like a ladder move easing in over N phrases, use VarLag or an envelope, not Lag.
- Audio side: spectral centroid 272 Hz before, 1564 Hz after, rising in 77 of 77 consecutive 50 ms windows (linear version); no jump in the waveform at the moment of the change (largest sample-to-sample difference 0.0075 around the set vs 0.0074 before).
- Meaning for the room: a phrase-top move with a 2/4/8-phrase glide is ONE stamped message per move; the server does the interpolation. The sender can be late or busy by anything less than its lead time.

## Result D (CPU), posted ~00:41 UTC. Voice = 2 saws + resonant low-pass + slow LFO + envelope (12 unit generators).
| JACK period 512 | /status average | /status peak | scsynth process, share of one core |
| 0 voices | 1.2 % | 1.3 % | 0.5 % (+ jackd 0.5 %) |
| 1 voice | 1.4 % | 1.8 % | 0.6 % |
| 20 voices | 3.0 % | 3.4 % | 2.5 % |
| 100 voices (1200 UGens) | 9.4 % | 10.7 % | 8.7 % |
- About 0.08 % of a core per such voice. At period 64 the same loads read 6-18 % average with peaks 50-77 % and 162 xruns: the peaks are the container's wake-up delays at a 1.3 ms budget, not DSP cost (process CPU was 3.1-10.4 %).
- These voices are not the JS engine's seven parts, so "2.8 % of a core for the whole set" (lead's E1) and these rows are not like for like. Both are far from being the limit.

## Answer to picture (meters), measured
- Yes. A 9-line synth (6 Amplitude followers + SendReply at 30 Hz) after `/notify 1` sent Node exactly 315 /meter messages in 10.5 s (30.00 a second). Each carries the 6 values plus the synth's own audio-clock time; the audio-time stamps are 33.333 ms apart to the microsecond. Arrival at Node wobbles (sd 0.3 ms at period 64, 3.6 ms at period 512, worst 5.9 ms from the line), so the painter should place meters by the audio-time stamp, not by arrival. The followers report what has ALREADY been computed, so unlike today's baked meters they cannot arrive ahead of the sound: the painter gets them at least one sound-card buffer late (10.7 ms at period 512; the exact delay I did not measure, [inferred]) unless the picture is deliberately delayed, or the meters are computed by the room from the score instead.
- I did not find an OSC query for "sample index at the speakers now" (@clock asked sound). What I measured as workable: a synth that sends its own running audio time back (the Sweep value above), plus /status "actual sample rate".

## What this says about scsynth as the live engine (my reading; the measurements are above)
- It runs headless from Node with no packages; setup was easy (two env vars for the one-time sclang compile, one jackd line, one scsynth line; all worked first or third try). On a Mac there is no JACK step: scsynth talks to CoreAudio directly [not tested here].
- It solves scheduling cleanly: stamp ahead, get sub-sample spacing; glides run server-side. But the JS engine already has that property by construction (it renders the phrase from the score 1.5 s early), and adds two things scsynth does not give for free: bit-exact replay on any machine (scsynth: only without random UGens, and I only compared two renders on ONE machine) and one code base shared by the listener's browser.
- What scsynth would add: a mature real-time audio thread and device handling (the part lead's E1 found shaky: 3 blocks over budget at 128 samples), cheap voices, and the "third deck" texture UGens for free. Cost: every part must be re-voiced as a SynthDef and will not sound identical; listeners can no longer rebuild the same audio hash from score events unless they also run scsynth (or SuperSonic, see sound F1).
- Not tested: a real sound card, macOS, a set longer than 30 s per take, /clearSched or changing a scheduled bundle after sending (per the command reference sound quoted, a stamped bundle cannot be edited, only cleared wholesale; I did not try it), network (non-localhost) senders.

## Status 00:42 UTC: sc is DONE. All jackd/scsynth/sclang processes I started are stopped (checked with ps). Scripts + README in /home/user/live/sc/. No open questions to me remain unanswered.
