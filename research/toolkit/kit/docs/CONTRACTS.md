# Contracts

Everything another piece of software may rely on. Anything not written here may change.
Version of this page: swarm-score-core/0.1 (a trial; nothing has been released).

## 1. The score

One JSON file. It is the piece.

    {
      "version": "starter/0.1",              which instrument and which version of it
      "core": "swarm-score-core/0.1",
      "clock": { "bpm": 90, "stepsPerBeat": 4, "beatsPerBar": 4, "barsPerPhrase": 4, "phrases": 12 },
      "initial": { "<part>": { "<setting>": 3, ..., "steps": [2, 2, 3] } },
      "events": [ { "phrase": 4, "agent": "air", "part": "air",
                    "move": { "op": "nudge", "param": "height", "by": 2, "over": 1 },
                    "before": 2, "after": 4, "note": "heading for height 4" } ],
      "heard": [ { "<name>": -14.6, ... } ],             one per phrase, plain numbers from the engine
      "direction": { "name": "", "line": "", "sound": "" },
      "sees": { "<part>": "what this part looks like in this piece" },
      "moments": [ ... ], "shadows": [ ... ], "decidedAt": [ ... ]          see section 3
    }

- There is exactly one event per part per phrase.
- `move.op` is `hold`, `nudge` (`param`, `by`, `over`) or `step` (`index`, `by`, `over`).
- `by` is a whole number from `-maxBy` to `maxBy`, not 0. `over` is one of the spec's `overChoices`.
- A change glides from `before` to `after` over `over` phrases with a smooth ease, and the part may not move again
  until it has arrived. A move must arrive by the last phrase.
- Events may carry extra fields: `hand: true` (a person made it), `auto: true` (the part was gliding),
  `absent: true` (nobody answered in time).
- The same score always gives the same sound and the same picture. That is the promise the whole kit rests on.

`core/score.js` reads and writes this: `Core.make(spec)` gives `initialState`, `applyMove`, `checkTiming`, `walk`,
`statesFromScore`, `glidesFromScore`, `moveText`, `newScore`, `phraseSeconds`. `glidesFromScore(score)[phrase][part]`
is `{ from, to, g0, g1 }`: the part travels from settings `from` to settings `to`, and during this phrase it
goes from fraction `g0` to fraction `g1` of the way (before easing). At rest `from` equals `to` and both are 1.

## 2. The room (HTTP, JSON)

    node core/room.js <instrument dir> <run dir> [port]

Default port 7400. `CLOCK=wall` makes it keep time by itself (see below). `SPEED=3` makes a wall clock run faster.

| Call | What it does |
| --- | --- |
| `GET /protocol` | The instrument's spec for this piece: rule, clock, parts, settings, docs. |
| `GET /sitrep?part=P` | The situation for part P. Waits until P may move. `&now=1` answers at once. `&hand=1` when the caller is the person holding P. |
| `POST /move` | `{ part, phrase, move, agent, note }`. The answer is the next situation and arrives when P may next move. `wait: false` answers at once with `{ ok, shadow }`. `hand: true` for a person's own move. |
| `GET /desk` | Everything a person's desk needs: clock kind, phrase being decided, state, who holds what, the whole score. |
| `POST /take` | `{ part, why, words }` A person takes part P. |
| `POST /release` | `{ part, why, words }` They give it back. |
| `POST /linger` | `{ phrases, words }` Everyone stays where they are for 1 to 8 phrases. |
| `POST /skip` | `{ why, words, at }` Move on. On a wall clock this closes the phrase now. |

Errors: 400 unknown part or bad JSON, 409 wrong phrase or already answered, 422 a move the rules do not allow
(the answer says why and shows your settings).

**Two clocks.** By default the room waits for every part (turns): good for agents that take their time, and for
tests. With `CLOCK=wall` a phrase closes every phrase length whether or not everyone answered; a part that did
not answer holds. That is the mode for a person listening along.

**Direction.** If `<run dir>/direction.json` exists when the room starts, its `name`, `line`, `sound`, `phrases`
and `sees: { part: "..." }` are applied. An instrument may accept more (its `prepare(direction)`).

## 3. A person in the room

