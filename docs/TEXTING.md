# TEXTING: a daemon you can text

*DRAFT, 2026-11-29; **the hub's half BUILT 2026-12-01** (section 3 and the switchboard of 4.1-4.2), as a patch on
daemons-companion's main at 8b56cf1 with its tests -- `docs/drafts/companion-texting.patch` beside this file, applied with `git am`.
This note belongs at `companion/docs/TEXTING.md` (the patch puts it there); it waits here because the session that
wrote it could read that repository but not push to it. **The night reading the texts BUILT 2026-12-01** (3.3), as the
patch's second commit; **each daemon its own memory BUILT 2026-12-01** (ticket 5, 3.2), as its third. **Not built**: the Hermes side (4.4) and the house board's fallback when the Tiiny is away
(3.5). Tickets to file are named at the end.*

*The user, 2026-11-29: an agent already answers text messages on this machine, but it was set up before the Tiiny and
its replies were poor. Rework it so messages come in **through our system**, on **the models we keep hot**, with the
companion's awareness. One address is the default persona; a `+name` address reaches one daemon -- "it is like you
really are just talking to RoverCub", its history filtered to that daemon alone, its INDEX entry in hand. **Only
daemons you have in the game can be texted**, and the main address answers "who is in my party".*

**Nothing personal goes in this file**: no phone number, no address, no name. Every address below is a placeholder;
the real ones live in the hub's settings.

## 0. The shape, in one picture

```
iMessage ─► BlueBubbles, on a Mac signed in to THE BOT'S OWN Apple Account (never the user's)
              │  sender, chat, (maybe) which of the bot's addresses was texted
              ▼
          Hermes Agent's gateway ─────────────────────────────────────────┐
              │                                                           │ persona = DAEMONS
              │ THE SWITCHBOARD (section 4): who is this talking to?       ▼
              │                                                    Hermes's own agent loop:
              │ persona = a daemon                                  skills, tools, the party asked
              ▼                                                     through the hub (section 3.4)
          the hub: POST /api/text  (section 3)                             │
              │  the daemon's self + its history with this sender          │
              ▼                                                            ▼
          LiteLLM on roverbyteseer ─► tiiny-35b (always loaded) ◄──────────┘
```

**Two jobs, kept apart** (the same line `LAYOUT.md` draws between MIND and MACHINE):

- **The hub is the mind.** It already writes who a daemon is (`damagotchi/self.ts`), keeps its working memory
  (`damagotchi/workingmemory.ts`) and reads the save. A daemon texted must be *that* daemon -- the one on the watch,
  with the same dream -- so its persona is built where the others are, never copied into the agent.
- **Hermes is the mouth and hands.** It carries messages in and out, runs the skills already written for it, and
  answers as DAEMONS, the default persona, with tools. It never writes a daemon's words.

## 1. What is already there, and why it is not enough

| piece | what it does | what is missing for texting |
|---|---|---|
| **The Ollama door** (C-142, `machine/ollama.ts`, `/ollama/<key>/`) | each daemon AWAY served as a "model" by its own name, for Home Assistant; a chat answered by n8n's `daemon/talk` | answers from the **short** facts (name, types, entry, `said`), not the self; **an unknown name falls to the default daemon** -- the opposite of "only daemons you have"; no history of its own; n8n, not the Tiiny |
| **The self** (C-252, `selfFacts` / `selfText` in `api.ts`) | the whole self, three lengths, the Tiiny given the `full` one in talk (C-249) | built for **the daemon a device carries** (`deviceId`), not for a daemon named; YESTERDAY, THE MONTH and KEPT are kept once (`self.yesterday`, ...), so they belong to the carried daemon |
| **Working memory** (C-469) | about seven things, one PRAXIS space per daemon, by personality | already per daemon: usable as it is |
| **The party** (C-02, `/api/party`, `game/save/reader.ts`) | the party read from the save **copy** | nothing: this is the list of who may be texted |
| **The Tiiny's talk** (C-249, `tiinyChat`) | self + history + what was said, 90 tokens, 30 s | the length is a spoken answer's; a text can be a little longer |

