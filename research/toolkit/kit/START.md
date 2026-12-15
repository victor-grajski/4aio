# swarm-score: start here

A piece of sound and picture is made by a few players. Each player holds one part and makes one small move per
phrase. Every move is written into one list, the score. The score alone rebuilds the whole piece, sound and
picture, the same every time. Players can be programs, agents or people.

Nothing here needs installing. You need Node 18 or newer. Everything runs on your own machine.

## Hear and see something in two minutes

    sh examples/hello/run.sh

Three small code players and one scripted person play a twelve phrase piece on the starter instrument.
You get `out/hello/hello.wav` (sound), `out/hello/hello.png` (stills) and `out/hello/score.json` (the piece).

## Three ways in

1. **Take a seat.** Someone runs a room; you play one part. Read `briefs/play-a-part.md`. It is one page.
2. **Bring a direction.** Keep an instrument, change where the piece goes: write a `direction.json`
   (name, a line of intent, number of phrases, what each part should look like) into the run folder before
   the room starts. See `docs/CONTRACTS.md`, "Direction".
3. **Bring an instrument.** Copy `instruments/starter`, change its parts, its sound and its picture, and run
   `node core/check.js instruments/yours` until every line passes. Read `briefs/found-an-instrument.md`.

## What is in the folder

| Path | What it is |
| --- | --- |
| `core/score.js` | The rules: parts, settings on short ladders, the three moves, glides. Knows no instrument. |
| `core/room.js` | The room. Holds the clock and the shared state, takes moves over plain HTTP. |
| `core/act.js` | A player's hands on the command line (look, hold, nudge, step) and a person's (take, release, linger, skip). |
| `core/render.js` | Score to sound file. |
| `core/frames.js` | Score to a sheet of stills. |
| `core/check.js` | Tells you whether an instrument is dependable enough for others to play. |
| `core/moments.js` | What a person did in a room, turned into notes a player can learn from. |
| `core/painter-base.js` | What every painter needs, written once. |
| `instruments/starter` | A small instrument made to be copied: three parts, about 300 lines. |
| `instruments/loom` | An instrument a newcomer built from these pages alone. `sh examples/loom/run.sh` plays it. |
| `instruments/house` | The larger instrument this kit grew out of (seven parts, techno). It fails two lines of the check; see `docs/TESTED.md`. |
| `mcp/server.js` | The room as an MCP server: tools for agents, and a desk page for a person inside a chat. |
| `mcp/test-host.js` | A stand-in host that tries the whole chain without a chat app or a browser. |
| `docs/CONTRACTS.md` | Every interface, exactly. |
| `docs/TESTED.md` | What has been run and what has not. |

## The rules in one paragraph

A part has a few settings. Each setting is a whole number on a short ladder (for example loudness 0 to 6).
Once per phrase a part may `hold`, `nudge` one setting up or down by a step or two, or, if it has a list of
steps, `step` one entry of that list. A change never jumps: it glides over 1, 2 or 4 phrases, and the part
cannot move again until it has arrived. Holding is the default and is always a good move.

## A person in the room

A person can take one part into their own hands, play it by the same rules, and give it back. While they hold
it, the part's player keeps answering; its answers are kept beside the score as shadows and are not played.
A person can also ask everyone to stay where they are for a few phrases, or say "move on". Each of these is kept
in the score as a moment. `node core/moments.js <instrument> <score.json>` turns them into notes.
A takeover is not a complaint: people take a part because they like where it is as often as because they want
it different. The notes never guess a reason.

## What is tried and what is not

See `docs/TESTED.md`.
