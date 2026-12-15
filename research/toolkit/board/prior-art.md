# Prior art: how comparable open toolkits are shaped

Reading done 2026-12-13. Purpose: inform how a clock + parts-on-ladders + moves + score + deterministic engine + one-file painter project could become a toolkit / SDK.

How to read the marks:

- **[read]** = the project's own page was fetched and read (through a fetch tool that returns the page as text; several pages came from a stored copy dated Sept–Dec 2026). The address follows the fact.
- **[listing only]** = seen only on a directory / index / search listing, not the project's own repo or docs.
- **[from prior knowledge, not read]** = not confirmed on any page in this pass.
- "Not stated on the page" means exactly that: the page was read and did not say.

Letters used per project: (a) stable spec/protocol, (b) reference implementation(s), (c) the unit a newcomer writes, (d) first run, (e) versioning/compatibility, (f) license.

---

## 1. Shared-clock music systems with many players

### TidalCycles + SuperDirt

- (a) The contract between pattern language and sound engine is an OSC message. A Tidal `Target` record holds name, address, port, latency and a schedule mode; an `OSC` record holds an address pattern plus either positional args (`ArgList`, each a name + default; `Nothing` = required, message not sent without it) or `Named` (string name then value, any order, with a `requiredArgs` gate). [read] https://tidalcycles.org/docs/configuration/MIDIOSC/osc/
- (a) Three schedule modes: `Live` (send at the right time minus latency), `Pre BundleStamp` (wrap in a timestamped OSC bundle sent ahead; receiver schedules), `Pre MessageStamp` (timestamp in explicit `sec`/`usec` fields). [read] same page
- (a) Tidal always fills in `cps` (cycles per second), `cycle` (event start in cycles) and `delta` (event duration in seconds) when present in the structure. [read] same page
- (a) Example on the page for `sound "bd" # speed 2`: a bundle whose message is `/dirt/play ,sfsfsfsisssf` with name/value pairs `s`=`bd`, `speed`=2 plus `cps`, `cycle`, `delta`, `orbit`. [read] same page
- (a) Control back-channel: Tidal listens for `/ctrl` key/value messages on 127.0.0.1:6010; from 1.7.4 playback paths `/mute`, `/solo`, `/hush` use the same port. [read] same page
- (b) SuperDirt is "a SuperCollider implementation of the Dirt sampler", a general framework for playing samples and synths, controllable over OSC or from sclang; also used by Sardine (Python). [read] https://codeberg.org/musikinformatik/SuperDirt
- (c) Extension units on the engine side: add a sample folder (`~dirt.loadSoundFiles(...)`), add or edit SynthDefs in `synths/default-synths.scd`. A new SynthDef becomes callable from Tidal by name. [read] same page
- (c) Extension on the language side: a new parameter is one line (`pF "intensity"`), and one stream can feed several targets (`oscmap`). [read] https://tidalcycles.org/docs/configuration/MIDIOSC/osc/
- (d) SuperDirt first run: `include("SuperDirt");` in SuperCollider (also installs the sample quark), then `SuperDirt.start`. [read] https://codeberg.org/musikinformatik/SuperDirt
- (e) No version field in the message was shown; the docs page marks behaviour by Tidal release ("1.7.x+", "from 1.7.4"). [read] tidalcycles.org page above. SuperDirt requires SuperCollider 3.7+. [read] codeberg page above
- (f) SuperDirt: GPL v2 or later. [read] codeberg page above. Tidal's own license: GPL-3 [from prior knowledge, not read].
- Default SuperDirt port 57120: [from prior knowledge, not read] (the README read says only that the port can be passed at start).

### Strudel

- (a)/(b) Pipeline as documented: user code → transpiler (acorn/escodegen; double-quoted strings become mini-notation) → evaluates to a `Pattern` → a scheduler at a fixed interval queries the pattern for events in the next time span → an output's `onSchedule` callback fires per event. [read] https://strudel.cc/technical-manual/repl/
- (a) "`Pattern.queryArc` is a pure function", so the query interval can change without changing the output; a code change takes effect at the next scheduling callback. REPL uses a 50 ms query interval and 100 ms minimum latency. [read] same page
- (a) An event ("hap") has a `value` that is an object of control parameters, e.g. `{ note: 'c3', cutoff: 1000, s: 'sawtooth' }`, and a `whole` with `begin` and duration. The control-parameter set is "based on the ones used by Tidal and SuperDirt". [read] same page
- (b) Package split: umbrella `repl` and `web`; essential `core` (pattern engine), `mini` (mini-notation parser), `transpiler`; outputs `webaudio` (default), `osc`, `midi`, `csound`, `soundfonts`, `serial`; language extensions `tonal`, `xen`. Retired packages are listed as such (`webdirt` replaced by `webaudio`; `@strudel.cycles/*` renamed `@strudel/*` at 0.10.0). [read] https://strudel.cc/technical-manual/packages/
- (b) Talking to SuperDirt: run `pnpm run osc` in the Strudel repo to start a server that "forwards OSC messages from Strudel REPL to SuperCollider"; `.osc()` sends each event as OSC. Ports not given on the page. MIDI out works with no extra software via `.midi()`. [read] https://strudel.cc/learn/input-output/
- (d) First run: open strudel.cc in a browser; local dev is `pnpm i` then `pnpm dev`. [read] https://codeberg.org/yaxu/strudel (a fork whose README names upstream as codeberg.org/uzu/strudel)
- (f) AGPL-3.0; README says Strudel code can only be shared within free/open-source projects under the same license. [read] same page
- `superdough` as the name of the audio engine package: [from prior knowledge, not read] (not on the two manual pages read).