So #3 is mostly **one new door and one generalisation** (a self for a daemon named, not only the carried one), and the
rule that a name the party does not hold is refused.

## 2. Who can be texted

**The party and the PC's boxes, as the save copy has them** (the user, 2026-12-01: "party and boxes"). Any daemon
you hold in the game can be texted; one you traded or released cannot.

Three kinds, and the difference is honest rather than hidden:

| | the self it is given | why |
|---|---|---|
| **away** (carried by the companion: `d.away`, `readAway`) | the **full** self: bond and its week, care, feelings, the dream, yesterday, the month, what it keeps | it has lived the companion's days with you |
| **in the party, not away** | a **party** self: name, kind, level, its INDEX entry and `said`, friendship from the save, the day and season, and one line -- *it is in the game with you, not carried; it has no days of the companion's to tell* | it has no feelings or dreams of the companion's; inventing them would be the thing the self never does |
| **in a box** | the **party** self, with the line changed -- *it is resting in a box in the game, not travelling with you* | the same; and where it is, said plainly, because "who is in my party" must not list it |

**A daemon renamed in the game is reached by its nickname**, as the Ollama door already makes model names
(`modelOf`: lower case, letters and digits). Two of one name: `rovercub`, `rovercub-2`, as `agentDaemons` does.

**When the save changes** (a daemon traded or released) the next text to it is refused; its history is
kept (section 3.3), so it is still there if it comes back.

## 3. #3: the hub's door for a text (`/text/<key>/…`) -- BUILT

**Built so, 2026-12-01: the switchboard moved onto the hub.** The first draft had the agent decide who a message was
for and call the hub with a persona. Building it showed the deciding is the part worth testing, and the part that must
not drift between agents -- so **every message goes to the hub as it came**, and the hub says what to do with it. The
agent is only a mouth (4.4).

### 3.1 The requests and the answers (as built)

The door is `/text/<key>/`, the key in the address as the Ollama door's is (`machine/ollama.ts`, C-142), never
through the relay, never from outside (a wrong key, the relay or the public name all get `404`).

```
POST /text/<key>/message
{ "from":  "<the sender's handle, as the agent has it>",    // hashed by the hub before anything is kept
  "chat":  "<the chat's id>",                               // optional: a direct chat is the sender's own
  "text":  "what did you dream?",
  "group": false }                                          // true in a group chat

200 { "route": "daemons" }                                  // DAEMONS answers: the agent's own turn
200 { "route": "quiet" }                                    // a blocked sender: send nothing at all
200 { "route": "here", "guest": false,
      "note": "ROVERCUB is here.",                          // the house's line, sent first, when there is one
      "answers": [{ "daemon": "rovercub", "nickname": "ROVERCUB", "kind": "away" | "party" | "boxed",
                    "answer": "…" }] }                       // each sent as its own message, word for word
503 { "error": "no mind is answering a text right now" }   // the Tiiny away (the board's fallback: not built)

GET  /text/<key>/who      → { daemons: [{ name, nickname, species, level, kind, box? }] }
POST /text/<key>/forget   { daemon, from? } → { forgot: <turns> }

GET  /api/text/settings   → { path: "/text/<key>", trainers: <n>, blocked: <n> }    (THE ENGINE ROOM; home only)
POST /api/text/settings   { trainer: "<handle>" } | { block: "<handle>" } (+ remove: true) | { renew: true }
```

`/who` answers who can be texted, `away`, `party` or `boxed` (with its box) -- what DAEMONS, the default persona,
reads to answer "who is in my party" (the party and the away) and "who else could I text" (the boxes, 3.4).

**A refusal answers in the world, not with an error**: a name no daemon you hold has gets the house's line -- *"No
daemon by that name is with you."* (DRAFT).

### 3.2 The self for a daemon named

