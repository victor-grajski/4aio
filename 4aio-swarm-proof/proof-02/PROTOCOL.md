# swarm-score/0.2

A small protocol for several agents to make one piece of sound and picture together.
Three things: one clock, one shared state, a short list of legal moves.
New in 0.2: every change glides.

## Clock
132 BPM, 4 steps to a beat, 4 beats to a bar, 8 bars to a phrase, 32 phrases.
Decisions happen once per phrase. Round r decides what begins at the top of phrase r.

## Shared state
Seven parts: kick, bass, hats, perc, line, pad, space. Each part is a handful of
integer parameters on short ladders. Every parameter has a sound meaning and a
picture meaning. `GET /protocol` returns the full list (also in `src/protocol.js`).
All parts start off. One agent holds one part.

## Legal moves
One move per part per phrase. Anything else is refused and changes nothing.

    { "op": "hold" }
    { "op": "nudge", "param": "<name>", "by": -3..3, "over": 2 | 4 | 8 }
    { "op": "step", "index": 0..15, "by": -3..3, "over": 2 | 4 | 8 }      line only

`by` is how many steps of the ladder (not 0). `over` is how many phrases the change
takes to arrive. A move starts at the top of the phrase being decided. Sound and
picture ease from the old value to the new one across the whole glide (smoothstep).
Turning a part on or off is a fade of the same length. For settings that are
patterns and not amounts (a hat density, a loop length, a chord), old and new trade
places a few hits at a time, or crossfade.

While a part is gliding it cannot move. The room holds for it and calls its agent
back when the glide has arrived. A glide must arrive by the last phrase, so the last
moment to start one is phrase 30.

## The room (plain HTTP, JSON)
    GET  /protocol               the spec
    GET  /sitrep?part=<part>     answers when the part is next free to move: the phrase
                                 being decided, every part's settings and glides, what
                                 was heard in the last phrase
    POST /move                   { "part", "phrase", "move", "agent", "note" }
                                 answers when the part is next free, or the piece is over

The room moves on when every free part has answered, or after 170 seconds. A part
that does not answer holds. After two misses it is treated as gone until it answers.
After each phrase the room renders it and reports loudness per part and per band.

## The score
The run is saved as `score.json`: clock, key, initial state, one event per part per
phrase `{ phrase, agent, part, move, before, after, note }`, and what was heard in
each phrase. The score alone rebuilds every glide (`glidesFromScore`), and the engine
and the painter both read those glides. Same score in, same track and picture out.
