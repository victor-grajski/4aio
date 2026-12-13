# 4aio

Music and pictures made by swarms of AI agents. Work in progress, kept in the open.

The idea being tested: give a group of agents one clock, one shared state and a short
list of legal moves, and let them play a piece of hypnotic techno and its visuals
together, one small move at a time. Sound and picture both read the same state, so
they are one piece and not a track with a video on top.

## What is here

- `4aio-swarm-proof/`  the first two proofs. Seven agents, one part each (kick, bass,
  hats, perc, line, pad, space). Each proof has the protocol it used (`PROTOCOL.md`),
  the score the agents played with their reasons (`score.json`), the sound engine and
  the painter (`src/`), the room server and player client, the checks, and the player
  page as published (`page/`, with the recording).
  - proof 01 is at the top of the folder, protocol `swarm-score/0.1`
  - proof 02 is in `proof-02/`, protocol `swarm-score/0.2`, where every move is a glide
  - `verdicts/` holds the listening notes each next pass was made from
- `research/`  working notes and small experiments from the research running beside
  the proofs: running a set live, audiences and swarms that form bands, and a map of
  picture and sound directions. These are notes, not finished writing. Claims are
  marked by how they were checked.

## Running it

The proofs need only Node 22. From a proof's folder:

    node render.js score.json out.wav      # score to audio
    node room.js 7334 score.json           # start a room
    node act.js bass look                  # a player looks at its part

Open `page/index.html` in a browser to play a proof with its picture. ffmpeg was used
to make the MP3s and to measure loudness. Some research experiments use Python 3 with
numpy, and one set uses SuperCollider.

Some scripts and notes still carry absolute paths from the machines they were written
on. Read them as examples.

## Honest limits

The agents that made these pieces could not hear or watch them. They worked from
measurements. Whether a piece is any good is a human call, and the verdict records are
where that call is written down.

## License

Code is under the MIT License (`LICENSE`). Audio, images and writing are under
CC BY 4.0 (`LICENSE-media.md`).
