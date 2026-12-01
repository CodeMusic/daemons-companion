# Layout -- where everything in daemons-companion lives

**The one map of this repository** (C-292). It says where each kind of code goes, so new code lands beside its own
kind instead of at the top of a folder, and on its own side of **mind and machine** (below). **Keep it true:** a commit that adds, moves, renames or removes a folder, or a
file at the repository's root, updates this file in the same commit. `server/test/layout.test.ts` fails when a folder
exists that is not named here, or a path named here no longer exists.

How the app *navigates* (tabs, the iPad split, the game view mounted once) is in `app/AGENTS.md`. What the project
*is* is in `CONTEXT.md`, and its plan is in `docs/PLAN.md`.

## The root

| Path | What it is |
|---|---|
| `README.md`, `CONTEXT.md`, `PRIVACY.md` | what the companion is (for players), what the work is (for agents), what it keeps |
| `TODO.md` | decided work, `C-` ids, permanent; a closed ticket is struck through with its commit |
| `LAYOUT.md`, `CLAUDE.md` | this map, and the rules a session follows here |
| `bindCompanion.sh` | starts the server and the app (a site by default; `ios`, `android`, `server`, `test`) |
| `updateCompanion.sh`, `linkCompanion.sh` | flash a handheld; link it to the server over its USB cable |
| `syncCompanion.sh` | the save kept in step between this computer and the hub, both ways (C-168), and its art and backups |
| `.github/` | GitHub's workflows: the site built at every push to main, onto the `site` release the hub fetches (C-342) |
| `.hub.example`, `.nvmrc`, `.gitignore` | `syncCompanion.sh`'s settings (copied to `.hub`, never committed), the Node version, what git ignores |

## `app/` -- the Expo app (iPhone, iPad, the Mac, and the site)

