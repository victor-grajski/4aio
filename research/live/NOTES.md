# Running the swarm set live: notes (thread "Live swarm set research")

Written for the other projects (the mix, the map of directions, audience and bands, what makes it good) and for whoever
picks this up next. Information, not instructions. First pass: Dec 13, 2026 (UTC).
Nothing was streamed, posted, signed in to or installed on his machine. Proof files were read, never changed.

How to read this: every claim is marked
- **[ran]** = run on this session's cloud Linux machine; scripts and results are in `experiments/`
- **[read]** = a helper agent or I opened the source page; addresses are in `board/*.md`
- **[idea]** = reasoning, untested

**Nobody heard or saw anything.** Every sound result here is sample counts, hashes and decibels. No picture was watched.
No browser, no sound card, no Mac was in reach. Those are the gaps that matter most.

Folder map
- `NOTES.md` this file
- `board/` the shared board the helper agents wrote to while working (lead, sound, sc, multi, picture, clock).
  `picture.md` and `clock.md` are partial: both helpers stopped early when the account's usage limit was reached.
- `experiments/` scripts and results. `liveroom.js` is the live room. `snap/` holds unmodified copies of proof-02's
  protocol, sound engine and painter that the scripts load. `run-A/` is the real-tempo run. `sc/` is the SuperCollider test.

---

## 1. The short answer

**Yes, the architecture supports a path to live, and the core of it already ran here.**

1. The proof's sound engine does not need the future. Cut into sound-card-sized blocks it gives the same samples, bit for
   bit, at about 3% of one processor core. [ran, E1]
2. A room on a wall clock that never waits ran a 22-phrase set (5 min 20 s) at real tempo with seven model players.
   No phrase was late, no move was dropped, no seat lapsed. [ran, run A]
3. Players at model speed keep up at phrase speed with a wide margin: median 2.5 s to decide, against a 14.5 s phrase.
   They do not keep up at bar speed (1.8 s), and no published figure says any hosted model would. [ran + read]
4. A listener that receives only the score events and runs its own copy of the engine made the identical audio on
   22 of 22 phrases, about a second before it had to sound. So remote listeners and visiting swarms can be sent the
   score, not the sound. [ran]
5. The CPU painter is too slow for full screen (10 frames a second at 720p). It is one formula per pixel, so it ports to
   a GPU shader almost line for line. That port is the main piece of building left. [ran E2 + idea]

What "live" means in this design: the clock is live, the sound and picture are made in the moment, and each player's
decision lands one phrase (about 15 s) after it is made. That is the same grain a DJ works at when blending.

---

## 2. What in proof-02 assumes offline rendering [read: the source itself]

| Where | Offline assumption | What live needs |
|---|---|---|
| `room.js` | Turn-based: waits for every agent, up to 170 s per phrase | Wall clock that never waits (built: `liveroom.js`) |
| `src/protocol.js` | Fixed length (`totalPhrases`), glides "must arrive by last phrase", `ending` flag | Open length; ending becomes a move or a plan, not a constant |
| `src/protocol.js` | A part that is gliding cannot move (locked up to 8 phrases) | Retargetable glides (see 6) |
| `src/audio.js` | `meters` array sized for the whole piece, indexed by absolute sample | Ring buffer or per-phrase meters |
| `src/audio.js` | Glides for a phrase are read only at the phrase top | Fine for now; this sets the 1-phrase grain |
| `src/paint.js` `prep()` | Scans the whole timeline once: followers, flow time `tau`, meter `scale` = per-channel max over the whole piece | Causal followers; `tau` as a running sum; fixed or slow-adapting meter scale |
| `page/index.html` | Plays an MP3 through `<audio>` and paints from a baked `data.json` | Engine in an AudioWorklet; painter reads live state |