Generalise `selfFacts(ecfg, store, deviceId)` to **`selfFactsFor(ecfg, store, who)`**, `who` either a device (as
today) or a daemon's **personality** (its id that survives a rename). The device path becomes the personality path
after `carriedFor` picks the daemon; nothing a device sees changes.

- **Each daemon its own memory -- BUILT 2026-12-01** (ticket 5; the user: "build per-daemon memory"). YESTERDAY, THE
  MONTH, KEPT, the day last made and the game as it stood are kept by personality (`psyche/memory.ts` `memoryKey`:
  `self.yesterday.<personality>`, ...). **The memory made before is adopted, once, by the trainer's own daemon**
  (`adoptMemory`; `memory.adopted` names it), the old settings left untouched. **The night makes each its own**, one
  after another on the quick thinker: the trainer's own first (as before, now with its own cares through `caresFor`),
  then **every other daemon away**, from its own cares, feelings, dream (by `personality`), working memory and texts --
  **a quiet day, with no model asked, when nothing of its own happened** -- then **any daemon in the party or a box that
  was texted**, from its texts and the game's day alone (`heldDayMaterial`). The mind portal and FORGET read and forget
  the memory of the daemon the device carries. A daemon in the party or a box is now given its own YESTERDAY and MONTH
  in a text (`heldFacts`): they are made from its texts, so nothing is invented. Tested: `memory_daemons.test.ts`, the
  pieces and the hub's own night over three daemons away (one quiet) and one texted in a box.
- **Working memory** is read as it is (`spaceKey(personality)`), and a text can **write** it: an open thread in a text
  ("remind me tomorrow…") is held exactly as a talk's is (`OPEN_THREAD`, the `talk:` kind). So a promise made by text
  is remembered on the watch.
- **The instructions** get one more sentence for a text, the way a spoken answer gets its length: *you are being
  written to, not spoken to; answer in a text or two, as yourself* (DRAFT). The rule against naming a feeling, and
  against calling itself a program or a model, stays as it is.

### 3.3 The history, filtered

**A history belongs to (sender, chat, daemon), and nothing else is ever sent.** RoverCub is given its last turns with
this person in this chat, and never what was said to DAEMONS or to PING.