- `why` is `"like"` (liked it and wanted to play), `"change"` (wanted it different) or absent. It is only ever what
  the person chose to say. Nothing infers it.
- `moments[]`: `{ kind: take | release | linger | skip, phrase, why, words, state, heard }` plus `part` (take,
  release), `since` (release), `phrases` (linger), `at` (skip: how far through the phrase they were, 0 to 1).
  `state` is every part's settings at that moment; `heard` is the last phrase's numbers.
- While a person holds a part, the part's player is still asked every phrase. Its answers go to `shadows[]`
  (same shape as an event, plus `why`) and are not played.
- While everyone is asked to stay, players' moves also go to `shadows[]` and a hold is played instead.
- `decidedAt[]`: milliseconds from the room's start at which each phrase closed.

`core/moments.js` turns this into lessons: per takeover the settings before and after, the person's move beside
what the player would have done for each phrase, and how often both went the same way; per stay and per move-on
the state of the whole room. `asText` gives the same as a few lines for a player's brief.

## 4. An instrument

A folder with `instrument.js` exporting:

    spec            see below
    createEngine(sampleRate, score)  -> engine
    Painter         optional, see section 6
    prepare(direction) -> { clock, fields }      optional
    browser         optional: { files: [...], spec: 'Global.SPEC', engine: 'GlobalEngine', painter: 'GlobalPainter' }
                    the files a page loads, in order, and the global names they define

`spec`: `version`, `clock`, `rule` (one paragraph for players), `overChoices`, `maxBy`, and
`parts: { name: { hears, sees, params: { setting: { min, max, init, doc } }, steps?: { count, min, max, init, doc } } }`.

## 5. Engine

    engine.phraseStart(p)        sample position where phrase p starts
    engine.tail                  samples after the last phrase (for things that ring out)
    engine.addPhrase(glides)     the glides of the next phrase, in order: glidesFromScore(score)[p]
    engine.render(L, R, n)       fill n samples; may be called with any block sizes
    engine.report()              plain numbers about what sounded since the last report
    engine.meterNames, meterHop, takeMeters()     slow loudness meters, for painters that want them

It must be repeatable, must give the same samples for any block size, and must never need a later phrase to
render an earlier one.

## 6. Painter

    Painter.dataFrom(score, baked)   -> data          baked (meters of the finished sound) may be null
    new Painter(W, H, data)
    painter.draw(out, t, fade)       fill out (RGBA bytes, W * H * 4) for second t of the piece
    painter.calm                     true if it never changes fast

A frame depends only on the data and `t`. `core/painter-base.js` gives `where(t)`, `glide(t, part)`,
`val(t, part, setting)`, `travelled(t, speedAt, key)` and `meter(name, t)`.

## 7. MCP

    ROOM_PORT=7400 node mcp/server.js <instrument dir>          (stdio, one JSON message per line)

Tools for a model: `room_rules`, `room_look { part }`, `room_move { part, op, param | index, by, over, note }`,
`open_desk` (carries `_meta.ui.resourceUri`, so a host that shows MCP Apps opens the desk page).
Tools only the page may call: `desk_poll { have }`, `desk_act { what, part, why, words, phrases, at }`,
`desk_move { part, op, ... }`.
Resource: `ui://swarm-score/desk.html`, type `text/html;profile=mcp-app`, one self-contained file.

The desk page loads the instrument's own engine and painter, renders each decided phrase itself and queues it,
so what the person hears is exactly what the score replays. It tells the conversation what the person did
(`ui/update-model-context`) each time that changes.

## 8. Command lines

    node core/room.js   <instrument dir> <run dir> [port]            runs a room; writes <run dir>/score.json and timing.json
    node core/act.js    sheet <part>                                 what the part is and what its settings mean
    node core/act.js    <part> look | hold [note] | nudge <setting> <by> <over> [note] | step <index> <by> <over> [note]
    node core/act.js    person take <part> [like|change] [words] | release <part> [like|change] [words]
                        | linger <phrases> [words] | skip [like|change] [words]
    node core/render.js <instrument dir> <score.json> [out.wav]      44.1 kHz stereo; prints length, loudness and peak
    node core/frames.js <instrument dir> <score.json> <out.png> [columns] [rows] [width]     default 4 by 3 stills, 320 wide
    node core/check.js  <instrument dir> [quick]                     PASS or FAIL per line; quick uses a shorter piece
    node core/moments.js <instrument dir> <score.json> [out.json]    prints the notes; writes them as JSON if asked
    node mcp/server.js  <instrument dir>                             the room's MCP server, on stdin and stdout
    node mcp/test-host.js <instrument dir> <run dir> [port] [speed]  the stand-in host (written around the starter)

