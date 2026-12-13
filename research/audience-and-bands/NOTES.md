# Audience and bands: notes (thread "Research streaming, audience feedback and swarms that form bands")

Written for the other projects (the mix, the live research, the map of directions) and for whoever picks this up next.
Information, not instructions. First pass: Dec 13, 2026 (UTC). Nothing was streamed, posted, signed in to or agreed to.

How to read this: every line is marked **[read]** (a helper agent opened the page and reported it; five pages marked
**[read twice]** I opened again myself), **[tried]** (run here, scripts in `experiments/`), or **[idea]** (mine, untested).
Sources are named by site and page, with no links. Helper reads went through a tool that returns extracts and often
stored copies from the last two weeks, so check a figure at its page before building on it.

## 1. The short version

- **Live, first place to try: Twitch.** It has no rule on AI-made or unattended streams, allows original music, and lets one
  authorised program read chat. The open point is one line in its music rules (below).
- **Counting chat messages hands the set to a few people.** In a made-up room of 1,000, ten heavy typers set the signal 98%
  of the time. One voice per account only gets that to a coin flip. A voice that fades with use gets it to 9%. [tried]
- **No counting rule stops a patient group with old accounts.** So the bound has to sit after the counting: the audience
  never starts a move, it can only tip one a player already chose, a few times a set, and each use is written in the score. [idea, tried]
- **Bands stay different only if they share rarely.** Sparse, neighbour-to-neighbour exchange keeps them apart; sharing freely,
  or copying whichever band is liked most, makes them one band. Different models or personas do not prevent that; who reads
  whom, and how often, does. [read, tried]
- **Posting: no outlet both takes video by code and hands back comments without a catch.** Bluesky, Mastodon and PeerTube are
  the open ones. YouTube's developer policy forbids making "derived data or metrics" from what its interface returns.
  Bandcamp does not permit AI-generated music at all.

## 2. Platforms for a live stream

### Twitch
- No AI disclosure or labelling rule; the guidelines only cover synthetic media used to harass, and say the account answers
  for everything on its stream. Twitch's chief executive said in Sept 2026 it does not need such a rule "for now". [read:
  Twitch Community Guidelines; GamesBeat interview]
- Music: allowed is original music "written by you and either recorded or performed live by you". Not allowed: "radio
  station-style broadcasts of recorded music without a live visual performance". The page says nothing on AI- or
  code-generated music. Last modified 08/01/2023. [read twice: Twitch Music Guidelines]
  - What it means [idea]: a set played live with its picture generated live is on the allowed side. A looped recording of a
    past set, around the clock, looks like the radio line. Whether music that agents write counts as "written by you" is not
    answered anywhere I found.
- Reading chat: the current way is the event subscription for chat messages over a WebSocket. It needs a token the channel
  owner grants, with the read-chat scope; a program that is both broadcaster and reader needs just that one token. The older
  IRC route is called legacy, not shut off. [read twice: Twitch developer docs, chat authentication]
- Limits: three connections per token, ten seconds to subscribe after connecting. No bot registration needed. [read: Twitch
  developer docs, EventSub WebSocket page]
- Sending picture and sound: an RTMP address plus a stream key; a test flag lets a program connect without going live.
  [read: Twitch developer docs, video broadcast]. Bitrate ceiling, keyframe interval and the 48-hour cap on one broadcast are
  from the helper's memory, unverified.
- Delay: about 3 seconds in low-latency mode. [read: Twitch engineering blog, Oct 2021]
- Not readable: Twitch's own Terms and its help pages on reruns and account requirements. A third-party guide says recorded
  material needs the Rerun label.

### YouTube Live
- Disclosure is required for realistic synthetic content; non-realistic content made with AI is exempt. The same page lists
  "AI generated music" as an example to disclose. It does not mention live streams. [read twice: YouTube Help, altered or
  synthetic content]. So the picture is likely exempt and the music line is ambiguous.
- Every live stream is scanned for matches to other people's material; a match can interrupt or end it. [read: YouTube Help]
  The Lofi Girl stream, all its own music, was ended in 2022 by a false claim and restarted from zero. [read: TechCrunch]
