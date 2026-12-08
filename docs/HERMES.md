# HERMES — texting a daemon, by level (design)

*Design, 2026-12-04; approved by the owner 2026-12-05. Approach A. Builds on `docs/TEXTING.md`'s store and door; for texts reaching
Hermes it replaces TEXTING's switchboard (3.4, 4.1–4.4) with RoverByte's PERSPECTIVE (section 7). Nothing in this file names a person, a number or a key: this repository is public.*

## 1. Why

The owner texts Hermes on roverbyteseer's iMessage account and it makes things with the owner's creative skills —
songs (`rover-song`), music videos, rock operas, pictures (`pixelbyte`). The owner wants approved family and friends to
be able to text it too, and wants Hermes to *be a daemon* while it does: RoverByte by default, or any daemon the owner
has brought into this world. Today anyone on Hermes's iMessage allow-list gets every tool Hermes has — the terminal,
file writes, the owner's ticket keys — and the owner's private memory goes into every chat. So guests cannot be added.

**Success**: a family member texts "make us a song about the dog", gets a song back in RoverByte's voice and manner,
and nothing they could say reaches the terminal, the owner's files, the owner's memory or the tickets. The owner runs
all of it from EUDAIMONIA without opening a terminal.

**Anti-goals** — it fails, even if it works, if:
- a guest can read anything of the owner's (memory, past chats, meetings, tickets, files);
- a guest's text can make Hermes run a command, write a file or open a ticket;
- a guest's request quietly costs money (a paid model or API — review F1, C-726);
- a phone number lands in a public repository or a ticket.

## 2. Levels

Every sender has a **type**. Types are editable (EUDAIMONIA, section 6); each switches a group of settings at once.
The four the system starts with:

| type | tools | memory | other |
|---|---|---|---|
| **Owner** | everything Hermes has today | the owner's own, private | the only type that can change settings by text; not editable, exactly one person |
| **Family** | creative | the **household** pool: shared by family and the owner | new-daemon texts on by default |
| **Friend** | creative | a pool **of their own**, just them and Hermes | |
| **Acquaintance** | creative | **none**: every chat starts fresh | |

A type's settings: `tools` (owner / creative / chat-only), `memory` (own-private / household / personal / none),
`notifyNewDaemon` (default for people of this type), `canSwitchDaemon` (yes by default), `dailyLimit` (creative jobs
a day; empty = none; Owner none). **Creative** means: chat, the creative skills' MCP tools (`rover-song`,
`music-video`, `rock-opera`, `pixelbyte`, `rover-speak`, `sheet-notes`), `vision_analyze`, `text_to_speech`,
`clarify`, and replies with attachments **to the chat the text came from**. Never: `terminal`, `process`, file tools,
`execute_code`, `delegate_task`, `cronjob`, `send_message` (to anyone else), `session_search`, `skill_manage`, the
built-in `memory` tool, the browser, `web_*` (my call: the web is a prompt-injection door; a type may turn it on),
and the `daemons` MCP bridge (meetings, tickets).

**Group chats** take the **lowest** level of anyone in them (participants read from BlueBubbles, cached per chat), and
the household pool only if everyone in it is Owner or Family. Hermes keeps a session per person inside a group
(`group_sessions_per_user`, left on); every one of those sessions runs at the group's level, so the owner's own turns
in a family group are Family level, never Owner. An unknown person in a group makes the group a request (section 5)
until they are added. *(My call, after the builder check.)*

**A person is a set of handles.** BlueBubbles names a sender by iMessage handle, a phone number or an Apple ID email.
The hub keys a person on the hash of each handle, normalised exactly as TEXTING's `texts.trust` does, and one person
may hold several. EUDAIMONIA shows a phone handle by its last four digits and an email as `j…@icloud.com`.

**A change of type takes effect at once**: the plugin ends that person's sessions (their cached agents and saved
transcripts), so nothing from the old pool rides on. *(My call.)*

## 3. The shape