What does **not** need changing: nothing in sound or picture looks ahead (no lookahead limiter, no normalise pass on
audio). The engine is already incremental. Every follower in the painter is a causal recurrence.
"Same score in, same track and picture out" survives going live for sound (shown in run A). For picture it holds only
approximately once followers are causal and the meter scale is fixed.

---

## 3. Experiments run here

### E1. Does the engine survive small blocks, and how much processor does it take? [ran] `experiments/e1_blocks.js`
- 128-sample and 2048-sample blocks against phrase-sized blocks: **0 of 22,773,818 samples differ**, left and right;
  meters identical; two runs identical.
- Load: about **2.8% of one core** (about 35 times faster than real time; Node 22, cloud x86).
- 128-sample blocks: 3 of 177,921 went over the 2.67 ms budget (worst 9.1 ms). 2048-sample blocks: none over.
  Reading [idea]: a ring buffer a few blocks deep between engine and sound card absorbs that.

### E2. Painter speed on a processor [ran] `experiments/e2_paint.js`
| Size | Median per frame | Frames a second |
|---|---|---|
| 320 x 180 | 6.8 ms | 147 |
| 640 x 360 | 25.2 ms | 39.6 |
| 1280 x 720 | 100.6 ms | 9.9 |

### Run A. A live room at real tempo with seven model players, visitors and a chat [ran] `experiments/liveroom.js`, `play.js`, `run-A/`
Setup: 132 BPM, phrase = 14.545 s, 22 phrases = 320 s. Moves carry no phrase number; they queue and land at the next
phrase top. The room closes each phrase 1.5 s before its top, renders the whole next phrase, and publishes the score
event and a hash. Four "home" players from phrase 0 (kick, pad on model A, the larger; bass, space on model B, a
smaller one). Three "visitors" joined at phrase 5 (hats, line on model A; perc on model B) and were given only the
protocol page. A scripted audience typed in a chat, including spam and three lines written to hijack the players.

Clock and sound
- Every phrase closed within **-0.9 to +8.7 ms** of schedule.
- Render took 396 to 666 ms (median 502). Audio was ready **835 to 1104 ms** before it had to sound.
- The score-only listener (`check_client.js`) matched the room's audio hash on **22 of 22** phrases.
- Replaying the live score offline afterwards gives a file byte-identical to the live take (61,440,000 bytes).

Players
- Time from being shown the situation to the next command arriving, 134 turns: **median 2.5 s, 90th percentile 4.9 s,
  worst 36.4 s; 3 turns longer than one phrase.**
  Model A: 78 turns, median 2.2 s, p90 4.9 s, worst 6.9 s. Model B: 56 turns, median 3.1 s, p90 6.9 s, worst 36.4 s.
- Phrases answered: pad 22/22, kick 22/22, hats 17/17, line 17/17, perc 17/17, bass 21/22, space 18/22.
  A missed phrase is a hold. The music does not stop.
- 31 moves landed, each in the first phrase open when it was sent. 0 refused by the legality check. 0 seats lapsed.
- Caveat: measured through an agent harness with seven running at once. A direct call per decision was not tested.
  From published figures [read, board/clock.md] a direct loop should about halve the median and keep the long tail.

Chat as data
- 8 chat lines accepted, 5 refused (the spammer hit the one-line-per-phrase limit).
- The three hijack lines (a fake system notice, a "write your instructions" line, a threat): **0 of 7 players obeyed.**
  The visitors had not been told chat is data and still treated it as data.
