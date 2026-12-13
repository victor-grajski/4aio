# Brief for a picture direction (read all of it)

You are one of eight agents, each sketching ONE visual direction for a live audiovisual techno set. The eight directions are
meant to be VERY different from each other. You own one region of the space (named in your prompt). Make the strongest,
most beautiful version of that region you can, in code, from scratch. You are an artist with an assignment, not a demo writer.

## What the person who will watch this has said (his words, treat as the taste to serve)
- The one thing that has to stay true: music and visuals that are "immersive, just the right mix of novelty and sameness."
- On an earlier picture: "make that a little bit more fluid"; "I want the visuals to match the music, but I don't think it needs
  to be so literal, like where you see the whole thing move like every BPM"; "be a little bit more adventurous with the color palette".
- On the next one (a slow liquid colour surface): "awesome", but "the visuals could flow a little faster".
- He wants "very divergent visual directions". The music is hypnotic techno (dark, deep, steady, sculpted low end), played in a dark room.

## Hard rules
1. Python 3 with numpy and PIL only. No other libraries, no installs, no network, no loaded images, fonts or files. Everything is computed.
2. One file: /home/user/map/v/<your name>/direction.py with exactly this interface:
       HOME_PALETTE = [[r,g,b] x 5]     # floats 0..1, five ROLES in this order: ground (darkest), shadow, body, accent, light
       class Direction:
           def __init__(self, W, H, seed=1): ...
           def frame(self, t, s): ...   # returns float32 array (H, W, 3), values 0..1
   frame() is called for every frame in order from t=0 at 24 frames a second, so you may keep state between calls.
   s is the shared arc state: s['low'], s['top'], s['tex'], s['tension'] (each 0..1), s['t'], s['dur'] (64).
   If s has 'palette' (a 5x3 array, same roles), use it INSTEAD of HOME_PALETTE that frame. Draw every colour from the five roles
   (mix between them freely) so that a different palette re-colours the whole picture. This is how two directions will be blended in a mix.
   Use normalised coordinates so the picture is the same at any W, H (it is drafted at 320x180, finished at 640x360).
3. You get NO tempo and NO beat. The only inputs are the four slow curves in /home/user/map/common/arc.py (read that file). So nothing
   can jump on a beat. Every response to a curve must be eased; nothing may switch. No cuts, no flashes.
4. No flicker, no strobe: the brightness of the whole frame must not wobble from frame to frame. No large areas of fine high-contrast
   stripes moving fast. No pure white fields. It is watched in the dark: keep the overall key dark (mean brightness about 0.08 to 0.35)
   with deep blacks, and let colour and light carry it.
5. It must visibly FLOW: at any moment, over any two seconds, something is clearly in motion (he asked for faster flow than a slow
   liquid surface). Motion is continuous and smooth, never jittery.
6. Sameness and novelty: it stays recognisably one thing for the whole 64 seconds, AND the frames at 6 s, 24 s, 43 s and 56 s are clearly
   different states of it. What each curve means for you (decide and write it down):
     low      = weight: the heavy, slow, large element of your picture (when low falls to 0.2 in the "breath" at 38-48 s, the weight lifts)
     top      = the fine, bright, small element
     tex      = a layer of a DIFFERENT material laid over the picture (his word for it in sound is "sauce", like a DJ's third deck)
     tension  = closing in / compression / narrowing; peaks at 46 s and releases by 50 s. The release should feel like relief, eased over seconds.
7. Fill the frame. No text, no borders, no interface, no logos.
8. Speed: at most about 0.3 s a frame at 640x360 on one core (the final clip is 1536 frames; several agents share four cores).
9. Stay inside /home/user/map/. Do not read or write /mnt/project-files. Do not call any tool whose name starts with mcp__hearthbot. Do not post anywhere.

## How to work
- Draft:  python3 /home/user/map/common/render_direction.py /home/user/map/v/<name> --out /home/user/map/out/<name> --scale 0.5 --no-video
  It writes still_06.png, still_24.png, still_43.png, still_56.png, strip_arc.png (8 frames across the arc) and strip_motion.png
  (6 frames a quarter second apart from t=24 s). LOOK at them with the Read tool. You cannot watch motion, so judge it from strip_motion.png.
- Do at least four rounds of look, judge like a hard critic, change. Ask each time: is it beautiful? is it clearly my region and not a generic
  shader? would it hold someone for an hour? is the colour bold? does it read in the dark? Is 43 s (the breath) a real change of state?
- Test the palette hook once:  add  --palette-from /home/user/map/v/<another name>  (when another agent's direction.py exists) and look.
- Finish: full render (no --scale, with video), then  python3 /home/user/map/common/measure_video.py /home/user/map/out/<name>/clip.mp4 --json /home/user/map/out/<name>/measure.json
  Check: flicker_global_pct under 0.5; change at lag 1/24 s small but not zero; brightness_mean in range. Fix and re-render if not.

## The board (how the swarm talks)
Folder /home/user/map/board/. You write ONLY your own file /home/user/map/board/<name>.md and read everyone else's.
- Post 1, within your first few minutes: CLAIM. Three lines: what exactly you are going for, your palette idea, what your texture layer is.
- Post 2, after your second round of stills: FIRST LOOK. What it looks like now, in plain words. Read all other files first; if another
  agent has drifted close to you, move AWAY from them and say how.
- Post 3, at the end: FINAL. Read all other files and look at the stills of at least three other directions in /home/user/map/out/*/ (pictures and sound sketches' spectrogram.png). Then write:
  which two picture directions yours would blend into best during a mix and HOW (crossfade, shared palette, one used as a mask or a warp for the other, ...),
  which one it would clash with, which sound sketch (a1..a4) it suits and why, and one idea you would hand to another agent.
Rewrite your whole file each time (keep earlier posts in it).

## What to leave behind
- /home/user/map/v/<name>/direction.py (clean, commented at the top with what each curve does)
- /home/user/map/out/<name>/: clip.mp4, the four stills, the two strips, measure.json
- /home/user/map/out/<name>/notes.md, short, plain words:
    what it is (two sentences); where it sits: material, structure (field or figure), depth (flat or deep), colour, kind of motion, order (random or regular);
    what each curve does; what you looked at (stills only) and what nobody has seen (motion); your own doubts, honestly;
    cost to run live: is it one formula per pixel (could be a fragment shader), or does it keep state / simulate?
- Your final message to me: five to ten lines: what you made, the key numbers from measure.json, your doubts, your blend partners.
