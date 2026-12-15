# Map of directions: notes (thread "Directions map research")

> Private folder. Before any of it goes public, reword `NOTES.md` section 7, `prior-art.md`, `kit/BRIEF_PICTURE.md`, `kit/BRIEF_SOUND.md` and `page/notes.py`: they quote his invariant in his own words and name the audience research directly. His rule for public 4aio material is to describe the qualities (sameness, novelty, immersion) instead.


Written for the other projects (the mix, live, audience and bands, what makes it good) and for whoever picks this up next.
Information, not instructions. First pass finished Dec 13, 2026, about 01:30 UTC. Nothing was sent to an outside service.

How to read this: **[measured]** was computed here from the rendered files. **[stills]** means I looked at still frames or a
spectrogram picture and judged by eye. **[reasoned]** is an argument from how a thing is built. **[read]** came from a helper's web
reading through a summarising tool; check a figure at its page before building on it.
**Nobody has watched a clip in motion or heard a sound.** Every claim about what suits what is [reasoned] until he plays it.

The page with all samples: "Direction map 01" (https://claude.ai/artifact/6LCCToibTDSdBrWd194yGo). Proof 01 and 02 pages untouched.

## 1. Short version

- Fourteen agents ran side by side with a shared board (`board/`, one file each, everyone reads everyone). Eight sketched picture
  directions, four sketched sound dialects, one made a texture catalogue, one read prior art. The account's usage limit stopped
  eleven of them partway. Growth, Trails and the reading finished; six pictures and all sound are first drafts. I finished
  renders and measurements myself and made two repairs (section 7).
- **One shared arc makes everything interchangeable.** Four slow curves over 64 s (low, top, tex, tension; `kit/arc.py`). Every
  picture and sound reads only these. No picture was given a tempo. So any picture plays against any sound: 8 x 4 pairs. [measured:
  each clip's brightness, colour, detail and motion correlate with the curves, table in section 3]
- **The pictures diverged for real.** Two are places, one is a figure, five are fields. Grain spans 4 to 26 cycles across the
  width, pace (change over a quarter second) spans 0.011 to 0.072. [measured]
- **A figure or a place plus a field blends. Field on field crowds.** [stills, with scores in section 5]. The edge-survival
  score rates Liquid + Interference highest (two fields); by eye that still is the most crowded. The score cannot see crowding.
  The score also favours fine-grained pictures in general (Particles scores well with most), so read it with the stills.
- **Growth is the strongest single picture and the worst equal partner**: its fine detail covers whatever it meets (screen scores
  0.07 to 0.29). It works as a skin: shown only inside another picture's light (Growth inside Body). [stills]
- **Interference and Particles sit nearer a sensory limit than the rest.** Conservative flash count: at the worst second 12% of
  the frame (Interference) and 10% (Particles) has points swinging three or more times; the limit is a quarter of the frame.
  Interference is also fine parallel lines. The other six are at 1.3% or less. [measured, `kit/flash_check.py`]
- **Sound stayed close, as asked.** Four dialects at 128 to 134 BPM, each within about 4 dB of proof 02's band balance in the
  groove section, differing in how the low end is built. [measured]

## 2. The axes

Picture, named by hand: **material** (paint, waves, dust, light, tissue, concrete, stone, echo); **figure, field or place**;
**depth**; **order**; **made from** (one formula per pixel, or keeps state).
Picture, measured: **grain** (centre of the spatial spectrum, cycles per picture width), **pace** (mean change per pixel at lags
of 1/24 s, 0.25 s, 1 s, 4 s, 16 s), **brightness**, **colour** (Hasler-Susstrunk colourfulness), **hue spread**, **flicker**.
Not varied: **coupling**. All eight follow slow shared curves and ignore kick, bar and notes. One corner of a long axis
(the reading lays out seven steps: one signal makes both, shared data and modulators, sequencer triggers, audio-reactive
mapping, a human following by ear, rules with deliberate independence, picture makes sound). Ours is the second step.
Sound: **tempo**; **how the low end is built** (reverb rumble, rolling sixteenth sub, beating drone, three against four);
**what turns against the bar**; **top**; **texture material**; **space**.

## 3. Picture directions [measured from each 64 s clip at 640x360, 24 fps]

| Direction | material | kind | made from | brightness | colour | grain | change 0.25 s | change 16 s | wobble % | 3+ flashes share | status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Liquid (`v1_liquid`) | paint | field | keeps a small flow state | 0.123 | 0.295 | 15.2 | 0.0501 | 0.156 | 0.40 | 0.0014 | draft |
| Interference (`v2_interference`) | waves | field | one formula per pixel | 0.129 | 0.241 | 25.9 | 0.0725 | 0.133 | 0.57 | 0.1168 | draft |
| Particles (`v3_particles`) | dust | field you fly through | keeps 300,000 point positions | 0.115 | 0.062 | 19.9 | 0.0406 | 0.089 | 0.48 | 0.0972 | draft |
| Light and fog (`v4_lightfog`) | light | place | one formula per pixel | 0.312 | 0.224 | 4.0 | 0.0113 | 0.150 | 0.29 | 0.0000 | draft |
| Growth (`v5_growth`) | tissue | field | keeps a chemical simulation | 0.175 | 0.156 | 20.2 | 0.0474 | 0.132 | 0.26 | 0.0010 | finished by agent |
| Lattice (`v6_lattice`) | concrete | place | one formula per pixel | 0.140 | 0.185 | 11.4 | 0.0391 | 0.069 | 1.37 | 0.0067 | draft |
| Body (`v7_body`) | stone | figure | one formula per pixel | 0.153 | 0.206 | 5.9 | 0.0192 | 0.102 | 0.32 | 0.0007 | draft |
| Trails (`v8_trails`) | echo | field with a centre | keeps its last frame | 0.112 | 0.291 | 6.3 | 0.0292 | 0.154 | 0.25 | 0.0126 | finished by agent |

What each does with the texture and tension curves:

- **Liquid**: Poured paint on black glass. Pigment is carried by slow currents and folds into marbled ribbons with wet, darkened edges. The nearest relative of the proof 02 picture, pushed toward bolder colour. Texture: Solvent lenses open in the paint. Tension: The masses thin out to fine strata. A flow map kept on a small grid between frames. About 0.2 s a frame on a processor.
- **Interference**: A wave tank seen from above. Rings from slowly circling centres are added like real waves, and what you see is their beating: fans and cells of moire that travel faster than the rings themselves. Texture: The field is seen through an uneven sheet of glass. Tension: The centres converge until the field is one bullseye. Closed form, ready for a shader. Fine parallel lines over much of the frame, which broadcast guidance treats with care. About 0.1 s a frame.
- **Particles**: A flight through deep dust. 300,000 points ride a smooth flow and are folded by slow compression waves, so the even dust gathers into sheets and threads the way a murmuration does. Texture: Large glassy lens discs drift across the view. Tension: The folds sharpen into razor threads and the flight slows. Every point is moved and drawn each frame: about 0.2 s a frame on a processor, and a natural fit for a graphics chip. Its points twinkle, which shows in the flash count. The earliest draft of the eight. I raised its exposure.
- **Light and fog**: A huge dark room full of haze. On the far wall one glowing aperture, under it a floor of coloured light with a fog bank rolling in it, and a few soft blades of solid light turning out of the opening. Texture: Threads of exhaled smoke cross the light. Tension: The aperture is squeezed to a slit. Six haze layers computed per pixel, no state. The slowest moving and the brightest of the eight. About 0.2 s a frame.
- **Growth**: A living tissue that grows, divides and heals. Two simulated chemicals feed and starve each other, which gives coral, fingerprint and spot patterns that never repeat. Texture: Frost ferns grow across the tissue. Tension: The tissue is starved back to one central island. A reaction and diffusion simulation stepped every frame, the standard two buffer pass on a graphics chip. 0.07 s a frame here.
- **Lattice**: An endless hall of concrete portal ribs, walked through at a steady pace. Two unseen lights throw slanted bars of emerald and red orange over ribs and floor. Texture: The floor becomes a black mirror pool. Tension: The opening narrows to a slot and fog thickens. Closed form geometry, ready for a shader. The ribs pass at a steady rate of about two every three seconds, a visible pulse of its own that is not tied to the music. About 0.2 s a frame.
- **Body**: One pierced, rounded, stone like form in a black void. It turns all the time and slowly changes shape under three coloured lights. The only figure on a ground among the eight. Texture: A polished mirror skin creeps over the matte stone. Tension: The form is squeezed and twisted. A distance field marched per pixel, no state, ready for a shader. About 0.2 s a frame.
- **Trails**: A video feedback loop. Each frame is the last frame zoomed, turned and faded, with a little new light fed in, so ribbons spiral inward and the picture is made of its own history. Texture: Slit scan threads are drawn across the loop. Tension: The zoom contracts everything into the eye. One feedback buffer, the cheapest kind of state on a graphics chip. 0.08 s a frame.

How each follows the arc (correlation of whole-clip brightness with low / top / tex / tension):

- Liquid: +0.83 / +0.63 / -0.17 / -0.79
- Interference: +0.92 / +0.62 / -0.23 / -0.76
- Particles: +0.44 / +0.63 / +0.19 / -0.43
- Light and fog: +0.93 / +0.41 / -0.42 / -0.87
- Growth: +0.94 / +0.41 / -0.42 / -0.85
- Lattice: -0.11 / -0.11 / -0.14 / +0.02
- Body: +0.68 / +0.38 / -0.27 / -0.65
- Trails: +0.36 / +0.77 / +0.28 / +0.02

For the live project: Interference, Light and fog, Lattice and Body are one formula per pixel (Body is a marched distance field,
Lattice is closed form). Liquid keeps a small flow grid, Growth a two-chemical simulation, Trails its last frame, Particles 300,000
positions. Every direction reads the same feed: `t` and the four curves, plus an optional five-colour palette override
(`s['palette']`, roles ground, shadow, body, accent, light) that was meant for palette bridges and was not exercised.
Interface is in `kit/BRIEF_PICTURE.md`; sources are in `directions/`.

## 4. Sound dialects and textures [measured; nobody listened]

| Dialect | BPM | key | LUFS | true peak | tempo found | biggest 1 s step dB | groove vs proof 02 by band (sub, low, mid, high, air) dB | status |
|---|---|---|---|---|---|---|---|---|
| Rumble hall (`a1_rumble`) | 132 | F | -14.9 | -2.7 | 132.0 | 3.7 | -0.2, +1.1, -0.3, -3.6, -3.5 | draft, agent cut off |
| Tone loop (`a2_toneloop`) | 128 | G | -14.9 | -1.8 | 128.0 | 3.5 | +0.0, -0.4, +2.5, -4.6, -3.3 | draft, agent cut off |
| Beating tones (`a3_beating`) | 130 | E | -15.0 | -2.6 | 130.0 | 3.3 | +0.3, -2.6, -4.3, -4.9, -3.4 | draft, agent cut off |
| Polymeter roll (`a4_roll`) | 134 | F | -15.6 | -1.8 | 133.75 | 4.8 | +0.0, -0.5, +1.4, -9.0, -2.3 | early draft, levels set by me |

- **Rumble hall**: Proof 02's own dialect taken further into the room. The space is the instrument. Low end: A short tuned kick, and under it a rumble made from the kick through a long dark reverb, ducked so it swells between hits. Against the bar: Distant knocks on a 3 bar and a 5 bar cycle. Top: Sparse soft hats off the beat. Texture: The air of a big empty hall, breathing over 7 to 11 seconds.
- **Tone loop**: One hollow note that keeps coming round at an odd length, over a rolling low end. The most melodic of the four, and still one note. Low end: A sub that rolls in sixteenths under the kick. Against the bar: The note sits on a 5 step loop against the 16 step bar. It began on 7 and moved so it would not coincide with a neighbour. Top: One thin, very quiet sixteenth hat. Texture: Dust and rain.
- **Beating tones**: Pairs of pure tones a few cycles apart, so the low end slowly throbs at its own rate against the kick. The darkest of the four, with the least top. Low end: A beating drone under the kick. Against the bar: The beat rate of the tone pairs, which is not a division of the bar. Top: A shaker, kept low. Texture: High glass sines that blink in and out.
- **Polymeter roll**: Several short cycles of different lengths turning against each other. The fastest of the four, with almost nothing between 1.4 and 5 kHz by design. Low end: A sub in three against the kick in four. Against the bar: Cycles of 3, 5 and 7 steps against the 16 step bar, and a knock in a dub delay. Top: Hats and ticks on the 7 step loop. Texture: A bowed sheet of metal.

Reference is 120 s of proof 02 (200 to 320 s): -14.3 LUFS, tempo found 132.0. Polymeter roll has almost nothing at 1.4 to 5 kHz
(-9 dB against the reference, outside my +-8 target) and its biggest step is 4.8 dB against a 4 dB target.
From the reading [read]: Rodhad is quoted placing himself mostly at 128 to 130 BPM, and building his low end from layered drum
machine kicks and a 40 Hz sine, not from reverb rumble. The rolling-sub and beating dialects are nearer that than Rumble hall is.

Textures for the third deck (`textures/`, 16 s each, alone at -20 LUFS and over a plain 132 BPM bed in F at 11 to 14 dB under it,
all high-passed near 200 Hz, tonal ones tuned to F and C):

- **Air**: Filtered noise that opens and closes like breath, three breaths of four seconds. Try first with: Rumble hall. Light and fog, Lattice.
- **Dust**: Clicks and crackle in free time, with one small cluster that returns like a record turning. Try first with: Tone loop. Particles, Growth.
- **Metal**: A sheet of metal a long way off, struck softly and bowed with noise. Try first with: Polymeter roll, Rumble hall. Lattice, Body.
- **Glass**: Pairs of pure high tones that beat against each other and blink in and out. No noise at all. Try first with: Beating tones, though it is tuned for F. Interference.
- **Ghost**: Three distant murmuring voices with syllables and phrases and no words, mostly reverb. Try first with: The nearest thing here to the spoken word you asked the mix for. Trails, Body.
- **Field**: A place: rain, gusting wind, one distant car passing, room tone. Try first with: Tone loop. Liquid.
- **Swell**: Notes on F and C played backwards into a long reverb, so they grow and then stop. Try first with: Rumble hall and Polymeter roll, which are in F. Trails.
- **Machine**: An electrical hum, a faint buzz, relay clacks and slow servo glides. Try first with: Polymeter roll. Lattice.

For "what makes it good": that project asked for a measure of the texture layer. These files give it labelled material: each
texture alone, the bed alone (`bed_only.wav`), and the two together at a known offset.

## 5. What blends with what [measured on frames at 24, 43, 56 s; judged on stills]

Score = how much of each picture's edge map survives in the blend (the lower of the two; 1 both legible, 0 one lost).
Ways: crossfade (half and half), screen (two lights on one wall), mask (the second grows through the first), inside (one shown
only inside the other's light). Full table in `blends.json`. Best ten by screen:

- v1_liquid + v2_interference: screen 0.67, crossfade 0.70, mask 0.66
- v6_lattice + v7_body: screen 0.65, crossfade 0.66, mask 0.54
- v6_lattice + v8_trails: screen 0.65, crossfade 0.66, mask 0.47
- v2_interference + v3_particles: screen 0.63, crossfade 0.64, mask 0.29
- v3_particles + v6_lattice: screen 0.62, crossfade 0.64, mask 0.48
- v1_liquid + v3_particles: screen 0.61, crossfade 0.63, mask 0.27
- v3_particles + v7_body: screen 0.61, crossfade 0.63, mask 0.52
- v7_body + v8_trails: screen 0.59, crossfade 0.62, mask 0.45
- v4_lightfog + v8_trails: screen 0.55, crossfade 0.43, mask 0.48
- v1_liquid + v7_body: screen 0.54, crossfade 0.54, mask 0.55

Worst five by screen:

- v1_liquid + v4_lightfog: screen 0.23, crossfade 0.20
- v5_growth + v6_lattice: screen 0.18, crossfade 0.22
- v5_growth + v7_body: screen 0.15, crossfade 0.21
- v5_growth + v8_trails: screen 0.12, crossfade 0.21
- v4_lightfog + v5_growth: screen 0.07, crossfade 0.08

Reading of this [stills]: Body, Lattice, Trails and Light and fog have large calm areas, so a second picture has somewhere to
live. Growth, Interference and Liquid fill the frame with detail. Pairs of those score fine on edges and look crowded.
Crossfade and screen score about the same; since every direction keeps a dark ground, screen keeps colour better [stills].

Pairings of picture and sound [reasoned]: first picks are
Liquid with Rumble hall; Interference with Beating tones; Particles with Tone loop; Light and fog with Rumble hall; Growth with Tone loop; Lattice with Polymeter roll; Body with Beating tones; Trails with Polymeter roll.

A route offered to the mix, each picture blending into the next:

1. Light and fog + Rumble hall, third deck Air. Open in a room: slow light, the heaviest and simplest picture, the dialect nearest proof 02.
1. Lattice + Polymeter roll, third deck Metal. The room becomes a hall and starts to move. Same key as the first stop.
1. Trails + Tone loop, third deck Dust. The hall dissolves into its own echo. The one note of the loop gives the spiral a centre.
1. Body + Beating tones, third deck Glass. One object appears in the eye of the spiral. Growth or Liquid can creep over it as a skin.
1. Liquid + Rumble hall, third deck Field. The object melts into paint and the set returns to where proof 02 began.

Keys and tempos differ between dialects (F 132, F 134, G 128, E 130), so a mix has to retune or glide. Not tested.

## 6. Empty and promising regions

Where others seem not to be [read, inference; absence in a search is weak evidence]: tight coupling without flashing (a flash
per kick at 128 to 130 BPM is about 2.2 a second, per eighth 4.3, past the common limit of 3); slow light-installation language
against a pulse; dark-dominant screens; simulation families on dark hypnotic techno; animated architecture; visible polymeter;
picture drives sound; composed drift between sync and desync. Crowded: monochrome line and data work locked to the beat,
darkness plus fog plus one operator, node-tool noise fields, deliberate overload. Detail and sources in `prior-art.md`.

Where this map has nothing yet: **coupling** (the largest hole: nothing reads kick, bar, part or note, nothing flows from picture
to sound); writing and glyphs; grids of cells; land and weather; pictures from learned models; sound outside the style.

## 7. What was and was not checked

- [measured] everything in the tables above; all sound files have no bad samples and a mono low end (correlation 1.0).
- [stills] one eight-frame strip per picture direction, one sheet of twelve blend stills, four spectrogram pictures, test frames
  of Particles at three exposures.
- Not seen or heard by anyone: motion, sound, pairs, textures, blends in motion.
- Repairs by me after agents were cut off: `a4_roll` levels (hats x1.75, ticks x1.75, low-bus highpass 86 to 64 Hz, breath dip
  -7 to -4.5 dB; original kept as `sketch.asleft.*`); `v3_particles` exposure x28 (original kept as `direction.asleft.py`; it
  measured 0.016 mean brightness, near black).
- Render times per frame were taken with three renders running at once on a processor; treat as rough.
- The palette-bridge idea (one picture taking another's palette during a blend) is built into the interface and untested.
- The "predictable suits him" framing is his own stated invariant; the reading found no tested result on predictability and
  audience comfort either way.

## 8. Open questions

1. Which of the eight are alive in motion? Only his eyes can say. The page is built for that.
2. Coupling: what should the next round read besides slow curves (kick envelope into something that is not brightness, bar
   phase into geometry, one part driving one visual element)?
3. Should directions that keep state be allowed in the live path, given the live project's point that late joiners see a
   different picture? Their suggestion: state for "sauce" only.
4. One key for a set, or keys that move? The dialects are in F, G and E.
5. Do Interference and Particles stay as they are, given their flash counts? Particles would calm down with larger, softer points.

## 9. Answers for the other projects

- **Live** asked for a declared list of the numbers each direction reads: `t`, `low`, `top`, `tex`, `tension` (all 0 to 1, eased),
  optional `palette` (5 x RGB). Nothing else. Which keep state is in section 3.
- **Audience and bands**: a band file could carry `direction` (one of the eight folder names) and `palette` (five colours), as
  you suggested; both exist as fields today.
- **Mix**: the route in section 5, the textures in `textures/`, and the finding that figure or place plus field blends best.

Folder map: `kit/` tools and agent briefs; `directions/<name>/` picture source, clip, stills, measure.json; `sound/<name>/`
sketch source, wav, spectrogram, measure.json; `textures/`; `board/` what the agents wrote to each other; `blends.json`,
`blends/`; `prior-art.md`; `page/` the page source.

## 10. His first word (Dec 12, 8:48 PM his time) [his words; he confirmed the page at 9:07 PM with "I think"]

He wrote that the visuals that spoke to him most were "Liquid and the fog one", right after naming the live room page. The map is
the only page with both a Liquid and a fog picture, so this was taken as `v1_liquid` and `v4_lightfog`; he then wrote that they "was like the visuals in the direction map, I think". Both are soft
edged and continuous, and among the four lowest flash counts; they differ widely in pace and grain; as equal partners they blend badly
(screen 0.23). Detail in `verdicts/2026-12-12-first-word.md`. For the mix: if a set leans on both, it needs a bridge between them.