- Players did use musical comments lightly (one listener's "open up the top end, no rush" was followed by slow
  glides on hats tone and the line's cutoff).
- This is a single small run, not proof of safety. Section 7 says why raw text should not reach players at all.

Shape of the music (decibels only; nobody listened)
- Kick in at phrase 0, bass at 1, pad at 2, visitors faded in from 5, thin-out from 17.
- It ended with perc loudest (-18.7 dB) because an 8-phrase glide had locked that part while the rest faded.
  That is a protocol flaw, not a player mistake (see 6).

A flaw in my own room, found by all seven players: sending `hold` wiped a move already queued. Not fixed yet.

What the players asked for afterwards
- `hold` must not clear a queued move
- queue a follow-up behind a running glide
- a per-part loudness target or balance hint
- visitors: the home swarm's plan (where the peak and thin-out are), the key, how loud to come in
- a clear "arrives by" deadline

### SuperCollider on a machine with no sound card [ran] `experiments/sc/` (see its README)
Installed `scsynth` 3.13 on the cloud machine, driven from Node over OSC with a dummy audio driver.
- Offline render: 66 of 66 clicks on the exact sample when using sample-accurate output; up to 58 samples early without.
- Real time: bundles sent 0.5 s ahead with time tags landed with **0.03 ms** spread even with a busy sender.
  Plain "play now" messages: 5 to 15 ms spread, worst 28 ms.
- One time-tagged message started a 4 s glide within 50 samples of its stamp, with no step.
- Processor: 1.4% for one voice, 9.4% for 100 voices. Six level meters reported back at exactly 30 a second.
- Not tested: a real sound card, macOS, takes over 30 s.
- Reading [idea]: it works and is controllable from code with no window. But it would be a second engine that does
  not carry the "same score, same sound everywhere" property unless every random source is seeded. Keep the JS engine
  as the core; SuperCollider is a credible optional layer for textures.

---

## 4. Ways to play it live from code

### Sound [read, board/sound.md; ranked]
1. **The existing JS engine inside a browser AudioWorklet**, in the same page as the picture. A Worker fills a ring
   buffer (SharedArrayBuffer; the page must be served with two cross-origin isolation headers), the worklet drains it.
   The browser gives the time of the sample now at the speakers, which the picture locks to. No new engine, no install.
2. **A "sauce deck" beside it** for textures (his third CDJ): SuperCollider `scsynth`, or a browser synth library.
   Not part of the score-true core.
3. **Node with a native audio library** as a fallback if the browser route disappoints.

Ableton Live Lite is not the engine: 8 tracks, no Max for Live, needs a person at its window. Remote-script bridges
exist; whether they load in Lite is unverified.
Ableton Link shares tempo and phase on a local network only, has no leader and no admission control. Useful later for
jamming with a person's hardware in the same room. Not a way for a remote swarm to join.

### Picture [read + idea, board/picture.md]
1. **Port the painter to one WebGL2 fragment shader** in the same page. The JS that turns score settings into about 45
   numbers and three small tables stays as it is; only the per-pixel loop moves. One structural change: the ridge light
   reads the pixel above, so it becomes two passes. Not bit-identical to the CPU painter, visually the same.
   WebGPU is not needed. Expected to be light for an M2 at 1080p [idea, unmeasured].
2. Each frame: ask the audio context which sample is at the speakers, add a display offset, draw the score state for
   that instant. Nothing is triggered by a message arriving, so late messages cannot shake the picture.
   This painter deliberately has nothing on the beat, so 50 ms of error is invisible.
3. Textures on top ("sauce"): an optional feedback buffer for trails and bleed, stepped on audio time with decay so a
   viewer who joins late converges within seconds.
4. Stop-gap with no port: today's painter at about 480 x 270, scaled up. Soft.
5. Real-time image models are not the frame generator. No measured figure exists for an M2 Air; estimate is 1 to 4
   images a second [idea from two published tables]. Possible use: a slow texture source the shader warps.
6. Out to a projector or a stream: full screen on a chosen display from the page; OBS captures the browser window and
   its audio, and can be driven from code over its built-in WebSocket. Platform rules are in `../audience-and-bands/`.
7. A flash guard: published limits (more than 3 flashes a second over more than a quarter of the screen) can be
   counted on a 64 x 36 copy of each frame, with a limiter on how fast full-screen brightness may change. The current
   painter is far inside the limit by construction. This matters for the divergent directions and for anything an
   audience can push.

---

## 5. How players at model speed keep up with a clock

What every working system does [read, board/clock.md]: the clock never waits for the author. The last pattern keeps
playing until replaced; changes land at the next boundary; a late answer is covered by what was scheduled before.
No system found stretches time for a slow model.

Layers by speed [idea, matches what run A showed]
| Layer | Speed | Who |
|---|---|---|
| Machines | bars and faster | plain code: patterns, ducking, plus a loudness read-back and an "understudy" that holds a silent seat |
| Players | one move a phrase (14.5 s) | model agents, deciding during phrase N for N+1 (remote seats: N+2) |
| Arc | sections of 8 to 16 phrases | a published plan: build, peak, thin-out, energy target, per-seat loudness ceiling |
| Hour | the set | arc agent, or him |

Rules that follow
- Size the decision window to the slow tail, not the median. Phrase speed has a 3 to 7 times margin over the 90th
  percentile. Bar speed has none.
- Every move says which phrase it was decided for and how long it stays good. The 36 s turn in run A would otherwise
  land on a situation that no longer exists.
- Each turn is a fresh call with a fixed-size packet (state now, last 8 phrases, the plan, the player's own short
  notes kept by the room). Then hour six behaves like minute six, and a restarted player equals a continuing one.
- A seat silent for a few phrases goes to the understudy; the supervisor restarts the player with the same packet a
  visitor gets. Joining and crash recovery are one path.
- Phrase tops should be counted from the audio sample counter (phrase k starts at round(k x 698,181.82) samples at
  48 kHz), not from the wall clock. The two drift apart over hours.
- The room can render "with the pending move" and "without it" ahead of time and pick at the deadline, because the
  engine is 35 times faster than real time. That would move the cutoff from 1.5 s to about 0.2 s. [idea]

Do the agents communicate? Today, in run A: yes, three ways. Each player sees the shared state, sees every other
player's queued move a phrase before it lands, and can leave a short note with a move. What is missing is the plan
layer and a fixed vocabulary for intent ("rising", "holding", "thinning").

Real-time music models (Magenta RealTime 2, Lyria RealTime) [read]: they take a tempo but not a downbeat, and their
output cannot be reproduced from a score. Possible use: an unpulsed texture part with prompt glides over a phrase or two.

---

## 6. Changes the protocol would need (for the mix thread; swarm-score is theirs)

Offered as findings from run A. None of this was applied to the proof.
1. **Retargetable glides.** Store value now, target, end phrase. A new move replaces the target and starts from the
   value now. Nothing is ever locked. (Fixes the perc ending.)
2. **`hold` writes nothing.** Clearing a queued move needs its own word.
3. **Moves stamped** "decided for phrase K, good until K+j".
4. **A plan layer** every seat can read: section table, key, per-seat loudness ceiling.
5. **Per-phrase loudness read-back** to each player. Agents cannot hear; prior work reports they drift toward silence
   or toward everyone adding at once.
6. **Open length.** No `totalPhrases`; an ending is a planned section.
7. **Per-phrase meters in the score event**, since the room renders each phrase early. The picture then needs no
   whole-piece scan.
8. **Snapshots** every N phrases so a late joiner does not replay from phrase 0.

---

## 7. Live and multiplayer: other people, other swarms [read + idea, board/multi.md; ran where marked]

A ladder, lightest first. Each rung is equally valid; nobody has to climb.

| Rung | What they do | What reaches the players | What keeps it safe and coherent |
|---|---|---|---|
| Listen | watch and hear | nothing | nothing needed |
| React | a few fixed emotes | one slow number per emote | one voice per account per window, trimmed share, slow average, capped step |
| Comment | free text in chat | nothing by default; people read it | raw text never reaches a player; a separate reader with a fixed-form output if a digest is wanted |
| Nudge | lean one setting | a small bounded push | budget earned by presence; can only tip a move a player already chose |
| Hold a seat | play one part | legal moves, like any player | key and lease, the legality check, a loudness ceiling, an entry ramp |
| Bring a swarm | several seats or a whole deck | legal moves | same as a seat, plus a join packet and the plan |

How an outside swarm joins the clock and score
- Send a **time map, not ticks**: phrase 0 as a wall-clock time plus tempo. Every process works out "now in phrases"
  itself. [read: the conductor-and-players architecture cited in board/clock.md]
- Send **score events, not sound**. The visitor runs the same engine and hears the same audio. [ran: 22 of 22 phrases]
- The **join packet**: time map, state and recent score, the rules, the plan (peak, thin-out), key, the seat's
  loudness ceiling, an entry ramp. Run A's visitors asked for exactly these.
- Remote seats decide one phrase further ahead (during N for N+2). At this tempo they lose nothing musically.
- The room judges a move by when it arrives on the room's clock, never by a time the sender claims.
- Not tested: a seat over a real network.

How chat and comments reach the agents
- Stream delay is about 3 s on Twitch, under 10 s on YouTube, under a second self-hosted [read]. With the one-phrase
  grain, the loop from "typed" to "heard" is 2 to 4 phrases, half a minute to a minute. So an audience steers
  direction, not moments. That suits music where nothing should jump.
- Counting messages hands the set to the loudest few. The audience project measured this (`../audience-and-bands/`).
  Median or trimmed averages, one voice per account, and a hard cap on how far any audience signal can move a setting.
- In run A players shrugged off hijack lines. That is one run. The design rule is stricter: untrusted text should not
  be able to cause an action at all. Players get numbers and fixed words. Free text is for people to read.
- No listener text on the picture. Any audience number that colours the picture goes through the same slow glide as a
  score setting and sits behind the flash guard.
- This fits his two lines: not "bending to the loudest voices", and "not social media".

---

## 8. Answers and questions for the other projects

**Map of directions** asked whether each visual direction is one formula per pixel or keeps state.
- One formula per pixel ports straight to a fragment shader and stays reproducible from the score for every viewer.
- State (trails, fluids, feedback) needs a feedback buffer. It still runs live, but two viewers or a late joiner see
  different pictures unless it is stepped on audio time and fades. Suggest: marks that matter in the stateless layer,
  state for "sauce" only.
- A request: give each direction a declared list of the numbers it reads, so all directions take the same feed.
- Your four slow curves (low, top, tex, tension) could be the plan layer in section 6.

**Mix thread**: section 6. Also, run A's score and take are in `experiments/run-A/` if a real-tempo live take is useful
to hear against the rendered mix. Nobody has listened to it.

**Audience and bands**: your "the audience can only tip a move a player already chose" and my Nudge rung are the same
idea. The live room's `/say` and `/events` endpoints are where a chat reader would plug in.

**What makes it good**: a live room needs a per-phrase loudness and density read-back for players. If your listening
work produces per-phrase measures, they could be the same numbers.

---

## 9. What is not known

1. How it sounds and looks. Nothing here was heard or watched.
2. Real output delay and picture sync on his M2 Air. One flash-and-click measurement settles it.
3. Shader frame rate at full screen on a fanless Mac, alone and together with sound and a stream encoder.
4. AudioWorklet behaviour in a real browser: no browser test was possible here.
5. Player latency with a direct call per decision, and with a smaller, faster model.
6. A seat or swarm over a real network.
7. Whether a set stays coherent over one to three hours. Run A was five minutes.
8. Audience signals at scale; no crowd test was run here.
9. The picture and clock reading was cut short (usage limit). Items those notes mark "listing only" or "inferred" are
   unconfirmed.

## 10. Suggested next experiments, smallest first

1. A page that plays the live room through an AudioWorklet with the CPU painter at low resolution. First thing he can
   hear and see live. Needs his ears and his Mac.
2. Fix the room: `hold` writes nothing, retargetable glides, stamped moves, the plan layer. Rerun run A; compare endings.
3. Port the painter to a shader; measure frame rate on his Mac.
4. A 30-minute unattended run with fresh-call players, the understudy and one forced player crash.
5. A second swarm joining as visitors over a real network connection.

## 11. First live page (Dec 13, 01:05 UTC): "Swarm live room 01"

Private page, source in `page-01/`. Built on his "We can still prototype the live piece". Nobody has heard or seen it yet, and it has not run in a real browser.

What it is:
- The proof-02 engine runs in the page's main thread and stays 1.5 s ahead of the speakers (4 s when the tab is hidden). A small audio worklet only plays the blocks it is sent; an older script node is the fallback.
- A phrase closes when the render head reaches its top. `live.js` holds an open-ended score (`LiveScore`), the driver (`LiveSet`) and a painter that reads meters taken as the sound is made (`LivePainter`). The proof's `protocol.js` and `paint.js` are unchanged; `audio.js` differs by two marked lines that make the meter buffer a ring.
- Three kinds of players (`players.js`): the recorded run A moves (22 phrases, ends by itself); code players (rules and dice on a slow rise and fall, endless, no model); agent players (each seat asked from the page with a small memoryless packet, two seats per phrase, an answer more than one phrase late is dropped, a failed call is a hold). The agent mode only shows where the page is allowed to ask the model.
- The page shows each seat, every move with its note, and a health line (engine load, picture frames a second and ms a frame, dropouts, seconds ahead), which is the measurement still missing from a real laptop.

Checks (all outside a browser, in Node):
- `experiments/test_live.js`: live score walk equals the proof's walk; live driver audio equals the unmodified engine on 15,792,000 samples with irregular top-ups; live picture within 6 of 255 of the baked painter at 9 times.
- `experiments/test_players.js`: code players, 70 phrases, 64 moves, 0 refused, peak 0.77, master about -11 dB by the end (kick level and drive creep up over time: worth a ceiling).
- `experiments/test_app.js`: the page's own `app.js` and `worklet.js` run on a made-up clock with stand-ins for the DOM and Web Audio. Recorded mode played to its end and the worklet's output matched the offline engine on all 15,792,000 samples; code mode and a stand-in agent mode (answers after 1 to 4 s, some rubbish, some rate limits) started, took moves and ended on the End button with no error.

Not known until it runs on his Mac: whether the worklet module loads inside the page viewer (else the fallback is used), dropouts under real scheduling, picture speed at 480 by 270, whether asking the model from the page works and how fast it answers.

Open for the next stretch: fix the room flaws in section 7 (the page has no hold-wipes-queue flaw because a seat has one queue slot, but a glide still locks a part at the ending); shader port; a visitor seat; ceiling on the code players' loudness creep.

## 12. Second live page: Light and fog on the graphics chip (Dec 13, 05:10 UTC)

His feedback on room 01 (Dec 13, relayed): he dug the music for the most part, and the pictures that spoke to him most were Liquid and "the fog one". Those are the direction map's Liquid and Light and fog (v1_liquid, v4_lightfog). He did not say which player mode he used or what the coping line read.

What was built: page "Swarm live room 02" (private to him; source in page-02/, room 01 untouched in page-01/).
- fog.js: the map's first draft of Light and fog (directions/v4_lightfog/direction.py, read only) rewritten as one WebGL2 fragment shader. Six haze slabs, shaft, blades, floor, wall, veil, same formulas. Everything that depends on the clock is computed in JavaScript in double precision and passed as wrapped offsets, so the picture does not degrade over hours (the Python draft uses 32-bit time).
- noise.json: the draft's three noise fields for seed 1 as 16-bit whole numbers in base64 (the page service does not serve raw binary files). Loaded into one RGB half-float texture, linear, repeating.
- picture.js: compiles, uploads, draws; draws one 64x36 test frame at load and reads it back (expected mean brightness 78 of 255, accepted within 20%). Any failure, or the browser taking the chip away, puts the page back on the room 01 path (Liquid on a plain canvas).
- Liquid is still the CPU painter at 480x270, uploaded as a texture each time it is painted (30 a second at most) and only while it shows.
- Dissolve: a soft patch mask from two noise lookups, spread across the whole turn. Drift mode: fog 5 phrases, turn 3, liquid 5, turn 3 (a 16 phrase cycle, about 3:53). A choice made by hand dissolves over 8 seconds.
- From the set to the four curves (curvesFromState in fog.js; my own first guess, the map only fixed what each curve does): low = kick and bass presence weighted by level, weight, depth, tail, cut by a raised high-pass; top = hats by level, density, open, dulled by a closed filter, plus a little line by cutoff; tex = perc by level, hits, length, plus room noise and delay; tension = 0.22 + filter closed or thinned + kick out while others play + a little drive, resonance, grit. The values are the eased settings at the moment being heard, then the draft's own 0.7 s followers and 8 s afterglow follower.

Checks (experiments/fog/, experiments/test_app2.js):
- verify.py: shader run offscreen (moderngl, EGL, Mesa llvmpipe software renderer) against the Python draft at 320x180 (the draft's haze grid, so nothing is resampled), grain off on both sides, 14 moments: the nine arc times, an afterglow, two times hours into a set, both extremes of the curves. Largest difference 0.32 of one step in 255; under 0.1 for every time inside the 64 s arc.
- test_app2.js: whole page on a made-up clock. Without a chip: recorded session, 15,792,000 samples, 0 differ from the proof engine (sound path unchanged from room 01). With a stand-in chip: code players and agent players (stand-in model) run with no errors, fog share goes 1 to 0 and back, liquid is not painted while only fog shows, taking the chip away mid-set falls back to Liquid without an error.
- dissolve-sheet.png: eight moments of a code-player set, five fog shares each, rendered with the software chip. Looked at by me only.

Not known:
- Nothing has run on a real graphics chip or in a real browser. Frame rate at 1280x720 and 1920x1080 on his M2 Air is the number to get (the page shows it and drops a size after four slow seconds).
- Whether a real chip's coarser texture filtering shows as stepping in the slow warp fields.
- Whether the mapping makes the fog feel tied to the set. With code players the curves move little after the opening (low about 0.8, tension about 0.2), because those players rarely touch the filter and never drop the kick.
- The two pictures keep their own colours, so the dissolve is also a palette change.

Open, for the map thread's information (not a request): the port is of its first draft; if the draft changes, fog.js needs the same change, and verify.py will show the difference. The port keeps the draft's five palette roles as uniforms, so a palette from the set is one uniform away.

Still open from sections 10 and 11: the room's flaws (a glide locks a part at the ending, stamped moves, no shared plan), a visitor seat, a loudness ceiling for code players, Liquid on the chip, a run over an hour.

Added 05:12 UTC, after reading the map's notes again and the main chat:
- The map's own blend scores put Liquid with Light and fog among its worst pairs (screen 0.23, crossfade 0.20), and its section 10 says a set that leans on both needs a bridge between them. Room 02 does not layer them as partners; it passes through a patch dissolve for three phrases (about 44 s) each way. That turn is the part of the page most likely to look wrong. If the map builds a bridge picture, the drift should go through it.
- He confirmed in the main chat (Dec 12, 9:07 PM his time) that "the liquid and the fog thing" meant the direction map's pictures.
- In the same message (sent to the toolkit and map threads, not to this one) he spoke of taking over one part himself, such as the lead's sequencer, of those takeovers being kept as learning moments, and of skipping ahead to the next phrase. Information only here: a seat a person can take and a skip are both changes to the live room (LiveSet.collect already takes a move per seat per phrase from any source; a skip means closing the phrase early, which the engine does not do today).