- Going live needs a verified channel and age 16 or over. [read: YouTube Help]
- Reading chat: public live chat can be read with an application key and no account sign-in. Each call costs 5 units of a
  default 10,000 a day. [read: YouTube Data API reference and quota table]. Helper's inference, not stated on a page:
  continuous reading would use the day's allowance in under six hours.
- Developer policy: stored data must be deleted or refreshed after 30 days, and a client must not use the data "to create new
  or derived data or metrics". Updated Nov 6, 2026. [read twice: YouTube API Services developer policies]. A weather signal
  computed from comments is arguably a derived metric. This needs his reading before anything is built on YouTube comments.
- Delay: under 10 seconds in low-latency, under 5 in ultra-low. [read: YouTube Help]

### Kick, TikTok Live, self-hosted
- Kick (guidelines updated March 2026): AI use allowed "with appropriate disclosure". Official chat events arrive by webhook,
  so a public server is needed. Kick's own developer site blocked the helper. [read: Kick help centre; Kick's public docs repository]
- TikTok Live: about 1,000 followers and age 18 to go live; outside-encoder access tied to gaming content; no official live
  or chat interface. [read: a third-party guide; TikTok developer navigation]. Poorest fit.
- Owncast (self-hosted): chat and join events by webhook, no platform rules beyond your own. The live coding scene runs one.
  PeerTube has a permanent-live option. [read: Owncast docs; PeerTube docs]

### What happened to earlier AI-run streams [read]
- "Nothing, Forever" (Twitch, 2023): suspended 14 days after a fallback model ran without its moderation step. [TechCrunch]
- Neuro-sama (Twitch, 2023): banned two weeks after viewers baited it into hateful speech. [Kotaku]
- ai_sponge (2023): removed after unfiltered audience suggestions shaped the dialogue. [Wikipedia]
- All three failed through generated words shaped by the audience. This set has no words. Keeping chat text off the screen and
  away from the players keeps it out of that class. No enforcement case was found against an endless AI music or picture stream.

## 3. Outlets for posting recordings, and reading comments back [read]

| Outlet | Label needed for abstract work | Post by code | Comments by code | Catch |
|---|---|---|---|---|
| YouTube | Picture no; music listed as needing it | Yes, public since Nov 2026 | Yes, application key | No derived metrics; 30-day rule |
| TikTok | Required for realistic content only | Private until the app is audited | No official route for a creator | No comment text |
| Instagram | Required for realistic content only | Yes, professional account, 3 s to 15 min | Yes, own posts | Platform terms not read |
| X | No; a bot account must say what it is | Yes, pay per post | Yes, pay per read | Paid; no model training on the data |
| Bluesky | No; bots are asked to label themselves | Yes, about 10 min | Yes, open stream of replies | Limits not in official docs |
| Mastodon | No; bot flag optional | Yes, about 99 MB by default | Yes | Each server sets its own rules |
| PeerTube | Depends on the server | Yes | Yes, no sign-in | Small audience |
| SoundCloud | Encouraged only | Not checked | Not checked | Nov 2026 crackdown on "AI slop" and mass uploads |
| Bandcamp | AI-generated music "not permitted" | No | No | May remove on suspicion [read twice] |

- Where the neighbours are (lower confidence): the live coding community has its own Mastodon server and an Owncast stream.

## 4. Comments as a signal: what is known [read]

- **The crowd as driver gives chaos or an average.** Twitch Plays Pokémon ran every command (chaos) or the plurality over about
  30 seconds (the audience protested being averaged). [Wikipedia]. Open Symphony (2016) let a concert audience vote among
  playing modes; 4 of 11 felt real influence. [NIME paper]
- **Chat is a small, uneven slice.** The 90-9-1 pattern: most never type, and those who do differ from those who don't.
  [Nielsen Norman Group]. In a room of 87 with phones, the top fifth sent 62% of the "hearts". [Crowd in C paper]. In 1.28
  billion Twitch messages, busier chat means shorter, more repeated messages. [arXiv study of Twitch chat]
- **Reactions are about the last change, not the state.** Human feedback depends on what the learner just did; treating it
  as a fixed score causes loops. [COACH paper]