| Folder | What is in it |
|---|---|
| `App.tsx`, `index.ts` | `App` (pairing, the look, the providers) and `Shell`, which wires `shell/` together |
| `shell/` | the tab strip, the beside split's panes and sizes (`panes.tsx`, `split.ts`), the background syncs (`sync.ts`) |
| `screens/<tab>/` | each tab's page and the pages only it opens: `today/`, `library/`, `you/`, `places/`, `aether/` (THE AETHER, C-673, its own tab since C-674: `Aether.tsx` holding THE HOARD, FIND MY DAEMON (`FindMy.tsx`, C-642, C-675), SHARED and FRIENDS (`Friends.tsx`, C-644); RECENTLY DELETED and a file's EARLIER VERSIONS (`HoardDeleted.tsx`, C-679); LATELY and its ROOM (`Lately.tsx`, C-680); THE HOARD's pages, `Hoard*.tsx`, C-596: its files, a file looked at, put in, asked, its JOBS and CREATIONS, a magic video made), `settings/`, `game/`, `dev/` |
| `damagotchi/` | C-428: the DAEMON tab (`Daemon.tsx`) and the pages it opens -- its den, its mind, its dreams, its routines -- THE STUDIO at their head (`Studio.tsx`, C-590: IT SINGS, THE EASEL, REVERIE and SYNESTHESIA, FELT, `Synesthesia.tsx`, C-592, each its own page) -- its own song and the songs it sings, its sleep sounds and where their drift goes (`Devices.tsx`, C-591), soundings, THE EASEL and its creations, STORYBOOK (`Storybook.tsx`, C-633, also on the LIBRARY's shelf), MEETINGS, and a new device provisioned for it |
| `lifemanagement/` | C-428: the JOURNEY tab (`Journey.tsx`) and its sections -- GOALS, PROGRESSION (`Progression.tsx`, C-622), the JOURNAL, NOTES (`Notes.tsx`, C-631), RECIPES, LEARNING, MINE, ARETE and THE REWARD SHELF, with the two tongues every entry and note is written in (`Tongue.tsx`, C-629) -- with TODAY's TENDING and THE WEEK'S BALANCE |
| `shared/pages/` | C-428: pages more than one tab opens: `Witching`, `Reads`, `Hermetic`, `Index`, and `OwnVoice` (a daemon telling of itself over its card) |
| `shared/ui/` | C-428: the shared pieces (`ui.tsx`), HOW TO PLAY, RECEIVED, reading aloud (and the voice button that says if a voice is made, `voiceButton.tsx`), the book recordings (the voice module, in the open book's look: `bookLook.tsx`, and the paragraph being said, `spoken.tsx`, C-309), the books' covers and pictures from the game, HALFTONE's two tones (`tone.tsx`), the LOGS, WHAT'S NEW (`whatsnew.tsx`, C-318), the link to THE ENGINE ROOM where the hub's admin is kept (`engineRoom.tsx`, C-330), THE BATTLE over every screen (`battle.tsx`, C-328), a daemon's song on its staves and sung (`staff.tsx`, C-419) |
| `sound/` | tunes, songs, care sounds, the instruments, the voice (`speaking.ts`), a night's sleep sounds and DRIFT DOWN (`sleepSession.ts`, `binaural.ts`) and the conductor that hands a drift to THE PULSETTO and THE NOVA (`entrain.ts`, C-591) |
| `platform/` | the connection (`net.ts`), the handheld, the beacon, PulseEntrain's two devices over Bluetooth -- THE PULSETTO and THE LUMENATE NOVA (`pulsetto.ts`, `nova.ts`, loaded on a phone only by `entrainers.ts`, C-591) -- the widget, the phone hosting alone (`local.ts`) and a paired phone's own copy of the household's GOALS (`local.ts`, C-666), THE VAULT on the phone -- the household's keys kept sealed, the copy's exchange with the vault away from home (`vault.ts`) and its pure-JS seal (`vaultseal.ts`, C-477) -- where this device is, for a daemon left at a place (`position.ts`, C-676), the phone's own mind (`mind.ts`), THE MIND that routes across every mind (`mesh.ts`, C-307) and an endpoint called from the phone (`endpoint.ts`), a meeting recorded or a voice memo sent to the hub (`meetings.ts`, C-316) or heard through an Omi pendant over Bluetooth (`omi.ts`, C-697; its wire protocol `server/src/shared/omi.ts`), THE HOARD's calls -- a file put in, fetched from the node that would deliver it soonest, its makings and JOBS (`hoard.ts`, C-596), the voices kept on the phone (`voiceFile.ts`) and made in the background (`rendering.ts`), `useApi` |
| `state/` | types, data, the look, DRIFT DOWN's outputs as this phone keeps them (`drift.ts`, C-591), the reader's places that outlive a refresh (`place.ts`, C-309), the manual, the sealed pages, previews, DEVELOPER MODE (`dev.ts`), the split's kept settings (`away.ts`), who this phone is to THE MIND (`me.ts`, C-319), THE HOARD's WHEN and default share as this device keeps them (`hoard.ts`, C-601) |
| `art/` | species sprites (`speciesArt.ts`, written by `tools/species-art.py`), device sprites, the casino's dress |
| `game/` | the game's ROM and its gate |
| `modules/` | native modules, one folder each (`daemons-beacon`, `-menu`, `-mind`, `-night`, `-pad`, `-pixels`) |
| `targets/` | the home-screen widget's Swift (`widget/`) |
| `tools/`, `assets/` | the app's generators; its icons and splash |
| `tamagui.config.ts`, `app.json`, `metro.config.js` | stay at `app/`'s root (Tamagui, Expo and Metro look for them there) |

**Where a new file goes:** a page or card one tab opens goes in that tab's folder; one two tabs open, in
`shared/pages/`; a piece of UI any page uses, in `shared/ui/`; anything that talks to the phone, a device or the network, in
`platform/`. Nothing new goes loose at `app/`'s root.

## `server/` -- the companion's rules, on a computer, the hub, or the phone

| Path | What is in it |
|---|---|
| `src/main.ts`, `src/api.ts` | the server on a computer or the hub (Node): its HTTP API |
| `src/core.ts`, `src/routes.ts`, `src/shared/store.ts` | the rules themselves, and the requests a phone hosting alone answers -- **they run on the phone too** (C-111; every such file says so in its first line, C-290) |
| `src/machine/` | C-428, the MACHINE domain, all of it: the house's module and the Tiiny (`module.ts`, `house.ts`, `tiiny*.ts`), the player's endpoints after them (`endpoints.ts`, C-280: also `atHome`, which the phone imports), THE MIND's routing, its ledger of work (`tasks.ts`, C-319) and its plans for LATER (`schedule.ts`, C-319), ollama and the other talkers, the voice doors (`voice.ts`, `voicebank.ts`, `wav.ts`, `hotwords.ts`, `say.ts` with `sayable()`, DAY-mons), the image door (`comfy.ts`, C-387: ComfyUI on roverbyteseer) and the music doors (`songs.ts`, `sleeptracks.ts`, `sleepexport.ts`), and THE MESH (`procmesh.ts`, and `mesh_worker_main.ts`, a node, started by `hub/mesh.sh`, C-360) with THE SHELF, the Pi program built by its volunteers (`pibuilds.ts`, C-541); and THE BRAIN (`machine/brain/`, docs/BRAIN.md, C-517): the one interface every AI harness speaks on every host -- the SIGNAL, its regions and verbs, the ring it may travel, the thalamus that relays it and the cerebellum that times it |
| `src/psyche/` | C-428, the PSYCHE domain: MIND that more than one domain reads -- every persona (`personaof.ts`, C-329; `persona.ts`, the persona of the day, built at wake, C-338), every voice from its speaker and context (`voiceof.ts`, C-323; `playervoice.ts`, the player's, from the save) and the voices themselves (`voices.ts`), THE MUSE (`muse.ts`, C-386) and THE EASEL's painter (`easel.ts`, C-338), the self's memory (`memory.ts`, C-253), feelings, READ THE SIGNS (`signs.ts`, C-356) and a dream's SIGNS & SYMBOLS with THE SYMBOLS' INVENTORY (`dreamsigns.ts`, C-484), the day, the months, the seasons, the holidays and the world's context, SYNESTHESIA and DRIFT DOWN (`synesthesia.ts`, `drift.ts`, C-385, C-386; a daemon's three notes, T-612, and its palette as DEVELOPER MODE shows it, `palette.ts`, C-490), THE LEAN, the player's balance and each type's side (`lean.ts`, T-609, C-486), ENTRAINMENT, what a drift asks of the headphones, THE PULSETTO and THE NOVA moment by moment (`entrain.ts`, C-591), THE SUBTLE LAYER's readings (`intuition.ts`, `arcana.ts`, `weathering.ts`), the witching hour, Halloween, THE AURORA and the dawns, the song's and sleep sounds' words (`sing.ts`, `sleepsound.ts`), MENTIONS, a goal broken into steps and a daemon's gender |
| `src/shared/` | C-428, the SHARED domain: the plumbing every domain uses -- the database (`db.ts`) and the Store over it (`store.ts`, which runs on the phone too), the server's settings (`config.ts`), the exchange's keys and passwords (`keys.ts`), and PRAXIS's exchange and blobs on the hub (`praxissync.ts`, `blobstore.ts`, C-431), and the text read from a file a study keeps (`sourcetext.ts`, C-454; the hub only), and TEXTING's history, kept by hash, never by number (`texts.ts`; the hub only); and the phone's pure pieces: a reverie's tones (`tones.ts`, C-553) and the wire protocols of PulseEntrain's two devices, THE PULSETTO and THE LUMENATE NOVA (`pulsetto.ts`, `nova.ts`, C-591: bytes only, the radio is `app/platform/`); and THE NODES (`nodes.ts`, C-597): what a node is, when it is fresh, how reliable, and the score a router ranks by -- kept once for THE MESH (`machine/procmesh.ts`) and THE HOARD (`hoard/`); it runs on the phone too |
| `src/damagotchi/` | C-428, the DAMAGOTCHI domain, the virtual pet: its day's life and care (`life.ts`, `care.ts`), THRIVE, its bond and evolution (`evolve.ts`, `vessel.ts`), its nights and dreams, its den (`dens.ts`), the devices it is carried on (`carry.ts`), the gifts the goals bring (`gift.ts`), its faces and expressions, the lines it answers with (`lines.ts`), its own mind (`mind.ts`, C-254), its self (`self.ts`) and working memory (`workingmemory.ts`, C-469), its own song (`ownsong.ts`, C-418), SPIRITS' leftovers and DAEMONS IN DIALOGUE (`dialogue.ts`, C-329), TEXTING -- who can be texted and the self each is given (`textself.ts`) and the switchboard a message goes through (`texting.ts`, docs/TEXTING.md); MIND, so it never imports the machine's modules |
| `src/devices/` | C-428, the DEVICES domain: every device's name and kind (`devices.ts`, `deviceid.ts`, `devicenames.ts`, `kindnames.ts`, C-80, C-405), the site and the device linked (`device.ts`), the household's own devices (`household.ts`, C-327), BROADCASTS and their Bluetooth pieces (`broadcast.ts`, `blecast.ts`), the LoRa bands, NFC cards, the T-Glass (`glass.ts`, C-262), the firmware images the hub keeps, the networks and remotes every device knows, the TV and Home Assistant (`home.ts`) |
| `src/game/` | C-428, the GAME domain: the player's ROM (patches, hashes, the live save and its mirror), BATTLES (the fight `battle.ts`, the arena `battles.ts`, its requests `battleroute.ts`, C-328), THE CASINO (`casino.ts`, `slots.ts`), trades and the link (`tradelink.ts`, `linkcable.ts`), the story's planner (`planner.ts`), the saves known and their history (`saves.ts`, `savehistory.ts`) |
| `src/game/save/` | reading a DAEMONS save, and writing to it (`writer.ts`) |
| `src/hoard/` | C-596, the HOARD domain: THE HOARD, the household's own local cloud storage, the storage twin of THE MIND -- its rules (`rules.ts`: who may read and remove a file, when a share ends, what goes when it is full, where each copy is kept) and its route (`route.ts`: the node that would deliver a file soonest), both of which run on the phone too; a node whole (`node.ts`: the folder, the door and its tickets, the beat -- the same file the standalone server carries; `hoard_node_main.ts` starts one by hand); the hub's ledger (`hoard.ts`) and its requests (`http.ts`); and its own site's sign-in and spells (C-648: `signin.ts`, `site.ts`, `spells.ts`, the page in `hoard-site/`); and its MAKINGS (C-605: `makings.ts`, the queue that builds one at a time -- a text read aloud, a picture that speaks, a magic video, a file answering -- joining the mind's words, `psyche/photovoice.ts`, to the machine's doors handed in by `api.ts`; `render.ts`, a mouth moved by arithmetic and ffmpeg). Neither MIND nor MACHINE: storage and the wiring of a making |
| `src/aether/` | C-673, THE AETHER: the household's own cloud around THE HOARD (`hoard/`) -- its FRIENDS by invite code (`friends.ts`, C-644: a code entered once, a lasting friend, revoked by either side), FIND MY DAEMON (`findmy.ts`, C-642: where each daemon is, from the devices that carry it and their fixes, seen by its owner, or the household if they say so; free of Node, so a phone could run it) what each kind of device can do with it (`abilities.ts`, C-643), and its requests on the hub (`http.ts`, `/api/aether/...`). The hub's only. Neither MIND nor MACHINE: storage and who may see what |
| `src/commons/` | C-428, the COMMONS domain: THE COMMONS, which runs on its own machine (`commons_main.ts`, started by `hub/commons.sh`), accounts and their passkeys and sign-ins, the exchange and its trades' profiles, and the creations homes share |
| `src/library/` | C-428, the LIBRARY domain: the books (`books.ts`), their recordings and keys, THE PLAYER'S MANUAL as words, THE ORIGIN OF A DAEMON, THE HERMETIC, EUDAIMON and UNITY layers, asking the GUIDE and THE SUBTLE LAYER, and STORYBOOK's teller (`storybook.ts`, C-633: a story's plan and each page, in the daemon's voice) |
| `src/lifemanagement/` | C-428, the first domain moved: LIFE MANAGEMENT on PRAXIS -- GOALS (`goals.ts`), the journals and dream journals, TENDING, THE WEEK'S BALANCE and THE DAY'S VIRTUE (`balance.ts`, `practice.ts`), MEETINGS, VOICE NOTES, THE REWARD SHELF, RECIPES, LEARNING, the forms you make yourself (`myforms.ts`), NOTES (`notes.ts`, C-631), the two tongues (`tongues.ts`, C-629) and PROGRESSION, read from all of it (`progression.ts`, C-622); MIND, so it never imports the machine's modules (docs/PROJECTS.md 3) |
| `src/vault*.ts`, `src/backup.ts`, `src/sealing.ts`, `src/restore_main.ts` | THE VAULT (C-434), PRAXIS's encrypted relay on its own machine, holding no key; the hub's backup to it, the recovery code, and a new hub restored from the code alone (Node only) |
| `src/site/` | C-428, the SITE domain: THE ENGINE ROOM's server side (`admin.ts`, C-330), its JOBS (`jobs.ts`) and THE HANDS that run them on the computer (`hands_main.ts`, started by `hub/hands.sh`, C-342), the companion's site from the companion itself (`site.ts`, C-170) and the site the hub fetches from the release (`sitefetch.ts`, C-342), and WHAT'S NEW (`whatsnew.ts`, C-318) |
| `admin/` | THE ENGINE ROOM (C-330): the hub's admin (`src/site/admin.ts` serves it) -- one installable web app the server serves at `/admin/` (its page, script, manifest, worker and icons, the icons drawn by `tools/admin_icons.py`), never through the relay |
| `hoard-site/` | THE HOARD's own site (C-648): the household's gallery at `/hoard/` (`src/hoard/site.ts` serves it, and its public name `aether.daemons.codemusic.ca` opens only it) -- signed into with a name and a passkey (`src/hoard/signin.ts`), the versions of a thing as tabs, its SPELLS (`src/hoard/spells.ts`) and the QUEUE; never through the relay |
| `downdrift/` | THE DOWNDRIFT STUDIO (C-507): make a REVERIE drift -- its timeline, carrier, bed, isochronic layer and a daemon's machine voice -- hear it, and save it to the hub (`src/site/downdrift.ts` serves it at `/downdrift/`), never through the relay |
| `src/*.ts` | one file per feature otherwise (the weather, the walks, THE ENGINE ROOM, ...), until C-428 moves each into its domain |
| `data/` | what the game is built from, exported by DAEMONS (species, art, sounds, maps, ...) |
| `test/` | vitest, one file per feature (`npm test`, Node 22+) |
| `tools/` | the server's generators and benches |

## Mind and machine -- the code's two vocabularies (C-387)

The companion is two things at once, and its code keeps them apart (the user, 2026-11-16): **the psychology of mind**
-- the game's logic of who a daemon is: its feelings, persona, dreams, memory, care, the week and the months and their
colours, the signs it reads, the words a creation is asked for -- and **the computer science of machine-learning
illusions** -- the thinkers, endpoints, THE MIND's routing, the hearing, voice, image and music doors, and the files they
render into. Everything else (the game and its save, devices and radios, storage, the exchange, the site) is neither.

**The rule: a MIND module never imports a MACHINE one, and never calls a model itself.** When the mind needs a model it
is *handed* one -- a `Writer`, a `Thinker`, a `Chat` (`lifemanagement/journal.ts`, `lifemanagement/research.ts`, `psyche/memory.ts`, `damagotchi/dialogue.ts`, `psyche/breakdown.ts`) -- or
it writes a RECIPE the machine renders (`psyche/sleepsound.ts` for `machine/sleeptracks.ts`, `psyche/sing.ts` for `machine/songs.ts`, `psyche/easel.ts`
for `machine/comfy.ts`, `psyche/voices.ts` for the voice doors). A MACHINE module may read MIND words to render them. The wiring
that joins the two is `api.ts`, `routes.ts`, `core.ts` and the `*_main.ts` files. **THE MIND** (C-307), despite its name,
is machine vocabulary: the minds it routes across are machines. `server/src/damagotchi/mind.ts` is the daemon's own mind.

Paths are under `server/src/` unless they begin `app/`. `server/test/layout.test.ts` checks that every file named here
exists, that no MIND file imports a MACHINE one or calls `fetch` or `node:*`, and that **every file in `server/src/machine/` is
named MACHINE and every file in `server/src/psyche/` MIND** (C-428), so a new file there says which it is. **Nothing in
`psyche/`, `damagotchi/` or `lifemanagement/`, at any depth, imports anything in `machine/`** (C-428): those folders are MIND whole. A new MIND or MACHINE file elsewhere
is added here in the same commit; when one file starts to hold both, split it (the words to MIND, the call to MACHINE).

| Side | Modules |
|---|---|
| **MIND** | `app/state/month.ts`, `psyche/breakdown.ts`, `psyche/easel.ts`, `psyche/gender.ts`, `psyche/muse.ts`, `psyche/personaof.ts`, `psyche/photovoice.ts`, `psyche/voiceof.ts`, `psyche/voices.ts`, `psyche/arcana.ts`, `psyche/aurora.ts`, `damagotchi/care.ts`, `psyche/context.ts`, `psyche/dawns.ts`, `psyche/days.ts`, `damagotchi/dialogue.ts`, `together.ts`, `damagotchi/dreams.ts`, `psyche/drift.ts`, `library/eudaimon.ts`, `damagotchi/evolve.ts`, `damagotchi/expressions.ts`, `psyche/feelings.ts`, `damagotchi/gift.ts`, `library/guideask.ts`, `psyche/halloween.ts`, `library/hermetic.ts`, `psyche/holidays.ts`, `psyche/intuition.ts`, `lifemanagement/journal.ts`, `damagotchi/life.ts`, `damagotchi/lines.ts`, `psyche/memory.ts`, `psyche/mentions.ts`, `damagotchi/mind.ts`, `psyche/months.ts`, `library/originbook.ts`, `library/storybook.ts`, `library/shadowbook.ts`, `damagotchi/ownsong.ts`, `psyche/persona.ts`, `psyche/playervoice.ts`, `psyche/seasons.ts`, `damagotchi/self.ts`, `psyche/signs.ts`, `psyche/dreamsigns.ts`, `psyche/sing.ts`, `psyche/sleepsound.ts`, `psyche/reverie.ts`, `damagotchi/spirits.ts`, `damagotchi/textself.ts`, `damagotchi/texting.ts`, `library/subtleask.ts`, `psyche/synesthesia.ts`, `psyche/palette.ts`, `psyche/lean.ts`, `psyche/entrain.ts`, `lifemanagement/tending.ts`, `damagotchi/thrive.ts`, `library/unity.ts`, `damagotchi/vessel.ts`, `psyche/weathering.ts`, `psyche/witching.ts`, `damagotchi/workingmemory.ts` |
| **MACHINE** | `app/platform/endpoint.ts`, `machine/brain/signal.ts`, `machine/brain/connectome.ts`, `app/platform/lend.ts`, `app/platform/mesh.ts`, `app/platform/mind.ts`, `app/platform/rendering.ts`, `app/state/me.ts`, `machine/comfy.ts`, `machine/discover.ts`, `machine/drifts.ts`, `machine/endpoints.ts`, `machine/hotwords.ts`, `machine/house.ts`, `machine/mindlog.ts`, `machine/module.ts`, `machine/perspective.ts`, `machine/musicdoor.ts`, `machine/say.ts`, `machine/schedule.ts`, `machine/seeing.ts`, `machine/stackflow.ts`, `machine/talkjobs.ts`, `machine/tasks.ts`, `machine/thoughtroute.ts`, `machine/tiiny.ts`, `machine/tiinyfirst.ts`, `machine/tiinykeep.ts`, `machine/voice.ts`, `machine/wav.ts`, `library/bookrecordings.ts`, `machine/llmtalker.ts`, `machine/mesh_worker_main.ts`, `machine/ollama.ts`, `machine/pibuilds.ts`, `machine/procmesh.ts`, `machine/reverierenders.ts`, `machine/sleepexport.ts`, `machine/sleeptracks.ts`, `machine/songs.ts`, `machine/voicebank.ts` |

## Outside this repository -- engines the companion is built on, each importing nothing from it

| Engine | Where it is |
|---|---|
| **PRAXIS**'s engine (C-429; `docs/PROJECTS.md` section 4) | **[daemons-praxis](https://github.com/CodeMusic/daemons-praxis)**, its own repository since C-435 (it came out of this one with its history): the append-only event log, UUIDv7 ids and the hybrid logical clock, the fold into its `px_` tables, the merge rules, handles numbered by a space's keeper, the ARETE ledger, the exchange of events by version vector, each event carrying its format, and (C-431) a space joined to another, blobs by their SHA-256 and a bound on a clock running ahead. `server/package.json` and `app/package.json` pin it by one tag as `@daemons/praxis`, and `app/metro.config.js` gives the phone's copy of `server/src` the app's. It runs on the phone too, on the same `Db` as the Store (C-111). GOALS run on it (`server/src/lifemanagement/goals.ts`, C-430); the hub answers its exchange and keeps its blobs (`server/src/shared/praxissync.ts`, `server/src/shared/blobstore.ts`, C-431). **To change it**: change and tag it there (its tests are its own), then move both pins here in one commit. Neither MIND nor MACHINE: storage and the exchange |

## `firmware/` -- the devices

| Folder | What it is |
|---|---|
| `esp32/` | the one firmware for the ESP32-S3 handhelds, watches and dials (PlatformIO; `FLASHING.md`) |
| `tab5/` | the M5Stack Tab5's own firmware |
| `xiao/` | the Seeed XIAO ESP32-S3 Sense's own firmware (C-698): no screen -- a button, a light and a microphone, a meeting recorded as the watch's are and the beacon every board sends (`README.md`) |
| `kodedot/` | the Kode Dot's app (C-424): C on Kode's SDK, run from Kode's own launcher, built and simulated on roverbyteseer by `seer.sh`; **GPL-3.0-or-later**, this folder only, because the SDK it links is (`docs/KODEDOT.md`) |
| `box3/` | the ESP32-S3-BOX-3, through ESPHome and Home Assistant |
| `llm630/` | the **LLM630 Compute Kit** on the Cardputer Zero's back (C-453): what runs on the Kit -- `setup.sh` (StackFlow updated, the talk set's models), `gadget.sh` (its OTG port as the cable's network), `kitd.py` (its cell, heat and hotspot), `install.sh` from a computer (its `README.md`; docs/ZEROKIT.md, docs/LLM630.md). The Zero's half is `pizero/src/kit/` |
| `common/` | headers both firmwares share, each written by the `.py` beside it |
| `pizero/` | the Linux boards: the **Cardputer Zero** (a Raspberry Pi CM0; C-377) first, then the **GamePi20** (a Pi Zero 2 W; C-457) and the **Game HAT** (a full Pi; C-468) -- one C++ program, an SDL window on a computer and `/dev/fb0` and evdev on the device, the game on mGBA's core; what differs per board is one file in `firmware/pizero/src/boards/`, picked by `ZERO_BOARD`, and a board with no launcher has its setup in `firmware/pizero/tools/boards/`. One program, several apps (C-509): the list is `src/apps.cpp`, a page each in `pizero/src/pages/`; the sites beyond the hub it asks (EUDAIMONIA, THE COMMONS) in `pizero/src/sites/`; updating itself from GitHub's build (`.github/workflows/pizero.yml`) in `src/update.cpp` (its `README.md`; docs/PIBOARDS.md, docs/CARDPUTERZERO.md) |

## The rest

| Folder | What it is |
|---|---|
| `seer/` | the local cloud: the always-on machine beside the hub (LiteLLM, n8n and its workflows, the Tiiny's voice, sleep sounds, ACE-Step, local models, ComfyUI, the link cable's two games in `seer/linkhost/`, C-221; Hermes Agent's door into the household -- its MCP server, `seer/hermes/`, C-699), set up by `seer/bindSeer.sh` from one settings file (`seer/README.md`); a folder for each part |
| `hub/` | setting up and deploying the hub (`deploy.sh`, the phases, `systemd/`), its name (`rename.sh`), THE COMMONS (`commons.sh`), THE VAULT (`vault.sh`, C-434), THE HANDS on the computer (`hands.sh`, C-342) and the boards on its cable (`boards.py`, C-406), a node of THE MESH on a Mac (`mesh.sh`, C-360), backups |
| `n8n/` | the n8n relay workflow (C-56) a phone away from home reaches the companion through |
| `docs/` | the design: `PLAN.md`, `vision.md`, one file per subject (devices, hardware, the hub, trading, the Cardputer Zero, ...); `docs/research/` weighs outside things for the companion (`JEV.md`: TypeSafe's Jev) |
| `wiki/` | the public wiki, published by `wiki/publish.sh` |
