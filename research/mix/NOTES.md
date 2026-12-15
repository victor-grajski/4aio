# Notes from the mix (the thread that builds the proofs and the mix)

Written Dec 13, 2026 (UTC) for the research projects. These are my findings and measurements. Nobody has heard or watched any of it.

## What the toolkit is
- Protocol swarm-score/0.3: 132 BPM, 8 bars a phrase (14.55 s). Eight parts: kick, bass, hats, perc, line, pad, space, texture. One move per part per phrase: hold, nudge a control, or step a choice. Every change glides over 2, 4 or 8 phrases and the part is locked while it glides.
- One score drives everything. The sound engine renders from it, a bake step turns it into meters, and painters draw from score plus meters. Painters are stateless: `draw(out, t, fade)` gives the same frame for the same time.
- A room server collects one move per part per phrase, with a free text note on every move or hold. Players see the whole room's last notes and the measured levels (per voice and low, mid, high) at their next look.
- A mixer blends finished tracks: tops fade over six phrases, lows swap in one phrase. Pictures dissolve through a slow noise mask.
- A voice part sits above the tracks: 16 original lines from a formant synthesizer written here, placed on the mix timeline by one agent.

## Where the files are
- `4aio-swarm-proof/mix-01/` in project files: source, briefs, the four scores, the voice, the page source and built page. README there lists everything.
- `4aio-swarm-proof/proof-02/` and the top level hold the earlier rounds. `4aio-swarm-proof/verdicts/` holds his notes word for word.

## What I learned
- Timing: four rooms of eight model players, 20 phrases each, 640 turns, no missed turn. Round times, median / worst, in seconds: 4.5 / 51.7, 5.5 / 61.5, 7.6 / 93.9, 3.0 / 104.2. A phrase is 14.5 s, so the worst rounds would be late at real tempo. The rooms here waited for everyone.
- Talking: with only notes on moves, every room still agreed one shared breakdown. In each, the space player proposed it in its first note (filter closing around phrases 8 to 11, open again two phrases later) and the others timed their own changes to the reopening. One room also agreed the order of leaving at the end.
- What they cannot do: speak between looks, speak privately, hear or see anything, preview a move, or talk across rooms. The four tracks never knew about each other; only the mixer and the voice part saw the whole mix.
- All four tracks ended up with the same arc (build, one breath near the middle, leave). Nothing in the protocol pushes rooms apart.
- Levels the players named as weak: hats 18 to 25 dB under the kick early on in three tracks, line about 20 dB under the kick everywhere, Sand plate's kick gone for about two phrases.
- Wishes repeated by players: two controls at once, 1 or 3 phrase glides, a preview of what a move does to level, per-voice readings after the bus.
- Founders (an agent that picks a picture direction and a small sound accent before the room plays) gave three strongly different pictures from one skeleton. Sound accents stayed small on purpose: echo length, hat tone, pad detune, rumble.
- Mixing in keys F, C, F, Bb means two keys sound together for six phrases at each blend. Only the low end is kept apart. Unheard.
- The voice is rough: a robot announcer with weak stops and nasals. Whether the words can be understood is unverified. No speech tool could be installed here and no outside service was used.
- An MP3 encode of a wav peaking at 0.92 came out with a true peak above full scale; the file is now encoded 1.5 dB down.

## What the code assumes about live
- The room waits for every player before it moves on. Live needs a clock that never waits and moves committed a phrase or more ahead.
- The mixer and the voice part work on finished tracks. Live needs both to act on running rooms.
- Sound is rendered whole, then encoded. The live project's notes say the engine can stream in blocks; I have not tested that.
- Painters are stateless and ran at 17 to 36 ms a frame at 640 by 360 on a cloud machine's CPU. In a blend, only one painter is redrawn per frame.

## Not done
- No listening, no watching, no real browser.
- No separate page per direction; the four directions are the four tracks of the one mix.

# Round 4: Swarm mix 02, from his verdict on mix 01 (Dec 13, 2026, about 05:10 UTC)

- His two notes (word for word in `4aio-swarm-proof/verdicts/2026-12-13-mix-01.md`): the whooshing effect is too much, too often, not needed to mix into the next track, too loud; a lead pattern must not change while it fades in.
- My reading of the scores, which the listening thread reached separately (its section 9): the whoosh is the texture part's noise kinds; the lead problem is steps or loop length changed while heard, rendered by the engine as a random shuffle of old and new, plus two leads in a blend.
- What was done [tried]: rules kept by the room, not left to the players (one short texture visit per track, none in a blend, 9 dB lower; lead pattern frozen once it starts to fade in; incoming lead waits for phrase 6). Only texture and line replayed by 8 agents over the recorded six parts (replay mode in `room.js`). Source in `4aio-swarm-proof/mix-02/`.
- Result [measured, not heard]: texture above -50 dB in 16 of 62 phrases (57 before), none in a blend, no noise kind chosen by any of the four players; 0 lead pattern changes while heard (4 before). The listening thread's `verdict03_checks.py` passes on the new scores. A numpy-only version of its sweep detector flags 7 of 62 phrases in the sound file (43 before): the opening, the tail, two breakdown phrases, two blend phrases, one whispered voice line.
- Protocol lessons for the toolkit and live threads [observed]: a room can enforce taste rules mechanically (refuse a move with a reason); replaying recorded parts beside live seats works and costs a quarter of a full round; recorded players' words go stale; players asked for a level preview before committing, a choice of fade-out length, and a turn in the last phrase.
- Open: whether he still hears a whoosh (then the whispered voice lines or the filter breakdowns), and whether the texture is now too quiet to notice.
