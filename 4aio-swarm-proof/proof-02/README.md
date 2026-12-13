# Swarm proof 02

Second pass, made from the notes on proof 01 (`../verdicts/2026-12-12-proof-01.md`).
Seven agents, one part each. Every move is a glide over 2, 4 or 8 phrases, played
into one shared state that a sound engine and a painter both read. Proof 01 in the
folder above is unchanged.

- `PROTOCOL.md`       protocol 0.2
- `score.json`        what the seven agents played (224 turns: 44 moves, with reasons)
- `src/protocol.js`   spec, legal moves, glides from score
- `src/audio.js`      the sound engine, exactly as the agents heard it
- `src/paint.js`      the painter. After the run its seams were softened, its shadows
                      opened a little, and its answer to the voices slowed, so that
                      nothing in the picture follows a single hit
- `room.js`           the room server       `node room.js 7334 score.json`
- `act.js`            a player's client     `node act.js bass look | hold "why" | nudge depth 1 4 "why"`
- `partdoc.js`        what a part's settings mean   `node partdoc.js bass`
- `render.js`         score to WAV          `node render.js score.json out.wav`
- `bake.js`           score to WAV plus the meters the picture needs
- `frames.js`         paint still frames offline
- `verify.js`         peak, kick timing, and bar to bar loudness steps in five bands;
                      give it a second WAV to compare (proof 01 was the comparison)
- `pictest.js`        how much of the picture moves at the rate of the beat, and how
                      colour follows the score; `motion.js` how far it moves over time
- `smoke.js`          runs the page script against a stub DOM
- `mktest.js`, `testbots.js`   a hand-made test score, and seven random players
- `page/`             the player page as published (track.mp3 is the recording)

Needs only Node 22. ffmpeg was used to make the MP3 and to measure loudness.
Nothing here was heard or watched in motion by what made it.