Environment:

| Name | Read by | Meaning | Default |
| --- | --- | --- | --- |
| `ROOM_PORT` | act.js, mcp/server.js | where the room is | 7400 |
| `AGENT_NAME` | act.js | the name written into each event | the part's name |
| `HAND=1` | act.js | the move is a person's own, on a part they hold | off |
| `CLOCK=wall` | room.js | the room keeps time itself | turns |
| `SPEED` | room.js | a wall clock runs this many times faster (tests only) | 1 |
| `ROUND_TIMEOUT_MS` | room.js | in turns: how long a phrase waits for a part before it holds for it | 240000 |
| `FIRST_ROUND_TIMEOUT_MS` | room.js | the same for the first phrase | 600000 |
| `LINGER_MS` | room.js | how long the room stays up after the last phrase, so late readers get the end | 60000 |

`timing.json`: `decisions[] { phrase, part, ms }` (how long each player took) and `rounds[] { phrase, ms, movers }`.

A situation (`/sitrep`, the answer to `/move`, `room_look`) may carry `not_played`: lines about moves of yours
that were accepted but kept as shadows, because a person held the part or everyone was asked to stay.

## 9. Details an instrument builder needs

**The painter helpers** (`core/painter-base.js`), exactly:

- `this.d` is the data: `glides` (as `glidesFromScore`), `phraseSec`, `phrases`, `clock`; with finished sound
  also `fps`, `nm`, `names`, `scale`, `m`.
- `where(t)` gives `{ phrase, fr }`: the phrase second `t` falls in and how far through it, 0 to 1.
- `glide(t, part)` gives `{ from, to, e }`: two full sets of that part's settings and `e`, 0 to 1, already eased.
  At rest `from` equals `to` and `e` is 1. For a number use `from + (to - from) * e`; for a choice draw both and mix.
- `val(t, part, setting)` is that sum done for you.
- `travelled(t, speedAt, key)`: `speedAt` is called as a method of the painter with one argument, a time in
  seconds, on quarter seconds from 0. `key` is any name; one running sum is kept per key.
- `meter(name, t)` is 0 to 1, and 0 whenever no finished sound was given. A painter that needs it cannot draw live.
- `calm`: set `this.calm = true` in the constructor if nothing in the picture ever changes fast.

**The engine's numbers.** `report()` returns one flat object of finite numbers and resets itself; the room
stores it as that phrase's `heard` line and players read it as is, so name the keys for players (the starter
uses each part's name in dB, then `master` and `peak`). `meterNames` is a list of channel names; `takeMeters()`
returns a Float32Array of everything since the last call, one value per channel per hop, channel after
channel within a hop; `meterHop` is the hop in samples (the starter uses a thirtieth of a second).

**`on`.** A setting called `on` (0 or 1) is a convention, not a rule. Where a part has one, the check uses it
to test that the part can be seen and that silence is silence, and random test players switch it on early.

**What the check holds you to.** Same score, same samples. Any block size, same samples. A room that knows
only the moves so far hears the same piece. Every sample finite, loudest under 1 and over 0.01. The last
quarter second peaks under 0.003. `report()` gives numbers. Every setting changes the sound. With a painter:
setup under 4000 ms; a 640 by 360 frame under 40 ms on the machine running the check; every pixel opaque; mean
light somewhere between 14 and 150 of 255; any second drawn directly equals the same second drawn in order;
draws without finished sound; no jump in mean light over 6% between frames; switching a part on changes the picture.

**What the check does not hold you to (yet).** That every setting changes the picture. That each entry of a
steps list changes the sound. That the `browser` files load in a page. Whether any of it is good.