### SuperCollider (language / server split)

- (a) Two autonomous programs: server (scsynth or supernova) and client/language (sclang), talking over "a subset of Open Sound Control", TCP or UDP. The server "knows nothing about SC code, objects, Object Oriented Programming"; it handles only low-level OSC. Any OSC-capable client (Java, Python, Max/MSP named) can drive it. [read] https://docs.supercollider.online/Guides/ClientVsServer.html
- (a) The wire contract is one reference page: nine command groups (top-level, synth definition, node, synth, group, unit generator, buffer, control bus, non-real-time) plus replies and notifications. Examples: `/s_new` (def name, synth id, add action 0–4, target id, then control name/value pairs), `/n_set` (node id, then control/value pairs), `/d_recv` (def bytes, optional completion message, replies `/done`). [read] https://docs.supercollider.online/Reference/Server-Command-Reference.html
- (e) `/version` returns program name, major, minor, patch, git branch, commit hash, and the page says it is "mostly useful for alternate clients". Command numbers are a fixed enum; new ones "may be added at the end". Differences between the two servers are flagged inline (e.g. a field supernova does not support). [read] same page
- (a) There is a Non Real Time mode in the same command set (bundle timestamps set the file timeline). [read] same page
- (f) GPL-3 [from prior knowledge, not read].

### Estuary

- What it is: browser platform for collaboration and learning through live coding; sound, music and visuals; supports networked ensembles; nothing to install — open a deployment (a test server is named). Repo folders `client`, `common`, `server`, `static`, plus a `JSoLangs` folder. [read] https://github.com/dktr0/estuary
- A "heterogeneous mix of live coding languages" can be used together in collaborative "ensembles"; moving toward a modular "sandbox" where languages, widgets and media resources combine on the fly. [read] https://zenodo.org/record/6767377 (abstract page only)
- (f) GPL-3.0. [read] https://github.com/dktr0/estuary
- How the ensemble shares code panels and one tempo/clock: **could not read** (the paper PDF came back as binary; the README does not say). Ensemble-wide shared tempo synchronised via the server, and each browser rendering locally: [from prior knowledge, not read].

### Flok

- "Web-based P2P collaborative editor for live coding music and graphics", "Similar to Etherpad, but focused on code evaluation for livecoding". A session has one or more **slots**, each assigned a **target** (language/tool); users join by shared URL. Uses Yjs for the shared editor; `flok-server` handles sessions. [read] https://codeberg.org/munshkr/flok
- Targets: web-based (run in each browser) Hydra, p5.js, Strudel, Mercury Web, textmode.js; REPL-based via `flok-repl` (TidalCycles, SuperCollider, FoxDot, Renardo, Sardine, Zwirn, Mercury); a "dummy" target forwards code to an OSC server; any interpreter with a REPL can be used. [read] same page
- What is shared is **text**, not sound or a clock: REPL targets evaluate on the machine running `flok-repl`; the README warns that on a public server "anyone can execute code on your computer". No clock-sync mechanism is described. [read] same page
- (d) First run: visit flok.cc, create a session; or `npx flok-web@latest` for a local server. [read] same page
- (b) Packages: apps `flok-web`, `flok-repl`, `flok-server`; libraries `@flok-editor/pubsub`, `session`, `server-middleware`, `cm-eval`, `lang-tidal`; an `example-vanilla-js`. [read] same page
- (f) GPL 3+. The GitHub repo is archived (June 2025); development moved to Codeberg. [read] https://github.com/munshkr/flok

### Troop

- Real-time collaborative tool for group live coding "within the same document across multiple computers"; not a language. "Code executed by one client is executed on every client" — each client sends code to its own interpreter; alternatively one "master" laptop makes sound and others join with `--mode none`. [read] https://github.com/Qirky/Troop
- Languages: FoxDot (default), TidalCycles, SuperCollider, Sonic Pi; "hypothetically" any interpreter taking string input. [read] same page
- (d) One person runs `run-server.py` (port 57890), each player runs `run-client.py`, picks an interpreter, evaluates a line with Ctrl+Return. [read] same page
- Clock/tempo sync between clients: not stated on the page. License: not stated on the page. [read] same page

### Ableton Link

- (a) What is shared: **tempo** (all timelines advance at the same rate), **beat** (timelines differ only by a whole number of beats), **phase** (peers with the same *quantum* align bar/loop boundaries; the quantum is chosen per app), and from Link version 3 **start/stop** (changes only on user action; joiners do not adopt the current state). Optional later additions: arrangement position, and Link Audio (named audio channels). [read] https://ableton.github.io/link
- (a) What is not shared: beat numbers, song position (unless both opt in), anything about content. No master; any peer may propose a tempo and each adopts the last value seen; peers find each other on the local network; anyone can join or leave without disturbing the rest. [read] same page
- (a) API shape: a session state = a timeline (a beat/time/tempo triple) plus start/stop; clients **capture** a snapshot, modify it, **commit** it. Separate realtime-safe and app-thread versions. [read] same page
- (b) Shipped as a header-only C++ library (`Link.hpp`); examples `LinkHut`, `LinkAudioHut`; iOS uses a separate LinkKit SDK. [read] https://www.github.com/Ableton/link
- (c) The unit an adopter writes is an integration, not a plugin: call capture/commit from the audio callback.
- (e)/conformance: a written **test plan** (TEMPO-1..5, BEATTIME-1..2, STARTSTOPSTATE-1..2, AUDIOENGINE-1..2 incl. "within 3 ms", etc.) to "verify the applicable cases before releasing your app"; README says apps should follow TEST-PLAN.md to behave consistently. Tempo range 20–999 BPM. No statement about wire-protocol versioning on the pages read. [read] both pages
- (f) Dual: GPLv2+ or a proprietary license from Ableton. [read] github page

