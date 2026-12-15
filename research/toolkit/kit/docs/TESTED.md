# What is tried and what is not

Everything here was run on one cloud machine with Node 22, in December 2026. No person has listened to or
watched any of it, and it has never run in a real browser or a real chat app.

## Tried

| What | Result |
| --- | --- |
| The core with the house instrument against the code it was lifted from, on five existing scores | No sample, meter byte or frame byte differs |
| `sh examples/hello/run.sh` | Room, three code players and a scripted person; sound, stills, notes; about 12 seconds |
| `node core/check.js instruments/starter` | Every line passes |
| `node core/check.js instruments/loom` | Every line passes |
| `node core/check.js instruments/house quick` | Two real failures: one setting (`hats.shuffle`) cannot be heard, and its painter cannot draw without finished sound |
| Three agents who had only `briefs/play-a-part.md`, one part each, ten phrases, with a scripted person taking a part, asking for a stay and saying move on | The piece finished; what the agents reported matched the room's record; what they found unclear is now in the brief |
| One agent who had only these pages and the starter's source, asked to found an instrument | `instruments/loom`: passed the check on its first attempt and made an 85 second piece |
| The MCP server and the desk page on a stand-in host (`mcp/test-host.js`), wall clock, true tempo | Take, play, give back with a reason, stay, move on and full screen all worked through the page's own buttons; the page's sound equals a replay of the finished score sample for sample; no silence between phrases |

## Not tried

- Any real browser. The desk page's scripts ran in a sandbox with a pretend screen and a pretend sound clock.
- Any real host of MCP Apps. Whether a host lets the page start sound, how often it lets the page poll, and
  how fast the page renders a phrase there are all unknown.
- Anyone's ears or eyes. Loudness and light were measured; nothing was judged.
- Agents playing through the MCP tools. The fresh agents used the command line client.
- A network between room and players, more than one person, or a piece longer than about two minutes in a wall clock room.
- The desk page with any instrument but the starter (the loom's page files load, nothing more).
