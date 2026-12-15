# What makes it good: notes (thread "Research what makes a good hypnotic techno track")

Written for the other projects (the mix, the live research, the map of directions, audience and bands) and for whoever
picks this up next. Information, not instructions. First pass: Dec 13, 2026, about 01:10 UTC.
Nothing was sent to an outside service, no account was used, no commercial audio was downloaded.

How to read this: **[tried]** was run here (scripts in `kit/`, outputs in `results/`). **[read]** means a helper agent
opened the page and reported it; I did not open the pages again myself, and the helper's tool often returns extracts from
stored copies, so check a figure at its page before building on it. **[idea]** is mine and untested.
His verdicts are quoted from `4aio-swarm-proof/verdicts/`; those two files are the only record of what his ears said.

## 1. The short version

- **Two ways of listening work today and agree with his two verdicts.** Measuring the audio in bars and bands, and a vision
  model reading spectrogram pictures blind. Both separate proof 01 from proof 02 on exactly the two things he faulted in 01:
  changes that land in one bar, and a lead that sits too far forward. [tried]
- **Neither can say whether a track is good.** They hear edges, levels, balance, loops and drift. They cannot hear
  "hypnotic" against "boring", and two pieces he liked cannot place the line between enough change and too much.
- **Audio models were not run.** The workspace cannot reach the host where open model weights live, and hosted audio models
  need an account that is his. Published tests say most audio language models score near chance on fine listening. [read]
- **A surprise in the score:** proof 01's "too riffy" lead had only two notes. By the numbers, what made it riffy was that
  it sat about 4 dB louder against the mix than in proof 02 and that its changes arrived at once. Note count did not differ much.
- **What would move this furthest:** reference tracks he owns (section 7), and verdicts on pieces he does not like.

## 2. What he said, turned into things to check

| His words | Checkable reading | Proof 01 | Proof 02 |
|---|---|---|---|
| "very noticeable change", transitions "eased in and out and blended" | hard edges: bar lines where the 24-band level shape jumps more than 3x the track's usual bar-to-bar change | 13 | 0 |
| lead "too riffy", "more subtle" | level of the plucked midrange voice against the whole mix | -15.1 dB | -18.9 dB |
| "you could just have it change a little bit less often" | share of turns in the score that change something | 56% | 20% |
| "It was maybe every minute that the lead shifted" | the score has the lead's pattern changing at phrases 8, 12 and 16, which is 58 s apart | 3 changes, at once | 1 change, over 32 bars |
| "sculpted low end guy" | taste, not a fault he found; low-end numbers are recorded, no limit can be set from them yet | see 5 | see 5 |
| "just the right mix of novelty and sameness" | change 1 bar apart against change 32 bars apart | 0.57 / 5.15 dB | 0.66 / 4.30 dB |

He called 02 "awesome" with "little tweaks": more "textures" on top ("sauce"). No measure for that layer exists yet (section 8).

## 3. What published sources say, in checkable terms [read]

Seventeen claims a helper collected, each with how a program could check it. Sources are named, no links.

**Sameness and change**
1. Loops repeat almost unchanged; development is timbre and density, not new notes. (Courtney, Univ. Melbourne MFA thesis on
   cell-based repetition in techno, 2020; Garcia, "On and On", Music Theory Online, 2005). Check: bar-to-bar similarity stays high while brightness and layer count drift.
2. Slow movement sits mostly in cycles of 11 to 50 seconds. (Courtney). Check: share of band-level movement in that range. Both proofs: 5 to 9%, most of their movement is slower than 50 s. [tried]
3. Tracks need length, 5 to 10 minutes; Rødhåd records about seven so the sound can evolve. (Courtney; XLR8R, "In the Studio: Rødhåd").
4. Obvious build-ups are left out. (Truants, "Q&A: Mike Parker", 2017). Check: no risers; cap on the jump at any boundary.
5. Changes land on multiples of four bars; 16-bar sections. (Garcia; Native Instruments blog, "How to make techno").
6. Liking peaks at middling complexity: 50 of 57 studies fit an inverted U. (Chmiel and Schubert review, 2017; Agres et al., Frontiers in Psychology, 2017, on trance chord loops).

