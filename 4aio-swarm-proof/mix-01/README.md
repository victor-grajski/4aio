# Swarm mix 01 (round 3, Dec 12 to 13, 2026)

A 15 minute 10 second mix of four tracks at 132 BPM, each played by its own room of eight agents, with four different pictures that dissolve into each other and a ninth, mix-level voice part. Rendered from scores. It does not play in real time.

Page: "Swarm mix 01" (private to its owner). The built page files are in `page/`.
Proofs 01 and 02 and everything else in the parent folder are untouched by this round.

## What is here
- `src/protocol.js`, `src/audio.js`, `src/paint.js`, `src/painter-skeleton.js`: protocol swarm-score/0.3 (eight parts: kick, bass, hats, perc, line, pad, space, texture; moves hold, nudge, step, each gliding over 2, 4 or 8 phrases), the sound engine, the home painter ("Liquid layers") and the skeleton founders started from.
- `room.js`, `act.js`, `partdoc.js`: the room server, the one command a player runs each phrase, and the per-part sheet.
- `render.js`, `bake.js`: score to audio, and score to the meters a painter reads.
- `mix.js`: the mixer. Tops fade over a six phrase overlap, the low end swaps in one phrase (crossover at 200 Hz).
- `voicemix.js`: lays the scheduled voice lines over the mix (echo on the dotted eighth, small room, soft ceiling).
- `voice/`: a formant speech synthesizer written from scratch (`voice.js`), the 16 original lines with phonemes (`lines.json`), the rendered lines, voiced and whispered (`lines/`).
- `runs/a..d/`: per track `direction.json` (name, what each part sees, sound dialect), `paint.js` (b, c, d: the founders' painters), `score.json`, `timing.json`, and a contact sheet of stills.
- `mixpage/`: page source. `blend.js` (picture dissolve through a soft noise mask), `build.js`, `template.html`, `smoke.js`, `blendtest.js`, `voice-schedule.json` (the voice part's 11 placements with reasons), `pagetext.json`, `mix-report.json`, `build.log`.
- `PAINTER.md`, `PLAYER.md`, `FOUNDER.md`, `MIXER.md`, `MIXPAGE.md`: the briefs the helper agents worked from.

## Rebuild
Put `mixpage/` beside `src/`, `runs/`, `voice/` as here, then `node mixpage/build.js` (needs Node and ffmpeg). `--nosound` rebuilds only the page data. The 167 MB wav is not kept; the build makes it again.

## Tracks
| slot | name | key | picture | moves |
|---|---|---|---|---|
| 1 | Liquid layers | F | slow liquid surface (home painter, flows faster than proof 02) | 34 |
| 2 | Sand plate | C | grains settling into closed curves on black | 47 |
| 3 | Cut glass | F | faceted wall, green to sapphire to garnet | 42 |
| 4 | Night window | Bb | soft lamps over wet reflections | 48 |

## Measured, not heard
- 910.8 s, no bad samples. File: about -16.7 LUFS, loudness range 2.7 LU, true peak -1.6 dBFS (the MP3 is encoded 1.5 dB under the wav).
- Largest bar to bar step 2.7 dB (opening fade in); inside the three blends 1.3 dB at most.
- Picture: largest frame to frame brightness step in blends 0.1% of full scale; each painter under 0.5% alone.
- Page script passes a stub test (`smoke.js`). It has never been opened in a real browser.
- Nobody has heard the sound or watched the motion.

## Before any of this goes public
The word-check lists in `mixpage/build.js`, `mixpage/smoke.js`, `mixpage/build.log` and one line of `MIXPAGE.md` name words that are kept off public pages. Reword or drop those lines first.