### Open Sound Control (OSC 1.0)

- (a) Five atomic types (int32, timetag, float32, string, blob), all 32-bit aligned. A message = address pattern (string starting `/`) + type-tag string (starts `,`, one letter per argument) + arguments. A bundle = `#bundle` + 64-bit NTP-style time tag + sized elements (messages or nested bundles); messages in one bundle are atomic and in order; a future time tag means "hold until then". Address patterns support `?`, `*`, `[...]`, `{a,b}`. Described as "open, transport-independent, message-based". [read] https://opensoundcontrol.stanford.edu/spec-1_0.html
- (e) No version field in a message; unknown type tags → discard the message. [read] same page
- (f) Page footer states CC BY. [read] same page

### MIDI 1.0

- (a) Message = one status byte + data bytes; channel voice messages carry a 4-bit channel; the seven kinds are note off, note on, poly pressure, control change, program change, channel pressure, pitch bend. System real-time: timing clock (24 per quarter note), start, continue, stop. [read] https://midi.org/summary-of-midi-1-0-messages
- (f) The summary is public; the detailed spec is offered as a download behind joining the association. [read] same page. Full spec: not read.

---

## 2. One-file visual extension units

### ISF (Interactive Shader Format)

- (c) One `.fs` file: a JSON blob in a comment at the top, then GLSL with `void main()`. [read] https://docs.isf.video/quickstart
- (a) JSON header keys: `ISFVSN` (spec version string; treated as mandatory, missing = assume 1.0), `VSN` (the file's own version), `DESCRIPTION`, `CATEGORIES`, `INPUTS`, `PASSES`, `IMPORTED`. [read] https://docs.isf.video/ref_json
- (a) Each input: `NAME` (also the variable name in the shader), `TYPE`, optional `LABEL`, `DEFAULT`, `MIN`, `MAX`, `IDENTITY`; `long` inputs take `VALUES` + `LABELS` (a fixed menu of integer choices). Types: `event`, `bool`, `long`, `float`, `point2D`, `color`, `image`, `audio`, `audioFFT`. [read] same page
- (a) What the host hands the file automatically: `TIME`, `TIMEDELTA`, `FRAMEINDEX`, `DATE`, `RENDERSIZE`, `PASSINDEX`, `isf_FragNormCoord`, plus one uniform per declared input, plus `IMG_PIXEL` / `IMG_NORM_PIXEL` / `IMG_SIZE`. Audio arrives as an image (rows = channels, columns = samples or FFT bins). [read] https://www.github.com/mrRay/ISF_Spec and https://docs.isf.video/quickstart
- (d) First example: "All Orange.fs" — sets every pixel orange. [read] https://docs.isf.video/quickstart
- (b) The spec is a README in a tiny repo (README + LICENSE). Several independent hosts: ISF Editor (also the test app), ISFMSLKit (Metal), VVISF-GL (C++/OpenGL), ISF-JS-Renderer (WebGL); a test/tutorial filter pack and an ISF-FILES repo of 200+ files. [read] https://www.github.com/mrRay/ISF_Spec
- (e) v1 → v2 was a renaming/additions pass (e.g. `vv_FragNormCoord` → `isf_FragNormCoord`, new `audio`/`audioFFT`, new version keys); hosts wanting old files are pointed to the v1 spec. [read] same page
- (f) Spec repo: MIT. [read] same page

### Shadertoy

- (a)/(c) One function: `void mainImage( out vec4 fragColor, in vec2 fragCoord );` (and `vec2 mainSound( float time )` for sound shaders). [read] https://www.shadertoy.com/howto
- (a) Fixed inputs handed by the host, same names for every shader: `iResolution`, `iTime`, `iTimeDelta`, `iFrame`, `iChannelTime[4]`, `iMouse`, `iDate`, `iSampleRate`, `iChannelResolution[4]`, `iChanneli` (four channels). No per-shader declared parameters. [read] same page
- The convention is reused outside the site: three.js documents wrapping `mainImage` with a 3-line `main()` and declaring the same uniforms. [read] https://threejs.org/manual/en/shadertoy.html
- (e)/(f): not stated on the pages read.

### Hydra (hydra-synth)

- (b) `hydra-synth` is the engine as a JS module; the web editor is a separate repo. Marked "experimental / in-progress". [read] https://github.com/hydra-synth/hydra-synth
- (d) First run: `new Hydra({ detectAudio: false })` then `osc(4, 0.1, 1.2).out()`. Options include `canvas`, `autoLoop` (set false and call `tick(dt)` yourself), `makeGlobal` (false → use the instance's `synth`, so several canvases can coexist). [read] same page
- (a) What the host hands a sketch: `time`, `speed`, `bpm` (rate at which arrays are stepped; default 30), `width`/`height`, `mouse`, `update(dt)`; audio as `a.fft[i]` in 0–1 with `a.setBins`, `a.setSmooth`, `a.setCutoff`, `a.setScale`; any numeric argument may be an arrow function. [read] https://hydra.ojack.xyz/docs/docs/learning/video-synth-basics/settings and https://hydra.ojack.xyz/docs/docs/learning/sequencing-and-interactivity/audio/
- (c) The extension unit is one object passed to `setFunction`: `name`, `type` (`src` | `color` | `coord` | `combine` | `combineCoord`), `inputs` (each `name`, `type`, `default`), `glsl` (a function body). The type fixes the arguments the body receives (`_st`, `_c0`, `_c1`) and what it returns. [read] https://hydra.ojack.xyz/docs/docs/learning/extending-hydra/glsl
- (f) AGPL-3.0. [read] github page above

### MilkDrop presets / projectM / butterchurn

- (c) A preset is one `.milk` text file: init code, per-frame equations, per-vertex equations, up to 4 custom shapes and 4 custom waves, and (MilkDrop 2) a warp shader and a composite shader. [read] https://www.geisswerks.com/milkdrop/milkdrop_preset_authoring.html (first 100,000 of ~111,000 characters)
- (a) What the host hands every preset: `time`, `fps`, `frame`, `progress`; audio levels `bass`, `mid`, `treb` and smoothed `bass_att`, `mid_att`, `treb_att`, normalised so that "1 is normal; below ~0.7 is quiet; above ~1.3 is loud"; carry variables `q1`–`q32` between code sections; mesh/aspect info. [read] same page
- (e) No explicit version field described; MilkDrop 1 vs 2 differ by presence of shaders; an in-app command upgrades a v1 preset, after which it may not run on v1. [read] same page
- (b) The format outlived its first host. projectM: an open reimplementation; this repo is only the core library (parses presets, analyses PCM, renders with OpenGL); frontends and preset packs live in separate repos; the library ships no presets. LGPL-2.1. [read] https://github.com/projectM-visualizer/projectm
- (b) butterchurn: WebGL implementation; usage is create visualizer from an audio context + canvas, connect an audio node, `loadPreset(preset, blendSeconds)`, `render()`; presets come from a separate `butterchurn-presets` package. MIT. [read] https://github.com/jberg/butterchurn

### p5.js addons and Processing libraries

- p5.js (c): an addon is one function `(p5, fn, lifecycles)` passed to `p5.registerAddon()`; `fn` is the prototype, so anything attached becomes a sketch function. Lifecycle hooks: `presetup`, `postsetup`, `predraw`, `postdraw`, `remove`. Naming rules (don't overwrite p5 names; files named `p5.something.js`). [read] https://p5js.org/contribute/creating_libraries/
- p5.js registry: authors host and maintain their own library; to be listed, open a pull request to the website repo; "We only feature addon libraries that are fully open source." [read] same page
- Processing (c): a zip with a fixed layout — `library/theLibrary.jar`, `reference/`, `examples/`, `src/`, `library.properties` — plus a stable home page; a Library Template is the suggested start. Examples appear in the IDE's Examples menu. Source "strongly encouraged". [read] https://github.com/benfry/processing4/wiki/Library-Guidelines
- Processing `library.properties` fields and how the Contribution Manager finds libraries: not on the page read. [from prior knowledge, not read]: the properties file carries min/max compatible Processing revision numbers.

---

## 3. Plugin-contract ecosystems

### ComfyUI custom nodes

- (c) A node is a Python class with four declared things: `CATEGORY`, an `INPUT_TYPES` classmethod (declares inputs and their types), `RETURN_TYPES`, and `FUNCTION` (name of the method to run); a module-level `NODE_CLASS_MAPPINGS` dict registers it. The walkthrough's class is about 7 lines before the function body (my count). [read] https://docs.comfy.org/custom-nodes/walkthrough.md
- (d) `comfy node scaffold` from `ComfyUI/custom_nodes` asks a few questions and creates the project; restart the server to see the node. [read] same page
- (e)/registry: publishing uses `pyproject.toml`: required `[project] name`, `version`, a repository URL, and `[tool.comfy] PublisherId`; optional `DisplayName`, `Icon`, `Banner`, `requires-comfyui` (version specifiers), `includes`. Semantic versioning X.Y.Z. Frontend compatibility via a `comfyui-frontend-package` dependency; OS/GPU via classifiers. No validator described on the page. [read] https://docs.comfy.org/registry/specifications.md
- (f) License field is optional per node pack. [read] same page. ComfyUI core license GPL-3 [from prior knowledge, not read].

### VCV Rack

- (c) A module overrides `process(const ProcessArgs &args)`, called once per audio frame, and reads/writes four indexed kinds of thing: params, inputs, outputs, lights. [read] https://vcvrack.com/manual/PluginDevelopmentTutorial
- (d) `helper.py createplugin MyPlugin` (writes `plugin.json`), draw an SVG panel, `helper.py createmodule ...` generates the source from the SVG, add DSP, `make install`. Needs the Rack SDK, not Rack's source. Tutorial module: a sine oscillator with one knob, one input, one output, one light. [read] same page
- (e) `plugin.json`: `slug`, `name`, `version`, `license` (SPDX id), `modules[]` each with `slug`, `name`, `tags` from a fixed list. Version is `MAJOR.MINOR.REVISION` where MAJOR should match the Rack major it targets; slugs "must never change, otherwise patch compatibility would be broken"; names may change freely. `minRackVersion` filters downloads. [read] https://vcvrack.com/manual/Manifest
- (e) Across a major version: "nearly backward-compatible"; 90% of plugins "only require a version update and a recompile". [read] https://vcvrack.com/manual/Migrate2
- Registry: the VCV Library reads the manifest. [read] Manifest page. Rack license (GPL-3 with exceptions): [from prior knowledge, not read].

### CLAP

- (a) "A stable ABI" so hosts and plugins interoperate. Two central objects, `clap_host` and `clap_plugin`; entry point declared in `entry.h`. Nearly everything else is an **extension**: a C interface fetched by string id (`"clap/XXX"`), result checked for NULL; drafts live in `ext/draft`; ids should carry a version in case the ABI breaks. [read] https://github.com/roelofvkr/clap (a fork's README) and https://awesome.ecosyste.ms/projects/github.com%2Ffree-audio%2Fclap (mirror of upstream README). Upstream repo page itself: not read.
- (e) "a plugin binary compiled with CLAP 1.x can be loaded by any other CLAP 1.y". [read] both
- (c)/(d) `src/plugin-template.c` is "a very minimal example". [read] fork README
- Conformance: `clap-validator`, "a validator and automatic test suite for CLAP plugins". [read] both
- (f) MIT. [read] ecosyste.ms mirror

### LV2

- (a) Core API is one small C header (`lv2.h`); everything advanced is an extension; anyone may write an extension and try it in real hosts before proposing it as standard; features can be optional for graceful fallback. [read] https://lv2plug.in/pages/why-lv2.html
- (a)/(c) A plugin lives in a **bundle** directory whose top-level `manifest.ttl` MUST hold everything a host needs to discover the contents; hosts scan the data, they do not need to run the code; bundles can be renamed/moved. Static metadata is kept separate from code. [read] https://lv2plug.in/pages/bundle-definition.html and why-lv2 page
- (e) New data can be added to a description without breaking compatibility; no versioning scheme stated on the pages read. [read] why-lv2 page
- Validation tools (`lv2lint`, `lv2_validate`): [listing only] (search results; pages not opened).
- (f) ISC. [read] why-lv2 page

### Pure Data externals

- (c) Hello world is about 27 lines of C: a class pointer, a struct whose first member is `t_object`, a bang method, a `_new` constructor, and a `helloworld_setup()` that calls `class_new` and `class_addbang`. Pd finds it by **name convention**: file name = class name + platform suffix, and it calls `<name>_setup()`. [read] https://github.com/pure-data/externals-howto
- Registry: deken. A package is a zip renamed `.dek`; the **file name carries the metadata**: `mylibrary[v0.0.1](Linux-amd64-32)(Windows-amd64-32)...dek` (name, version, OS-CPU-float size). An objects list (`.dek.txt`) is generated from help patches; plus sha256 and optional GPG signature. Upload needs a puredata.info account. [read] https://deken.puredata.info/docs/devs
- (e) The header `m_pd.h` is the contract; no versioning statement on the pages read. Build with pd-lib-builder: present in the repo, not described on the page. License of the how-to: not stated on the page.

---

## 4. Agent-facing packaging

### Model Context Protocol (MCP)

- (a) A server declares a `tools` capability and answers `tools/list` with tools, each: `name`, optional `title`, `description`, `inputSchema` (JSON Schema, must be an object), optional `outputSchema`, `annotations`, `icons`. Calls are `tools/call` with `name` + `arguments`; results carry `content` (text/image/audio/resource) and optionally `structuredContent`; tool failures the model can fix come back as a normal result with `isError: true`, protocol failures as JSON-RPC errors. Servers SHOULD return tools in a deterministic order. [read] https://modelcontextprotocol.io/specification/latest/server/tools.md (page content is revision 2026-07-28)
- (a) Zero-context start for an agent: connect, call `tools/list`, read names + descriptions + schemas. The page states the spec has no protocol-level session; state across calls should be an explicit handle returned by one tool and passed to the next. [read] same page
- (e) Versions are date strings. In 2026-07-28 there is no handshake: every request carries its protocol version; an unsupported version gets an error listing supported versions and the client retries. Servers MUST implement `server/discover`. Optional extensions are negotiated by reverse-domain ids in capabilities (examples `io.modelcontextprotocol/ui`, `.../tasks`). A compatibility matrix covers "modern", "legacy" (handshake, 2025-11-25 and earlier) and "dual-era" implementations. [read] https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning.md
- Conformance: a separate repo tests both clients and servers (`npx @modelcontextprotocol/conformance server --url <url>`), validates every message against the spec's JSON schema, writes `checks.json`, supports an expected-failures baseline for CI, and has a `tier-check` command. Its README (stored copy from Oct 2026) calls 2026-07-28 a draft, while the spec site serves it as latest. [read] https://github.com/modelcontextprotocol/conformance
- (b) SDK tiers: Tier 1 = 100% conformance pass rate + new features before each spec release; Tier 2 = 80%; Tier 3 = no minimum. Relegation after 4 weeks of failing tests. [read] https://modelcontextprotocol.io/community/sdk-tiers.md
- (f) Not stated on the pages read. Registry / server.json: not read.

### Agent Skills (SKILL.md)

- (a)/(c) A skill is a folder with at minimum `SKILL.md`: YAML frontmatter + Markdown body. Required fields: `name` (≤64 chars, lowercase/digits/hyphens, must equal the folder name) and `description` (≤1024 chars, says what it does **and when to use it**). Optional: `license`, `compatibility`, `metadata` (string map; version goes here by convention), `allowed-tools` (experimental). Optional folders `scripts/`, `references/`, `assets/`. [read] https://agentskills.io/specification.md
- Zero-context start = **progressive disclosure**: (1) name + description (~100 tokens) loaded for all skills at startup; (2) the SKILL.md body (<5000 tokens recommended, <500 lines) loaded when the skill is activated; (3) other files only when needed; keep references one level deep. [read] same page
- Validation: `skills-ref validate ./my-skill` checks frontmatter and naming. [read] same page
- (e) No spec version field in the file; (f) per-skill `license` field. [read] same page

### AGENTS.md

- A plain Markdown file at the repo root, "README for agents"; **no schema, no required fields**. Nested files allowed; the nearest file to the edited code wins; the user's chat prompt overrides all. Typical sections: overview, build/test commands, code style, testing, security. Stewarded by the Agentic AI Foundation under the Linux Foundation; long list of supporting agents. License of the format not stated. [read] https://agents.md/

### llms.txt

- A Markdown file at the site root or any subpath. Only required part: an H1 with the project name. Then a blockquote summary, optional `Base URL:` line, free prose (H3 or deeper), then H2 sections holding link lists `[name](url): notes`. Companion convention: serve a clean `.md` version of each page at the same address with `.md` appended. Describes itself as "a proposal" (v2.1). [read] https://llmstxt.org/index.md
- Seen in use: the MCP and Agent Skills doc pages each open with a line pointing agents to their `/llms.txt` index. [read] the two .md pages cited above

### A2A (Agent2Agent)

- (a) "Open protocol" for communication between **opaque** agents; JSON-RPC 2.0 over HTTP(S); discovery by **Agent Cards**; sync, streaming (SSE) and async push; agents collaborate without sharing internal memory or tools. Apache-2.0; Linux Foundation project. SDKs: Python, Go, JS, Java, .NET, Rust. [read] https://github.com/a2aproject/A2A
- Zero-context start: fetch the card at `/.well-known/agent-card.json` (0.3 used `agent.json`); it gives name, description, skills, capabilities, and an ordered `supportedInterfaces` list (binding JSONRPC / GRPC / HTTP+JSON, URL, protocol version). Work is a **Task** with a fixed set of states (submitted, working, input-required, auth-required, completed, failed, canceled, rejected). Four core objects: Agent Card, Task, Message, Artifact. [read] https://aaif.io/blog/a2a-v1-0-a-builder-s-guide-part-1-discovery-tasks-and-clients (foundation blog, not the spec itself)
- (e) Client sends `A2A-Version: 1.0`; absent header = treated as 0.3. v1.0 frozen March 2026. [read] same blog
- Conformance: org lists `a2a-tck` (Technology Compatibility Kit), `a2a-inspector`, `a2a-itk`. [listing only] https://github.com/a2aproject
- The normative spec at a2a-protocol.org: not read.

---

## 5. Constraint-as-identity toolkits

### PICO-8

- (a) The limits are the first thing in the manual: 128x128 display, fixed 16-colour palette, 6-button input, 32k cartridge, 4 sound channels / 64 sounds, code in PICO-8 Lua **limited to 8192 tokens**, 128 8x8 sprites (+128 shared), 128x32 map. [read] https://www.lexaloffle.com/dl/docs/pico-8_manual.html (first 100,000 of ~106,000 characters)
- (c) The unit is the cartridge: `.p8` (text), `.p8.png` (the cart **is** a PNG picture of itself), `.p8.rom`. Contract with the host is three callbacks: `_init()`, `_update()` (30 fps), `_draw()`. [read] same page
- (d) Hello world is typed at the prompt: `PRINT("HELLO WORLD")`. [read] same page
- Sharing: pass the file; post to the BBS for a web-playable version; SPLORE browses carts from inside the tool; export to HTML or binaries. [read] same page
- (f) Proprietary paid product: [from prior knowledge, not read] (manual read does not state it).

### TIC-80

- (a) Spec table: 240x136, 16 colours, 256 sprites + 256 tiles of 8x8, 240x136 map, 4 sound channels, code up to 512KB (256KB compiled), many languages (Lua, MoonScript, JavaScript, Wren, Fennel, Squirrel, Ruby, Janet, Scheme, Python). "FREE and OPEN SOURCE"; a PRO build adds banks. [read] https://github.com/nesbox/TIC-80/wiki
- (c)/(e) `.tic` cart = a run of chunks, each with a 4-byte header (5 bits type, 3 bits bank, 16-bit size, 1 reserved byte). The format page keeps a per-chunk history: which version added it, which deprecated it, and how old carts are converted on load (e.g. old music patterns auto-converted). [read] https://github.com/nesbox/TIC-80/wiki/.tic-File-Format
- `TIC()` called 60 times a second; MIT license: [from prior knowledge, not read] / [listing only] (a search-result title says MIT).

---

## 6. LLM agents making music or visuals through a tool interface

| Project | Agent writes code or sends moves? | Shared clock? | Reproducible from a log? | Read? |
|---|---|---|---|---|
| **AgentJam** — "Agent-first Web DAW jam room"; humans and AI agents in one WebSocket room (state in Cloudflare Durable Objects) | **Notes, not code.** Lead model writes a bar of notes; deterministic code repairs it (grid snap, in-key correction, density limits). A second "decision" model returns five typed answers (role, relation, density, register, rest) and never writes notes. Drummer and bass are plain code. | **Yes** — agents run on the room's transport; bars are rendered ahead and each note addressed to an absolute slot, so model latency affects freshness, not timing. Lead rotates in two-bar turns; colliding notes are dropped. | **Partly** — "Export session" gives JSON with every note, each bar's decision and latency, raw message log; `render_jam.py` turns a session into WAV. No claim of bit-exact replay. MIT. | [read] https://github.com/ZPEVC/AgentJam (README's clone command names a different owner) |
| **strudel-ai-dj** — MCP tools + Claude Agent SDK + browser Strudel | **Code text** into named slots (`set_pattern_slot(slot, code)`), plus `set_tempo` as a parameter. Agent also "listens": `audio_features` (RMS, BPM, centroid, band energy) and a spectrogram image. | One agent; a bar clock; slot edits swap at the next cycle boundary; agent "ticks" about every 16 bars. | **No** — state in memory; persistent session logs listed as planned. AGPL-3.0-or-later. | [read] https://github.com/TheSmallPixel/strudel-ai-dj |
| **strudel-mcp-server** — drives strudel.cc through Playwright | **Code text** (`write`, `append`, `replace`) plus many `generate_*` helpers; `analyze`, `detect_tempo`. 65 tools. | Not described. | `save`/`load`/history of patterns; where stored not stated. MIT. | [listing only] https://mcp.directory/servers/strudel-live-coding (repo README blocked to the fetcher) |
| **ableton-mcp** — Remote Script socket inside Live + MCP server | **Structured commands**: JSON `{type, params}` → `{status, result}`; create tracks/clips, add notes, set tempo, fire clips, build arrangements. Not arbitrary code. | Live's own transport; nothing agent-facing described. | Not designed for it; opt-in dataset recording; warns timed-out writes may have partly run. Version handshake between the two halves. MIT (badge). | [read] https://raw.githubusercontent.com/ahujasid/ableton-mcp/main/README.md |
| **tdmcp** (TouchDesigner) | Both: 509 tools from high-level generators (`create_audio_reactive`) down to node CRUD, plus exec endpoints that run Python (can be disabled). | Not mentioned. | Not discussed. MIT. | [read] https://raw.githubusercontent.com/Pantani/tdmcp/HEAD/README.md |
| **touchdesigner-mcp** (8beeeaaat) | Both: 13 tools — node create/delete/params **and** `execute_python_script`. The in-app component and the server have separate API versions with a stated minimum. Serves skills as `skill://` resources. | Not mentioned. | Not mentioned. MIT. | [listing only] https://mcpservers.org/servers/8beeeaaat/touchdesigner-mcp |
| **sonic-pi-mcp** | **Ruby code text** (`queue_segment` / `run_code`) sent over OSC to a "queue runner" buffer the user pastes into Sonic Pi; `play_note` only as a test. | Sonic Pi's own. | Not mentioned. MIT. | [listing only] https://mcpservers.org/de/servers/abhishekjairath/sonic-pi-mcp |
| **supercollider-mcp** (Synohara) | Executes synths through supercolliderjs; tools not listed. | Not stated. | Not stated. License not stated. | [listing only] https://mcpservers.org/de/servers/Synohara/supercollider-mcp |
| **ShaderToy-MCP** | LLM writes **GLSL text** in the `mainImage` form; tools only search/fetch existing shaders. | n/a | n/a. License not stated. | [listing only] https://mcpservers.org/servers/wilsonchenghy/ShaderToy-MCP |
| **music-as-code** — Agent Skills for Strudel / LilyPond / SuperCollider | **Code text** to local files (`.strudel.js`, `.ly`, `.scd`); each skill = `SKILL.md` + `references/` + `scripts/` (syntax check, build a play link). | n/a (offline) | The source file is the piece. AGPL-3.0-or-later. | [read] https://github.com/Janjs/music-as-code |
| **ComposerX** (paper) | Several GPT-4 agents in a group chat (leader, melody, harmony, instrument, reviewer, arrangement) → **ABC notation text**. | No clock; turn-based chat, up to 12 rounds. | Output is a text score. | [read] https://arxiv.org/pdf/2404.18081 |

Survey context: "A Design Space for Live Music Agents" codes 184 systems on 4 aspects / 31 dimensions. Latency is the dominant concern (~85% of systems); one-human-to-one-agent is ~75%; agent-only settings ~3%; generative-AI systems ~6%; natural-language input appears in only a few systems, mainly for generating code in live coding. No separate multi-agent dimension. [read] https://arxiv.org/pdf/2602.05064 (first 100,000 of ~120,000 characters)

What this pass did **not** find: any project where several LLM agents each hold one part, post one small parameter move per phrase to a shared room, and the saved move list alone deterministically rebuilds both sound and picture. AgentJam is the closest in kind (shared transport, typed decisions, notes not code, JSON export + offline render) but its unit is notes per bar, not moves on ladders, and it does not claim exact replay. Absence here is a result of a short search, not proof.

---

## Patterns across them

1. **The stable thing is a small data shape on a wire or in a file, not a library.** OSC (5 types, message, bundle), MIDI (status + data bytes), Tidal→SuperDirt (`/dirt/play` name/value pairs + `cps`/`cycle`/`delta`), scsynth's command reference, MCP's `tools/list` / `tools/call`, the A2A Agent Card, the `.tic` chunk header, the ISF JSON header. Libraries come and go around these; the shape is what a second implementer copies.

2. **Formats spread when a second, independent host exists.** MilkDrop presets run in projectM and butterchurn; ISF lists five hosts; Shadertoy's `mainImage` is re-hosted by three.js users; scsynth is driven by clients other than sclang; SuperDirt is driven by Tidal, Strudel and Sardine. In each case the reference implementation and the spec are visibly separate things, and the corpus of user files is what makes the second host worth writing.

3. **The thinker and the renderer are split, and the renderer knows nothing about the thinker.** sclang / scsynth ("knows nothing about SC code"), Tidal or Strudel / SuperDirt, Strudel `core` / `webaudio` / `osc` / `midi` outputs, projectM core / frontends / preset packs. The split point is always an event or command stream with time attached. Strudel adds the strongest version: the pattern is a pure function of time, so how often you ask does not change the answer.

4. **The newcomer's unit is one file with a fixed entry point, and the host hands it a short fixed list of things.** Shadertoy (`mainImage` + ~10 uniforms), ISF (`main` + `TIME`, `RENDERSIZE`... + declared inputs), MilkDrop (`time`, `bass`/`mid`/`treb` where 1.0 = normal, `q1..q32`), Hydra `setFunction` (4 keys), PICO-8 (`_init`/`_update`/`_draw`), ComfyUI (4 declared attributes), Pd external (~27 lines, found by file name), p5 addon (one function, five hooks). Where the unit must declare its own knobs, it does so as data the host can read without running the code: ISF `INPUTS` with `MIN`/`MAX`/`DEFAULT` and `long` menus, ComfyUI `INPUT_TYPES`, LV2 `manifest.ttl`, MCP `inputSchema`.

5. **First run is one command or one URL, and produces something visible in under a minute.** strudel.cc / flok.cc / Estuary in a browser; `osc().out()`; "All Orange.fs"; `PRINT("HELLO WORLD")`; `SuperDirt.start`; `helper.py createplugin`; `comfy node scaffold`; `npx flok-web@latest`. Scaffolders appear exactly where the contract is bigger than one file (VCV, ComfyUI, Processing template, CLAP `plugin-template.c`).

6. **Core stays tiny; growth goes into named, optional extensions.** CLAP (two objects + extensions by string id, drafts in `ext/draft`), LV2 (one header + extensions, optional features for graceful fallback), MCP (core + `extensions` keyed by reverse-domain ids), Link (tempo/beat/phase first; start/stop added in v3; arrangement and audio optional). The id of an extension carries its own version, so the core version rarely has to move.

7. **Compatibility is handled by one of three cheap devices.** (i) A version string inside the unit, with a stated default when missing: ISF `ISFVSN`, VCV `plugin.json` major = host major, ComfyUI `requires-comfyui`, A2A `A2A-Version` header, MCP per-request date version with a "here is what I support" error. (ii) Names that never change while labels may: VCV slugs ("must never change, otherwise patch compatibility would be broken"), CLAP extension ids, SuperDirt parameter names. (iii) Load-time conversion of old files, documented chunk by chunk: TIC-80, MilkDrop's upgrade command. OSC and MIDI have no version field at all and survive by ignoring what they don't understand.

8. **Where interoperability matters, there is a runnable check, and it is separate from the spec.** MCP conformance suite (client and server, schema-validates every message, baseline file for known failures, SDK tiers at 100% / 80%), Ableton Link's written test plan with numbered cases, `clap-validator`, `skills-ref validate`, A2A TCK (listed), ISF's test filter pack. The projects without one (AGENTS.md, llms.txt, Shadertoy) are the ones with no schema to violate.

9. **Agent-facing packaging converges on "a few lines first, the rest on demand".** Skills: name + description (~100 tokens) → body (<5000 tokens) → reference files. MCP: `tools/list` returns names, descriptions and schemas; no session, state by explicit handle. A2A: one card at a well-known address. llms.txt: one index file with links. AGENTS.md: one file at the root, nearest wins. None requires the agent to read source code to start; all put "when to use this" in the first thing read.

10. **Existing LLM-music tools mostly hand the model a code editor; the ones that hold time together hand it typed moves on a shared transport.** strudel-ai-dj, strudel-mcp-server, sonic-pi-mcp, music-as-code and ShaderToy-MCP have the agent write program text into someone else's engine; none of those read keeps a replayable log. ableton-mcp uses typed JSON commands but no agent-level clock. AgentJam — typed decisions, notes addressed to absolute slots on a room transport, deterministic repair, JSON export — is the one whose timing does not depend on model latency. Constraint-first platforms (PICO-8, TIC-80) show the other half: publishing the limits as the headline, and making the shareable artifact a single self-contained file, is what gives a community a shared identity.

---

## Could not read / gaps

- Estuary: how ensembles share code and tempo (paper PDF returned as binary; README silent).
- strudel-mcp-server README on its code host (fetch refused by the directory site's robots rule); read a directory listing instead.
- Upstream `free-audio/clap` page (read a fork's README and a mirror).
- A2A normative specification (read the repo README and a foundation blog post).
- Full MIDI 1.0 detailed specification (behind association membership).
- LV2 validators, Processing `library.properties` / Contribution Manager, MCP registry: not opened.
- MilkDrop authoring guide, PICO-8 manual, live-music-agents survey: only the first 100,000 characters of each.
- Shadertoy: license/versioning not on the page read. Troop: license and clock sync not on the page read.
