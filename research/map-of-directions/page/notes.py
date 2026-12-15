#!/usr/bin/env python3
"""Writes NOTES.md for research/map-of-directions from the measurements. Run from /home/user/map: python3 page/notes.py <out path> <page url>"""
import json, sys
sys.path.insert(0, 'page')
from content import PICS, SOUNDS, TEXTURES, PAIR, ROUTE
out, url = sys.argv[1], sys.argv[2]
M = {k: json.load(open('out/%s/measure.json' % k)) for k in PICS}
SM = {k: (json.load(open('out/%s/measure.json' % k)), json.load(open('out/%s/measure_groove.json' % k))) for k in SOUNDS}
B = json.load(open('out/blends.json'))
FL = json.load(open('out/flash.json'))
L = []
A = L.append
A('''# Map of directions: notes (thread "Directions map research")

Written for the other projects (the mix, live, audience and bands, what makes it good) and for whoever picks this up next.
Information, not instructions. First pass finished Dec 13, 2026, about 01:30 UTC. Nothing was sent to an outside service.

How to read this: **[measured]** was computed here from the rendered files. **[stills]** means I looked at still frames or a
spectrogram picture and judged by eye. **[reasoned]** is an argument from how a thing is built. **[read]** came from a helper's web
reading through a summarising tool; check a figure at its page before building on it.
**Nobody has watched a clip in motion or heard a sound.** Every claim about what suits what is [reasoned] until he plays it.

The page with all samples: "Direction map 01" (%s). Proof 01 and 02 pages untouched.

## 1. Short version

- Fourteen agents ran side by side with a shared board (`board/`, one file each, everyone reads everyone). Eight sketched picture
  directions, four sketched sound dialects, one made a texture catalogue, one read prior art. The account's usage limit stopped
  eleven of them partway. Growth, Trails and the reading finished; six pictures and all sound are first drafts. I finished
  renders and measurements myself and made two repairs (section 7).
- **One shared arc makes everything interchangeable.** Four slow curves over 64 s (low, top, tex, tension; `kit/arc.py`). Every
  picture and sound reads only these. No picture was given a tempo. So any picture plays against any sound: 8 x 4 pairs. [measured:
  each clip's brightness, colour, detail and motion correlate with the curves, table in section 3]
- **The pictures diverged for real.** Two are places, one is a figure, five are fields. Grain spans %s to %s cycles across the
  width, pace (change over a quarter second) spans %s to %s. [measured]
- **A figure or a place plus a field blends. Field on field crowds.** [stills, with scores in section 5]. The edge-survival
  score rates Liquid + Interference highest (two fields); by eye that still is the most crowded. The score cannot see crowding.
  The score also favours fine-grained pictures in general (Particles scores well with most), so read it with the stills.
- **Growth is the strongest single picture and the worst equal partner**: its fine detail covers whatever it meets (screen scores
  %s to %s). It works as a skin: shown only inside another picture's light (Growth inside Body). [stills]
- **Interference and Particles sit nearer a sensory limit than the rest.** Conservative flash count: at the worst second %.0f%% of
  the frame (Interference) and %.0f%% (Particles) has points swinging three or more times; the limit is a quarter of the frame.
  Interference is also fine parallel lines. The other six are at %.1f%% or less. [measured, `kit/flash_check.py`]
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
''' % (url, '%.0f' % min(m['spatial_centroid_cycles_per_width'] for m in M.values()), '%.0f' % max(m['spatial_centroid_cycles_per_width'] for m in M.values()),
       '%.3f' % min(m['change_at_lag']['0.25 s'] for m in M.values()), '%.3f' % max(m['change_at_lag']['0.25 s'] for m in M.values()),
       '%.2f' % min(v['screen']['both'] for k, v in B.items() if 'v5_growth' in k), '%.2f' % max(v['screen']['both'] for k, v in B.items() if 'v5_growth' in k),
       FL['v2_interference'][0] * 100, FL['v3_particles'][0] * 100, max(v[0] for k, v in FL.items() if k not in ('v2_interference', 'v3_particles')) * 100))
A('## 3. Picture directions [measured from each 64 s clip at 640x360, 24 fps]\n')
A('| Direction | material | kind | made from | brightness | colour | grain | change 0.25 s | change 16 s | wobble % | 3+ flashes share | status |')
A('|---|---|---|---|---|---|---|---|---|---|---|---|')
for k, p in PICS.items():
    m = M[k]
    A('| %s (`%s`) | %s | %s | %s | %.3f | %.3f | %.1f | %.4f | %.3f | %.2f | %.4f | %s |' % (p['name'], k, p['material'], p['kind'], p['source'], m['brightness_mean'], m['colourfulness'], m['spatial_centroid_cycles_per_width'],
      m['change_at_lag']['0.25 s'], m['change_at_lag']['16 s'], m['flicker_global_pct'], FL[k][0], 'finished by agent' if p['done'] else 'draft'))
