# Toolkit research: making the swarm work something anyone, or any swarm, can pick up

First pass, 13 December 2026. Research and local building only. Nothing here is published, pushed or posted.

How to read the marks:

- **[read]** I read it at its source (a page, a spec, another folder's notes or code). I did not run it.
- **[tried]** I ran it here, on one cloud machine, and saw the result.
- **[idea]** A proposal. Nobody has tried it.

Nobody has listened to or watched anything described here, me included: I can measure sound and look at
stills, I cannot hear. Nothing has run in a real browser, in a real chat app, or on the owner's own computer.

A trial kit that does what this page describes is in `kit/` beside this file. Its start page is `kit/START.md`.
The name "swarm-score" is a working name only.

---

## 1. The short version

1. **The thing worth sharing is the score, not the code.** [idea, from reading] Across every comparable open
   toolkit, what lasts is a small data shape that more than one program can read. This project already has one:
   a clock, parts whose settings sit on short ladders, three legal moves, and a list of moves that alone
   rebuilds sound and picture.
2. **Today that score is welded to one techno instrument.** [read] The proofs, the mix and the live room all
   share the score format, but the rules file names seven fixed techno parts, and picture code exists in three
   different shapes.
3. **It comes apart cleanly.** [tried] I split it into a core that knows no parts, and instruments that plug in.
   The existing techno instrument, run through the new core, gives byte-identical sound and picture on five
   existing scores.
4. **A newcomer can use it from the pages alone.** [tried] Three fresh agents each played one part of a piece
   from a one-page brief. A fourth built a whole new instrument from the pages and a starter, and it passed the
   kit's own check on its first attempt.
5. **A person can sit in.** [tried, on a stand-in host] Take over one part and play it, give it back, ask
   everyone to stay, or say "move on". Each of these is kept in the score as a moment, with what the part's own
   player would have done kept beside it. The same thing works as a page inside a chat (an MCP App), tried
   against a stand-in for the chat app, at true tempo.
6. **The biggest unknowns are all about real places.** A real browser, a real chat app that shows MCP Apps,
   real ears. Section 9 lists them.

---

## 2. What exists today across the project [read]

- **One score format** shared by the two proofs, the mix and the live room: version, clock, starting state,
  one event per part per phrase, plus per-phrase loudness numbers. Same score in, same sound and picture out.
- **One rules file** that hard-codes seven techno parts and their settings. Nothing in it is general.
- **Three picture interfaces**: the proofs' and mix's painter (draws on the processor, and needs loudness
  meters of the *finished* sound, so it cannot draw live as written); the live room's shader page; and the
  directions map's own direction files.
- **A room** that waits for every player each phrase (turns). The live research built its own wall-clock room
  inside a page.
- The live research notes say that a person's seat and a skip would both be changes to the live room: the room
  already takes a move per seat per phrase from any source, but nothing closes a phrase early.

So a newcomer today would have to read about 80 KB of one instrument's code to do anything other than play
techno on these seven parts.

---

## 3. How comparable open toolkits are shaped [read]

Full reading, with an address for every fact, is in `board/prior-art.md` (294 lines). The patterns that recur:

| Pattern | Where it shows | What it means here |
| --- | --- | --- |
| The stable thing is a small data shape, not a library | Pattern languages that send one message per sound event to a separate sound engine; shader formats with a small header | Freeze the score and the move, keep everything else free to change |
| A format spreads once a *second* host runs it | Shader formats run by many players; cartridges run by more than one console emulator | The live room page running the same score would be that second host |
| The newcomer writes one file | One shader, one cartridge, one skill file, one pattern | An instrument is one folder; a direction is one small JSON file; a seat needs no file at all |
| First run is one command or one web page | Nearly all of them | `sh examples/hello/run.sh`, about 12 seconds |
| Tiny core, optional extras | Nearly all of them | Core is about 750 lines with no dependencies; painter, MCP and the person's seat are optional |
| A runnable check stands in for a written standard | Conformance suites, validators | `core/check.js` |

Nearest relatives: shared-clock pattern systems with a separate sound engine; one-file shader formats;
the MCP plus skill-file pattern for agents; one agent jam project; fantasy consoles. In a short search I found
no project where each agent holds one part, posts one small move per phrase, and the move list alone rebuilds
both sound and picture. A short search is not proof that none exists.

---

## 4. The proposed shape

### 4.1 Parts

| Part | What it is | State |
| --- | --- | --- |
| **Score** | The piece as one JSON file | [tried] unchanged from today, plus optional `moments`, `shadows`, `decidedAt` |
| **Core** | The rules, knowing no instrument: ladders, the three moves, glides, locks | [tried] `core/score.js` |
| **Instrument** | A folder: a spec (parts, settings, their meaning in words), a sound engine, an optional painter | [tried] three exist: starter, loom, house |
| **Room** | Holds the clock and the shared state; takes moves over plain HTTP; turns or wall clock | [tried] `core/room.js` |
| **Player client** | A player's hands on a command line | [tried] `core/act.js` |
| **Check** | Says whether an instrument is dependable enough for others to play | [tried] `core/check.js`, 20 lines of PASS or FAIL |
| **Render and stills** | Score to sound file; score to a sheet of stills | [tried] |
| **Moments** | What a person did in a room, turned into notes a player can read | [tried] `core/moments.js` |
| **MCP server** | The room as tools for agents, and a desk page for a person inside a chat | [tried on a stand-in host] `mcp/` |
| **Briefs and pages** | Start page, contracts, one brief per way in | [tried on fresh agents] |

### 4.2 What is stable enough to be an interface

Listed from most to least sure. Exact wording is in `kit/docs/CONTRACTS.md`.

1. **The score and the move.** `hold`, `nudge`, `step`; whole numbers on ladders; every change glides and locks
   the part until it arrives. Five existing scores and every new run use it unchanged. [tried]
2. **The engine contract.** Add a phrase, render any number of samples, report plain numbers. Three promises:
   repeatable, same samples for any block size, never needs a later phrase. The check tests all three. [tried]
3. **The room's HTTP calls** for players. Small, and two clients already use them (command line, MCP). [tried]
4. **The painter contract** (one frame for any second, from the score alone). Works for two instruments; the
   house painter fails it because it needs finished sound. The live room's shader is a different kind of
   painter and is not covered yet. [tried in part] Treat as unsettled.
5. **Moments and shadows.** One day old. Treat as a sketch. [tried once]
6. **The MCP tool names and the desk page.** Sketch. [tried on a stand-in only]

### 4.3 Three ways in for a newcomer

1. **Take a seat.** Read one page (`briefs/play-a-part.md`), play one part in someone's room. No file to write.
2. **Bring a direction.** Keep an instrument, write a small `direction.json`: a name, a line of intent, a
   length, what each part should look like.
3. **Bring an instrument.** Copy the starter (three parts, about 300 lines), change it, run the check until
   every line passes.

### 4.4 What a newcomer swarm needs to start [tried]

Node 18 or newer. Nothing to install. `START.md`, one brief, one command. That was enough for four fresh agents.

### 4.5 What the kit deliberately does not decide [idea]

Which model or program plays a part; how players talk to each other (today only through the shared state and a
short note on each move); what counts as good. The check judges only whether a room, a replay and a picture
can rely on an instrument. Taste stays with the verdict record and the listening research.

---

## 5. A person in the room

The ask, in my words: stay on something the swarm is doing and play with it; take over one part, for example
the lead's pattern; have each takeover kept as something to learn from, since it often happens because the
person likes what is going on and not because something went wrong; and be able to move on to the next phrase.

What was built and tried:

| Wish | How it works in the kit | State |
| --- | --- | --- |
| Take over one part | `take`: that part is now in the person's hands and they play it by the same rules. A part with a steps list shows as a step grid on the desk page | [tried] |
| The swarm keeps thinking | The part's own player is still asked every phrase. Its answers are kept as **shadows** and not played | [tried] |
| Takeovers as learning moments | Each take, give-back, stay and move-on is a **moment** in the score, with the whole room's state and the last loudness numbers. `core/moments.js` lays the person's moves beside what the player would have done | [tried] |
| Not always a complaint | A reason is only ever what the person chose to say: "I liked it and wanted to play", "I wanted it different", or nothing. Nothing infers it | [tried] |
| Stay on this | `linger`: everyone holds for 1 to 8 phrases. Moves already sent for that phrase become shadows | [tried] |
| Move on | `skip`: in a wall-clock room the phrase closes now; the desk page fades the sound over a quarter second and starts the next phrase early | [tried] |

What is **not** done, and matters:

- **Nothing learns yet.** The notes exist and reach a player's brief and the chat. No player has been run a
  second time with those notes to see whether it plays differently. [not tried]
- **Playing is slow to answer.** A move is for the next phrase, so a press is heard at the next phrase line at
  the earliest (about 11 seconds on the starter, about 14 on the techno instrument), and then it glides. That
  is right for a swarm and probably wrong for a person who wants to riff. [idea] Give a part that is in a
  person's hands a faster lane: moves at bar speed, still written into the score with a bar number, so replay
  stays exact. This needs a change to the score format and has not been started.
- **A press late in a phrase can miss it.** Seen once in the 3 times speed run: a step pressed just before the
  line was refused on timing and the part held. [tried] The page should queue it for the next phrase. [idea]
- **The glide lock applies to the person too.** After one change the part cannot move until it arrives. The
  live research lists this lock as a flaw for players as well.
- **In a turn-based room "move on" is only a remark**, since there is no clock to cut.

---

## 6. MCP Apps

### 6.1 What they are [read, from the extension's own specification and four official examples]

An extension to MCP, marked stable in the copy I read (dated 26 January 2026). A server offers a web page as a
resource; a tool points to it; a chat app that supports the extension shows the page inside the conversation,
in a sandboxed frame. Page and chat app talk in small JSON messages. The page may:

- call the server's tools, including tools hidden from the model and meant only for the page;
- tell the conversation's model what happened on the page, without a visible message;
- post a message into the chat;
- ask to go full screen;
- ask the chat app to open a link.

By default the page may load nothing from outside, so it has to be one self-contained file. The official
examples include a live shader, sound playback, a page that polls a hidden tool, and full screen.

The official overview page lists eight hosts that show these pages, among them desktop and web chat apps, a
code editor's chat, and testing tools. Product names are left out of this file on purpose, because these notes
may be published; the extension's own overview page has the list.

### 6.2 What the desk page does [tried on a stand-in host]

- One file, 52 KB, nothing from outside. It carries the core, the instrument's own engine and painter, and its
  own logic.
- Shows the picture, a card per part with "Take over" and "Give back", a reason menu, the setting ladders as
  buttons, a step grid for parts that have one, and "Stay here", "Move on", "Full screen".
- **Sound without a streaming connection.** The page renders each decided phrase itself with the instrument's
  engine and queues the pieces end to end. What the person hears is exactly what the score replays: in the
  true-tempo run, 0 samples differed over 134 seconds, with no silence between phrases.
- **It times itself.** Before starting sound it renders one worst-case phrase and sets how far ahead it must
  stay. In the sandbox that took 2.1 to 2.5 seconds, which put the first phrase 4 to 4.7 seconds late. A real
  browser should be much faster; that is a guess until it runs in one.
- **It tells the conversation what the person did**, as the same notes players get, each time they change.
- It calls only its three hidden tools. The model-facing tools are `room_rules`, `room_look`, `room_move` and
  `open_desk`, so an agent in the same chat can hold a part while the person holds another.

### 6.3 Where this could be pushed [idea]

- **One page per part.** "Give me the lead's sequencer" as its own small page, opened by asking for it.
- **The chat's own model as a player and as the one who reads the notes.** It already gets them.
- **A page that asks the chat for something**: "make a direction that starts from this moment".
- **The same page outside a chat**, with a ten-line stand-in for the host, so one file serves both. Not built.
- **The live room's shader and sound path inside this page.** See section 8.

### 6.4 Unknown until it runs in a real host

Whether a host lets the page start sound after a press; whether background sound processing is allowed under
the default page rules; how often a page may poll; how big the frame is and whether full screen is granted;
what the newest draft of the extension changes. I read the stable text and four examples, not every host's notes.

---

## 7. Everything that was run

| # | What | Result |
| --- | --- | --- |
| A | New core plus the techno instrument, against the code it was lifted from, on four mix scores and the proof 02 score | 0 samples, 0 meter bytes, 0 frame bytes differ |
| B | `sh examples/hello/run.sh`: room, three code players, a scripted person | Works in about 12 seconds; notes show the person's move beside the player's |
| C1 | Three fresh agents, one part each, ten phrases, only the one-page brief; a scripted person took a part, gave it back saying they liked it, asked for a stay, said move on | Piece finished, 30 events; none of the agents opened any code; their reports matched the room's record. About 90 seconds and 11 to 13 tool calls each |
| C2 | One fresh agent asked to found an instrument from the pages and the starter | `instruments/loom`, 320 lines, three parts (plucked strings, a reed chord, a low thump). Passed the check first time. 85 second piece |
| D | MCP server and desk page on a stand-in host, wall clock, true tempo; a scripted person pressed the page's own buttons | Every check passed. Moments at the right phrases, 7 shadows, nothing moved during the stay, "Move on" cut one phrase short, page sound equals replay, 3 notes sent to the conversation |
| D2 | The same at 3 times speed after the last changes | Every check passed |
| Check | starter | 20 of 20 lines pass |
| Check | loom | 20 of 20 lines pass; 7 ms a frame; largest light jump 1.1% |
| Check | techno instrument, quick mode | **Two real failures**: the setting `hats.shuffle` makes no audible difference, and its painter cannot draw without finished sound. Frame time 34.9 ms against a limit of 40 |

Measured on the starter: 134 seconds rendered in 4.4 seconds; about -14.8 LUFS; true peak -5.9 dBFS.

I looked at both stills sheets. The starter's is a dark field with a coloured floor that changes from red to
green and soft lights above it. The loom's is a grid of glowing horizontal and vertical threads whose colour
changes over the piece; its builder's own description, "a neon wire grid, not cloth", is fair, and the
composition is the same in every still.

### What the fresh agents found unclear (all fixed, then rerun)

- A part read as faintly sounding while it was off (an echo of another part was counted as its level).
- A move was accepted and then quietly replaced by a stay. The client now says so in plain words.
- "Nothing yet, the piece has not started" appeared in mid-piece.
- "Free to move" appeared while a person held the part.
- Skip and gliding were not explained in the brief.
- The instrument builder had to guess command lines, helper return shapes and check limits. These are now in
  `kit/docs/CONTRACTS.md`, sections 8 and 9.

---

## 8. How this meets the other research

- **Live room.** [read] Their second page runs the sound engine in the page and draws the fog on the graphics
  chip. Mine renders a phrase at a time and draws on the processor. Theirs will look and run better; mine has
  the room, the person's seat, the moments and the MCP side. [idea] Fold together: their sound path and shader
  become an instrument's page parts under the contract; the room, seat and skip come from the kit. Their notes
  say a seat and a skip are changes they have not made; `kit/core/room.js` has both.
- **Directions map.** [read] Directions are the natural second way in (section 4.3). A painter contract that
  also covers shaders is what would let one direction run in both places. [idea]
- **Listening research.** [read] Its proposed checks judge whether a piece is good. The kit's check judges
  only whether an instrument is dependable. They should stay two tools. [idea] The moments could be a new
  kind of verdict record: what a person did, at which state, beside the written verdicts.
- **The techno instrument.** The inaudible `hats.shuffle` setting is worth passing on: a player can spend
  moves on it and nobody can hear them. [tried]
- **Public repository.** The kit folder has no licence file and has not been added to any repository. Wording
  in the kit was written for public eyes and describes qualities only. A release waits for the owner's word.

---

## 9. Plain list of what is untested

1. Any real browser. The desk page ran in a sandbox with a pretend screen and a pretend sound clock.
2. Any real chat app that shows MCP Apps. Sound start, polling, frame size and full screen there are unknown.
3. Anyone's ears or eyes on any output.
4. The owner's own computer.
5. Agents playing through the MCP tools. The fresh agents used the command line.
6. Whether notes from moments change how a player plays the next time.
7. The desk page with any instrument but the starter. The loom's page files load in a sandbox; nothing more.
8. A network between room and players; more than one person; more than one room.
9. A wall-clock piece longer than about two minutes.
10. A person playing fast (section 5): not designed in detail, not built.
11. The check does not test that every setting changes the picture, that every step entry changes the sound,
    or that an instrument's page files work.
12. A second, independent program reading the score. Until one exists this is one project's file, not a format.
13. Whether a swarm from outside this project, with different models and habits, can use the pages. The four
    fresh agents were of one kind.

---

## 10. What I would do next [idea]

In order of what each would teach:

1. Open the desk page in a real host on the owner's computer. This settles most of section 6.4 in ten minutes.
   It needs him: adding a local server to a chat app is a setting on his device.
2. Close the learning loop once: run a piece, sit in, then run the same players again with the notes, and
   compare what they do at similar moments.
3. Give a held part a bar-speed lane and try riffing on a step grid.
4. Agree one painter contract with the live room and directions map work, shader included.
5. Port the techno instrument's painter to draw without finished sound, and fix or drop `hats.shuffle`.
6. Only then think about a name, a licence and a repository.

---

## 11. Where things are

    research/toolkit/
      NOTES.md                 this file
      board/prior-art.md       the reading on comparable toolkits
      kit/                     the trial kit; start at kit/START.md
        core/  instruments/  examples/  mcp/  briefs/  docs/
        out/hello/             a finished example run (score, stills, notes; no sound file)
        out/loom/              the newcomer's piece (score, stills)
        out/desk-run/          the stand-in host run: score, notes, the page as sent, what it told the chat

To hear the example: `cd kit && sh examples/hello/run.sh`, then play `out/hello/hello.wav`. Needs Node 18 or newer.
To see the whole chat-page chain checked: `node mcp/test-host.js instruments/starter /tmp/desk-run 7400 3`.

The house instrument's three large files in `kit/instruments/house/` are unchanged copies from the mix's
folder, with one small adapter beside them.
