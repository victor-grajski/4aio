# Build the mixer (mix.js)

Write `/home/user/swarm3/mix.js`, a Node script (no dependencies, no installs) that blends four rendered tracks
into one continuous mix, the way a DJ blends: tops cross slowly, the low end is handed over. Work only in
`/home/user/swarm3`; create `mix.js` and files under `/home/user/swarm3/mixtest/`; change no other file. Do not
message the listener. No AI model or company names in any file.

## Inputs

`node mix.js <config.json> <outDir>` where config is
`{ "phrasesPerTrack": 20, "overlap": 6, "tracks": [ { "id": "a", "score": "runs/a/score.json" }, ... ] }`.
Each score is rendered with `renderScore(score, 48000)` from `./render.js` (returns `{ L, R, eng, reports }`,
Float32Array stereo, 20 phrases plus a 9 second tail; `eng.phraseStartSample(p)` gives the exact sample at
which phrase p starts; all tracks share one clock, 132 BPM, so kicks line up to the sample). Rendering one
track takes about 9 seconds.

## The mix

- Track k (0-based) starts at mix phrase k * (phrasesPerTrack - overlap). With four tracks: 62 phrases,
  about 15:02, plus the last track's 9 second tail.
- Split every deck into a low and a high band at 200 Hz with a 4th order Linkwitz-Riley crossover (two
  cascaded 2nd order Butterworth sections per band), so low + high of one deck sums back flat.
- In each overlap, with u = phrases since the incoming track started (0..overlap) and s = smoothstep(u / overlap):
  - high band: incoming gain = sin(pi/2 * s)^q, outgoing gain = cos(pi/2 * s)^q. q = 1 is equal power
    (right for unrelated material), q = 2 is equal gain (right for material that is in phase, like two kicks
    on one grid). Choose q per transition from [1, 1.25, 1.5, 2] as the one that makes the mix's bar to bar
    level through the overlap smoothest (smallest largest step in dB between consecutive bars of the summed
    high band).
  - low band: an equal gain swap one phrase long: incoming = smoothstep(u - (c - 0.5)), outgoing = 1 - that.
    The swap centre c is a whole phrase from 2 to 5: the earliest phrase of the overlap in which the incoming
    deck's low band RMS is within 6 dB of the outgoing deck's low band RMS in that phrase (default 4 if never).
  - Outside overlaps a deck plays at gain 1; after its overlap ends the outgoing deck is silent (its tail too).
    The first deck has no fade in, the last no fade out.
- Gains must be smooth per sample (compute per sample or interpolate; no steps).
- Mix bus: sum the decks, then a soft knee limiter: |x| below 0.7 passes; above, 0.7 + 0.3 * tanh((|x| - 0.7) / 0.3).
- Write `<outDir>/mix.wav` (16 bit stereo 48 kHz; `writeWav` in render.js does it), then
  `<outDir>/mix.mp3` with `ffmpeg -y -loglevel error -i mix.wav -codec:a libmp3lame -b:a 192k mix.mp3`, and
  `<outDir>/mix-report.json`:
  `{ sr, phraseSamples, totalSamples, seconds, tracks: [{ id, startPhrase, startSample }], transitions:
  [{ from, to, startPhrase, q, swapCentre, lowRmsDb: { outgoing: [per overlap phrase], incoming: [...] } }],
  bars: [{ full, low, high }] (RMS in dB of the finished mix for every bar, mono sum), largestBarStepDb:
  { full, low, high, atBar: {...} } (ignoring the first 8 bars and the last 16), peak, kneeShare (share of
  samples above the knee), nonFinite }`.
- Export `module.exports = { mixTracks }` as well, so another script can call it with scores in memory:
  `mixTracks(scores, { phrasesPerTrack, overlap })` returning `{ L, R, report }`.
- Memory: a full mix is 44 million samples per channel; use Float32Array and free what you no longer need.

## Test it

Test scores exist: `test20.json` (key of F) and `test20c.json` (key of C). Make a third with
`node mktest20.js mixtest/test20bb.json 5`. Mix the four in the order test20, test20c, test20, test20bb into
`mixtest/`. These test scores fade themselves in over their first 2 phrases and out over their last 2, so
expect the level to sag a little late in each overlap; real tracks will stay full to the end.
Check and report: nonFinite is 0; seconds is about 910.8; peak is at most 1.0; the table of bar levels through each
overlap (full, low, high) with the largest steps; q and swapCentre chosen per transition; a null test showing
the crossover sums flat (split one deck, add low + high, compare the RMS of the result with the input: within
0.1 dB); and that a deck's gain is exactly 0 after its overlap. Run `ffmpeg -i mixtest/mix.mp3 -af ebur128 -f null - 2>&1 | tail -12`
for loudness and true peak. Keep command output short.

## Your last message

To whoever started you: what you built, the numbers above, anything you changed from this spec and why, and
what is likely weak. If anything seems to need the owner's permission, do not do it; say so instead.
