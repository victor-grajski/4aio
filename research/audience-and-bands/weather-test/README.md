# Weather test: files

Everything here was made for the audience test (Dec 12 evening). The proof's own files were read and copied, never changed.
Results in plain words: `../WEATHER-TEST.md`.

- `room.js`, `act.js`: copies of the proof-02 room and client with three additions (a ROOM line in the sitrep, an optional
  `tipped_by` mark with a budget of one every four phrases, the weather saved in the score). They need the proof-02
  `src/protocol.js`, `src/audio.js` and `partdoc.js` beside them to run; those are not copied here.
- `makechat.js`, `ear.js`, `rng.js`: the made-up chat and the filter. `chat.jsonl` is the invented chat,
  `weather.filtered.json` and `weather.raw.json` are what each room showed the players, phrase by phrase.
- `PLAYER_PROMPT.txt`: the one brief every player got, in all three sets.
- `set1/` no audience, `set2/` filtered signal with tips, `set3/` raw message counts (six players, the space part had none).
  Each holds `score.json` (same form as the proof's score, plus `weather[]`, `tips_refused[]`, `tipped_by` on events) and the room's log.
- `compare.js`, `compare.out.txt`: the numbers in the results file. `smoke.js`: the bot test of the tip budget.