- Kept in the hub's database, a table `texts (persona, sender, chat, at, said, answer)`, senders and chats as
  **hashes** (a salt in the hub's settings), so the table holds no phone number or address. Not a PRAXIS space: a
  space syncs to the phone, and these are not the phone's.
- **The last 12 turns, or the last 2,000 words**, whichever is less, go with a text; older turns stay for the night.
- **At night** a daemon's day of texts is material for YESTERDAY like its talks (`rememberDay`), so what was texted is
  remembered as a thing that happened, not as a transcript. *(The night reads the texts; it never sends them anywhere.)*
  **BUILT 2026-12-01**: `psyche/memory.ts` `textsSaid` turns the day's texts into one paragraph of the night's material
  -- how many times the trainer wrote, and the exchanges themselves (each said clipped to 160 characters, each answer to
  120), and on a long day only **the first four and the last four**, as a day's beginning and end are kept. **A guest's
  texts are counted, never quoted** (*"Someone who is not your trainer wrote to you twice."*), so a stranger's words
  never become a daemon's memory. `shared/texts.ts` `day(daemon, from, to)` and `guests(...)` read one day; the night
  reads **the daemon whose memory it is making** (the trainer's own, `carriedDaemon(..., "")`), every chat it was in.
  *With ticket 5 built (below), every daemon texted remembers its own texts.* Tested end to end: the hub made as it runs, a stand-in Tiiny, the night's first run called, and
  what it was handed read (`texting_night.test.ts`); the test fails with the wiring taken out.
- **Forget**: `POST /api/text/forget {persona, sender?}`, the same shape as `/api/self/forget`.

### 3.4 DAEMONS, the default persona

The main address is **not a daemon**: it is the house's voice (DAEMONS, said DAY-mons). It is Hermes's own agent,
with its skills, given one tool from the hub:

- **`party`** → `GET /api/text/who`: "who is in my party", answered from the save.
- *(Later, each its own ticket: the day's goal step, the weather, the Tiiny's health -- the hub already answers all of
  them.)*

It answers *about* daemons; it never answers *as* one. "Ask RoverCub what it dreamt" is answered by switching the thread
(section 4.2), not by DAEMONS putting words in RoverCub's mouth.

### 3.5 Who may text it, and what leaves the house

- **A list of senders on the hub** (`text.senders`, hashed, set in THE ENGINE ROOM). A sender on it gets the self
  section 2 gives.
- **A guest -- anyone else -- gets the short self** (the user, 2026-12-01): name, kind, the start of its INDEX entry,
  its strongest feeling; **never the trainer's name, never its memory, never a dream, never the party list**, exactly as
  a meeting with another home's daemon (MIND.md, "What leaves your house"). A guest's history is kept like anyone's,
  apart from the trainer's. `"guest": true` in the answer, so the switchboard can say so if it likes.
- **A guest reaches daemons only**, never DAEMONS' tools: "who is in my party" from a guest is answered with a polite
  nothing (DRAFT). **A number THE ENGINE ROOM marks blocked** gets `403` and no reply at all.
- **The door answers the home network and the tailnet only, never the relay** (`RELAY_HEADER` refused, as THE ENGINE
  ROOM is).
- **The model is the Tiiny's, through LiteLLM** (`tiinyIn`, the foreground thinker by `pickQuick`). If it is away,
  the house's board answers a **short** self, and the provider says so -- the same line down as talk, never a cloud
  model unless the person chose one in WHO ANSWERS WHEN YOU TALK.
- **A text is never spoken** unless asked; if a voice memo reply is added later, every line goes through `sayable()`
  first (DAY-mons).

### 3.6 Where the code is (LAYOUT.md) -- as built

| file | side | what |
|---|---|---|
| `server/src/damagotchi/textself.ts` | MIND | who can be texted (`textables`: the party, then the boxes, an egg never, two of one name told apart), a name found (`whom`, `named`), and the self for a text: full for the away, the party or box self, the guest's short self (`textSelf`); every line DRAFT |
| `server/src/damagotchi/texting.ts` | MIND | the switchboard (section 4.1-4.2): talk to / bring in / go / back to DAEMONS / `@name:`, up to three in a group, each asked in turn; handed a thinker, calls none |
| `server/src/shared/texts.ts` | neither | the `texts` table, senders and chats as HMACs under the hub's own salt, the window (12 turns, 2,000 words), the trainer and blocked lists, who is in each chat |
| `server/src/api.ts` | wiring | the door, the facts for each daemon (`textFacts`), the one hot model (`textThink`: the Tiiny's quick thinker, 160 tokens), the settings |
| `server/test/texting_night.test.ts` | | the night handed the trainer's texts and a guest's count, never a guest's words |
| `server/test/texting.test.ts`, `texting_api.test.ts` | | 23 tests: who and by what name; away, party, boxed and guest selves; history apart by daemon and chat; groups, three at most, each told who answered first; a guest never DAEMONS; a blocked sender nothing; a daemon traded away dropped; no number kept; the door by its key only, never through the relay, carried to a stand-in Tiiny |

**`selfFactsFor` was not needed**: an away daemon's self is the device carrying it (`carrying`) asked for its own
(`selfFacts`), or the trainer's own daemon when no device carries it; any other daemon gets the party self. An away
daemon carried by no device and not the trainer's own is given the party self too -- honest, if thin.

**One limit found**: `tiinyChat` hands a model the last **6** turns, whatever it is given, so a text has 6 of the 12
the window keeps. Kept as it is: the same limit every talk has; raise both together if texts want more.

## 4. #4: the switchboard (on the Hermes side)

### 4.1 What it decides

For every message in, **one question: who is this talking to?** In this order:

1. **The thread's switch**, if one is set (4.2).
2. **The address texted**, if the gateway can tell which of the bot's addresses received it (4.3).
3. **DAEMONS**, the default.

Then: DAEMONS → Hermes's own agent, as now. A daemon → its answer, **sent back verbatim**. *(Built on the hub:
`texting.ts`. Rule 2, the address texted, is not built: it waits on 4.3.)*

### 4.2 The switch in a thread (works without any Apple question settled)

- *"talk to RoverCub"*, *"@rovercub"*, *"put RoverCub on"* → the thread is RoverCub's until changed. The reply
  comes from RoverCub; the switch itself is acknowledged in one line by DAEMONS (*"RoverCub is here."* DRAFT).
- *"back to DAEMONS"*, *"@daemons"* → the default again.
- **A message starting `@name:`** goes to that daemon once, without switching.
- **Group chats hold several daemons at once** (the user, 2026-12-01). *"bring in RoverCub and PING"* puts both in the
  chat; each answers when **named** in a message (or `@name`), and a message naming none goes to the one who spoke
  last. *"RoverCub, go"* lets one leave. **At most three in one chat** (DRAFT), so a reply never becomes a crowd.
  - Each daemon's history in a group is **its own turns plus what was said to it**, never the other daemons' lines in
    full: it is told *"PING also answered"* (one line, not the words), so no daemon's self leaks into another's.
  - When two are named at once, each is asked with the same message, one after the other on the one hot model (never
    in parallel: the Tiiny holds one thinker), the second told the first answered.
  - Hermes v0.23 routes group chats itself; the switchboard decides *which daemons* answer, Hermes only carries them.
- Kept per (sender, chat) in the switchboard's own small file, or in the hub (`/api/text/switch`) so it survives a
  restart of Hermes. *Recommend the hub*: one place for state.

**This is the default design**, not a fallback: it needs one address, works in group chats, and does not depend on
4.3's Apple question.

### 4.3 The `+name` addresses (an upgrade, if Apple allows it)

`<bot>+rovercub@gmail.com` reaching RoverCub needs three things, **none confirmed yet**:

1. **Apple accepts a plus-address as an iMessage address** on the bot's Apple Account (Settings → Messages → Send &
   Receive, each verified by an email that plus-addressing delivers to the one inbox). *Test with one address first:
   C-ticket 2 below.*
2. **The Mac's Messages keeps which address was texted** (`chat.db` records a destination for each message), and
   **BlueBubbles passes it on**.
3. **Hermes's BlueBubbles adapter hands it to the switchboard.** *Not confirmed: this session could not reach Hermes's
   docs.*

If all three hold, rule 2 in 4.1 applies and `+rovercub` behaves like a thread switched to RoverCub for every message
to that address. If any fails, 4.2 does the whole job and nothing else changes.

### 4.4 How it is built in Hermes (to confirm against v0.23's docs)

**With the switchboard on the hub, the Hermes side is a forwarder of about twenty lines**: for every message in, POST
it to `/text/<key>/message`; on `daemons`, let the agent answer; on `quiet`, send nothing; on `here`, send `note` (if
any) and then each answer as its own message, prefixed with the daemon's name in a group chat.

**Wanted: the forwarder runs *before* Hermes's agent loop**, so a daemon's conversation never enters Hermes's own
memory, its skill review, or its context. In order of preference:

| how | daemon talk enters Hermes's memory? | verbatim? | notes |
|---|---|---|---|
| **A. a gateway plugin/hook on an inbound message** that can answer and stop | no | yes | **the design**, if v0.23's plugin API offers it (its "one gateway owns every session" release suggests a single place to hook; unconfirmed) |
| **B. a tool the main agent calls** (`speak_as(daemon, text)`) and relays | **yes** | not guaranteed: the agent may paraphrase | the fallback; the agent's instructions must say "send the tool's answer exactly", and its memory must be told to skip these turns |
| **C. a Hermes profile per daemon** | per profile | yes | rejected: six profiles of skills and memory to keep, and routing a message to a profile by address is not a feature known to exist |

**Keep every model hot.** Hermes calls more than its main model (summarising a long context, vision, reviewing a skill,
checking an approval). **Every one of them is set to `tiiny-35b` at `http://roverbyteseer:4000/v1`**, so nothing asks
the Tiiny to load another model and unload the one the companion talks through (the 9B run was closed unrun for this
reason, 2026-11-16). *The exact config keys: to confirm in Hermes's configuration docs.*

**The Agent Store's one-click Hermes on the Tiiny is not used**: an agent *on* the Tiiny would choose its own models
there.

### 4.5 iMessage itself

- **BlueBubbles, on roverbyteseer**, signed in to **the bot's own Apple Account**. Never the user's: the agent would
  read every personal message.
- **Not Photon.** Photon needs no Mac, but every message passes through its servers -- and a daemon's full self, with
  the trainer's name and a month of days, is promised to go only to the Tiiny, in the house (MIND.md).
- **The bot's Gmail** is the address its Apple Account is made with. `daemons@gmail.com` is almost certainly taken; the
  name is chosen at sign-up and kept in the hub's settings, never here.

## 5. A text, end to end

1. The person texts the bot's address: *"talk to rovercub"*. The switchboard sets the thread to `rovercub`; DAEMONS
   says *"RoverCub is here."*
2. *"what did you dream last night?"* → the switchboard: thread is `rovercub` → `POST /api/text {to: rovercub}`.
3. The hub: is RoverCub in the party? Yes, and away. Is the sender on the list? Yes. Build RoverCub's full self
   (`selfFactsFor`, by personality), take its last turns **with this sender in this chat**, ask `tiiny-35b`.
4. RoverCub answers about the dream it actually had, the one the watch showed this morning. The hub keeps the turn.
5. The switchboard sends the answer as it came. Hermes's agent never saw the exchange.
6. *"who else is with me?"* -- still RoverCub's thread, so RoverCub answers as itself (it may know its party-mates by
   name from its self; it does not list them like a menu). *"back to DAEMONS. who is in my party?"* → DAEMONS calls
   `party` and lists all six.