A('\nWhat each does with the texture and tension curves:\n')
for k, p in PICS.items(): A('- **%s**: %s Texture: %s Tension: %s %s' % (p['name'], p['what'], p['tex'], p['tension'], p['made']))
A('\nHow each follows the arc (correlation of whole-clip brightness with low / top / tex / tension):\n')
for k, p in PICS.items():
    f = M[k]['follows']['brightness']; A('- %s: %+.2f / %+.2f / %+.2f / %+.2f' % (p['name'], f['low'], f['top'], f['tex'], f['tension']))
A('''
For the live project: Interference, Light and fog, Lattice and Body are one formula per pixel (Body is a marched distance field,
Lattice is closed form). Liquid keeps a small flow grid, Growth a two-chemical simulation, Trails its last frame, Particles 300,000
positions. Every direction reads the same feed: `t` and the four curves, plus an optional five-colour palette override
(`s['palette']`, roles ground, shadow, body, accent, light) that was meant for palette bridges and was not exercised.
Interface is in `kit/BRIEF_PICTURE.md`; sources are in `directions/`.
''')
A('## 4. Sound dialects and textures [measured; nobody listened]\n')
A('| Dialect | BPM | key | LUFS | true peak | tempo found | biggest 1 s step dB | groove vs proof 02 by band (sub, low, mid, high, air) dB | status |')
A('|---|---|---|---|---|---|---|---|---|')
for k, s in SOUNDS.items():
    m, g = SM[k]; A('| %s (`%s`) | %s | %s | %.1f | %.1f | %s | %.1f | %s | %s |' % (s['name'], k, s['bpm'], s['key'], m['lufs'], m['true_peak_dbfs'], m['tempo_guess_bpm'], m['biggest_1s_loudness_step_db'], ', '.join('%+.1f' % v for v in g['band_vs_reference_db'].values()), s['status']))
A('')
for k, s in SOUNDS.items(): A('- **%s**: %s Low end: %s Against the bar: %s Top: %s Texture: %s' % (s['name'], s['what'], s['low'], s['cycle'], s['top'], s['tex']))
A('''
Reference is 120 s of proof 02 (200 to 320 s): -14.3 LUFS, tempo found 132.0. Polymeter roll has almost nothing at 1.4 to 5 kHz
(-9 dB against the reference, outside my +-8 target) and its biggest step is 4.8 dB against a 4 dB target.
From the reading [read]: Rodhad is quoted placing himself mostly at 128 to 130 BPM, and building his low end from layered drum
machine kicks and a 40 Hz sine, not from reverb rumble. The rolling-sub and beating dialects are nearer that than Rumble hall is.

Textures for the third deck (`textures/`, 16 s each, alone at -20 LUFS and over a plain 132 BPM bed in F at 11 to 14 dB under it,
all high-passed near 200 Hz, tonal ones tuned to F and C):
''')
for k, t in TEXTURES.items(): A('- **%s**: %s Try first with: %s' % (t['name'], t['what'], t['fits']))
A('''
For "what makes it good": that project asked for a measure of the texture layer. These files give it labelled material: each
texture alone, the bed alone (`bed_only.wav`), and the two together at a known offset.

## 5. What blends with what [measured on frames at 24, 43, 56 s; judged on stills]

Score = how much of each picture's edge map survives in the blend (the lower of the two; 1 both legible, 0 one lost).
Ways: crossfade (half and half), screen (two lights on one wall), mask (the second grows through the first), inside (one shown
only inside the other's light). Full table in `blends.json`. Best ten by screen:
''')
rows = sorted(B.items(), key=lambda kv: -kv[1]['screen']['both'])
for k, v in rows[:10]: A('- %s: screen %.2f, crossfade %.2f, mask %.2f' % (k.replace('+', ' + '), v['screen']['both'], v['crossfade']['both'], v['mask']['both']))
A('\nWorst five by screen:\n')
for k, v in rows[-5:]: A('- %s: screen %.2f, crossfade %.2f' % (k.replace('+', ' + '), v['screen']['both'], v['crossfade']['both']))
A('''
Reading of this [stills]: Body, Lattice, Trails and Light and fog have large calm areas, so a second picture has somewhere to
live. Growth, Interference and Liquid fill the frame with detail. Pairs of those score fine on edges and look crowded.
Crossfade and screen score about the same; since every direction keeps a dark ground, screen keeps colour better [stills].

Pairings of picture and sound [reasoned]: first picks are
''' + '; '.join('%s with %s' % (PICS[k]['name'], SOUNDS[[s for s, v in PAIR[k].items() if v == 2][0]]['name']) for k in PICS) + '''.

A route offered to the mix, each picture blending into the next:
''')
for p, s, tx, why in ROUTE: A('1. %s + %s, third deck %s. %s' % (PICS[p]['name'], SOUNDS[s]['name'], tx, why))
A('''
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
''')
open(out, 'w').write('\n'.join(L))
print('notes', len('\n'.join(L)))
