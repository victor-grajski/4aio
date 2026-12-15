# Building the mix page

You are building the player page for a 15 minute audiovisual techno mix made by four swarms of agents.
Everything is in /home/user/swarm3/. Plain Node.js v22, no packages, no network, no browser (never start or
install one). Write new files only under /home/user/swarm3/mixpage/ ; change nothing else.

## What exists (read these first, in this order)

- `tpl/index02.html`: the page of the previous round (one track, one painter). The new page keeps its look
  (CSS variables, fonts, dark theme, transport, sections) and its way of playing: an `<audio>` element is
  the clock, a canvas is painted from baked meters at most 30 times a second, the canvas size drops when
  frames get slow, `prefers-reduced-motion` sets the painter's `calm` flag.
- `smoke.js`: the stub-DOM smoke test used for that page. You write the same kind of test for the new page.
- `PAINTER.md`: the painter contract. Four painters exist: `src/paint.js` (track a, "Liquid layers"),
  `runs/b/paint.js` ("Sand plate"), `runs/c/paint.js` ("Cut glass"), `runs/d/paint.js` ("Night window").
  In Node each is `require`d; in a browser each sets `self.SWPaint` and needs `self.SW` (from
  `src/protocol.js`) loaded first. `Painter.dataFrom(score, baked)`, `new Painter(W, H, data)`,
  `draw(outRGBA, tSecondsFromTrackStart, fade)`, a `calm` property.
- `bake.js`: `bake(score, 48000)` returns `{ L, R, reports, eng, baked: { fps: 30, nm, scale, meters } }`.
- `mix.js` and `MIXER.md`: the sound mixer. `mixTracks(scoresOrRendered, { phrasesPerTrack: 20, overlap: 6,
  q, ids })` returns `{ L, R, report }`. It accepts already rendered `{ L, R, eng }` objects, so bake each
  track once and pass the result on (do not render twice). `render.js` has `writeWav`.
- `runs/<id>/score.json` (score with `events`, `heard`, `direction`, `dialect`, `sees`, `mix`, `key`),
  `runs/<id>/direction.json`, `runs/<id>/timing.json`. Tracks a and b are finished. Tracks c and d are
  being played while you work: if `runs/c/score.json` or `runs/d/score.json` does not exist when you need
  it, use `test20.json` as a stand-in for that track's score (with the real painter), and print a loud
  warning in the build output naming the stand-in. The build must work unchanged when the real files appear.
- `voice/lines.json` and `voice/lines/*.wav`: 16 spoken lines (text and seconds). The schedule of where
  they fall in the mix does not exist yet; see "voice" below.

## The mix in time

One clock: 132 BPM, a phrase is 8 bars = 698181.818 samples at 48 kHz = 14.5454 s. Four tracks of 20
phrases, each starting 14 mix phrases after the previous one, so tracks overlap for 6 phrases:
track k (0..3) covers mix phrases 14k to 14k+19; the mix is 62 phrases (901.8 s) plus a 9 s tail.
Use the numbers in the mixer's report (`tracks[].startSample`, `seconds`) rather than recomputing.

## What to build

1. `mixpage/blend.js` (UMD: Node `module.exports`, browser `self.SWBlend`): the picture blend, used by both
   the page and the test, with no DOM in it.
   `new Blend(W, H, decks)` where `decks` is an array of `{ painter, start, end }` (seconds in mix time;
   painters are already constructed at W×H). `blend.draw(out, tMix, frameIndex, fade)` fills an RGBA
   buffer. Outside overlaps it calls the one live painter with `t = tMix - start`. Inside an overlap of
   decks A (outgoing) and B (incoming) it keeps one buffer per deck, redraws only ONE of the two painters
   per call (alternating on `frameIndex` parity, so each runs at half rate; both on the very first call),
   and composites per pixel `out = A + (B - A) * m`, where
   `m = smoothstep(clamp((w * (1 + soft) - n(x, y)) / soft, 0, 1))`, `soft = 0.35`,
   `w = smoothstep(u)`, `u` = position through the overlap 0..1, and `n(x, y)` in 0..1 is a fixed, soft,
   low-frequency value noise (features around a quarter of the picture width, bilinear or smoother,
   precomputed once per size as a Float32Array; seeded, so Node and browser agree). The incoming picture
   so emerges in soft patches that grow until they cover everything; nothing may flash or jump. The mask
   must be exactly 0 everywhere at u = 0 and exactly 1 everywhere at u = 1. It must be stateless in the
   sense that matters to the eye: seeking to any time and drawing two consecutive frames gives a correct
   picture (both deck buffers valid) from the second frame on at the latest.
