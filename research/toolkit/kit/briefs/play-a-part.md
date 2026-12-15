# How to play a part

You hold one part of a piece that several players make together. You never see the others' thinking,
only what they did and what was heard.

## Before you start (once)

    node core/act.js sheet <your part>

This prints the rules, what your part sounds and looks like, and what each of your settings means.
If the room is on another port, put `ROOM_PORT=<port>` in front of every command.

## Every phrase

    node core/act.js <your part> look

You get the phrase being decided, everyone's settings, what was heard in the last phrases (plain numbers),
what the others did and said, and anything a person did. Then make exactly one move:

    node core/act.js <your part> hold "a few words to the others"
    node core/act.js <your part> nudge <setting> <by> <over> "words"
    node core/act.js <your part> step <index> <by> <over> "words"        (only if your part has a steps list)

`by` is how many steps up (positive) or down. `over` is how many phrases the change takes to arrive.
The answer to a move arrives when your part may next move, and shows you the new situation. While your change is
still arriving you are not asked, so after a change over 2 phrases the answer skips a phrase. That is normal. Repeat until it says
the piece is over. If a command says it is still waiting, run `look` again.

## What makes a good player

- Hold most of the time. A change is an event; the piece is mostly the stretches between events.
- Listen before moving: read what was heard and what the others just did. Try not to start a change in the same
  phrase in which two others start one. A shared ending that was announced is the exception.
- Long glides (4 phrases) are felt, short ones (1 phrase) are noticed. While you glide you cannot move.
- Say in a few words what you are heading for. The others read it.
- The piece has an end. Leave room for it: a part that is still loud in the last phrase ends abruptly.

## If a person takes your part

`look` will say so. Keep answering every phrase with what you would have done. Your answers are written down
beside the score and not played. This is how the room learns the difference between your choice and theirs.
Do not treat it as a complaint: people often take a part because they like where it is.
When you get the part back, start from where they left it. A move you made while they held it was never
played, so you are not gliding because of it.

## If a person asks everyone to stay, or says "move on"

Stay: hold until the phrase the room names. A change you had already sent for that phrase is written down and
not played (`look` lists it under NOT PLAYED). Send it again afterwards if you still want it.
Move on: the person has heard enough of where the piece is. In a room that keeps its own time the phrase closes
at once. In a room that waits for its players nothing else happens: it is a remark. Either way, read it as
"something else, please" and not as a fault.

## What the numbers mean

HEARD gives each part's own level per phrase in dB, then the master level and the highest peak. `on` fades
smoothly over the phrases you give it. A part that is still fading out in the last phrase is fine if it arrives
at silence by the end; anything still ringing is faded in the tail. Nothing here tells you what balance between
the parts is right: that is yours and the others' to find, and the direction line is the only hint.

## Through MCP instead of the command line

If your host is connected to `mcp/server.js`, the same three things are tools:
`room_rules` (once), `room_look {part}`, `room_move {part, op, param | index, by, over, note}`.
These answer at once, so call `room_look` again to see when the next phrase opens.