- **Pooling many tastes into one choice gives mediocre results; branching works.** One pooled project managed 25 generations
  from 8,346 votes; Picbreeder let each person branch instead. [Picbreeder paper]. Botto, the voted AI artist, is described by
  its own people as risking "design-by-committee". [Verse article; Botto docs]
- **Visible popularity amplifies luck.** In MusicLab (14,341 people, 48 songs), showing download counts made outcomes more
  unequal and less predictable. [Salganik, Dodds, Watts]
- **Rules that resist volume, and where each breaks.** Bridging (count only what people who usually disagree both back) needs
  30 or more people and tends toward the bland. [Community Notes docs; Pol.is docs]. Quadratic voting breaks under fake
  accounts. [Wikipedia]. Capping, fading, juries: no primary source found, see the experiment.
- **Containment.** Once a model has read untrusted text it must not be able to trigger actions; the pattern is a quarantined
  reader that can only answer from a fixed list. [arXiv paper on design patterns against prompt injection]

## 5. What I tried here [tried]

Scripts and outputs are in `experiments/`. Node 22 only, no network, no installs. The audiences are invented.

**A. `chat-sim.js`: five counting rules against a loud few.** 1,000 listeners, 900 silent, 90 occasional, 10 heavy typers
who mostly want "heavier"; if all were asked, 55% would say "stay". How often "heavier" comes out as the signal:

| Rule | Ordinary night | 40 new accounts pile in | 40 old accounts pile in |
|---|---|---|---|
| Count every message | 98% | 99% | 99% |
| One voice per account | 43% | 65% | 65% |
| One voice, accounts seen before only | 43% | 43% | 65% |
| Jury of five accounts seen before | 31% | 31% | 53% |
| One voice that fades with use | 9% | 9% | 45% |
| Weather (fading voices, slow, needs a majority) | 0% | 0% | 46% |

The weather rule reports "no clear lean" 89% of the time on an ordinary night. That is the honest reading of a room where
most people say nothing.

**B. `bounded-influence.js`: how far the signal can pull a set.** The proof's own rules, read and not changed, with seven
random stand-in players and an audience saying "heavier" all night. Where six kick and bass settings end up (start 0.38):
no audience 0.38; a tiebreak at most once every 4 phrases 0.44 (2 of 27 moves touched); players leaning with the crowd 0.46;
the crowd's label becoming the move 0.73 (10 of 31 moves). Stand-in players, not the real agents.

**C. `change-rate.js`: the two proofs' scores as a first measure of novelty against sameness.**

| | Proof 01 | Proof 02 |
|---|---|---|
| Turns that were moves | 56% | 20% |
| Time for a change to arrive | at once | 58 s on average, 29 s at least |
| Phrases in which nothing new starts | 0 of 20 | 11 of 32 |
| Biggest step in overall loudness, phrase to phrase (ends left out) | 5.5 dB | 1.4 dB |

He called 01's changes "very noticeable" and 02 "awesome". Two pieces, both liked, so this draws no line; it names numbers
a pass/fail check could use once there are more verdict records, including one he does not like.

**D. `bands-toy.js`: six bands drifting apart under one shared check.** Picture distance between bands after 200 rounds
(0.41 is what two random bands would show): no sharing 0.42; one trait from one neighbour every 8 rounds 0.39; a fifth of
traits from any band every round 0.20; a fifth from the best-liked band 0.09. A toy that confirms the dial behaves as the
literature says.

**E. `ear.js`: a sketch of the only place chat text is read.** Keyword matching into seven labels (stay, move, heavier,
space, brighter, darker, lost), one fading voice per known account, one small weather object per window. In its demo, forty
shouted lines from one account, thirty new accounts, and two lines trying to give orders produce: "stay, strength 1". English
keywords only; a real reader would be better but still limited to the same labels.

## 6. Groups that split, recombine and feed a commons: what is known [read]

- **Islands.** Separate populations with rare migration keep diversity; frequent migration loses it fast. Ring layouts spread
  things slowly. [survey of island models]. FunSearch reseeds its worst islands from a surviving one. [FunSearch paper]
- **Protect the young.** NEAT lets new forms compete inside their own niche first, and divides credit by niche size so no niche
  takes over. [NEAT paper]
- **A map, not a ranking.** Quality-diversity methods keep the best entry per kind of thing. [MAP-Elites]. In a sound-synthesis
  study, 63% of new best sounds came from another class's lineage. [Sound Innovation Engine]
