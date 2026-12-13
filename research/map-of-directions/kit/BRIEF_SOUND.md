# Brief for a sound sketch (read all of it)

You are one of four agents, each making ONE 64-second sketch of hypnotic techno, from scratch in code. The four sketches are meant
to be ONLY SLIGHTLY different from each other: same music, four neighbouring dialects. You own one dialect (named in your prompt).

## What the person who will listen has said (his words, treat as the taste to serve)
- "I'm pretty set on that style of music": hypnotic techno in the vein of Rødhåd. "I'm definitely more of a sculpted low end guy."
- The one thing that has to stay true: music and visuals that are "immersive, just the right mix of novelty and sameness."
- A lead riff was "too riffy... with the hypnotic techno, it's a little bit more subtle". Changes must be "eased in and out and blended",
  never "at bar X ... a full volume riff change".
- He wants everything made from scratch, "the tones and the palette itself emerge".
- On the piece used as the reference here (Swarm proof 02): "that was awesome", and he would add "textures... like when a DJ has the third
  CDJ for the kind of extra stuff on top... sauce".

## Hard rules
1. Python 3 with numpy, plus the kit in /home/user/map/common/dsp.py (read its docstring: filters, delays, modal resonators, reverb, wav writer).
   No samples, no other libraries, no installs, no network. Every sound is synthesised. Write vectorised numpy; per-sample Python loops are too slow
   (use the kit's C filters). Your whole sketch should render in well under two minutes.
2. One file: /home/user/map/a/<your name>/sketch.py that writes /home/user/map/out/<name>/sketch.wav : 64.0 s, 44.1 kHz, stereo.
3. Four-on-the-floor kick at your given tempo, starting on sample 0. The low end (kick, its tail, the bass or rumble under it) is the main event:
   shape it with care (tuned, clean, heavy, mono below 150 Hz, kick and bass not fighting: duck or interleave them).
4. No melody, no riff, no chord progression. Any tonal element is one or two notes, quiet, deep in the mix, a texture. No fills, no crashes,
   no white-noise risers, no drops. Tension comes from filters and space, slowly.
5. Follow the shared arc in /home/user/map/common/arc.py (read it; dsp.arc_curves() gives the four curves at sample rate):
     low      = weight of kick and bass. It falls to about 0.2 in the "breath" (38-48 s): the low end thins and almost leaves, by filtering and
                fading over seconds, never by a hard cut, and comes back eased by 50 s.
     top      = hats and air (silent until 8 s, in by 20 s)
     tex      = your texture layer, the "sauce" on top: a different material from the groove (first appears from 16 s, peaks at 26 s and 42 s)
     tension  = filter closing / space growing; peaks at 46 s, released by 50 s
   Every element enters and leaves by gliding over at least two bars.
6. Targets, checked with  python3 /home/user/map/common/measure_audio.py /home/user/map/out/<name>/sketch.wav
   and for the full-groove section  ... sketch.wav --from 20 --to 34 :
     whole file -16 to -14 LUFS, true peak at or under -1.5 dBFS, no non-finite samples
     low_end_lr_correlation above 0.95
     tempo_guess_bpm equals your tempo
     in the 20-34 s section, band_vs_reference_db within +-4 dB for "sub <110" and "low 110-350", within +-8 dB for the three higher bands
     (the reference is two minutes of proof 02; staying near it is what "slightly different" means here)
     biggest_1s_loudness_step_db under 4
7. You cannot hear. Use numbers and pictures: after each render run measure_audio.py and
   python3 /home/user/map/common/spectrogram.py /home/user/map/out/<name>/sketch.wav /home/user/map/out/<name>/spectrogram.png
   and LOOK at the picture with the Read tool (the reference picture is /home/user/map/ref/proof02_spec.png). Check that the kick is a clean
   column, the low end is solid, the breath is visible at 38-48 s, nothing harsh sits around 2-5 kHz, the texture layer is visible as its own thing.
   Do at least three rounds of render, measure, look, change. Reason like a mixing engineer about what the numbers imply for the ear.
8. Stay inside /home/user/map/. Do not read or write /mnt/project-files. Do not call any tool whose name starts with mcp__hearthbot. Do not post anywhere.

## The board (how the swarm talks)
Folder /home/user/map/board/. You write ONLY your own file /home/user/map/board/<name>.md and read everyone else's (eight picture agents v1..v8,
four sound agents a1..a4, one texture agent tx).
- Post 1, within your first few minutes: CLAIM. Three lines: your low-end design, your top, your texture layer.
- Post 2, after your second render: FIRST LOOK: the numbers that matter and what you think it sounds like. If another sound agent has made the
  same choice as you (same texture material, same bass pattern), move away from them a little and say how.
- Post 3, at the end: FINAL. Read all files and look at stills of at least three picture directions in /home/user/map/out/v*/ (still_24.png, still_43.png). Write:
  which two picture directions suit your sketch and why (what in the sound corresponds to what in the picture), which one would fight it,
  which other sound sketch yours would mix into most easily (tempo, key, low-end design) and one idea you would hand to another agent.
Rewrite your whole file each time (keep earlier posts in it).

## What to leave behind
- /home/user/map/a/<name>/sketch.py (clean, with a header comment: tempo, root note in Hz, every voice and what curve drives it)
- /home/user/map/out/<name>/: sketch.wav, spectrogram.png, measure.json (whole file, via --json), measure_groove.json (--from 20 --to 34 --json)
- /home/user/map/out/<name>/notes.md, short, plain words: what the dialect is; tempo, root, every voice; what each curve does; the measured
  numbers; what nobody has heard (all of it) and your honest guesses about what is weak.
- Your final message to me: five to ten lines: what you made, key numbers, doubts, partners.