**Low end**
7. Rumble is the kick through a fully wet reverb, filtered near 97 Hz, pumping off the beat, mono below 120 Hz. (MusicRadar, "Create a rumbling techno kick in 10 easy steps"). Check: the 30 to 120 Hz envelope swells between kicks; no side energy below 120 Hz.
8. Bass mostly below 70 Hz on one note, short kick decay, kick tuned to the bass. (Sound on Sound, Mike Senior Q&A, 2015; Courtney; XLR8R Rødhåd).
9. Inaudible 8 to 37 Hz energy raised crowd movement by 11.8%. (Cameron et al., Current Biology, 2022).

**Melody and leads**
10. No melodies, vocals, strings or pianos; static harmony, sometimes two notes in eight bars; the main line moves by timbre. (Bandcamp Daily hi-fi techno list; Courtney; Truants). Check: at most three pitch classes per 8 bars.

**Texture and space**
11. Atmosphere is the starting point and sits in foreground, middle and background layers. (Mixmag Italia, Luigi Tozzi interview; RA review of Voices From The Lake; Orb Mag, Claudio PRC interview).

**Entries, exits and blends**
12. Sounds arrive slowly; Neel: "maybe it only fully appears two minutes later." (Dancewax, Neel interview, 2026). Check: rise time of 16 bars or more for non-drum layers.
13. Tracks stay sparse so DJs can layer three or four; Parker may omit a hi-hat for that. (Truants; The Skinny, "Rødhåd: Layer by Layer").
14. DJ blends run 8 to 16 bars per EQ band with a bass swap. (Crossfader, "3 Ways To Mix Techno"; Native Instruments).

**Rhythm against the bar**
15. Loops of unequal length realign at their least common multiple; dotted eighth against quarter is commonest. (Ableton, Making Music; Courtney).
16. Medium syncopation gives the strongest urge to move. (Witek et al., PLOS ONE, 2014; Vuust et al.).
17. Tempo 125 to 140 for techno generally. (Native Instruments; Courtney).

**Where sources disagree:** Butler ("Turning the Beat Around", 2001) calls loops against the bar "relatively rare" in dance
music while Ableton and Courtney teach it. Madison and Schiölde (2017) found liking rose with repeated listening at every
complexity level, against the inverted U. Attack Magazine's "hypnotic techno" walkthroughs contain no polymetre or slow automation.

**Not found:** no artist gives a number of bars before something changes. No lane artist discusses rumble, mono sub or
polymetre in an interview; the low-end numbers come from general techno tutorials. No study measures repetition, novelty or
timbre change in techno audio. So the thresholds have to come from his ears and from reference tracks, not from the literature.

## 4. Can a model listen? What was tried [tried]

Ground truth used: the two scores (every move and when), the engine's own level meters in `heard`, and his verdicts.

**A. Measurement (`kit/listen.py`, numpy and ffmpeg only, 15 to 30 s per track).** Finds the beat from the audio, cuts the
track into bars and sixteenths and 24 bands.
- Tempo: 132.05 against a true 132. Heard.
- A loop running against the bar: heard the 12-step loop in both proofs; the control with no such loop reads "none". The quiet 7-step percussion in proof 02 was not heard this way.
- Hard edges: 13 in proof 01, of which 9 sit on an 8-bar line where the score has moves; 0 in proof 02. Of proof 01's 19
  phrase lines with moves, about half read as hard edges; the rest are small enough to fall under the threshold.
- Key note of the sub: 44 to 48 Hz, the score's key is F (43.7 Hz). Roughly heard.
- Low end mono: 0.99 in all three.
- What it got wrong at first: comparing bars step by step made every bar look different, because a 12-step loop shifts
  against the bar. Comparing only band levels per bar fixed that. The first pitch tracker picked kick and pad partials and was dropped.

**B. A detector for the plucked voice (`kit/experimental/voice.py`, a helper built it, tuned on proof 01 only, then frozen).**
- Level against the mix: within about 1 dB of the engine's meter while the voice is fully in (proof 01: -15.1 against -15.1; proof 02: -18.9 against -19.2). Usable.
- Floor: with no voice playing it still reads about -23.5 dB, so fades in and out are invisible to it. A kick dropout reads as the voice getting louder.
- Pattern changes: on proof 01 it caught the changes at phrases 8 and 16, missed 12 and raised five false alarms. Frozen, on proof 02
  it fired about 15 pitch events on a voice that plays one note, and classed an eased change as abrupt. Not usable. The score knows these exactly, so check them on the score.
