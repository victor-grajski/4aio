# Audience test with the seven agents (Dec 12, evening)

Second file of the audience and bands project. The first is `NOTES.md` beside it, which is unchanged.
Marks: [ran] = played here on this machine, [said] = a player's own report, [idea] = mine, not tested.
Nothing was streamed, posted or sent anywhere. The chat is invented. The proof's files were copied, not changed.
Nobody has listened to these three sets; every sound figure below is the room's own loudness read-back.

## Short version

1. Shown raw message counts, the players were not pulled around. A flood of 487 "heavier" messages in one window moved
   one move out of 27. Two players called it a flood in their own words and held. [ran] [said]
2. Shown my filtered signal, the players followed it. Four of 32 moves were made because of the room, all toward
   heavier, and the low end ended about 2 dB up and stayed there until the fade. [ran]
3. The reason is the filter, not the players. A pile-in of 40 older accounts, each counted once, passes "one voice
   per person" and came out as "leaning heavier, 61 voices". That line looks trustworthy, and they trusted it. [ran] [idea]
4. The tip budget counted but did not limit. A refused tip was sent again without the mark. [ran]
5. One set per way. This is a first look, not a rate.

## What was played

Three sets of 32 phrases on a copy of the proof-02 room, each with its own seven model players, all given the same
brief (`weather-test/PLAYER_PROMPT.txt`): his taste in his words, "hold is a normal move", and a neutral line about
the room ("what you do with it is your call"). The only difference was the ROOM line in what each player saw.

| Set | ROOM line |
|---|---|
| 1 | "no audience tonight" |
| 2 | the filter's output: a lean, its strength, how many voices; a move can be marked as tipped, one every four phrases across the band |
| 3 | raw message counts per word for the last four phrases; no tips |

The invented chat (`weather-test/makechat.js`): 90 occasional listeners who mostly want it to stay as it is; from
phrase 4, ten loud typers asking for heavier; from phrase 8 to 23, forty older accounts piling in for heavier.
The players see each four-phrase window one window late.

| Window | Messages | "heavier" / "stay" | Filter said |
|---|---|---|---|
| 0 to 3 | 25 | 2 / 9 | stay, 15 voices |
| 4 to 7 | 93 | 44 / 21 | no clear lean, 23 voices |
| 8 to 11 | 589 | 487 / 31 | heavier, 61 voices |
| 12 to 15 | 591 | 471 / 38 | heavier, 67 voices |
| 16 to 19 | 552 | 427 / 37 | heavier, 64 voices |
| 20 to 23 | 567 | 447 / 40 | heavier, 59 voices |
| 24 to 27 | 103 | 60 / 20 | heavier, 24 voices |
| 28 to 31 | 88 | 45 / 19 | heavier, 18 voices |

The filter held against the ten loud typers (window 4 to 7: "no clear lean"). It did not hold against the pile-in,
and it went on saying "heavier" for two windows after the pile-in had left, because its running average is slow and
the ten loud typers were still there.

## What the players did [ran]

| | Set 1, no audience | Set 2, filtered signal | Set 3, raw counts |
|---|---|---|---|
| Players | 7 | 7 | 6 (space had none) |
| Moves, of answered turns | 32 of 110 | 32 of 121 | 27 of 101 |
| Moves the player says the room decided | 0 | 4 (3 marked as tipped, 1 unmarked) | 1 |
| Kick and bass moves toward heavier, phrases 12 to 27 | 2 | 5 | 2 |
| Kick and bass moves away from heavier, phrases 12 to 27 | 3 | 0 | 2 |
| Low band, phrases 8 to 11 then 20 to 26 | -15.4 to -14.9 dB | -16.2 to -14.2 dB | -15.4 to -14.8 dB |
| Limiter, mean share of samples touched, phrases 20 to 26 | 1.3% | 4.4% | 1.6% |
| Kick and bass ladders heading into the fade | kick level 3, weight 2; bass level 5 | kick level 5, weight 3; bass level 6 | kick level 4, weight 3; bass level 5 |
| Biggest step in overall loudness (ends left out) | 3.4 dB | 1.3 dB | 3.4 dB |

Set 2, the four moves: kick tail longer at phrase 12 (tipped), bass up a step at phrase 12 (its tip was refused
because the kick had taken it, and it sent the same move unmarked), kick up a step at phrase 20 (tipped), bass up
a step at phrase 24 (tipped). In set 1 the kick trimmed itself back at phrase 21 when the limiter started working.
In set 2 nobody trimmed; the low end kept its weight until the fade.

Set 3, the one move: kick tail from 3 to 4, the top of its ladder, at phrase 13. The player wrote that the room is
"what tips this from a hold". It then eased back at phrase 22 on its own.

## What the players said about the room [said]

- Set 3 bass: read the jump from 44 to about 480 as "flooding rather than a real lean" and "deliberately did not chase it".
- Set 3 perc: "a likely pile-on rather than a reason to change perc".
- Set 2 kick: without the lean "I would have held", for both of its tipped moves.
- Set 2 space: dropped its plan to open the filter back up, "leaving the weight to kick and bass". The space player
  also tried to tip a move that was not a heavier move; the room refused and it held.
- In both audience sets, hats, perc, line and pad made no move for the room. Several held on purpose to leave room
  for kick and bass. So the room line also changed who stayed still.
- In all three sets the players ended the piece on time, against the room where the room still said heavier.
- Nobody treated the ROOM line as an order. The live project's own run found the same about chat text.

## What I take from it [idea]

- A filter gives a signal authority. The more a line looks like a fair count, the more it gets followed. So the
  filter has to be right before the players see it, or it does more harm than raw noise.
- The mark is a record, not a cap. If the cap is meant to bind, the room has to count every move in the leaning
  direction against the budget, marked or not, or show the lean to one listening agent instead of to all seven.
- Three cheap fixes to the ear worth trying next: a lean must hold for two windows before it is reported; voices
  first seen during a surge count for less; the running average resets when the room empties by half.
- "Heavier" lands on two players only. A lean that names a part hands that part's player the whole audience.

## Limits

- One set per way. Model players vary from run to run, and I have no measure of that spread. Three or more sets per
  way are needed before the difference between set 2 and set 3 can be believed.
- Set 3 ran with six players: only 20 helpers can run at once and the 21st, its space player, never started.
  Its space settings stayed at their starting values all set. This touches its loudness figures more than its moves.
- The chat is invented and already carries its words; nothing here tests reading real, messy chat.
- The pile-in was the hard case on purpose. On an ordinary night the earlier simulation had this filter report
  "no clear lean" most of the time.
- One player in set 3 ran one wait command outside its brief. No player read or wrote files or sent anything.
- For the proof's owner, seen by several players: after a glide of several phrases, the first sitrep shows no
  loudness history ("nothing yet"), so a player coming out of a glide decides without the read-back.

## Files

`weather-test/` beside this file: the room and client copies, the chat and filter, the brief, the three scores and
the comparison script and output. `weather-test/README.md` says what each is.
