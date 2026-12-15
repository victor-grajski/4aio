# How to write a painter (protocol 0.3)

A painter is one JavaScript file that turns a score into a picture. The same score drives the sound, so
sound and picture are one thing. The page calls the painter up to 30 times a second while the track plays.

## The contract

- One file, no dependencies, plain ES5-style JavaScript (var, function; typed arrays are fine). It must load in
  Node (`module.exports = Painter`) and in a browser with no module system (`self.SWPaint = Painter`, protocol on
  `self.SW`). Start from `src/painter-skeleton.js`, which already does this.
- `Painter.dataFrom(score, baked)` returns the data; `new Painter(W, H, data)` builds tables once;
  `draw(out, t, fade)` fills `out` (RGBA bytes, W*H*4, alpha 255) for time `t` in seconds; `fade` 0..1 scales the light.
- Stateless: the frame for second 137.2 must be the same whenever it is asked for. No "previous frame", no
  Math.random in draw (hash from coordinates instead). Anything that travels reads a distance integrated in prep.
- Sizes: it must work at 640x360, 480x270 and 320x180 (compute from W and H, never hard-code).
- Speed: a frame at 640x360 must average under 40 ms in Node here. That is tight for 230,400 pixels: build lookup
  tables in the constructor, avoid Math.sin/pow/sqrt per pixel where a table does, keep the per-pixel loop flat.
  Computing a field at half or quarter resolution and reading it with interpolation is fine.
- `this.calm` true means the viewer asked for reduced motion: everything that travels runs at about a third.

## What the score gives you

Eight parts, each held by one agent: kick, bass, hats, perc, line, pad, space, texture. Run
`node -e "const P=require('./src/protocol.js');for(const k in P.SPEC.parts){console.log(k, JSON.stringify(Object.keys(P.SPEC.parts[k].params)), '-', P.SPEC.parts[k].hears)}"`
in /home/user/swarm3 to see every parameter; `src/protocol.js` has the ladder of each one in words.
Every change in the score is a glide over 2, 4 or 8 phrases (a phrase is 8 bars, 14.5 seconds). The skeleton's
`glide(t, part)` gives `{ from, to, e }` and `val(t, part, param)` gives one eased number.

Meters, baked from the audio at 30 frames a second, already smoothed by the skeleton into envelopes that hover
around 1: channel 0 kick (the pump), 1 bass, 2 hats, 3 perc, 4 line, 5 line pitch (octaves, raw), 6 everything,
7 how far the kick is pushing the rest down, 8 texture.

## What the picture must do

- Every part shows as its own kind of mark, and every setting that the part's agent can turn changes something you
  can see. The test removes one part's moves at a time and checks that the frame changes.
- A glide in the score is a glide in the picture: ease from the old look to the new one over the whole glide.
  For choices (pad voicing 0..4, texture kind 0..5, perc timbre, bass note) melt one look into the other.
- Nothing flashes. Nothing moves on the beat: no pulse at 132 a minute, no strobe, no jump cuts. The picture
  answers slow swells and the glides, never single hits.
- It always moves. The last round was called "a little slow"; the test has a floor.
- Abstract. No figures, faces, letters, logos or symbols.
- It is watched in a dark room for minutes: mean level of a full frame around 30 to 80 of 255, never glaring.
  With every part off it should be nearly dark, and it should fill as parts come in.
- In the mix your picture is dissolved into the neighbouring tracks' pictures for about 87 seconds at each end,
  through a soft drifting mask. A picture on a dark ground that can stand being half seen blends well.

## Test and look

    cd /home/user/swarm3 && node painttest.js runs/<id>/paint.js test20.json runs/<id>/stills

Every line must say PASS. Then look at `runs/<id>/stills/sheet.png` (12 frames across the piece) and
`still3.png`, `still6.png`, `still9.png` with your Read tool. The numbers cannot tell you whether it is any good:
your eyes on the stills have to. Look, change, look again, at least three rounds.