## 6. Tickets to file (not yet filed: Redmine was out of reach from a cloud session)

| # | lane (a suggestion) | ticket |
|---|---|---|
| 1 | ops | **Hermes on the hot model**: the main and every helper model set to `tiiny-35b` through LiteLLM; reply quality checked before anything else is built |
| 2 | ops | **The plus-address test**: a bot Apple Account, one `+name` address added; does Apple take it, and does the Mac record which address was texted? Decides 4.3 |
| 3 | hub | ***BUILT 2026-12-01 as a patch (`companion-texting.patch`)*** **the texting door and the switchboard** (sections 3, 4.1-4.2); was: `selfFactsFor`, the party self, the filtered history, the refusal, the sender list, the tests |
| 4 | ops | **The switchboard** (section 4): A if Hermes's plugin API allows it, else B; the thread switch first, the address second |
| 5 | hub | ***BUILT 2026-12-01 (the patch's third commit)*** **YESTERDAY, THE MONTH and KEPT per daemon** (3.2): today they are one setting each, so two daemons away would share a memory |

**Order**: 1 (an hour, and it may fix most of what was wrong), then 2 and 3 together, then 4 once 2 and Hermes's
plugin API are known. 5 can go any time and is not texting's to block on.

## 7. Decided (the user, 2026-12-01)

- **Party and boxes** can both be texted (section 2).
- **Guests get the short self**, never the trainer's name, memory or party (3.5).
- **Several daemons in one group chat**, each answering when named (4.2).

**Changed (the owner, 2026-12-04; docs/HERMES.md, DRAFT until approved):** for texts reaching Hermes, Hermes *is*
RoverByte and takes other daemons' forms with **PERSPECTIVE** (MOCK's move): one set of skills and memory, the form's
persona, voice and sprite. That replaces 3.4 and 4.1–4.4's switchboard on the Hermes path; the hub's door and each
daemon's own memory stay for the companion's other doors.
