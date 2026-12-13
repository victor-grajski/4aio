# swarm-score/0.1

A small protocol for several agents to make one piece of sound and picture together.
Three things: one clock, one shared state, a short list of legal moves.

## Clock
132 BPM, 4 steps to a beat, 4 beats to a bar, 8 bars to a phrase, 20 phrases.
Decisions happen once per phrase. Round r decides the state of phrase r.

## Shared state
Seven parts: kick, bass, hats, perc, line, pad, space. Each part is a handful of
integer parameters on short ladders. Every parameter has a sound meaning and a
picture meaning. `GET /protocol` returns the full list (also in `src/protocol.js`).
All parts start off. One agent holds one part.

## Legal moves
One move per part per phrase. Anything else is refused and changes nothing.

    { "op": "hold" }
    { "op": "nudge", "param": "<name>", "dir": 1 | -1 }     one step on one ladder
    { "op": "step", "index": 0..15, "dir": 1 | -1 }         line only: one note of the sequence, one scale degree

## The room (plain HTTP, JSON)
    GET  /protocol                    the spec
    GET  /sitrep?part=<part>          phrase being decided, the state, what was heard last phrase, last moves
    POST /move                        { "part", "phrase", "move", "agent", "note" }
                                      answers when the phrase has been decided and rendered
    GET  /wait?part=<part>&round=<n>  blocks until round n is over

The room moves on when every part has answered, or after 170 seconds. A part that
does not answer holds. After two misses it is treated as gone until it answers again.
After each phrase the room renders it and reports loudness per part and per band.

## The score
The run is saved as `score.json`: clock, key, initial state, and one event per part
per phrase `{ phrase, agent, part, move, before, after, note }`. The score alone
rebuilds the state of every phrase (`statesFromScore`), and the engine and the
painter both read that state. Same score in, same track and picture out.