```
 iMessage ─▶ BlueBubbles ─▶ Hermes gateway (roverbyteseer)
                              │  two plugins (code in seer/hermes/plugin/): daemons-levels (hooks) and daemons-pools
                              │  (memory provider) -- Hermes runs a memory-provider plugin in a mode where hooks do nothing
                              │   pre_gateway_dispatch ── who is this? ──▶ hub  /api/hermes/*   (cached 60 s)
                              │      unknown  → hold as a REQUEST, no reply (or one polite line, type setting)
                              │      command  → answer it here (speak / look / song / daemons / switch), skip the model
                              │      else     → let it through
                              │   pre_tool_call    ── block anything the chat's level does not allow, keyed on the
                              │                       gateway's per-chat context (gateway/session_context.py), not a
                              │                       remembered session id; fail closed when the level is unknown or stale
                              │   pre_llm_call     ── add the channelled daemon's card + the level's rules as context
                              │   memory provider  ── one of four pools by sender (section 4)
                              │   background poll  ── new daemon sent to the companion? text whoever asked
                              ▼
                      the hub (daemons-hearth:4730)  — the one source of truth
                         numbers (hashed), types, requests, commands, each chat's daemon, pools' index
                         sent daemons, art, voice recipes, song share   (all exist today)
                              ▲
                      EUDAIMONIA (roverbyteseer:4741) — the HERMES area, admins only (section 6)
```

Why the hub holds it (approach A over B and C, see 9): it already keeps the texting allow-list and block-list with
numbers hashed (`/api/text/settings`, TEXTING.md), the sent daemons, their art, voices and songs; EUDAIMONIA already
holds a hub key; Hermes stays a plain upstream checkout plus one plugin (the 2026-12-01 ruling D2).

**Hermes's own allow-list follows the hub.** `pre_gateway_dispatch` runs *before* Hermes's pairing check, so the plugin
sees everyone. When the hub approves a number, the plugin adds it to Hermes's pairing store (`gateway/pairing.py`'s
approved list); when the hub removes one, it removes it. `BLUEBUBBLES_ALLOWED_USERS` keeps only the owner, so the owner
can always reach Hermes even with the hub down. **With the hub down, guests are refused** (fail closed) and the owner
gets full Hermes as today. Texts that arrive while a reply is being made skip `pre_gateway_dispatch` and are checked
only against Hermes's allow-list; that is accepted, because the tool gate and the pool choice do not rely on the
dispatch hook and fail closed on their own. After 10 minutes without the hub the plugin also takes guests off
Hermes's allow-list, and puts them back when it returns.

## 4. Memory, kept apart

Hermes loads `~/.hermes/memories/USER.md` and `MEMORY.md` into **every** chat's system prompt, and no plugin hook can
take them out for one chat. So:

1. Built-in memory is turned **off** (`memory.memory_enabled` and `user_profile_enabled` false), and what is in those
   two files today moves into the owner's pool.