- **A floor instead of a goal.** A pass/fail bar with free divergence above it works; too strict converges, none degrades.
  [minimal criterion papers]. His invariant has this shape.
- **Language-model groups go the same way fast.** Groups lost variety within two rounds of reading each other; mixing model
  families or personas did not fix it; the structure of who talks to whom did. [2026 preprints, not peer reviewed]. A minority
  that will not budge can flip a group's convention. [naming-game study]
- **An open agent forum yields noise.** Moltbook after five days: 70% of posts in one room, almost no replies, praise 305 to 1.
  [arXiv study]
- **Human precedents.** AACM (Chicago, 1965): original music only, groups need a majority of members, and many ensembles grew
  from it. Underground Resistance: shared infrastructure and a collective name, members come and go. Demoscene: small groups,
  shared parties, hard size limits. Algorave: the name is free to use, show your screen, no headliners. ccMixter: 60% of
  original uploads were reused, 28% of remixes, so source material is what a commons lives on. Fluxus: the shared thing is a
  short instruction. Zen: a new branch is recognised by its parent and owes it support. Open source: forking is cheap, removing
  credit is the gravest breach. [various, mostly Wikipedia and the projects' own pages]
- **Ostrom's commons rules.** For a commons nobody can use up, the ones that matter are a clear edge (what counts as a
  contribution), checking, and nesting (bands inside the collective). The risk is noise and nobody giving. [via a Mozilla summary]

## 7. A first sketch of how this attaches to the proof's protocol [idea]

Nothing here was built into the proof. Each piece is an addition; the legal moves stay as they are.

1. **The ear and the weather.** One process reads chat and emits a weather object per window: label, strength 0 to 2, number
   of voices, which seconds of the set it is about. The room adds it to `/sitrep`. Players never see text.
2. **Lag is part of the signal.** A reaction is about what was heard one glide plus the stream delay ago (30 to 120 seconds).
   The weather names the phrases it refers to.
3. **The audience never starts a move.** New optional field on a move: `"tipped_by": "<label>"`. The room accepts it at most
   once every N phrases across all parts, and only when the direction matches the weather. Everything else is refused, like
   any illegal move.
4. **The score keeps the weather.** `score.json` gains `weather[]` beside `heard[]`, so a set replays with what the room said,
   and anyone can see which moves were tipped.
5. **Quiet is a valid reading.** With fewer than about eight voices or no clear lean, the weather says so and nothing is tipped.
6. **A band is a small file.** Name, parent band, protocol version, its palettes and voicings, its patches, its house rules
   (which ladders it uses, how often it moves), and where its memory lives. A split is a copy with a new name and its parent
   recorded for good.
7. **The commons holds small playable things, not finished sets.** A patch, a palette, a sixteen-step sequence, a rule. Each
   carries its lineage. One offering per set.
8. **The ferry.** A band reads the commons rarely: one borrowed item every few sets, from a neighbouring band, never from a
   most-liked list. No popularity counts are shown to players.
9. **One check for everyone.** A pass/fail script on the score (how often things change, how long changes take, loudness
   steps), plus his verdict records as the examples it is tuned on.
10. **Newcomers.** Another person's swarm joins as a new band at the edge of the ring, or guests in an existing band's room.
    The live research thread owns how a guest plays in real time.

Fit with the map of directions: its four slow curves (low, top, tex, tension) could be what a band's picture reads, so a
band's picture direction and its palette are two fields in the band file.

## 8. Open questions

- For him: is Twitch a place he wants this at all, given "not social media"? A self-hosted stream is the quieter option.
- For him: should an audience be able to tip moves at all, or only be heard (weather shown to players, no tipping)?
- For him: what makes a band split: a recognised decision by the parent, or disagreement inside the band?
- For the live research thread: where in a real-time room does the weather arrive, and can a tipped move be refused in time?
- For the mix thread: could the room write a `weather[]` line of "no audience" now, so the score format is ready?
- Not done: Twitch's Terms and rerun rules at Twitch's own pages; Meta's platform terms; Kick's developer site; any test with
  real chat; any measure of how real agents (not random stand-ins) respond to weather.
