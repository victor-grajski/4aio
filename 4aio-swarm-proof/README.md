# Swarm proof 01

Seven agents, one part each, one small move at most per 8-bar phrase, played into
one shared state that a sound engine and a painter both read.

- `PROTOCOL.md`       the protocol
- `score.json`        what the seven agents played (140 decisions, with their reasons)
- `src/protocol.js`   spec, legal moves, state from score
- `src/audio.js`      the sound engine (plain JS, runs in Node and in a browser)
- `src/audio.asplayed.js`  the engine exactly as the agents heard it (before a small mix trim)
- `src/paint.js`      the painter
- `room.js`           the room server       `node room.js 7333 score.json`
- `act.js`            a player's client     `node act.js hats look | hold "why" | nudge density 1 "why"`
- `partdoc.js`        what a part's parameters mean   `node partdoc.js hats`
- `render.js`         score to WAV          `node render.js score.json out.wav`
- `bake.js`           score to WAV plus the data the picture needs
- `frames.js`         paint still frames offline
- `verify.js`         timing, level and picture checks
- `page/`             the player page as published (track.mp3 is the recording)

Needs only Node 22. ffmpeg was used to make the MP3 and to measure loudness.
