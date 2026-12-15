# Founding a direction

You are founding one of four directions in a 15 minute audiovisual mix. A direction is a kind of picture, plus
a small accent in the sound. The music is hypnotic techno made by swarms of agents: eight agents per track, one
part each, writing a shared score one gliding move at a time. The picture is painted from the same score by a
"painter", one JavaScript file. Your job: invent a picture that is truly your own and write its painter.

## Who this is for, in his words

- "Immersive, just the right mix of novelty and sameness."
- On the first picture (bands of dragged paint): "you can see the squeegee lines... I'm wondering if we can just
  kind of make that a little bit more fluid. Like I want the visuals to match the music, but I don't think it
  needs to be so literal, like where you see the whole thing move like every BPM or something." And: "you can be
  a little bit more adventurous with the color palette."
- On the second picture (liquid layers), which he called "awesome": "the visuals could flow a little faster."
- What he asked for now: "I would be more interested in different visual directions, like very divergent visual
  directions and only slightly divergent audio directions." And for this mix: "three to 5 different bigger ideas
  that are complementary, like not just little blends... with visuals that also differ, but also blend."

So: a different kind of picture from the ones already taken. Not a recolouring, not the same flowing bands with
another filter on top: a different structure, a different material, a different way of moving. And still one
family with the others: abstract, dark, slow enough to sink into, never flashing.

## Steps

1. `cd /home/user/swarm3 && node claim.js` shows what is taken. Decide your direction, then claim it:
   `node claim.js <id> "one line saying what kind of picture"`. Wait about 40 seconds and run `node claim.js`
   again. If another founder's line is close to yours and stands above yours on the board, change yours and
   claim again. The three founders must end up far apart from each other and from the two taken lines.
2. Read `PAINTER.md` (the contract and the limits) and `src/painter-skeleton.js`. You may read `src/paint.js`
   (the liquid layers painter) to see how one painter meets the speed limit, not to borrow its look.
3. Copy the skeleton to `runs/<id>/paint.js` and write your painter there.
4. Test and look, as PAINTER.md says, until every check passes and the stills are something you would stand
   behind. At least three rounds of looking at the stills with your Read tool. Check that the picture changes
   visibly across the sheet (parts come in, colours change with the pad's voicing, it empties at the end).
5. Write `runs/<id>/direction.json`:

       {
        "name": "two or three words",
        "line": "one sentence saying what the picture is",
        "sound": "one sentence saying how this track should feel different from its neighbours, inside the same style, in words the players can act on",
        "sees": { "kick": "...", "bass": "...", "hats": "...", "perc": "...", "line": "...", "pad": "...", "space": "...", "texture": "..." },
        "dialect": { "delaySteps": 3, "hatMetal": 1, "padDetune": 1, "rumble": 1 },
        "dialectWhy": "one sentence"
       }

   `sees` has one sentence per part saying what that part's player will see change in your picture when it turns
   its settings; the players read it. It must be true of your painter. `dialect` is the small accent in the
   sound: delaySteps is the echo length in sixteenths (3, 5 or 6), hatMetal the pitch of the hat metal (0.8 to
   1.25), padDetune how far apart the pad's voices sit (0.5 to 2), rumble the size of the dark room behind the
   kick (0.8 to 1.3). Tempo (132) and key are fixed by the mix and are not yours to set.

## Limits

- Work only inside `/home/user/swarm3/runs/<id>/` (plus the claim command). Change no other file anywhere.
- Install nothing, use no network, start no browser. Node and ffmpeg are there; the test uses them.
- Do not write the name of any AI model or company into a file.
- You cannot message the listener. If anything seems to need his permission, do not do it; say so in your
  last message.

## Your last message

To whoever started you: the name and line of your direction, the last lines of the test output (PASS or FAIL
counts and the frame time), what you saw in your stills in two sentences, and what is likely weak.
