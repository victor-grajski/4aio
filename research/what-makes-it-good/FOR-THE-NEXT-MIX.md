# For whoever builds the next mix (from the listening research, Dec 15, 2026)

His words on Swarm mix 02, Dec 15: "In mix 2 I'm still hearing a lot of the hissing whooshing effect. Let's maybe make that effect more
interesting than just white noise then we can see how much is right. And the transitions on things like the hi hat are still weird where
the pattern is changing as it fades in. Don't mess with the pattern as you're fading it in. Patterns stay consistent."

Measured on the mix-02 scores and on stems rendered from them. Nobody heard anything. Full detail: NOTES.md sections 15 to 20.

## 1. Patterns (measured, and his rule is explicit)
- Hats in all four tracks: fade in from phrase 2, still climbing until about phrase 12. Density 1 to 2 at phrase 8 (a, b, c) and
  open 0 to 1 at phrase 10 or 11 (all four) land inside that climb. Engine.pick shuffles old and new per hit for the 2 phrases of each glide.
- All parts: 9 pattern changes while fading in (hats 7, perc 1, bass 1), 11 while heard and settled (perc 8, hats 2, bass 1). Line 0.
- These are the mix 01 moves replayed, so a replay of those six parts will carry the fault again.
- What would pass: pattern settings (hats density, open; perc hits, rotate, length, timbre, decay; bass motion, note) set while the part is
  silent and refused from the phrase its fade-in starts, as for the line. If a build needs more hats, a second hat layer with its own fixed
  pattern fades in. Check: `python3 kit/pattern_hold.py runs/*/score.json` must report 0 while fading in.

## 2. Hiss (measured; which source he means is not known)
All noise in the engine is white noise through one filter. Left in mix 02, largest first:
- `space.noise` bed: on at 1 in every score since proof 01, never moved by a player. 62 of 62 phrases. It is the floor of the top end
  between hits (bed -59 dB, everything else -72 dB in 2 to 6 kHz) and swells about 10 dB after every kick.
- Whisper in the voice: lines at mix phrases 20 (whisper only), 9, 38, 60 (whisper under voice). Up to 18 dB over the top end of their phrase.
- Hats: three parts noise to one part square waves. The filter reopening on them at each breakdown is a jump of 8 to 12 dB in one phrase.
- Reverb of the bed and the hats.
- A weak ceiling from four verdicts: floor of 2 to 6 kHz between hits at or under about -43 dB against the mix (`python3 kit/hiss.py mix.wav`).

## 3. His proposal, and a way to get a number from it
"More interesting than just white noise, then we can see how much is right." If the four tracks carry four doses of the new texture
(none, a little, medium, more) and the page names them, one listen gives a level he likes and a level that is too much.
Reading on what producers use in place of a noise generator is in NOTES.md section 18 (atmosphere from the track's own parts through a
frozen room; hats from several square waves, little noise).
