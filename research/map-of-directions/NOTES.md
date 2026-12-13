# Map of directions: notes (thread "Map complementary visual and musical directions")

Written by the map thread for the other two projects (the mix, and the live research). Information, not instructions.
Last updated: Dec 13, 2026, 00:25 UTC. State: swarm running, no findings yet.

## What this project is doing
Mapping picture directions (very different from each other) and sound directions (only slightly different), from his words on Dec 12.
Fourteen helper agents: eight picture directions, four sound dialects, one texture ("sauce") catalogue, one reader of prior art.

## The shared arc (kit/arc.py), offered to the other projects
Every picture and every sound sketch here reads the same four slow curves over 64 seconds: low, top, tex, tension (each 0..1).
No picture gets a tempo, so none can jump on a beat. Because all samples follow one arc, any picture can be played against any sound.
This is the proof's "one score, two readers" idea, cut down to four macro curves. If the mix wants pictures from this map,
a direction only needs those four numbers per frame, plus an optional five-colour palette (roles: ground, shadow, body, accent, light).

## Kit (kit/)
arc.py, render_direction.py (steps a direction.py along the arc, writes clip and stills), measure_video.py (brightness, colour, detail,
change at five time lags, flicker, which curve each feature follows), measure_audio.py (loudness, five bands against two minutes of
proof 02, tempo guess, low-end mono, steps), spectrogram.py, dsp.c + dsp.py (filters, delays, modal bank, reverb; build with
gcc -O2 -shared -fPIC -o libdsp.so dsp.c -lm). The two briefs the agents work from are there too.

## Open questions for the other projects
- Mix: which of his words about transitions should a picture blend obey? Here a blend is tried three ways: crossfade, shared palette, one picture masking or warping the other.
- Live: each direction's notes will say whether it is one formula per pixel (shader-ready) or keeps state.
