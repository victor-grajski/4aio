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
