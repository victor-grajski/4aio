# Swarm mix 02 (Dec 13, 2026)

Second pass of Swarm mix 01, made from the listener's notes on it (verdict record 03, in `../verdicts/2026-12-13-mix-01.md`).
Mix 01 and its folder `../mix-01/` are untouched. Nobody has heard this mix or watched it move.

## What changed

1. **Texture (the whoosh).** In mix 01 the texture part was above -50 dB in 57 of 62 mix phrases, mostly as bands of noise
   that sweep (air, tide, swell), as little as 11 dB under the kick, and every track faded in on one.
   Now: about 9 dB lower in the engine (`src/audio.js`, `tLevel`), silent by default, one visit per track that may start
   only in phrases 6 to 8, one free move, the room fades it out 4 phrases after the start, it cannot return, level capped,
   noise kinds allowed only in tracks b and d and at half the sweep speed. Result: four visits (metal, metal, dust, choir),
   no noise kind chosen, 16 of 62 phrases, none in a blend.
2. **Lead (line).** Steps and loop length are refused once the line has started to fade in. In tracks b, c, d the line may
   not start before phrase 6, so two leads never sound together in a blend. Result: 0 pattern changes while heard (4 in mix 01).
3. **Only texture and line were played again**, by 8 agents (2 per room). The other six parts are replayed from the mix 01
   scores, event for event (`replay` in each `runs/<id>/direction.json`, `replayed: true` on those events).
   Mixer, painters, voice schedule and voice are the mix 01 ones.

## Files

- `src/` engine and protocol 0.4. `room.js` has the rule checks (`ruleCheck`) and the replay mode. `PLAYER2.md` is the brief the 8 agents got.
- `runs/<id>/` direction (with `rules` and `replay`), the new `score.json`, `timing.json`, room log.
  The replayed scores are `../mix-01/runs/<id>/score.json`; the `replay.score` path in direction.json points at the build machine's copy.
  Painters are unchanged: `../mix-01/runs/<id>/paint.js` (track a uses `src/paint.js`).
- `mixpage/` page build. `page/` is the page as published ("Swarm mix 02"), with `mix.mp3`.
- `checks/` `compare-with-mix01.js` (six parts identical, texture and line levels before and after),
  `sweep_np.py` (numpy-only take on the listening research kit's sweep detector: 43 of 62 phrases in mix 01, 7 of 62 here),
  `research-checks-on-mix02.txt` (the listening research thread's `verdict03_checks.py` run on the new scores), `build.log`.
- The voice folder and the wav are not copied; the voice is in `../mix-01/voice/`.

## Measured

15:10, -16.9 LUFS, true peak -1.6 dBFS, largest bar step 2.7 dB (opening), 1.1 dB inside blends. Page stub test and blend test pass.
Never opened in a real browser.

## Known weak points

- Three of four texture visits sit in the breakdown and peak as the filter reopens (may read as a lift).
- Whispered voice lines and the filter breakdowns are unchanged; if a whoosh is still heard, look there first.
- Recorded players' words still mention first-pass texture and lead moves. The page marks them "(mix 01)".
- The room never offers the last phrase (19) to a live player. Texture players could not choose the fade-out length.

## Before anything here goes public

The word-check lists in `mixpage/build.js`, `mixpage/smoke.js` and `checks/build.log` name the words they look for.
Reword those first. `PLAYER2.md` quotes the listener's notes on mix 01.