2. `mixpage/build.js`: `cd /home/user/swarm3 && node mixpage/build.js` writes the whole page into
   `mixpage/out/`:
   - `index.html`, `protocol.js` (copy of src/protocol.js), `blend.js`, `paint-a.js` .. `paint-d.js`
     (copies; check each still works when loaded by a plain script tag: the `require` of protocol.js must
     only happen in Node), `data.json`, `mix.mp3`, and `mix.wav` + `mix-report.json` kept beside (not in)
     the page folder, in `mixpage/work/`.
   - Sound: bake the four tracks, mix with `mixTracks` (pass `q` from an optional `mixpage/config.json`,
     default 1), then, if `mixpage/voice-schedule.json` exists, call
     `require('../voicemix.js').addVoice(L, R, 48000, schedule)` (I am writing that file; it returns
     `{ L, R, placed: [...] }`; if the file `voicemix.js` or the schedule is missing, skip the voice and
     say so in the build output). Then write the wav and encode
     `ffmpeg -y -i mix.wav -codec:a libmp3lame -b:a 192k mix.mp3` (the page file must stay under 30 MB).
   - `data.json`: one object: `{ clock, phraseSeconds, phrasesPerTrack, overlap, totalPhrases, seconds,
     tracks: [{ id, name, line, sound, key, dialect, dialectWhy, sees, startPhrase, startSeconds, score,
     heard, timing: { roundMedianMs, roundMaxMs }, baked: { fps, nm, scale, meters: base64 } }],
     transitions (from the mixer report), mixBars (the report's per-bar levels, rounded, for a small level
     strip), voice: [{ t, seconds, text, mode, track, note }], text }`. `text` is the content of
     `mixpage/pagetext.json` if it exists (I write it), else `{}`. Keep data.json small: round numbers,
     no pretty printing.
   - The build prints a summary: seconds, peak, kneeShare, nonFinite, largest bar step, each transition's
     q and swap centre, file sizes, and any stand-in warnings.
3. `mixpage/template.html` → `index.html`: adapted from `tpl/index02.html`.
   - Title "Swarm mix 01". Head line and intro come from `data.text` (see below); the page must not
     contain the name of any AI model or AI company.
   - Scripts: `protocol.js`, `blend.js`, then for each painter `<script src="paint-x.js"></script>`
     followed by an inline script that pushes `self.SWPaint` into an array. `<audio id="au" src="mix.mp3"
     preload="metadata">`. `fetch('data.json')`.
   - Canvas 640×360 with the same size-drop rule (sizes 640×360, 480×270, 320×180; when the size changes,
     rebuild the four painters and the Blend). Construct painters lazily or up front, your call, but the
     page must start painting within a couple of seconds of load; painting a poster frame at a time in
     track 1's middle before play is fine. The final 9 s tail and the very start use the painter `fade`.
   - Under the canvas: transport (play/pause, clock mm:ss / total, a seek bar), the name of the track or
     blend now playing ("Sand plate" or "Liquid layers into Sand plate"), and a caption line that shows a
     spoken line's text softly (CSS opacity transition, no flashing) while it is being spoken and for two
     seconds after; empty otherwise.
   - A timeline of 62 columns: four bands stacked top to bottom, one per track, each band 8 thin rows (the
     parts), each band placed at its own start column (a staircase), a cell coloured when that part made a
     move in that phrase (as on the old page, with glide length shown as on the old page if that is
     simple), overlaps tinted, a playhead, click to seek; a voice row at the bottom with a mark for each
     spoken line. It must fit a 360 px wide phone without sideways scrolling of the whole page (the
     timeline itself may scroll sideways inside its box).
   - "Now": for the current mix phrase, each sounding track's name and what each of its agents did and
     said in that track phrase (the `note` of each event is the agent's own words; show moves first, holds
     dimmer), updating as it plays.
   - Per track, a collapsible block (`<details>`): direction name, picture line, sound line, key, the
     sound accent (dialect numbers and `dialectWhy`), what each part looks like in the picture (`sees`),
     and every move in order with its words.
   - Sections filled from `data.text`, each an array of paragraphs or list items of plain text, rendered
     with textContent (never innerHTML): `intro`, `how` (how the mix was made), `talk` (how the agents
     talk), `voice`, `checked`, `notHeard`, `weak`, `live`. If a key is missing the section is left out.
   - Footer as on the old page, plain.
   - No external requests except the fonts the old page already loads. Nothing in the page flashes.
4. `mixpage/smoke.js`: a stub-DOM test in the manner of `/home/user/swarm3/smoke.js`: loads the built
   page's scripts in a `vm` context with a fake document/canvas/audio/fetch, runs the page's start-up, then
   steps the fake audio clock to about 20 times across the whole mix (including inside all three overlaps
   and the tail), calls the paint function each time, and checks: no exception, the canvas received image
   data of the right size, the picture is not black in the middle of each track, the "now" and caption
   elements got text at the right times, and a seek lands on the right track. Print PASS/FAIL lines.
5. `mixpage/blendtest.js`: in Node, with the real painters and real baked data, draw at 480×270:
   (a) for each of the three overlaps, 12 stills evenly through it (plus one before and one after), saved
   as a contact sheet PNG `mixpage/work/blend-<n>.png` (use the PPM-plus-ffmpeg way `painttest.js` uses);
   (b) every frame at 30 fps for 20 s around the middle of each overlap and for the first and last 2 s of
   each overlap: report the largest frame-to-frame change in mean brightness (percent of full scale) and
   the average milliseconds per frame; limit 3% and 40 ms; (c) mask exactness at u = 0 and u = 1.
   Look at the three contact sheets with your Read tool and fix what is wrong (at most three rounds).

## Checks before you finish

`node mixpage/build.js`, `node mixpage/smoke.js`, `node mixpage/blendtest.js` all run clean. Report the
numbers. Say plainly what you could not check (you cannot hear, cannot watch motion, cannot open the page
in a real browser).

## Limits

Be economical: aim for about 60 tool calls or fewer. Work only in /home/user/swarm3/mixpage/. Install
nothing, start no browser, use no network. You cannot message the listener. If something seems to need
the owner's permission, do not do it; say so in your last message.