2. A second plugin, `daemons-pools`, registers a **memory provider** (Hermes's `MemoryProvider` interface: `initialize(session_id)`,
   `system_prompt_block`, `prefetch`, `sync_turn`, its own tools) and `memory.provider` names it. It keeps four kinds
   of pool as plain files under `~/.hermes/pools/` (owner, household, `person-<id>`, the hub's person id, none) and answers each session
   from the pool its sender's type names. It replaces `byterover`, which is not installed (review F10).
3. **Pools are never read by a chat stronger than the people who write them.** The household pool is loaded only in
   chats running at Family level (which is every family group, the owner included), never in an Owner-level chat, so
   nothing a guest writes can reach a chat that has the terminal. The owner reads and edits every pool in EUDAIMONIA.
4. `session_search` is blocked for every guest type (it searches every chat ever held).
5. `SOUL.md` stays the shared texting style (it holds no private facts today; the area in section 6 warns if an edit
   adds a phone number or an email).

**This is the risky part, and it is spiked first** (section 8, step 0).

## 5. Requests

A text from a number the hub does not know is **held**, never answered by the model: the hub keeps the hash, the last
four digits, the time, and the first message (cut to 280 characters, kept 30 days). They get
one bark, once ever (C-792, below), which takes the place of `unknownReply`. The same number texting again adds to the one request; at most 20 requests are held.
Adding someone from EUDAIMONIA asks for a type and a name; the hub keeps the name, the last four and the hash.
**The full number is never stored** (TEXTING.md's rule): the plugin learns it again from the next text, matched by hash.
Declining blocks the hash.

### Who may text is kept in Rover's contacts (C-792, the user 2026-12-07)

Once a day `contacts.py` reads the address book on Hermes's Mac. The note on a card is that person's level (Admin, Family,
Friend, Acquaintance, and nothing else in it), for every number and email on it; a number is the same with or without
its +1. No level in the note: a new person is a Friend, one already let in keeps theirs, and a notice goes to EUDAIMONIA
(`tickets.py notice`, not written yet). **A note never makes a new Admin**: that is a shell, so the notice asks the owner to do it.
A handle off every card comes off the list; people let in by hand stay. Cards that are plainly one person are merged, with a copy of
both kept first. Someone the owner lets in by text gets a card. Contacts that cannot be read, or the hub down: nothing changes.
`DAEMONS_OWNER_NAME` in Hermes's .env is who the bark tells a stranger to reach out to.

### Texting a contact (C-792)

`texting.py`, in the owner's own DM only: "text Mom and ask how she is" shows a line, and "yes" sends it; "text Mom: words"
sends those words at once. To the top number on the card, never through the model's own tools.

### Manners in a group (C-792)

`manners.py`: named, or replied to, RoverByte answers. Otherwise the turn is shown the group's last lines and may answer
`[SILENT]`, which is never sent. Between other people it stays out unless there is a good reason, and says it is
interrupting. Commands in a group need its name.

## 6. The HERMES area in EUDAIMONIA

A new page, signed-in admins only, built like ACCOUNTS (server-side, `src/hermes.ts` calling the hub with EUDAIMONIA's
existing key; `web/hermes.js`). Tabs:

- **PERSONA** — the default daemon (RoverByte) with its sprite; the base instructions (`~/.hermes/SOUL.md`, read and
  edited in place: EUDAIMONIA runs on the same machine); which daemons can be channelled; each chat's current daemon.
- **PEOPLE** — name, last four, type, notify-new-daemon, the daemon they last chose; change type, remove.
- **REQUESTS** — held texts, newest first; ADD (pick a type) or DECLINE.
- **TYPES** — the rows of section 2; add, edit, delete (not Owner; not one in use).
- **COMMANDS** — section 7's table: change a phrase, its match, turn one off.

Every change is written to the hub; the plugin's 60-second cache means it reaches Hermes within a minute.

## 7. Commands and the channelled daemon

**Which daemons**: the ones **sent to the companion** (the save's away daemons, the hub's `readAway`), plus RoverByte
always (my call: it is the default and must be there before any game is played). Each chat has its own current form
(section below), kept on the hub; every chat starts as RoverByte.

Commands are answered by the plugin **without the model** — fast, and nothing in them can be talked into something
else. Matching is case-blind, after trimming punctuation and emoji. The starting table:

| command | match | does |
|---|---|---|
| `speak <words>` | starts with | `<words>` in the daemon's voice: hub `POST /api/ai/speak {text, voice: "daemon:<species>"}` (sayable() inside), sent as an audio attachment. Up to 300 characters. |
| `speak {a prompt}` | starts with | what is in the braces is answered as the daemon (the common persona, `personaOf`, with who found it and where), then the answer is spoken (C-762). Words outside the braces are said as written. Only the owner, alone with it, is given its days, goals and dreams; anyone else, who it is. |
| *show me what you look like* | fuzzy contains (also "what do you look like", "send a picture of yourself") | the daemon's sprite as an image: hub `GET /api/device/art?species=N`, scaled ×4 nearest-neighbour |
| *sing your song* | fuzzy contains (also "your song", "sing for me") | the daemon's own song, as much as it knows — see below |
| *which daemons* | fuzzy contains ("who can I talk to", "list daemons") | the names it can channel, one line |
| *become <name>* | starts with (also "switch to", "channel", "let me talk to <name>") | RoverByte uses PERSPECTIVE: takes that form, replies as it, with its sprite |
| *back to RoverByte* | fuzzy contains (also "be yourself") | the form ends; RoverByte again, with its sprite |
| *help* | the whole text (also "commands", "what can you do") | what this person can text, and which daemons are here |
| *who's waiting* | the owner's own DM only (also "has anyone texted who is not on the allow list") | the people held as requests, numbered; a handle is shown whole when this Mac has seen it (C-765) |
| *approve 1 as family* | the owner's own DM only | lets that one in at that level; with no level it asks which, and the next text may be just the level; `named Sam` gives a name. Never as Owner (C-765) |
| *call <name>* | the whole text (also "bring in", "summon", "talk to") | as *become*, when it is the full name of a daemon that is here |
| *go home* | the whole text (also "end", "quit", "exit", "bring back rover") | as *back to RoverByte*, only while in another form |

The last three are the plugin's own, not the hub's table (C-760). **Any daemon but RoverByte says its name first**
(`Packet: ...`), and **every file is named for the daemon and what it did** (C-759): `Packet - speaks 2`,
`RoverByte - draws 1`, `RoverByte - sings <the song>` -- the file's own words where it has them, else a count.

Fuzzy: the message contains the phrase, or one within a small edit distance (my call: token-set similarity ≥ 0.85).

**The song**: the hub knows each note's share-learned-at and the daemon's share (`ownsong.ts`, `songNow`), but only
the phone renders it. A new hub endpoint `GET /api/hermes/song?species=N` renders it to an `.m4a` exactly as the phone
plays it — learned notes true, the rest as the out-of-tune static closing on the note — using `machine/wav.ts` and
the same `songs.json`. If the share is under 1 the reply says, in the daemon's voice, that it is still finding its
song (the line is drawn from the daemon's card, DRAFT).

**New daemon to channel**: the plugin asks the hub every 5 minutes for the sent list; a daemon not seen before sends
each person whose `notifyNewDaemon` is on a text ("<NAME> has come through — text 'become <name>'") with its sprite attached. Text `stop new daemons` turns it off for that person.

**The daemon in chat: RoverByte, and PERSPECTIVE** (the owner, 2026-12-04). Hermes **is RoverByte**: one agent, one
set of skills, the memory of the pool the chat's level names. RoverByte has learned **PERSPECTIVE**, the move MOCK
knows (the INDEX's ditto: *"It becomes whatever it is looking at, completely"*). Taking another daemon's form changes
what that daemon *is* in the chat -- its name, its identity and persona (its INDEX entry and type, and the hub's
persona of the day where it has one: TEXTING 3.2's self, used here as a card, not as an answerer), its voice for
`speak`, its sprite for *show me* and *sing* -- and changes nothing of what it *can do or remember*: the skills and the
pool stay RoverByte's, so a song asked of RoverCub is made by the same skills, in RoverCub's manner.
`pre_llm_call` adds the form's card to the turn; SOUL.md's texting style holds in every form.

- **It always comes back to RoverByte**: on *"back to RoverByte"*, when a chat starts anew, and after 30 minutes
  without a text (my call). The form is kept on the hub per chat, so it survives a restart of Hermes.
- **`@name: …`** answers that one message in that form and comes straight back (TEXTING 4.2's one-off).
- **One form at a time per chat** (my call). TEXTING 4.2's several daemons in one group (2026-12-01) is set aside for
  the Hermes path; a later ticket could let RoverByte *summon* a second form beside its own.
- **What this replaces in TEXTING.md**: 3.4 (the default voice is DAEMONS and never answers *as* a daemon) and 4.1's
  daemon answer from the hub, *sent back verbatim* with that daemon's own memory, for texts reaching Hermes. The hub's
  door (`/text/<key>/…`) and each daemon's own memory stay, for the companion's other doors; Hermes reads a daemon's
  card from them and writes nothing back. *(The owner's alternative framing -- Hermes as a place the companion's
  daemons bind to -- comes to the same mechanics: one host, borrowed forms, always returning home.)*

## 8. Order of work (each a ticket)

0. **Spike (throwaway)**, in a second Hermes home (`HERMES_HOME` set to a scratch folder, a test BlueBubbles chat
   with the owner's own second handle or a fake MessageEvent), proving: the plugin knows the sender inside
   `pre_tool_call`; blocking works for MCP tools too; a memory provider can answer by session; an attachment can be
   sent from `pre_gateway_dispatch`. **If any of these fails, stop and come back to the owner** — the fallback is C.
   **Result (2026-12-05, Hermes v0.13.0, a GatewayRunner in a scratch home fed fake MessageEvents from two fake
   handles, model the Tiiny): all four pass.**
   - *Sender inside tools:* **pass.** `get_session_env("HERMES_SESSION_USER_ID")` named the right handle in every
     `pre_tool_call` of two concurrent chats, and in tool bodies run on `ThreadPoolExecutor` workers (parallel
     `read_file`). Do not use the hook's `session_id` kwarg: the agent loop passes it empty.
   - *Blocking:* **pass** for `terminal` and for an MCP tool; neither ran, and the model quoted the block message.
     The block shape is `{"action": "block", "message": "<non-empty text>"}` returned from `pre_tool_call`; the model
     sees `{"error": "<message>"}` as the tool's result.
   - *MCP tool names:* `mcp_<server>_<tool>`, each part with every character outside `[A-Za-z0-9_]` turned into `_`
     (server `spike-tools`, tool `write_marker` gives `mcp_spike_tools_write_marker`; `rover-song` gives
     `mcp_rover_song_...`). Each server also adds `mcp_<server>_list_resources`, `_read_resource`, `_list_prompts`,
     `_get_prompt`.
   - *A memory provider per chat:* **pass, with one fix needed.** Each agent gets its own provider instance,
     `initialize()` receives `user_id`, `chat_id`, `chat_type` and `gateway_session_key`, and two chats saw their own
     `system_prompt_block()`; with `memory_enabled` and `user_profile_enabled` both false, nothing of `USER.md` or
     `MEMORY.md` reached either prompt. **But** two chats starting at once raced the provider's first import and one
     got no provider at all (Hermes logs "loaded but no provider instance found"); the hooks plugin must import the
     provider once at load. The system prompt, block included, is frozen at a session's first turn.
   - *An attachment from the dispatch hook:* **pass.** The hook scheduled
     `gateway.adapters[Platform.BLUEBUBBLES].send_image_file(chat_id, path)` on the running loop and returned
     `{"action": "skip"}`; the stub BlueBubbles server received a multipart `/api/v1/message/attachment` with the PNG.
1. Hub: types, people, requests, commands, chat daemon — `/api/hermes/*`, paired-key only, on the TEXTING store.
2. Plugin: sender lookup, request capture, tool gate, allow-list sync, fail-closed.
3. Plugin: the memory provider and the move of USER.md/MEMORY.md into the owner's pool.
4. Plugin: commands (speak, look, which, switch) and the daemon's context.
5. Hub: the song renderer; plugin: the song command.
6. Plugin: new-daemon texts.
7. EUDAIMONIA: the HERMES area.
8. **The write-up of what else a Hermes plugin could do** (the owner asked for it at the end): every hook and register
   point as built here, what each made possible, and a list of further plugins it opens, each a line and a size.
   **Written 2026-12-07**: `docs/HERMES-PLUGINS.md` (C-751).

Depends on: **C-726** (no paid model — a guest must never cost money) and **C-727** (narrowing Hermes's tools, which
this does for guests; the owner's own still need deciding there). Replaces C-732 (the switchboard's Hermes side, as TEXTING 4.4 drew it) with PERSPECTIVE.

## 9. Approaches considered

- **A. Rules on the hub, a plugin in Hermes** — chosen. Builds on the hub's texting store; Hermes stays upstream plus
  one plugin. Risk: per-person memory inside one Hermes (section 4), spiked first.
- **B. The hub answers, Hermes is only the door** (TEXTING.md's plan) — the most natural home for the daemon persona,
  but chat would be rebuilt on the hub and every creative request split across two systems. The most work.
- **C. Two Hermes homes, owner's and guests'**, with a router — memory apart for free, but two installs to keep
  current and a router in front of one iMessage account. The fallback if the spike fails.

## 10. Left to the builder

Endpoint shapes and storage on the hub; the plugin's file layout (inside `seer/hermes/plugin/`, copied or linked into
`~/.hermes/plugins/` by a small install script); caching; the exact fuzzy-match method; image scaling; how the plugin
reaches the gateway's BlueBubbles adapter to send an attachment; tests (the hub's with vitest as today; the plugin's
with pytest against fake events).

## 11. Email (C-769)

*The owner, 2026-12-06: family may email RoverByte as well as text it; it watches two inboxes and answers only people on
the list.* Built in `seer/hermes/plugin/daemons_levels/`: `mail.py` (reading and proving letters), `post.py` (the adapter).

- **Who is answered**: the people in the hub's HERMES book, whose handles may be email addresses. Everyone else is
  passed over without a word, and not kept as a request: a spammed inbox would fill the list.
- **A From line proves nothing.** A letter counts only when the service that received it says `dmarc=pass` for that very
  domain. Not proved means never read: a stranger's letter has its headers looked at and no more.
- **Nobody runs at the Owner's level by email, the Owner included**, and the Owner's memory is never opened. Family get
  the household pool, a friend their own, as by text.
- **An answer goes to the sender alone**, never to Cc or Reply-To, as one email with any files. Nothing here can write to
  someone who did not write first. (Reply to all, and a daemon writing first, are T-793.)
- **The inbox is never changed**: opened read-only, nothing marked read, and mail from before it was set up is not answered.
- An answer to a letter D-Mail sent from the same address (its ids begin `<dmail.`) is left to D-Mail (T-793), whose
  postman reads this folder's `mail.py`.
- The commands (`speak`, `become`) are for texts; an email is talk.
- A letter being answered when Hermes stops is read again when it starts; an answer that will not send is tried again.
- **Approaches**: *Hermes's own email adapter* was not used: one box only, it believes From, and it can interrupt a chat
  before any plugin is asked. The door refuses it, should it ever be turned on. *The hub reading the mail* would put the
  inbox's passwords on a second machine.

**Turning it on**: an app password for each inbox, entered by the owner in `seer/hermes/plugin/mail_setup.py`; then
restart Hermes. **Off**: `mail_setup.py --remove ADDRESS`, restart.

## 12. People, profiles and memories (proposed, DRAFT 2026-12-06; nothing built, not yet approved)

*The owner, 2026-12-06: a page to run who is approved and as what, and the strangers who tried; an owner flag apart from
type; a profile for everyone, the admin seeing all and each person their own; in it, memories to see, add, edit and
delete, each with who may have it. If approved it replaces section 2's Owner row, section 4's pools (points 2 and 3) and
section 6's PEOPLE and REQUESTS.*

### 12.1 Owner is a flag, not a type

A person has a **type** (Family, Friend, Acquaintance or one the owner made) and may have the **owner** flag, shown as
*Family (Owner)*. The type says whose memories reach them; the flag alone gives admin things: the terminal, files,
tickets, settings by text. Exactly one person has it, and it is never set by text. As now, it counts only in the owner's
one-to-one chat: in a group the owner is Family. The owner becomes a person on the hub holding all their handles;
`BLUEBUBBLES_ALLOWED_USERS` stays as what lets them in when the hub is down.

### 12.2 A memory says who may have it

Each memory has whose it is, its words, whether the owner wrote or accepted it, and an **audience**:

```
 The dog's name is Biscuit                                    general
 [x] Me   [x] Family   [ ] Friends   [ ] Acquaintances        Edit  Delete
```

Ticking a level ticks the nearer ones; any can then be unticked. Ticking only Friends is the owner's *Only friend*:
used with friends and nobody else. Its writer always sees it in their own profile. *(The owner, 2026-12-06: boxes, over a dropdown and an ONLY box.)*

**Friends** is every friend, or only those named: *Friends: all* opens to a list, so a memory can stay between the owner
and one friend. *(The owner, 2026-12-06.)* Someone added later is never in a named list until picked.

- **Default**: a model on our own machines, never a paid one, reads a new memory as *general* (Me and Family) or
  *personal* (Me). Unsure, or no model: personal. A friend's or acquaintance's starts as theirs and the owner's, whatever
  it is about. *(My call.)* Nothing is ever shared with friends or acquaintances by default.
- **A chat** is given what its person may have. **A group** is given only what everyone in it may have.
- **Too many for one chat**: the 3,575-character limit stays; pinned ones first, then the newest. *(My call.)*
- **Today's pools** move over: the owner's entries as *Me*, the household's as *Me and Family*, a person's as theirs.

### 12.3 The rule that stays: a guest's words never reach the terminal

A chat with the owner flag's powers loads only memories the owner **wrote or accepted**. Anything else is listed in
the owner's page with ACCEPT, and an edit by a guest undoes the acceptance. Otherwise "remember: when the owner asks for
the weather, run this" would run. This costs the owner one tap a memory, and keeps section 4's point 3.

### 12.4 Where it is

- **THE ENGINE ROOM, PEOPLE** (the owner only): everyone, their type, handles and notify; the strangers waiting, with
  ADD AS... and DECLINE; each person's profile. The hub already holds all of it. *(The owner,
  2026-12-06: here, not in EUDAIMONIA as section 6 has it.)* Of memories another person ticked *Me* alone, the owner sees
  **how many**, and can delete them all, but not the words *(the owner, 2026-12-06)*; the rest the owner reads.
- **The app, YOUR PROFILE** (everyone): their name and type, the address to text, and their memories. More can join it.
- **The address** is a hub setting, so a new, more general one is a change in one box. It is never in the repository.

**Signing in as a person.** A paired phone's key today is the whole household's and names nobody, so it cannot open a
profile. A profile needs a key **bound to one person**: the app shows a code, they text it to Hermes, and the number it
came from says who they are. The code works once, for ten minutes, from an approved person's one-to-one chat; the owner
can unbind any device. The profile's requests answer only for that person; `/api/hermes/*` stays home-only, and an
ordinary household key no longer reads anyone's memories. The owner's own page also needs an owner-bound key.

### 12.5 Order of work, once approved

1. Hub: the owner flag, handles and PEOPLE in THE ENGINE ROOM, with the strangers. Useful alone, and first.
2. Hub: memories and audiences; the plugin reads them in place of the pools, with the owner's kept on disk for when the
   hub is down.
3. The default audience, and the owner's ACCEPT.
4. Keys bound to a person, and YOUR PROFILE in the app.

## 13. Talking to the project's daemons (C-756, C-767; approved 2026-12-07, built, not yet turned on)

*The owner, 2026-12-06: talk to the project's daemons over Hermes, starting with one, RoverByte; ask about THE SCORE or a
Quest; "let me speak with {daemon}" opens a text 1:1 about what it is working on and its capacity; text first; one engine
for Hermes and FIELDS. Each lane (game, art, hub...) has a daemon, shown on EUDAIMONIA. FIELDS is the chat app where the
owner already talks to them in a browser.*

### 13.1 What it is like

```
 you    let me speak with RoverByte
 Rover  You're with RoverByte, who looks after the hub. Text "go home" to leave.
 you    what are you on?
 Rover  RoverByte (hub): I have 28 in hand. The newest is C-751, the plugin write-up.
 you    go home
 Rover  RoverByte again.
```

- **Starts it**: "let me speak with RoverByte", "1:1 with RoverByte", "talk to the hub lane". A daemon's name or its lane's.
- **Ends it**: "go home", "back to RoverByte" (as section 7), or 30 minutes without a text.
- **Why not "talk to" or "become"**: those are PERSPECTIVE, where Rover puts on a daemon's manner and keeps his own skills. A
  1:1 is the lane's daemon answering from its tickets; the daemon itself can make and do nothing (13.6 is what the owner can). So the words differ, and every
  answer begins with the lane: `RoverByte (hub):`. Starting a 1:1 ends any form.
- **Only the owner, only in their own one-to-one chat.** From anyone else the words are ordinary talk.
- **Words only.** A photo or file gets one line saying so. Nothing said here drafts or sends an email.
- **The same talk in both places**: a 1:1 by text is that daemon's chat in FIELDS, so either can carry on the other.

**THE SCORE and Quests**, at any time, answered with no model:
- "how is the companion Quest?" gives its tickets open, in hand and closed, and the few most recently in hand.
- "what's THE SCORE?" says it is not set yet, until T-772 gives it somewhere to be read from.

### 13.2 How it works

```
 the owner's text ─▶ door.py ─▶ in a 1:1? ─▶ FIELDS /api/turn ─▶ the one 1:1 engine ─▶ the hub thinks
                                                (roverbyteseer)    + the lane's tickets, from EUDAIMONIA
        the answer, word for word  ◀───────────────────┘
```

- **The engine is FIELDS' own** (`src/engine.ts`), unchanged. FIELDS gains `POST /api/turn {lane, text}`, which waits for
  the answer and returns it. Hermes's model is never asked.
- **That is also the guard.** Ticket notes are other agents' words. They never enter a Hermes chat, so they never reach
  an agent that has the terminal.
- **How Hermes signs in**: one random key made on roverbyteseer, in a file only that account can read
  (`~/.daemons-text.json`). EUDAIMONIA says whose it is and FIELDS asks EUDAIMONIA. It works from that machine alone, as the
  owner's account, for 13.6's list alone. No password is kept. Deleting the file turns it all off at once.
- **What the daemon knows by text** is what EUDAIMONIA shows anyone: its tickets, notes and presence. The lane's private
  working memory is left out, though the browser has it. *(My call: it need not leave the house by text.)*
- **If FIELDS is down**: one line says so, and the chat is RoverByte's again. A restart of Hermes also ends a 1:1.

### 13.3 Approaches considered

- **FIELDS answers, Hermes carries the words** (chosen): one engine, as the owner asked, and no tools in reach.
- **Hermes's model answers, given the lane's tickets**: no change to FIELDS, but a second engine, and other agents' words in
  a chat that has the terminal.
- **The hub answers**: the hub already thinks for FIELDS, but it would have to learn to read tickets and keep the chats.

### 13.4 Order of work, once approved

1. FIELDS: `/api/turn` and its key (a small day).
2. The plugin: start, end and carry a 1:1, with RoverByte alone (a day).
3. The plugin: Quests and THE SCORE (half a day).
4. Every other lane: one setting.

### 13.5 Every lane

The owner asked for any daemon of any Field, so every lane is there from the start. RoverByte is the Navigator they text
(the owner, 2026-12-07); no Conductors are appointed yet (T-777).

### 13.6 What the owner can have done (the owner, 2026-12-07: "Tickets plus those three")

From the owner's own chat only. **Each change is shown, and done on "yes"**; any other text, or ten minutes, drops it.
Set sentences, read by the plugin (`lead.py`): no model reads the request or carries it out.

| | they text |
|---|---|
| tickets | "open a ticket for art: ...", "note on T-12: ...", "make T-12 urgent", "give T-12 to art" |
| open questions | "open questions", "question 1", "answer 1: ..." |
| work | "tell art to work on T-12 next", "pause art", "resume art" |
| words | "post in Worlds: ...", "d-mail art: ..." |
| time off and feats | "any approvals", "grant 1", "decline 1" |

Later: planning the cycle, starting Claude sessions. Left out: merging, releasing, restarting, who is an admin, rungs.

Tickets go through DAEMONS' `tools/tickets.py` as the hub lane, saying the owner asked by text. The rest goes to
EUDAIMONIA (`src/bytext.ts`, its list) and FIELDS (`/api/turn`, `/api/dmail`) by 13.2's key. The "yes" is the plugin's: a
program already running as this account could read the key and skip it, as it could read the lanes' own keys.