- Note names from audio are unreliable beyond "mostly F".

**C. A vision model reading spectrogram pictures, blind (`kit/spectro.py` draws them).** A fresh model got ten pictures
(overview and four 30-second zooms per track), labelled X and Y, no score, no verdicts, nothing else.
- Asked which track was faulted for a prominent lead and abrupt changes: it chose correctly, 85% confidence, on three
  grounds: vertical edges on 8-bar lines against wedges and tapers; the mid figure as bright dots against dim lines; the lead gaining harmonics up to 6 kHz in one bar at 189 s.
- It listed proof 01's sudden changes at 30, 44, 73, 88, 102, 131, 174.5, 189, 233, 247.5 and 277 s. All eleven are phrase lines with moves in the score.
- It found the kick break (174.5 to 189 s) and saw none in proof 02. Correct.
- It noticed a pulse about every 0.8 s in proof 02 near 1.8 kHz. The 7-step percussion cycle is 0.795 s. It called it a line, not percussion.
- It said itself what it cannot judge: loudness balance and masking, timbre quality, stereo and depth, micro-timing, exact pitches, ducking depth, and whether repetition feels hypnotic or boring.
- One run, one pair of tracks. It should be repeated on pairs where the answer is less obvious.

**D. An open audio-and-text model (LAION CLAP, music checkpoint; `kit/clap_listen.py` is ready).** Not run: the workspace
is not allowed to reach the host where the weights are stored. A note-transcription model that ships its weights in its package did not install on this Python.

**E. Audio language models (Gemini, GPT audio, Qwen, Audio Flamingo and others).** Not run: hosted ones are outside services
and need an account; open ones need a large graphics card. What a helper read about them:
- MusicListenBench: humans 87%, Gemini 2.5 Pro 74%, most open models and both GPT audio models 49 to 54% against a 50% floor.
- Text-only models reach 56% on one music benchmark, so some of what looks like listening is guessing from the question.
- Specialist tools beat them on anything measurable (beat tracking 88 against 24; note transcription 75% against 20%).
- Every documented audio encoder takes 16 kHz mono: nothing above 8 kHz, no stereo. No study covers techno, low end or change over 5 to 15 minutes.
- Claude takes no audio at all; it listens through numbers and pictures, which is what A to C are.
- If one is tried later [idea]: give it the same blind X and Y test, plus a silent file and a swapped file as controls.

## 5. Numbers for the two proofs and a control [tried]

Full tables: `results/proof-01.txt`, `results/proof-02.txt`, `results/control-handmade.txt` (and `.json`).
The control is the proof thread's hand-made test score rendered with the proof 02 engine. Nobody judged it; it is there to see that numbers move.

| Measure | Proof 01 | Proof 02 | Control |
|---|---|---|---|
| Hard edges | 13 | 0 | 3 |
| Plucked voice against the mix (audio) | -15.1 dB | -18.9 dB | -19.2 dB |
| Lead against the mix (engine meters) | -15.1 dB | -19.2 dB | no meters |
| Share of turns that change something | 0.56 | 0.20 | 0.18 |
| Shortest glide, phrases | 0 | 2 | 2 |
| Change 1 bar apart / 32 bars apart | 0.57 / 5.15 dB | 0.66 / 4.30 dB | 0.56 / 3.90 dB |
| Mid band (350 Hz to 1.4 kHz) share of the mix | -15.5 dB | -20.6 dB | -17.3 dB |
| Sub falls inside one beat by | 12.0 dB | 9.8 dB | 9.6 dB |
| Sub level wobble, bar to bar | 0.74 dB | 0.28 dB | 0.38 dB |
| Sub minus low-mid | 8.5 dB | 8.3 dB | 8.2 dB |
| Mono below 150 Hz | 0.997 | 0.993 | 0.989 |
| Movement in 11 to 50 s cycles | 9% | 5% | 5% |

Low end, described: in all three the sub follows the kick and decays through the beat. There is no second swell between
kicks, which is what the tutorial rumble (claim 7) would show. Proof 02's sub stays fuller between kicks than 01's. He faulted neither. [tried, no verdict to check against]

## 6. Proposed checks for the grader and the verifier

