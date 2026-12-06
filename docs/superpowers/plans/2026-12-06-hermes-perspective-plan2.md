# Hermes by level — plan 2: RoverByte's PERSPECTIVE, the commands, the song, new-daemon texts

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a person texting Hermes can ask it to speak, show itself, sing its own song, list the daemons it can
channel, take another daemon's form (PERSPECTIVE) and come back to RoverByte. Each command is answered by the plugin
without the model. Anyone who asks gets a text when a new daemon can be channelled.

**Architecture:** the hub gains a commands table, the daemons list, each daemon's card, speech in any daemon's voice,
its sprite at ×4, and a renderer for its own song. The renderer's song layout and mixer move out of the app into
`server/src/shared/` so the phone and the hub play the same notes. The `daemons_levels` plugin gains a command matcher, the form logic
(per-chat form on the hub, the 30-minute return, `@name:` one-offs, the form's card through `pre_llm_call`), the
replies that send files through the BlueBubbles adapter, and a 5-minute poll for new daemons. Hermes stays upstream.

**Tech Stack:** TypeScript on Node with vitest (hub); Python 3.11 with pytest (plugin, against fake events, as plan 1).

**Spec:** `docs/HERMES.md` sections 2, 3 and 7 (approved by the owner, 2026-12-05). Plan 1 (merged as `2d281ac4`,
live since 2026-12-06, C-747) built the book, the door, the gate, the media guard and the pools this plan extends.
Tickets: C-748 (tasks 1, 4–6, 8), C-749 (2–3, the song command in 6), C-750 (7).

## Global Constraints

- This repository is public: no phone number, email, name or key in code, tests, fixtures or commits. Tests use
  `+1 555 01xx` handles only.
- A handle is never stored raw on the hub (`Texts.hash()`); the plugin's raw handles stay in its `seen.json`.
- Every new route is under `/api/hermes/*`, behind the gate plan 1 put there (home and tailnet, never the relay).
- Commands are answered **without the model**. A command from a sender the hub does not know is never answered: the
  door holds it as a request first, as any text.
- Commands run at the chat's level: a group's lowest. `become`, `back to RoverByte` and `@name:` need the level's
  `canSwitchDaemon`. `speak`, *show me*, *sing* and *which* need only a known level.
- Matching (spec 7): case-blind, after trimming punctuation and emoji; "starts with" commands match at the start;
  "fuzzy contains" means the phrase is in the message, or a token-set similarity of **≥ 0.85**.
- `speak` takes at most **300** characters; every spoken line passes `sayable()` (it says DAY-mons).
- The sprite is scaled **×4, nearest-neighbour**.
- A form returns to RoverByte on *back to RoverByte*, on the owner's `/new` or `/reset`, and after **30 minutes**
  without a text in that chat. One form per chat.
- New daemons are polled every **5 minutes**. The first poll after a start only records what is already there and sends
  nothing.
- Every file a command sends is written under `$HERMES_HOME/image_cache/` or `$HERMES_HOME/audio_cache/` (both media
  roots plan 1's guard allows), named `daemons-<kind>-<sha1 of content>.<ext>`.
- Every line a guest can read is DRAFT, marked `# DRAFT` beside it.
- `canSwitchDaemon` is **on by default** for every type (spec 2). Plan 1's `DEFAULT_TYPES` has it off for Friend and
  Acquaintance; Task 1 fixes that.
- The hub runs `130d62e8` or later; the live Hermes is the plan-1 install. Task 8 touches both, and only with the
  owner's word at that moment.
- Commit by path; other sessions share checkouts (`git add -A` is forbidden; no bare `git stash`).

## Review Focus

1. **A stranger texts a command** ("speak hello") → held as a request, nothing sent, the hub never asked to speak.
   (Task 6: `test_stranger_command_is_held`.)
2. **"become rover" when ROVERBYTE and ROVERCUB can both be channelled** → no form change, one line naming both.
   (Task 5: `test_become_ambiguous_names_both`.)
3. **The hub is down when the owner texts a command** → one short line, no exception, the owner's chat keeps working
   with the model. (Task 6: `test_command_hub_down_owner_gets_line`.)
4. **A message that is only emoji or punctuation** → no command matched; it goes to the model.
   (Task 4: `test_emoji_only_is_not_a_command`.)
5. **"@name: …" for a daemon not sent to the companion** → the one message goes to the model as RoverByte, with one
   line saying that daemon is not here; the chat's form is unchanged. (Task 5: `test_at_name_unknown_daemon`.)

---

### Task 1: Hub — the commands table, notify and the switch default

**Files:**
- Modify: `server/src/damagotchi/hermesbook.ts`
- Modify: `server/src/api.ts` (the `/api/hermes/*` block, ~2932)
- Test: `server/test/hermesbook.test.ts`, `server/test/hermes_api.test.ts`

**Interfaces:**
- Produces: `type CommandId = "speak" | "look" | "sing" | "which" | "become" | "back" | "stopNew"`;
  `interface HCommand { id: CommandId; match: "starts" | "fuzzy"; phrases: string[]; on: boolean }`;
  `HermesBook.commands(): HCommand[]` (the defaults below until edited; editing is plan 3);
  `HermesBook.notifyList(): { hashes: string[]; on: boolean }[]` (a person's `notifyNewDaemon`, else their type's);
  `HermesBook.setNotify(handle: Handle, on: boolean): boolean` (false when no person holds it).
- `GET /api/hermes/state` adds `commands`. `GET /api/hermes/notify` → `{ people: { hashes, on }[] }`.
  `POST /api/hermes/notify {handle, on}` → `{ ok: true }` or 404.

The default table, verbatim (phrases lower-case, matched after normalising):

| id | match | phrases |
|---|---|---|
| speak | starts | `speak` |
| look | fuzzy | `show me what you look like`, `what do you look like`, `send a picture of yourself` |
| sing | fuzzy | `sing your song`, `your song`, `sing for me` |
| which | fuzzy | `which daemons`, `who can i talk to`, `list daemons` |
| become | starts | `become`, `switch to`, `channel`, `let me talk to` |
| back | fuzzy | `back to roverbyte`, `be yourself` |
| stopNew | fuzzy | `stop new daemons` |

- [ ] **Step 1: Write the failing tests**: `it("starts with the seven commands")` (ids in table order, all `on`);
  `it("has canSwitchDaemon on for every default type")`; `it("notify follows the type unless the person says")`
  (Family person → on, Friend person → off, Friend after `setNotify(raw, true)` → on); `it("setNotify for an unknown
  handle is false")`; API: `state` carries `commands`; `POST /api/hermes/notify` for an unknown handle is 404; the
  relay header gets 403 on `/api/hermes/notify` as on the rest.
- [ ] **Step 2: Run** `cd server && npx vitest run test/hermesbook.test.ts test/hermes_api.test.ts` — the new tests fail.
- [ ] **Step 3: Implement** the above. `commands()` reads `hermes.commands` from the store and falls back to a clone of
  the defaults (never the shared array: plan 1's Task 1 finding). `setNotify` bumps `version()`.
- [ ] **Step 4: Run** the same command — all pass.
- [ ] **Step 5: Commit** `C-748: hub: the commands table, who hears of new daemons, and switching on by default`.

### Task 2: The song's layout and mixer, shared by the phone and the hub

**Files:**
- Create: `server/src/shared/songmix.ts` (phone-safe: no `node:*`, no `fs`; the C-290 header line)
- Modify: `app/sound/ownSong.ts`, `app/sound/instrument.ts` (re-export from the shared file; behaviour unchanged)
- Test: `server/test/songmix.test.ts`

**Interfaces:**
- Produces, moved without change of behaviour: `Instrument`, `Voicing`, `Hiss`, `mixWav(notes, hiss, pcm, ins, level=1,
  pan=0): Uint8Array`, `wavPcm(bytes): Int16Array` (from `instrument.ts`); `TWINKLE_MS`, `twinkle(...)`, `PART_GAP_MS`,
  `partMs(part)`, `songTimes(parts)` (from `ownSong.ts`); and the private `voicePart` exported as
  `voicePart(part: SongPart, share: number, t0: number, notes: Voicing[], tried?: Record<number, number>): void`.
- New: `songVoicings(parts: SongPart[], shares: number[]): Voicing[]` (what `songUri` lays out, without the instrument).

- [ ] **Step 1: Write the failing tests**: `it("lays a learned note clear and an unlearned one as its twinkle")`
  (share 1 → one voicing per note, vel 0.8; share 0 → each note becomes ≥ 2 voicings at vel 0.55);
  `it("matches the app's layout")` (for species 3 at shares [1], the voicings equal a snapshot taken from the current
  `app/sound/ownSong.ts` before the move: write the snapshot first, from the old code); `it("mixes to a WAV")` (bytes
  start `RIFF`, 22050 Hz).
- [ ] **Step 2: Run** `cd server && npx vitest run test/songmix.test.ts` — fail (no module).
- [ ] **Step 3: Move** the code. `app/sound/*.ts` import from `../../server/src/shared/songmix` and keep their exports
  (no caller in `app/` changes). Add the new file to `LAYOUT.md`'s MIND or MACHINE row as its neighbours are.
- [ ] **Step 4: Run** the test, then `cd app && npx tsc --noEmit -p .` and `cd server && npx vitest run test/layout.test.ts`
  — all pass, no new type errors.
- [ ] **Step 5: Commit** `C-749: the song's layout and mixer in server/src/shared, so the hub can sing as the phone does`.

### Task 3: Hub — daemons, card, art, speech and song for Hermes

**Files:**
- Create: `server/src/machine/hermesmedia.ts` (hub only: the m4a encode and the song render)
- Modify: `server/src/api.ts` (the `/api/hermes/*` block)
- Test: `server/test/hermesmedia.test.ts`, `server/test/hermes_api.test.ts`

**Interfaces:**
- Consumes: Task 2's `songVoicings`, `mixWav`, `wavPcm`; `core.indexSongsWith(h, store, deviceId, now)` (a species no
  one holds sings whole); `songOf(species, shiny)`; `awayNow(h)`; `ROVERBYTE`; `speciesPng(...)`; the speak path's
  `readAloud(text, recipe)`; `voiceRecipe({types, category, species}, null, own)` with `own =
  store.getSetting("voice.recipe.<species>") ?? ""`; `sayable()`.
- Produces (all JSON unless said):
  - `GET /api/hermes/daemons` → `{ daemons: { species: number; name: string }[] }`, RoverByte first, then each species
    sent to the companion once, in `awayNow` order.
  - `GET /api/hermes/card?species=N` → `{ species, name, types: string[], category, entry: string, said: string|null }`
    from `index_cards.json`/`species.json` (the CONTENT entry), 404 when N is not in the daemons list. *Ruling:* the
    spec's "persona of the day where it has one" is left out. Only the carried daemon has one, and it is built for
    the companion's other doors. A later ticket can add it.
  - `GET /api/hermes/art?species=N` → `image/png`, the species art ×4 nearest-neighbour; 404 as above.
  - `POST /api/hermes/speak {species, text}` → `{ mime: "audio/mp4" | "audio/wav", audioBase64 }`; 400 past 300
    characters or empty; 404 as above.
  - `GET /api/hermes/song?species=N` → `{ mime, audioBase64, share: number, stage: number }`.
  - `encodeM4a(wav: Uint8Array, ffmpeg): Promise<Uint8Array | null>` in `hermesmedia.ts`, run through the hub's
    `MESH.ffmpeg` (as the other encodes in `api.ts` are); `null` → the route answers the WAV with `audio/wav`.
  - `renderSong(species: number, share: number, shiny: boolean, instrument: {pcm, ins}): Uint8Array` (WAV): every part
    of `songOf(species, shiny)`, the earlier parts at 1 and the last at `share`, the instrument the harp
    (`server/data/sounds/harp.wav` + `instruments.json`; the flute when the save is CONTEXT, as `voiceFor` picks).

- [ ] **Step 1: Write the failing tests**: `it("renders a song whose length is songTimes' ms")` (WAV sample count ≈
  ms × 22.05, ±release); `it("renders share 0 differently from share 1")`; API with a fixture save holding one away
  daemon: `daemons` lists RoverByte then it; `card` for a species not listed is 404; `art` is a PNG whose IHDR width
  is 4× the plain art's; `speak` with 301 characters is 400; `speak` passes `sayable()` (stub the voice and assert the
  text it got has no "DAEMON"); `song` for RoverByte (not in the save) has `share` 1.
- [ ] **Step 2: Run** `cd server && npx vitest run test/hermesmedia.test.ts test/hermes_api.test.ts` — fail.
- [ ] **Step 3: Implement.** Read the instrument once at start. The routes decide the daemons list from `awayNow` each
  call (cheap; the plugin caches).
- [ ] **Step 4: Run** the same — pass. Then the whole server suite: only the three files that failed before plan 1
  (engine, handheld_bridge, lean) may fail.
- [ ] **Step 5: Commit** `C-749: hub: a daemon's card, sprite, voice and own song for Hermes`.

### Task 4: Plugin — the command matcher

**Files:**
- Create: `seer/hermes/plugin/daemons_levels/commands.py`
- Test: `seer/hermes/plugin/tests/test_commands.py`

**Interfaces:**
- Produces: `normalise(text: str) -> str` (lower-case, emoji and punctuation trimmed, spaces collapsed);
  `similar(a: str, b: str) -> float` (token-set similarity, 0..1; stdlib only: `difflib.SequenceMatcher` over the
  sorted token sets' intersection and remainders, as token-set ratio does);
  `match(text: str, table: list[dict]) -> tuple[str, str] | None` → `(command id, argument)`, the argument being the
  text after a "starts" phrase (original case kept, trimmed); `None` for no command. Also
  `at_name(text: str) -> tuple[str, str] | None` → `(name, rest)` for `@name: rest`.

- [ ] **Step 1: Write the failing tests** with the default table from Task 1: `speak Hello there!` →
  `("speak", "Hello there!")`; `Show me what you look like 🐾` → `("look", "")`; `what do u look like` → `look`
  (fuzzy); `Become RoverCub` → `("become", "RoverCub")`; `let me talk to rovercub` → `become`; `be yourself` → `back`;
  `please sing for me?` → `sing`; `stop new daemons` → `stopNew`; `I speak French` → `None` (starts-with only);
  `test_emoji_only_is_not_a_command` (`🐾🐾!!` → `None`); a phrase turned `on: false` never matches; `@RoverCub: hi`
  → `("RoverCub", "hi")`; `email@x.y` → `None` from `at_name`.
- [ ] **Step 2: Run** `cd seer/hermes/plugin && ~/.hermes/hermes-agent/venv/bin/python -m pytest -q tests/test_commands.py`
  — fail.
- [ ] **Step 3: Implement.** Fuzzy: the phrase in the message, else `similar(phrase, message) >= 0.85`, else any window
  of the message as long as the phrase with `similar >= 0.85`.
- [ ] **Step 4: Run** — pass.
- [ ] **Step 5: Commit** `C-748: plugin: the command matcher`.

### Task 5: Plugin — forms: PERSPECTIVE, the 30-minute return, `@name:` and the card

**Files:**
- Create: `seer/hermes/plugin/daemons_levels/perspective.py`
- Modify: `seer/hermes/plugin/daemons_levels/hub.py` (calls), `daemons_levels/__init__.py` (register `pre_llm_call`)
- Test: `seer/hermes/plugin/tests/test_perspective.py`

**Interfaces:**
- Consumes: `Hub` from plan 1; new `Hub.daemons() -> list[dict] | None` (cached 60 s), `Hub.card(species) -> dict | None`
  (cached 10 min), `Hub.set_form(chat, species: int | None) -> int | None` (`POST /api/hermes/form`).
- Produces: `class Forms(hub, clock=time.monotonic)` with
  - `seen(chat: str) -> bool`: records a text in `chat` now. Returns True when the chat had been quiet ≥ 1800 s and its
    form was not RoverByte, after setting it back (`set_form(chat, None)`).
  - `resolve(name: str) -> tuple[dict | None, list[str]]`: a daemon by name from `daemons()` (case-blind; an exact name
    wins; else a unique prefix; else none). Returns `(daemon, names that matched)`.
  - `become(chat, name, level) -> str`: the reply line. Not allowed by `level["canSwitchDaemon"]` → the refusal;
    `test_become_ambiguous_names_both` → names both, no change; unknown → the not-here line; else `set_form`.
  - `back(chat) -> str`; `one_off(chat, name) -> str | None` (sets the one-off form for this chat's next turn; `None`
    when unknown, after which the caller adds the not-here line).
  - `card_context(chat: str) -> str | None`: the form's card for this turn (the one-off if set, consumed here; else the
    chat's form): name, types, category, INDEX entry, `said`, plus the PERSPECTIVE rule below. `None` for RoverByte
    with no one-off (SOUL.md already makes it RoverByte).
  - `on_pre_llm_call(**kw) -> dict | None`: `{"context": card_context(chat)}` with `chat` from
    `get_session_env("HERMES_SESSION_CHAT_ID")`; only for the BlueBubbles platform.
- Reply lines (each `# DRAFT`): refused — `"I can't change form in this chat 🐾"`; unknown — `"<NAME> isn't here
  yet — text 'which daemons' to see who is"`; ambiguous — `"Did you mean <A> or <B>?"`; became — `"*becomes <NAME>*"`;
  back — `"*is RoverByte again*"`.
- The PERSPECTIVE rule added to every non-RoverByte card, verbatim (DRAFT): `You are RoverByte, using PERSPECTIVE: for
  this reply you are <NAME>, completely -- its name, its manner, its way of seeing. Your skills and memory stay your
  own. Never say you are an AI model or name RoverByte unless asked who you really are.`

- [ ] **Step 1: Write the failing tests**: `test_become_sets_form`, `test_become_refused_without_switch`,
  `test_become_ambiguous_names_both` (ROVERBYTE and ROVERCUB listed, `become rover`), `test_quiet_30_min_returns`
  (clock advanced 1801 s, `seen` → True, `set_form(chat, None)` called once), `test_quiet_29_min_keeps`,
  `test_at_name_one_off_is_consumed` (card for the one-off on the next `card_context`, then the chat's form again),
  `test_at_name_unknown_daemon`, `test_card_none_for_roverbyte`, `test_pre_llm_call_ignores_other_platforms`.
- [ ] **Step 2: Run** `... -m pytest -q tests/test_perspective.py` — fail.
- [ ] **Step 3: Implement**; register `pre_llm_call` in `register(ctx)` beside plan 1's hooks.
- [ ] **Step 4: Run** the plugin's whole suite (`-m pytest -q tests`) — pass, plan 1's 152 included.
- [ ] **Step 5: Commit** `C-748: plugin: PERSPECTIVE -- a chat's form, its card each turn, the 30-minute return`.

### Task 6: Plugin — answering commands at the door

**Files:**
- Create: `seer/hermes/plugin/daemons_levels/replies.py`
- Modify: `seer/hermes/plugin/daemons_levels/door.py` (`_door`), `hub.py` (calls)
- Test: `seer/hermes/plugin/tests/test_replies.py`, `tests/test_door.py`

**Interfaces:**
- Consumes: Tasks 4 and 5; plan 1's `Door._send` and `_spawn`; the adapter's `send_voice(chat_id, path)` and
  `send_image_file(chat_id, path)`; new `Hub.speak(species, text)`, `Hub.art(species) -> bytes | None`,
  `Hub.song(species) -> dict | None`, `Hub.set_notify(handle, on)`.
- Produces: `Replies(hub, forms, home: Path)` with `async answer(adapter, chat: str, sender: str, cmd: str, arg: str,
  level: dict) -> None`. It writes files as the Global Constraints say and sends them. On a hub failure it sends
  `"I can't do that just now 🐾"` (DRAFT) and returns.
- The door: after the sender is known (owner DM included, after the owner check is passed for commands only), the
  door runs `forms.seen(chat)`. Then for `/new` or `/reset` from the owner DM it calls `forms.back(chat)` and returns `None`
  (Hermes still runs the command). For a matched command it schedules `answer` with `_spawn` and returns
  `{"action": "skip", "reason": "daemons_levels: command"}`. For `@name: rest` it calls `forms.one_off(...)` and
  returns `{"action": "rewrite", "text": rest}`. Anything else passes as before. A stranger never reaches this
  (held first).
- Command results: `speak` → the form's voice, `send_voice`; `look` → the form's sprite, `send_image_file`;
  `sing` → its song (`send_voice`) and, when `share < 1`, the line `"I'm still finding my song 🎶"` (DRAFT) after it;
  `which` → `"I can be: ROVERBYTE, …"` (DRAFT); `become`/`back` → Task 5's lines; `stopNew` →
  `"OK — no more new-daemon texts"` (DRAFT).

- [ ] **Step 1: Write the failing tests** with a fake adapter recording calls and a fake hub:
  `test_speak_sends_voice_from_audio_cache` (the path is under `home/audio_cache/` and named by sha1);
  `test_look_sends_png_from_image_cache`; `test_sing_under_one_adds_line`; `test_which_lists_names`;
  `test_command_hub_down_owner_gets_line`; door: `test_stranger_command_is_held` (HELD, no `answer` call),
  `test_group_command_needs_switch` (a group at Friend level with `canSwitchDaemon` false → `become` refused line),
  `test_owner_new_resets_form_and_passes` (returns None, `set_form(chat, None)` called),
  `test_at_name_rewrites_text`, `test_plain_text_passes`.
- [ ] **Step 2: Run** `... -m pytest -q tests/test_replies.py tests/test_door.py` — the new ones fail.
- [ ] **Step 3: Implement.** Keep the dispatch path's hub calls on plan 1's short timeout. The file writes and sends
  run inside the spawned task, never on the hook's own call.
- [ ] **Step 4: Run** the plugin's whole suite — pass.
- [ ] **Step 5: Commit** `C-748: plugin: speak, show me, sing, which, become, back and @name: answered at the door`.

### Task 7: Plugin — a text when a new daemon can be channelled

**Files:**
- Create: `seer/hermes/plugin/daemons_levels/notify.py`
- Modify: `door.py` (record each guest's DM chat; call the notifier from the sync loop), `.gitignore` (`notify.json`)
- Test: `seer/hermes/plugin/tests/test_notify.py`

**Interfaces:**
- Consumes: `Hub.daemons()`, new `Hub.notify_list() -> list[dict] | None` (`GET /api/hermes/notify`), `Hub.art`.
- Produces: `class Notifier(hub, path: Path, interval=300.0, clock=time.monotonic)` with
  `due() -> bool`, and `async run(adapter, dm_chats: dict[str, str]) -> int` (texts sent). `dm_chats` maps a
  hub hash to the DM chat id the door last saw that person in (kept beside `seen.json`'s handles as `"chats"`).
  `notify.json` holds `{"seen": [species, …], "primed": true}`.
- The text, verbatim (DRAFT): `<NAME> has come through — text 'become <name>'`, with the sprite attached.

- [ ] **Step 1: Write the failing tests**: `test_first_run_primes_and_sends_nothing`;
  `test_new_species_texts_people_with_notify_on` (two people, one on with a DM chat, one off → one text and one image);
  `test_no_dm_chat_no_text`; `test_hub_down_sends_nothing_and_keeps_seen`; `test_seen_survives_restart`;
  `test_due_every_300_s`.
- [ ] **Step 2: Run** `... -m pytest -q tests/test_notify.py` — fail.
- [ ] **Step 3: Implement.** A species is marked seen only after its texts were scheduled, so a hub failure mid-way
  retries next time and never texts twice for one species.
- [ ] **Step 4: Run** the plugin's whole suite — pass.
- [ ] **Step 5: Commit** `C-750: plugin: a text, sprite attached, when a new daemon can be channelled`.

### Task 8: Deploy, install and prove it live (the owner's word first)

**Files:** Modify `seer/hermes/README.md` ("Hermes by level": the commands, and that the hub must be deployed first).

- [ ] **Step 1:** Ask the owner, saying what changes: the hub deployed to this branch's merge, the plugin reinstalled,
  the gateway restarted.
- [ ] **Step 2:** After the merge: `ssh hub 'sudo -n /usr/local/sbin/daemons-companion-deploy'`; check
  `GET /api/hermes/daemons` answers. Back up `~/.hermes/plugins/daemons_levels` to `…before-plan2-<date>`; run
  `seer/hermes/plugin/install.sh`; `launchctl kickstart -k gui/$(id -u)/ai.hermes.gateway`; check that `hermes plugins list`
  shows `daemons_levels` with five hooks (plan 1's four and `pre_llm_call`).
- [ ] **Step 3: Prove it** from the owner's own DM: `speak hello` (a voice note), *show me what you look like* (the
  sprite), *sing your song* (a song), *which daemons*, `become <a sent daemon>` then a normal question (answered in
  that manner), `@roverbyte: hi`, *back to RoverByte*. The gateway log is clean.
- [ ] **Step 4:** Commit the README; close C-748, C-749 and C-750 with their commits; update the shared notes.

---

## After this plan

- **Plan 3, the HERMES area in EUDAIMONIA** (§6; E-55): PERSONA, PEOPLE, REQUESTS, TYPES, COMMANDS (`POST
  /api/hermes/commands` to edit Task 1's table).
- **Plan 4, the write-up** (C-751).
- **C-756, talking to the project's daemons** (THE SCORE, a Quest, 1:1s shared with Fields). It needs its own design
  section in HERMES.md first. It builds on this plan's forms and commands.
