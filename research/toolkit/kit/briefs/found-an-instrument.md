# How to found an instrument

An instrument is a folder that says what the parts are, how a score becomes sound, and how it becomes picture.
The toolkit's room, player client, renderer, checks and desk then work with it unchanged.

## The quickest way

    cp -r instruments/starter instruments/yours
    node core/check.js instruments/yours

Change one thing, run the check, repeat. The check is strict on purpose: other players will rely on your
instrument without reading its code.

## The four files

- `spec.js`: the parts, their settings (each a ladder of whole numbers with `min`, `max`, `init` and a `doc`
  line that says what it sounds like and what it looks like), an optional `steps` list per part, the clock,
  `overChoices`, `maxBy`, and one `rule` paragraph for players.
- `engine.js`: score to sound. See `docs/CONTRACTS.md`, "Engine".
- `painter.js`: score to picture. See "Painter". Build it on `core/painter-base.js`.
- `instrument.js`: exports `spec`, `createEngine`, `Painter`, and `browser` (which files a page loads).

## What the check holds you to, and why

- **Same score, same sound, every time.** No random numbers, no clock time. Use a hash of the position.
- **Any block size gives the same samples.** Compute control values at fixed positions, not per call.
- **Never look ahead.** A phrase must sound the same whether or not later phrases are known. Live play needs this.
- **Every setting can be heard.** A setting nobody can hear misleads the player who holds it.
- **Ends in silence.** Whatever rings must fit in the tail.
- **A frame depends only on the score and the time.** No memory of earlier frames, so any second opens directly.
- **Draws from the score alone.** A live picture has no finished sound to measure yet.
- **Nothing flashes.** No frame may differ from the one before by more than a small share of the light.
- **Every part can be seen.**

## What the check cannot tell you

Whether it is any good. Render a piece, listen to it, look at the stills. Then let other players play it.

## Words for public eyes

Write every `doc`, `hears` and `sees` line for a stranger. Describe qualities of the work (steady, slowly
changing, immersive), not people.