`kit/proposed_checks.py track [--score score.json]` runs all of them and prints PASS, FLAG or INFO with the basis of each limit.
It changes nothing. `verify.js` belongs to the swarm proof thread; these are offered to it.

**On the score (exact, cheap, could go into the room or verify.js):**
1. Every move glides over at least 2 phrases. Protocol 0.2 already enforces this; keep it as a hard rule. Basis: verdict 01.
2. At most about a third of turns change something (01: 56%, 02: 20%). Basis: verdicts, provisional.
3. Lead against the mix by the engine's meters no louder than -17 dB while the kick is in (01: -15.1, 02: -19.2). Basis: verdicts, provisional.
4. Lead note or loop-length changes: count them and require each to glide. A limit on how many needs more verdicts.
5. [idea] At most three pitch classes in the lead per 8 bars (claim 10). Both proofs already pass.

**On the audio (works on any file, including reference tracks and other people's swarms):**
6. Hard edges: at most 2 per track (01: 13, 02: 0). Finer than today's five-band loudness step: it catches a filter opening in one bar even when loudness barely moves (189 s in proof 01). Basis: verdict 01.
7. Plucked voice against the mix no louder than -17 dB, read as plus or minus 2 dB. Basis: verdicts, provisional.
8. Mono below 150 Hz at least 0.95. Basis: sources.
9. Tempo steady, 120 to 140. Basis: sources.
10. Recorded with no limit yet: change 1 and 32 bars apart, sub shape inside the beat, sub wobble, mid-band share, loop against the bar, share of movement in 11 to 50 s cycles.

**A second ear for spot checks [idea]:** the blind picture test (4C) as a routine: render pictures of a new piece beside a
piece he liked, ask a fresh model which has abrupt changes or a forward lead, and only bother him when the pictures and the numbers disagree.

**What these checks are not:** a quality score. A track can pass all of them and be dull. They are a floor built from
what he faulted once. Limits 2, 3, 6 and 7 sit between two pieces, so the next few verdicts may move them.

## 7. What is needed from him

- **Reference tracks he owns, as audio files, 5 to 10 of them.** Then every number in section 5 gets a band from real music in place of a line between two proofs. Tracks the sources name [read]: Voices From The Lake "S.T. (VFTL Rework)", "Circe", "Vega"; Donato Dozzy and Brando Lupi "Destination Eskimo"; Acronym "River Red Gum"; Rrose "Waterfall"; Mike Parker "Subterranean Liquid", "Drain Hum"; Abdulla Rashim "Asayita 1", "Weldiya 1"; Wata Igarashi "Night", "Tunneling"; Rødhåd "Escape"; Donato Dozzy "Ritmica"; Cio D'Or "Goldbrokat (Donato Dozzy Techno Rmx)". His own picks matter more than this list.
- **Verdicts on pieces he likes less.** The divergence round will produce some; each verdict record makes a limit firmer.
- **For the audio models, either:** the workspace allowed to reach the model host (a network setting), or his own account with a hosted audio model. Low priority given 4E.

## 8. Open, for the next stretch

- A measure for the texture layer he asked for after proof 02 ("sauce"): a non-percussive bed present in most bars, and how it sits against the mix.
- Run the checks on the mix prototype and the direction sketches when they exist, and send the tables to their threads.
- Novelty against sameness needs a band, not a number: wait for references, then fit.
- Does the rumble want a swell between kicks? Render one variant and ask him; do not decide it from a tutorial.
- Repeat the blind picture test on closer pairs, and try pictures of single stems.
- Kick and bass: is the kick tuned to the bass note (claim 8)? Measurable from the stems the engine can render.

---

# Second pass: Swarm mix 01 and his third verdict (Dec 13, 2026, about 05:10 UTC)

His answer on reference tracks (Dec 13, 04:48 UTC): no tracks. In his words: "it's also like what sounds good to me. So maybe
we can just use the eval loop we have going anyway for like the music that we're making ourselves", web reading on what people
say, and "all the audio analysis on our own music". So section 7's ask is withdrawn: limits come from his verdicts on our own pieces.
The verdict is saved word for word in `4aio-swarm-proof/verdicts/2026-12-13-mix-01.md` (not my file).

## 9. What he faulted in mix 01, and where it is in the score [tried, read from the four scores in `mix-01/runs/`]

**"The kind of whooshing effect throughout ... used way too often ... you don't need it in order to like mix into the next song ... the mix on the effect was way too loud"**
I take the whoosh to be the texture part's three noise-band kinds: air (a breathing band), tide (climbs and falls over 8 bars), swell (rises over 4 bars and lets go). He did not name the part; this is my reading, and the pictures agree (section 10).
- A moving sweep (tide or swell) sounds in 45% of the mix's 62 phrases; some noise band in 71%. Only Cut glass has no moving sweep.
- That is about 36 separate cycles in 15 minutes: Liquid layers 10 tide arches, Sand plate about 12 risers then 5 arches, Night window 9 arches. His measure: "you use it like a couple times and then don't reuse it".
- Every track fades in on the air texture at its phrase 0, so all 3 blends open on a noise band.
- Level by the engine's meters: texture sits 12.5 to 16 dB under the mix, which is 0.6 to 5.7 dB louder than the lead in every track. Loudest phrase: 5.9 dB under the mix, in Sand plate's break with the kick out and the swell running.
- Other whoosh-like things, smaller: each track's one filter close and reopen, and two whispered voice lines. I did not count them.

**"you're like changing the pattern as you're fading it in ... the pattern needs to stay consistent"**
Two things in the build fit these words. I cannot tell from his words which he heard; both may be true.
- A. Inside a track: 4 changes to the lead's notes or loop length while it can be heard (Liquid layers phrase 10, Sand plate 13, Night window 10 and 12), each gliding over 2 phrases. The engine cannot blend two patterns, so during a glide every note picks the old or the new pattern at random, the new one more often as it goes (`pick` in `mix-01/src/audio.js`). For 29 seconds each time the pattern is a shuffle of two. With a loop-length change the rhythm itself jumps about. 8 phrases of this in the mix, just under 2 minutes.
- B. Across a blend: in all 3 blends the outgoing and the incoming lead play different patterns together for up to six phrases, and in the second blend the outgoing lead is still changing its loop. The mixer fades the top ends across; nothing keeps two leads apart.
- Against A being the whole story: proof 02 has one such change (loop 16 to 12 steps over 4 phrases), and he called it awesome. Its lead was quieter (19 dB under the mix; the mix's leads are 16 to 18.5 under) and there was no blend.

## 10. Could the listening tools hear it? [tried]

- **First-pass checks, run on the mix as they were** (`results/mix-01-first-pass-checks.txt`): the sudden-change check fired 54 times (limit 2). By time: 23 sit on the 11 voice lines, 14 in Sand plate's swell stretch, 16 in Night window's tide stretch, 1 elsewhere, 0 on a phrase line where players moved. So it heard the whoosh without knowing what it was, and it also fired on the voice, which he did not fault. The lead read 16.5 dB under the mix (limit 17). Nothing in the first pass looked at lead patterns or at effects, so on its own it would have said "too many sudden changes" and pointed at the wrong thing half the time.
- **A sweep detector that needs no score** (`kit/sweep.py`, new): keeps the quietest fifth of each bar at every frequency (the sustained layer) and measures how far its centre moves inside a phrase. Phrases where it moves more than half an octave: 41 of 62 in the mix, 1 of 20 in proof 01, 1 of 32 in proof 02. Against the score's sweep phrases it separates with AUC 0.82. It also fires on the slow air texture and on Cut glass's middle, so it reads "something sustained is moving", not strictly "whoosh". Tuned and tested on this one mix.
- **Picture reading by a model** (twelve spectrogram pictures, 4 quarters and 8 one-minute close-ups): the reader reported that the note with his two criticisms was in its starting context, so its open guess does not count as blind. Its specific findings can still be checked against the score:
  - Sweeps: arches every 8 bars at 150 to 258 s and 745 to 841 s, risers every 4 bars cut on a bar line at 372 to 458 s. The score has tide at 8 bars from about 160 to 291 s and 742 to 844 s, swell at 4 bars from about 378 to 480 s. Right kind, right period, right places. It counted 27 cycles to the score's 36 (it missed the 5 under a blend) and put a sweep in 50 to 55% of the piece (score: 45%).
  - Voice: it listed 11 voice events; the schedule has 11, each within about a second.
  - Kick out at 350 to 378 s: the score has it at 335 to 378 s.
  - Handovers: it placed two of three inside the true windows and one wrong.
  - Lead patterns: it said it could not see them (a sixteenth note is 3 pixels) and that it could not judge whether the effect was too loud. Both honest.
- **So:** the whoosh can be heard three ways (score, sweep detector, pictures). The lead problem can only be seen in the score. "Too loud" comes from the engine's meters, not from audio.

## 11. Proposed checks from verdict 03 (`kit/verdict03_checks.py`, results in `results/mix-01-verdict-03-checks.txt`)

Reads scores, changes nothing. The mix thread owns the engine, the mixer and the briefs these would change; the swarm proof thread owns verify.js.
1. Moving noise sweep sounds in at most a quarter of the phrases (mix: 45%). Provisional.
2. At most about 4 sweep cycles in a mix (mix: 36). From "a couple times and then don't reuse it".
3. No incoming track opens on a noise band during a blend (mix: 3 of 3). From "let the next song speak for itself".
4. Texture no louder than the lead (mix: +0.6 to +5.7 dB) and at least 18 dB under the mix (mix: 12.5 to 16). The second number is a guess: there is no piece yet where he heard the texture and liked its level.
5. Lead notes and loop length are set while the lead is silent and not changed while it is heard (mix: 4 changes). His words say none; proof 02 had one and passed his ears, so treat one quiet change per track as unsettled.
6. No blend with two different lead patterns sounding at once (mix: 3 of 3). Unsettled in the same way.
Also: run the sudden-change check on the music before the voice is laid on, or it counts every spoken line.

Ideas for the builders, untested [idea]: let the texture default to the kinds that do not sweep (dust, metal, choir) and make tide and swell a rare move; keep the texture out of the first phrases of an incoming track; hold an incoming lead back until the outgoing top end is gone; for a pattern change, cross-fade two copies of the lead in place of the per-note shuffle.

## 12. Where the limits stand after three verdicts

| Measure | Proof 01 | Proof 02 | Mix 01 | What his words support |
|---|---|---|---|---|
| Sudden changes in the music | 13, faulted | 0 | 31 without the voice, 30 of them in sweep stretches, faulted as the whoosh | near 0; limit of 2 still fits |
| Lead against the mix (engine) | -15.1, faulted | -19.2 | -16.3 to -18.5, level not mentioned | the line moves from -17 to about -16; weak, silence is not approval |
| Share of turns that change something | 56%, faulted | 20% | 21 to 30% per track, not mentioned | under about a third still fits |
| Lead pattern changes while heard | 3, instant, faulted | 1, glided, fine | 4 glided plus 3 blends with two patterns, faulted | fewer than the mix; whether 1 is fine depends on level and blends |
| Moving sweep share / cycles | none | none | 45% / 36, faulted | "a couple times" |
| Texture against the lead | no texture | no texture | +0.6 to +5.7 dB, faulted | under the lead; how far is unknown |
| Low end | not faulted | not faulted | not mentioned | still no limit |

What three verdicts cannot settle: the lower edge of anything. Every limit so far is a ceiling drawn under something he faulted. Nothing he has heard was too still, too quiet or too empty, so "enough novelty" has no number.

## 13. More reading, on his suggestion [read by me as extracts from stored copies of each page]

- MusicRadar, "The top 10 dance music production clichés" (Tim Cant, 2013) lists white noise risers as cliché number 9.
- DJ TechTools, "5 Bad Habits That Experienced DJs Grow Out Of" (Dan White, 2018): "doing the same style of effect over and over in the same set can be just as bad", most noticeable with filter sweeps.
- MusicRadar, "Less is more: the beginner's guide to minimal dance music" (Future Music, 2020): tracks "take a single loop or riff and run with them for four, six or even ten or more minutes" and give "the illusion that nothing is changing while making subtle, often nearly imperceptible changes to the sounds".
- With claims 1, 4 and 10 from the first pass (loops repeat almost unchanged; obvious build-ups left out; the line moves by timbre, not notes), the reading would have predicted both faults. None of these were checks in the first pass. They are now (section 11).

## 14. Open after the second pass

- Which lead reading he heard (A, B or both). The cheapest test is the next mix: fix both and see whether the complaint goes.
- A liked texture level. The next piece with a quieter, rarer texture gives the first one.
- The four sound sketches in `map-of-directions/sound` and the live room's recorded session have not been run through the checks; he has given no verdict on their sound to compare with ("I dig the music for the most part" on the live room).
- A truly blind picture test needs a reader started without this project's notes.

---

# Third pass: Swarm mix 02 and his fourth verdict (Dec 15, 2026, about 03:30 UTC)

His words on mix 02 (Dec 15, 03:02 UTC): "In mix 2 I'm still hearing a lot of the hissing whooshing effect. Let's maybe make that effect
more interesting than just white noise then we can see how much is right. And the transitions on things like the hi hat are still weird
where the pattern is changing as it fades in. Don't mess with the pattern as you're fading it in. Patterns stay consistent."

**What this did to my checks.** Mix 02 passed all six checks from section 11 (the mix thread ran them: `mix-02/checks/research-checks-on-mix02.txt`)
and he still heard both faults. The checks were right about what they looked at and looked at too little: section 9 named the texture part
as the whoosh and only the lead as the pattern. Both readings were too narrow. Lesson for every later check: write it for the fault
("plain noise in the top end", "a pattern that changes while heard"), not for the one part where the fault was first found.

## 15. What still hisses in mix 02 [tried: stems rendered from the four mix-02 scores through a scratch copy of its engine and mixer]

Every source of noise in the engine is the same thing: white noise through one filter. Four are left in mix 02.

1. **The hiss bed** (`space.noise`, "air and hiss bed" in the protocol; it starts at 1 in every score since proof 01 and no player in
   mix 01 or 02 ever moved it). It sounds in 62 of 62 phrases. Between hits it is the whole top end: the floor of the 2 to 6 kHz band
   in the full mix is -57 dB, the bed alone is -59, everything else together -72. In 28 of 62 phrases the bed is within 5 dB of
   everything in that band (the opening, the ends of tracks, the blends before the new hats are up, the tail).
   It is ducked by the kick twice (its own 60% and the bus pump), so it swells about 10 dB after every kick: a hiss that breathes
   four times a bar. Each track's filter close and reopen sweeps it too (4 times in the mix).
2. **The whispered voice.** One whispered line (mix phrase 20) and three lines with a whisper under the voice (9, 38, 60). The whisper
   is noise through the vowel filters. Phrase 20 lifts the 2 to 6 kHz band 14 dB over the same phrase without the voice, phrase 9 by 10,
   phrase 60 by 18. These are the loudest noise events in the mix. They were the same in mix 01.
3. **The hi-hats.** By construction three parts white noise to one part of two square waves (`hs = rnd * 0.75 + metal * 0.3`).
   Once in, they are the loudest thing above 6 kHz by 20 dB. At each breakdown the filter closes on them and reopens over two phrases
   as the open hat arrives: the 2 to 6 kHz band jumps 8 to 12 dB in one phrase at mix phrases 11, 26, 40 and 55. That is a noise riser in
   all but name, four times.
4. **Reverb of the three above.** Bed and hats both feed the room.

What I cannot say: which of these he means. The bed and the hats were both in proof 02 at about the same level, and he called that
awesome. One measure does line up with all four verdicts, weakly: the floor of the 2 to 6 kHz band between hits, against the whole mix
(`kit/hiss.py`): proof 01 -43.1 dB, proof 02 -44.3 (neither faulted for hiss), mix 02 -41.6 ("a lot of"), mix 01 -38.1 ("a little too
much ... way too loud"). The gap between liked and faulted is under 3 dB and the files went through an MP3 encode, so treat about -43 as
a first guess at a ceiling, not a finding. The beat pump of that floor is 10 to 13 dB in all four pieces, so the pump alone is not it.

His own proposal fits what the code shows: all of it is "just white noise", so make the noise itself more interesting, then find the dose.

## 16. Patterns that change while a part is heard, every part [tried: `kit/pattern_hold.py` on the scores]

The engine shuffles old and new settings per hit during any glide of a pattern setting (section 9, A). That holds for hats (density,
open), perc (hits, rotate, length; also timbre and decay), bass (motion, note) and line (steps, length). Mix 02 froze only the line.
The other six parts in mix 02 are the mix 01 recording, replayed move for move, so their pattern changes are the same ones.

- **Hats, the part he named.** In all four tracks the hats start fading in at phrase 2 and do not settle until about phrase 12
  (from -79 dB to about -24). Inside that climb the pattern is changed: eighths to sixteenths at phrase 8 (three tracks), then the open
  hat added at phrase 10 or 11 (all four). Each change is two phrases, 29 seconds, of hits picked at random from the old and the new
  pattern. 7 of the hats' 9 pattern changes fall in the climb; the other 2 take the open hat away again while the track is being mixed out.
- **Whole mix:** 9 pattern changes while a part is fading in (hats 7, perc 1, bass 1), 11 more while heard at a settled level
  (perc 8, hats 2, bass 1), 7 while silent. Added up over parts, 50 phrases of shuffled pattern, 20 of them hats. Line: 0.
- **Proof 02, which he liked, has 3 of the same** (line loop length, hats eighths to sixteenths, open hat), each glided over 4 phrases, not 2,
  with the hats 3 dB quieter. So a count cannot separate liked from faulted here. His words now do: "Patterns stay consistent."
  I take that as the rule: no pattern change while a part is fading in (limit 0), and the 11 settled-level changes are unsettled until
  he hears a mix without the others.

## 17. For the next mix (the mix thread owns the engine, room, mixer and briefs; nothing of theirs was changed) [ideas, untested]

Short version for the builders is in `FOR-THE-NEXT-MIX.md` beside this file.
- Patterns: give hats, perc and bass the rule the line got in mix 02. Pattern settings are chosen while the part is silent and refused
  once it starts to fade in. A build then happens by level and tone only, or by a second layer that has its own fixed pattern and fades in
  under the first (sixteenths under eighths, an open hat as its own voice). Layers, not edits. This cannot be done by replaying the
  mix 01 recording: the recorded hats, perc and bass moves are the fault.
- Noise: take the bed to 0 by default; build any noise texture from something with character (the track's own pad or line frozen in the
  room, grains, a resonated source) and let it be one of the textures a player can choose, not a floor under everything. Hats: more
  metal, less noise. Whisper: voiced lines only, or the whisper far lower.
- Dose: he said "then we can see how much is right". One mix can answer it if the four tracks carry four doses of the new texture
  (none, a little, medium, more) and the page says which is which. That gives the first lower edge any limit has had.
- Checks to run before he hears it: `kit/pattern_hold.py` on the new scores (fading in must be 0) and `kit/hiss.py` on the audio
  before the voice is added (floor against the mix; aim at or under proof 02's -44).

## 18. More reading [read by me as model-made extracts of each page]

- Sound On Sound, "Practical Cymbal Synthesis" (Gordon Reid, Synth Secrets, July 2002): a patch where "much of the body of the sound
  comprises noise" did not sound like a cymbal; "multiple pairs of modulated square-wave oscillators" give the metallic timbre; the
  TR-808 uses "six square-wave oscillators tuned enharmonically". Our hats are two square waves under three times as much noise.
- MusicRadar, "How to create an ambient techno atmosphere" (Sara Simms, Dec 6, 2023): the atmosphere is made from the track's own parts
  (a vocal, synth or percussion loop) through a frozen long reverb, re-recorded, then given a rhythmic volume shape, filtered and pushed
  back. Not from a noise generator.

## 19. Where the limits stand after four verdicts

| Measure | Proof 01 | Proof 02 | Mix 01 | Mix 02 | Limit now |
|---|---|---|---|---|---|
| Hiss floor, 2 to 6 kHz between hits, against the mix | -43.1 | -44.3 | -38.1, faulted | -41.6, faulted | about -43, weak |
| Pattern changes while a part fades in, all parts | 3 | 3 | 9 | 9, faulted | 0, from his words |
| Pattern changes at a settled level, all parts | 10 | 2 | 15 | 11 | unsettled |
| Phrases of shuffled pattern, all parts | 17 | 20 (of 32) | 58 (of 80) | 50 (of 80) | as low as the rule above makes it |
Rows from section 12 stand. The lead rows there are now a special case of the pattern rows here.

## 20. Open after the third pass
- Which noise source he hears most. The next mix removes or changes all four, so his next verdict cannot tell them apart either, unless the dose idea is used.
- Nobody on this side has heard anything. Stems are from a scratch copy of the engine with a solo switch added; the copy is gone with the session, `kit/experimental/stems.js` says how it was made.
- The floor measure wants a version that does not need an MP3 in the way: run it on the mixer's wav.
