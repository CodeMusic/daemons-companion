# PRAXIS -- the project system, daemon-gamified and local-first (DESIGN)

*Started 2026-11-19 (the user: "let's start designing this management system which is daemon gamified and 'projects'
within it can take many forms (from life management project, to learning, to cooking recipies, etc) and for the ones
where you define points you earn rewards"). **Built so far: the engine (C-429), GOALS on it, earning ARETE (C-430), and
the engine in its own repository, daemons-praxis (C-435), and sync between a phone and its hub -- a phone that hosted
alone joining one, and blobs by hash (C-431); the rest is design.** A decision recorded here is one the user made;
everything marked OPEN is a question for them; every in-app word is DRAFT.*

**Named by the user, 2026-11-19, by multiple choice: PRAXIS, and its points ARETE** -- Aristotle's pair: *praxis* is
action, *arete* excellence, and together they lead to *eudaimonia*, which the app already keeps as THE EUDAIMON LAYER
(and the daemon is the Greek *daimon*). You do PRAXIS, you earn ARETE, your daemon thrives.

## 1. What it is

**One system under every part of the companion where a person manages their own life** -- GOALS, the JOURNAL, the
dream journal, tending the chakras, the week's virtue over its shadow -- **and under anything else they want to run as
a project**: a course they are learning, a cookbook, a house move, a garden, the game's own tickets. It is shaped like
Redmine (projects, trackers, issues, custom fields, workflows, the history of every change) but smaller, modern and
**local-first**, and it is **daemon-gamified**: what you finish earns ARETE, its reward points; your daemon thrives on
it, and ARETE buys real rewards you choose yourself and, at SYNC, things in the game.

Four promises carry over from the companion unchanged:

- **The app is the front door.** A phone alone runs all of it. A hub, roverbyteseer, a device or (one day) a cloud
  adds reach and keeping; none is required, and someone with only a phone loses nothing but the extras.
- **It never pesters.** Points are only ever earned, never taken for a missed day. Coming back is always welcome.
- **The AI proposes, you decide.** An AI's change is a proposal until you take it.
- **Nothing personal in the repository.** The code is public; a person's projects live only on their own replicas.

## 2. Where things stand (2026-11-19)

**The app is organised by tab**: `screens/today/`, `journey/` (GOALS, the JOURNAL), `daemon/`, `you/`, `library/`,
`places/`, `settings/`, `game/`, `dev/`. What is shared is in three places: `ui/` (the shared pieces),
`screens/shared/` (pages more than one tab opens), and `platform/` + `state/` + `shell/` + `sound/`.

**The server is flat**: `server/src/` holds **128 files side by side**, one per feature, plus `ai/` (25), `save/` (15)
and `game/` (5). A file's domain is only in its name -- `care.ts` sits beside `commons.ts` beside `journal.ts`. There
is no Damagotchi grouping (the pet is `care`, `life`, `feelings`, `evolve`, `thrive`, `dreams`, `dens`, `carry`,
`gift`, `face`, `expressions`, ...) and no life-management grouping.

**The psychology metaphor is real, and enforced -- but not kept together on disk.** C-387 (2026-11-16) split the code
into the user's two vocabularies: **the psychology of mind** (feelings, persona, dreams, memory, the muse, synesthesia,
the week -- 49 modules) and **the computer science of machine-learning illusions** (thinkers, endpoints, THE MIND's
routing, the voice, image and music doors -- 32 modules). A MIND module never imports a MACHINE one and never calls a
model; it is *handed* a Thinker, Writer or Chat, or writes a recipe the machine renders. By the user's multiple choice
that day it became **a rule and a test, with no folder split**: `LAYOUT.md` names each module's side and
`server/test/layout.test.ts` checks it, but the files are interleaved, and `ai/` holds both sides.

**Life management today** (`planner.ts` is the game's story planner, not this):

| Feature | Where | Stored as | On a phone alone | What finishing it gives |
|---|---|---|---|---|
| GOALS | `store.ts`, `core.ts`, `routes.ts`, `ai/breakdown.ts`; `journey/Goals.tsx`, `today/Today.tsx` | three tables, goal -> subitem (a milestone when titled) -> step; **fixed at three levels, one open goal at a time, 40 characters**. *Since C-430: items in the LIFE space (`goals.ts`), the three tables read in once* | yes | a step: 1 exp (to the save at SYNC), a meal, training, +4 mood; a goal: 3 bond and a one-time gift. *Since C-430, ARETE too* |
| JOURNAL, dream journal | `journal.ts`, `signs.ts`; `journey/Journal.tsx` | four tables (journals, entries, chapters, signs), `kind` standard or dream | yes (plain pages; signs from the lexicon) | nothing |
| THE SUBTLE LAYER's question | `subtleask.ts` | a JSON blob in `settings` | yes | nothing |
| the daemon's DREAMS | `dreams.ts`; `daemon/Dreams.tsx` | a JSON blob, 90 kept | yes | a rested night: 2 bond |
| TENDING | `tending.ts`; `today/Tending.tsx` | a JSON blob, 120 kept | yes | nothing |
| the week (virtue over shadow) | `data/week.json`, `days.ts`, `months.ts`, `synesthesia.ts` | static | yes | nothing -- no balance is kept |
| MEETINGS, VOICE NOTES | `meetings.ts`, `voicenotes.ts`; `daemon/Meetings.tsx` | JSON blobs; action items are plain strings | **no** (hub only) | nothing |
| THRIVE | `thrive.ts` | derived: 50 + nights x 4 + goals x 8 + steps (to 20); *since C-430 the goals and steps are read from ARETE's ledger* | yes | the glow and the pose |
| seven dawns -> THE EUDAIMON LAYER | `dawns.ts` | an array of dates | yes | a book unlocked |

**Rewards are six separate currencies** -- exp, bond, mood, the feelings, THRIVE, the save's friendship (from meetings
only) -- plus the casino's coins, which are the save's money. **Nothing is the person's own points.**

**Storage and sync today:**

- **One SQL layer on two SQLite engines** -- the `Db` interface in `store.ts`, on `node:sqlite` (the Mac, the hub) and
  `expo-sqlite` (the phone), so the same `core.ts`, `routes.ts` and `store.ts` run on both (C-111). *This is the best
  foundation the companion has, and the new system is built on it.*
- **About a hundred kinds of state are JSON blobs** in one `settings` table, read and written whole.
- **Ids are local**: integer autoincrement and per-blob counters (`p1`, `t2`). Two copies would collide.
- **One server is the truth.** The phone caches answers and queues writes in a FIFO with no timestamps; **a phone that
  hosted alone never merges with a hub it pairs with later.** Nothing anywhere is a sync engine (C-11 deferred one).
  *Since C-431: PRAXIS's events sync (section 5), and a phone that hosted alone hands its goals to the hub it pairs
  with; everything else is as it was.*
- **The save already syncs the right way**: whole file, by hash, three-way against the last copy both sides agreed,
  the losing copy set aside in the save trail -- which is content-addressed (C-188, C-364, C-384). The voicebank and
  the book chapters are content-addressed too. **That is the model this design generalises.**
- Everything else made (paintings, songs, sleep tracks, meeting audio) is a file named by a random id.

## 3. The repository: folders by domain

The user's ask: shared things in a shared folder, the virtual pet in **Damagotchi**, life management in
**LifeManagement**, and the AI's parts kept together under the psychology metaphor. Folder names follow the repo's
lowercase convention.

```
server/src/
  shared/          plumbing every domain uses: db, store, config, ids and clocks, keys, http helpers, and the
                   interfaces a mind is handed (Thinker, Writer, Chat)
  machine/         MACHINE, all of it: thinkers, endpoints, THE MIND's routing, the Tiiny, ollama, the voice,
                   image and music doors, THE MESH
  psyche/          MIND that more than one domain reads: persona, the muse, memory, feelings, the week, the
                   months, the seasons, synesthesia, the signs' lexicon
  damagotchi/      the virtual pet: care, life, bond and evolution, THRIVE, the daemon's nights and dreams, dens,
                   carry, gifts, faces and expressions
  lifemanagement/  the forms on the project system: goals, journals, dream journals, tending, the week's
                   balance, meetings and voice notes, rewards
  game/            the save, the ROM, the game's planner, the link, trades, the casino, battles
  devices/         boards, beacons, radios, firmware images, the TV, remotes
  commons/         THE COMMONS, accounts, the exchange, shared creations
  library/         the books, their recordings, the manual
  site/            THE ENGINE ROOM, JOBS, THE HANDS, the site fetch
(PRAXIS's engine, section 4, is not here: it is its own repository, daemons-praxis, pinned by tag -- C-435)

app/
  shared/          ui/ (today's ui/), pages/ (today's screens/shared/)
  damagotchi/      today's screens/daemon/
  lifemanagement/  today's screens/journey/, with TENDING from screens/today/ (moved, C-428)
  ...              platform/, state/, shell/ and sound/ stay where they are; the other tabs stay as they are
```

*Decided by the user, 2026-11-19, by multiple choice: **domains, with the AI kept together in `psyche/` and
`machine/`**.*

- **Mind and machine become physical.** `machine/` holds every MACHINE file; `psyche/`, `damagotchi/` and
  `lifemanagement/` hold MIND and may not import `machine/`. The test gets simpler (a folder rule) and keeps its
  per-file sides for `app/`. *This supersedes C-387's "no folder split", by the user's ask of 2026-11-19.*
- **The engine is a repository of its own**, **daemons-praxis** (C-435), with no import from the companion, so the site,
  the app, the hub and one day a Redmine replacement all use the one engine, each pinning it by tag. *Decided by the
  user, 2026-11-19: a package here for now -- "before long we will make it its own repo"*. It was a folder here,
  `packages/praxis`, until GOALS had settled its API (C-430), and came out with its history on 2026-11-20.
- **Moved gradually, never in one sweep.** Other lanes commit to the companion every day, so each domain moves in a
  move-only commit (`git mv`, imports fixed, `LAYOUT.md` updated in the same commit -- C-292) when its files are not in
  flight. New code goes into the new folders from the start.

## 4. The engine

### 4.1 Redmine's ideas, renamed

| Redmine | Here | |
|---|---|---|
| project, subproject | **SPACE** | nests; the unit of sharing and of sync: *my life*, *Spanish*, *the cookbook*, *DAEMONS* |
| tracker | **KIND** | Goal, Milestone, Step, Habit, Entry, Dream, Lesson, Card, Recipe, Job, Bug -- each with its fields, states and reward |
| issue | **ITEM** | |
| status, workflow | **STATE** | each state sits in one of four phases: open, doing, done, set aside -- never "failed" |
| custom field | **FIELD** | typed: text, long text, number, date, duration, rating, choice, checklist, an item, a blob, a virtue, a centre, a feeling |
| relation, parent | **LINK** | parent, blocks, follows, relates, made from |
| journal (history and notes) | **EVENT** | every change, append-only -- the history, the undo and the sync are one thing |
| time entry | **EFFORT** | an event that carries a duration |
| wiki page | **PAGE** | a kind with a long body |
| attachment | **BLOB** | named by its content hash (section 5) |
| member, role | **MEMBER** | people, devices, the daemon and AI agents are all actors |
| saved query | **VIEW** | list, board, tree, calendar, feed, deck, and **TODAY**: the one next step |
| plugin, webhook | **RULE** | when this, then that: award points, make the next step, ask a mind |
| -- | **FORM** | the bundle a space is made from: its kinds, views, rules and rewards |

### 4.2 Forms

A space is made from a **FORM**, and a form is **data, not code**: a JSON document listing kinds (their fields and
states), views, rules and rewards. The companion ships forms (section 8); a person can change one or make their own in
the app; a form can be shared through THE COMMONS like any creation. A space records which version of its form it
was made from, and taking a newer version is an event like any other.

### 4.3 Items

Every item has a few columns the engine indexes -- id, space, kind, title, **short** (what a device shows, at most 40
characters), state, parent, position, **points**, virtue, due, made, by -- and everything else its kind defines, as
fields. A goal's depth is whatever the person needs: milestones inside milestones, steps inside either.

### 4.4 The event log

Every change is an event, and **the tables are a fold of the events** -- they can be rebuilt from the log at any time.

```
{ v, id, space, item, op, field?, value?, actor, replica, hlc }
  op: make | set | move | link | unlink | state | note | effort | award | spend | propose | accept | decline | archive
```

History is the log (Redmine's journals, for free). Undo is a compensating event. Sync is sending events (section 5).
An AI's proposal is an event marked *proposed* that counts only once accepted.

**Every event carries its format, `v`** (C-435), because replicas run different builds: a phone on last month's
release syncs with a hub on today's. An event without one is format 1, which is what C-430 wrote before the field.
A build folds every format up to its own. An event of a newer format is kept and sent on as it came, never folded,
until a build that reads it opens the database. Its envelope (everything but what the op says) is the same in every
format, so an older build can still keep, order and relay it. The rules are in daemons-praxis's README.

### 4.5 Ids

**Every record's id is a UUIDv7**: made anywhere, offline, without asking, and in time order. People see a short
**handle** (`LIFE-12`, `T-581`), numbered by the space's keeper -- the hub, or the phone when it is alone. An item made
offline shows a provisional handle until the keeper numbers it, so a handle, once given, is permanent.

### 4.6 When two places changed the same thing

| What | Rule |
|---|---|
| a field | the later write wins by hybrid logical clock; the other stays in the history and can be taken back |
| a long body (an entry, a page) | the later wins and the other is **set aside beside it** as a version, as the save trail does -- never lost; a text CRDT only if two people ever write one page together |
| links, tags, a checklist | added and removed by event id; an add and a remove that never saw each other keep the add |
| points | never merged: awards and spends are separate events, summed. An award's id is made from the item and its finish, so two phones that both finish one step offline make **the same** award, once |
| a save | a whole-file register, three-way by hash: the rule SYNC already keeps |

**Our own engine, not a library** (*decided by the user, 2026-11-19, by multiple choice: "our own small event
log"*). Document CRDTs (Automerge, Yjs) are made for shared text and
are heavy for a tracker; server-database sync (PowerSync, ElectricSQL, Zero) needs Postgres behind it, and a phone
alone must need nothing; local-first SQLite engines (TinyBase, LiveStore, cr-sqlite) are close, and their ideas are
worth borrowing. What the companion needs is narrow: the same code on `expo-sqlite` and `node:sqlite` (it has that already),
devices that speak plain JSON, and Redmine-style history. A log, a clock and a fold are a few hundred lines we own.

## 5. Replicas, sync and blobs

**A replica is any place that keeps a copy**: the phone, the hub, roverbyteseer, the Mac, later a cloud. Each has an
id and, per space, a record of what it has seen from every other replica (a version vector). **Sync is one exchange:**
"here is what I have seen; send me the rest" -- both ways, safe to repeat, in any order. The transport does not matter:
HTTP to the hub, the n8n relay's envelope, the tailnet, Bluetooth between a phone and a handheld, a USB cable, or a file
carried by hand. A replica holds only the spaces it belongs to.

```
   phone ---+                                   +--- a cloud, later (holds only ciphertext)
            +--- hub (home) --- roverbyteseer --+
   phone ---+       |                           +--- THE COMMONS (shared spaces, forms, creations)
                 devices: a view down, ticks up
```

- **A phone that hosted alone joins a hub later and loses nothing** -- it simply syncs. (Today it cannot.)
- **Devices stay thin.** A board pulls a view (today's step, the daemon) and pushes ticks, as now; the hub or the phone
  turns a tick into an event with the device as its actor. A Pi Zero could become a replica later.
- **Saves ride the same rails**: a SAVE kind whose versions are blobs, merged by the rule SYNC already has, so the
  phone-to-hub mirror and `syncCompanion.sh` become one path.

**Blobs: your data as a CDN.** Every binary is stored under its SHA-256: photos, attachments, paintings, voices,
songs, recordings, meeting audio, saves. An event names the hash; **any replica that holds a blob can serve it**; a
replica fetches what it needs from whoever has it (the hub, the seer, THE COMMONS, a cloud), checks the hash, and keeps
it for good -- the same hash is always the same bytes, so it is cached forever and stored once. Generated content is a
blob plus the event that says what made it (the recipe, the mind, the persona of the day), so its making is never lost.

**Built (C-431, 2026-11-20; daemons-praxis v0.2.0):**

- **The exchange, both ways or one** (`sync`, `push`): per space and replica, "what I have seen", safe to repeat, over
  any transport. The hub answers it over HTTP at `/api/praxis/` (`server/src/shared/praxissync.ts`) to a paired phone or
  itself, at home and on the tailnet, never through the relay; it sends HOME, SHARED and PUBLIC spaces, never THIS PHONE.
- **A phone that hosted alone joins a hub and loses nothing.** When it pairs (and again whenever the app opens, until it
  is done), it pushes every space of its own with anything in it (`app/platform/local.ts` `handOver`). The hub then
  JOINS the phone's LIFE to its own (`goals.ts` `joinOthers`, the engine's `join`): one LIFE, the phone's goals numbered
  after the hub's (each keeping its old number in its history), every finish and its ARETE kept, counted under the
  day it was earned. What the phone makes later, alone, lands in the same LIFE at the next hand-over.
- **Blobs by hash.** A field of type `blob` names a SHA-256; the hub keeps the bytes in `blobs/` beside its database
  (`server/src/shared/blobstore.ts`), the phone in its documents, and an exchange moves every blob one side names and the other
  holds, checked against its name before it is kept. Nothing in GOALS has a blob yet: C-432 and C-433 bring the
  features that do.
- **A clock set wrong cannot drag the others.** An event more than a day ahead of the receiver's clock waits, and is
  taken once the clock catches up (the phone is told how many wait).
- **Format 2** is a join; every other event is still format 1, so a phone on an older build folds everything else.

**Built (C-666, 2026-11-30): a paired phone keeps its own copy.** Paired, the phone holds a copy of the household's
spaces in a database of its own (`copy.db`, apart from a phone hosting alone's `companion.db`), kept in step with the hub
both ways (`praxissync.ts` `keepInStep`): when the app opens (after any hand-over still owed), every three minutes while
it is open, soon after a GOALS write the hub answered, and when home answers again after being away -- at home or on
the tailnet, never through the relay. It is answered from only once a whole exchange has filled it, so it never starts a
LIFE of its own. **When the hub cannot be reached, GOALS are answered from the copy** (`app/platform/local.ts`
`fromCopy`; net.ts asks it before what was kept): the goal and its steps as they are, and a step ticked or undone, paid
its ARETE there. The next exchange carries it home, marked as a copy's, and the hub gives the daemon what each new finish
gives -- its time together, experience, the week's goals, the bond -- once, for the daemon the phone carries
(`core.ts` `finishesArrived`); a finish both ticked apart is one finish, paid and given once. A hand-over is not marked:
a phone that hosted alone gave its own daemon its share there. Re-pairing sends what the copy holds, then drops it.

**Not yet:** a goal or a step MADE away from home still waits for home (C-87's queue), since only the hub numbers them;
TODAY's next step is still what was kept; the copy fetches no blobs; the rest of the app still asks the hub. Membership
(who may hold a SHARED space) and saves on the same rails (the save's own sync is C-364 and C-365's, in flight) are
later.

**Who sees what.** Each space has a reach: **THIS PHONE** (never leaves it), **HOME** (the hub's household), **SHARED**
(named members), **PUBLIC** (THE COMMONS). Which minds may read a space is the space's own setting: a THIS PHONE space
reaches only the phone's own mind. Nothing calls a paid model unless it is turned on.

**Built (C-434, 2026-11-22; daemons-praxis v0.5.0): THE VAULT and the backup** (*the user, 2026-11-22, by multiple
choice: the both-ways Redmine bridge dropped for E-9 to E-11; the vault on roverbyteseer for now, since the tailnet is
soon to give way to something easier for new players and stay as a fallback; a recovery code, shown once*). DRAFT names.

- **Sealed spaces** (the engine's `seal.ts`): a key per space; an event's item, op, field, value and actor sealed in a
  box (ChaCha20-Poly1305) bound to what stays open. **What the vault sees:** which space, which replica wrote each
  event, when, its id, and how big each box and blob is. **What it never sees:** any title, field, value, actor, kind or
  state, any blob's bytes or its own hash, any key. A sealed event is of a format no build reads, so the vault is an
  ordinary PRAXIS replica that keeps, orders and passes it on unfolded.
- **THE VAULT** (`server/src/vault.ts`, `hub/vault.sh`): answers the same exchange as the hub (`/api/praxis/`), each
  household by its own token (only the token's SHA-256 is kept) in a database of its own, and refuses an open event sent
  by mistake. It takes any address, so it moves behind C-278's public one with no change of code.
- **The hub's backup** (`server/src/backup.ts`; the site's SETTINGS, BACKUP): its vault's address and the household's
  token (`hub/vault.sh add NAME` prints it once) in config.json's `vault`, or set on the site at home. Off until turned
  on. Turning it on makes a
  key for every HOME and SHARED space and a **recovery code** (28 letters, 140 bits) shown once and kept nowhere; the
  keys live in `backup.json` beside the database (mode 600, never in it) and travel only wrapped under the code's key,
  as a keyring at the vault (the next generation each time a space is added). Then once a minute the hub and the vault
  exchange what the other lacks. **What it keeps is what is on PRAXIS**: every HOME and SHARED space -- GOALS and their
  ARETE, the journals, tending, working memory, research and the rest that C-432 and C-433 moved onto it.
- **A new hub from the code alone** (`server/src/restore_main.ts`): the keyring opened, every space's events and blobs
  taken back, and the new hub made the keeper of each space, so it numbers what comes next; the backup carries on.
- **The same on the site** (C-672, 2026-11-30, DRAFT): a hub that holds nothing of the household's yet (`fresh`: no item
  in any HOME or SHARED space -- a new hub has only the empty LIFE it made as it started) offers RESTORE on SETTINGS,
  BACKUP, at home only: the recovery code, typed. It restores into `restored/` beside the database, never over it, then
  the server exits (75) and its supervisor starts it again (systemd's Restart=always on the hub, launchd's KeepAlive on a
  Mac); as it starts, `takeRestored` puts the restore in the database's place, its backup.json and blobs with it, and
  keeps the database it replaces as `<name>.before-restore-<when>` -- never deleted. A restore cut short is dropped and
  nothing is touched. The hub's "open to my network" setting is carried over; the card follows until the hub answers
  with the backup on.
- **The backup proved** (C-662, 2026-11-30, DRAFT): a backup is only as good as a restore, so once a week (and on PROVE
  NOW on the card) the hub takes everything the vault keeps for it back into memory -- never to disk -- and checks it:
  the newest keyring opens under the kept wrapping key (so the recovery code would restore), every space's sealed events
  come back and open, they reach as far as the hub held when the proof began, and the vault holds every file the hub's
  spaces name, a few fetched back and opened whole. The card says when it was last proved, or what did not open; the
  last twelve proofs are kept in the hub's settings, and each is a line in the hub's log.
- **THE VAULT on the phone (C-477, 2026-11-30).** Once the backup is on, a paired phone takes the household's keys from
  its hub (`GET /api/backup/keys`, `Backup.forPhone`: the vault, the household's token there, every HOME and SHARED
  space's key and their generation; to a paired phone only, at home or on the tailnet, never through the relay), asked
  again at most once an hour so a new space's key comes with the next generation. It keeps them sealed in its documents
  (`vault.json`) under a key of its own in the keychain (`app/platform/vault.ts`). When the hub cannot be reached, its
  copy (C-666) exchanges with the vault itself, sealed with ChaCha20-Poly1305 in pure JS (`@noble/ciphers`,
  `app/platform/vaultseal.ts`: byte for byte what Node's seals, proved both ways) and a strong random from `expo-crypto`
  (a native module: a build without it keeps the copy but never seals). What it ticked away goes to the vault; what the
  hub sent the vault comes back, so the copy keeps in step away from home; and at the hub's next minute with the vault
  the daemon is given each new finish's share, once (`Backup.arrived`). Re-pairing forgets the keys with the copy.
- **Not yet:** a phone hosting alone backed up too (its own keys and recovery code), a phone restored from the code
  (scrypt in JS), the vault reached from away without the tailnet (it moves behind C-278's public address), each phone
  its own token at the vault rather than the household's, membership of SHARED spaces.

## 6. ARETE: the daemon's economy

**ARETE is earned by rules.** Each kind has a default -- say a step 1, a milestone 5, a goal 20, a journal entry 2 (once a day),
a dream written 2, a lesson 3, a card reviewed 1, a recipe cooked 3, the day's centre tended 1 -- and **any item can
carry its own value**, set when it is made or proposed by the planner from its size (Redmine's story points, turned
into reward points). Points are paid **once per finish** (undo takes them back; doing it again does not pay twice),
each rule has **a daily cap** so tiny steps cannot be farmed, and **nothing is ever taken away** for a day missed.

**The week's balance.** A kind or an item can carry a virtue -- Chastity, Temperance, Charity, Diligence, Forgiveness,
Kindness, Humility -- and finished on its own day it earns a little more. **THE WEEK'S BALANCE** shows, per virtue, what
was lived this week and which shadow went untended: lit, never scolded (T-418: "over", never "cures"). Tending the
day's centre is the same mechanic for the chakras.

**Where points go -- three places:**

1. **The daemon.** A rule can also give the daemon what it gets today -- exp, bond, mood, a feeling -- with today's
   numbers, so moving GOALS onto the engine changes nothing the daemon feels. THRIVE reads the week's points instead
   of counting goals and steps.
2. **Real life.** **A REWARD SHELF the person stocks themselves** -- an episode, a coffee out, an hour of DAEMONS --
   each with a price. Spending is an event, and the daemon celebrates it with you.
3. **The game.** At SYNC, points can buy what the save writer already knows how to give -- money (as the casino does),
   an item in a pocket, a gift daemon, a story value -- capped per day, and only what the game lane agrees to (OPEN).

Unlocks are rules too: THE EUDAIMON LAYER's seven dawns is already one.

## 7. AI inside it

Every change has an actor, and an AI is an actor too: an **agent** with a role. Agents write **proposals** -- new
items, a breakdown, points for an item, links between spaces, a lesson -- and you accept, edit or decline each one.
The roles are MIND (their words, in `lifemanagement/` or `psyche/`), each handed a thinker; which machine runs a role is
THE MIND's routing, in `machine/` (C-387 holds).

| Role | Does | From |
|---|---|---|
| **REASON** | the logical pass: the real steps, their order, their size and points | `ai/breakdown.ts`'s first pass |
| **INSTINCT** | the associative pass: why it matters, what makes it easy to start, what it touches in your other spaces | its second |
| **the third** | reads both, keeps where they agree and where they do not, writes the plan | its third -- Musai's shape |
| **TUTOR** | for a learning space: the syllabus, lessons, cards and quizzes; marks answers; schedules review | Musai University |
| **READER** | a journal's chapters and READ THE SIGNS | `journal.ts`, `signs.ts` |
| **REVIEWER** | the week's review: the balance, what moved, what waits, and a focus proposed for the next | new |
| **WORKER** | in a work space, a ticket names an agent; n8n or THE MESH runs it and moves the ticket | AgileMusai |

*REASON and INSTINCT are the game's own pair -- the player's two ways, the GUIDE's and THE SUBTLE LAYER's (DRAFT).*

## 8. The forms of the first year

| Form | Kinds | Views | Points for |
|---|---|---|---|
| **LIFE** | Goal, Milestone, Step (any depth), Habit | TODAY, the tree, a board | steps, milestones, goals, a habit kept |
| **JOURNAL** | Entry, Chapter, Reading | the feed, a calendar | an entry a day |
| **DREAM JOURNAL** | Dream, Chapter, Reading | the feed | a dream written |
| **TENDING** | Tended | the week | the day's centre |
| **THE WEEK** | a view over every space's virtues | the balance | the virtue of the day |
| **LEARNING** | Course, Module, Lesson, Card, Quiz | the syllabus, a deck for review | lessons, reviews, quizzes passed |
| **RECIPES** | Recipe, Cooked | cards, the log | a meal cooked -- *it would eat, if you are eating* |
| **MEETINGS** | Meeting, Action (an item, no longer a string) | the feed | actions done |
| **WORK** | Job, Bug | a board, a list | its story points |
| **WORKING MEMORY** | Held | NOW | nothing: a mind is not paid for holding |

**The daemon keeps spaces of its own**: its dreams are its own dream journal, written by it as the actor.

**WORKING MEMORY** (*the user, 2026-11-22: "there should be a project which represents the working memory of daemon";
by multiple choice, every daemon, one form*; C-469, E-12). Every daemon account keeps one space of what it has in mind
**now**. Long-term memory is already made at night (`memory.ts`: YESTERDAY, THE MONTH, KEPT); this is the part before
it, which is small and does not last.
- **About seven items at most**, as working memory is. A new one displaces the item held longest without being
  touched again; touching an item (rehearsing it) keeps it.
- **Rewritten, never appended.** An item's text is one field, set again as it changes. The event log still keeps every
  version, so nothing is lost to the record, only to the daemon's attention.
- **Your daemon's own** (C-469) is written from the day: a talk's open thread ("you said you would call"), the goal's
  step, what it noticed. The night folds it into YESTERDAY and KEPT and clears it. The mind portal's NOW shows it.
- **Each lane's AI agent keeps one too** (E-12): what a session's handoff holds now (in flight, waiting on the user,
  next), on its daemon's page. A handoff carries private material, so this space is never public.

The form lives in daemons-praxis, beside the engine, so the companion and EUDAIMONIA read it the same way.

## 9. Today's features, moved onto it

- **GOALS**: goals, subitems and steps become items in the person's LIFE space, each old id kept as a handle. **The
  routes stay as they are** (`/api/goal`, `/api/steps/:id/done`, the devices' ticks) in front of the engine, so the app
  and every board keep working unchanged. *One open goal* becomes TODAY's rule rather than the database's, and the
  40-character limit becomes the item's short title.
  *Built (C-430, 2026-11-20), and what it settled:* the LIFE form has four kinds -- goal, milestone, **loose** (the
  unnamed group that holds a goal's loose steps, as the old store kept them) and step -- and a kind may be numbered on
  its own, so each keeps the number it had: LIFE-3, MILESTONE-4, STEP-17. The three tables are read in **once, each row
  at its own time** (made when its goal was, done when it was done), and left as they were. Every finish, old ones
  included, is in the ledger, paid by its rule under that day's cap; a finish past the cap is kept at nothing, so
  THRIVE can read the week's finishes from the ledger -- and, for the days before the move, from the log as it always
  did. A removed step is archived, never deleted. `GET /api/arete` says what is held, earned today and this week.
- **The JOURNAL** becomes spaces of the JOURNAL and DREAM JOURNAL forms; entries, chapters and signs become items
  linked *made from*.
- **TENDING, the subtle question, MEETINGS and VOICE NOTES** move out of their `settings` blobs into items.
  *Built (C-432, 2026-11-22), and what it settled:* each journal is a space of its form under a JOURNALS space whose
  items name them, numbered as they were (JOURNAL-3), and every entry (a DREAM in a dream journal), chapter and reading
  keeps its number, unique across journals as the tables' ids were, so every route reads as before; chapters and readings
  are linked MADE FROM what they cover; an entry or a dream pays 2 once a day. TENDING is a space with a TENDED item a
  day (1 ARETE); MEETINGS a space whose meetings' states are their progress and whose ACTION ITEMS are items, ticked done
  in the app (1 ARETE); VOICE NOTES and THE SUBTLE QUESTION's answers are spaces of their own. Every old table and setting
  is read in once, each row at its own time, and left as it was; a removed entry, meeting or note is archived, never
  deleted. **THE DAY'S VIRTUE**: the day's first finish, in any space, pays 2 more, once a day (taken back with it).
  **THE WEEK'S BALANCE** (`GET /api/balance`, on TODAY under the day's centre) reads the week's finishes from the ledger:
  a virtue lived when something was finished on its day (the user, 2026-11-22, by multiple choice). ARETE is counted
  across every space.
- **The interactions log stays the daemon's**; an award writes to it what the daemon needs.

## 10. Redmine, and the site

**A bridge, both ways**: project to SPACE, tracker to KIND, status to STATE, custom field to FIELD, journal to EVENT,
relation to LINK, attachment to BLOB. **Off Redmine by a mirror and one cut-over, with no two-way bridge** (*the user,
2026-11-22, by multiple choice*; the bridge both ways was the hardest part to get right and the part thrown away after):
1. **The mirror** (E-9): the `daemons`, `companion` and `eudaimonia` projects copied into PRAXIS, read-only, every
   ticket keeping its id, refreshed every few minutes. The dashboard draws from it.
2. **Tickets in EUDAIMONIA** (E-10): the list, the board, the roadmap, a ticket's page, and editing, used on real work.
3. **The cut-over, the user's call** (E-11): `tools/tickets.py` talks to PRAXIS, the TODO files' nightly mirror is
   written from it unchanged, and Redmine stays as a read-only archive.

**PRAXIS's always-on replica runs on roverbyteseer** (*the user, 2026-11-22*), beside Redmine and on the tailnet. The
laptop sleeps and travels; EUDAIMONIA on it, and the hub, sync with roverbyteseer.

**The site is EUDAIMONIA** (*the user, 2026-11-20, by multiple choice*), in **daemons-playground renamed
daemons-eudaimonia** (C-438): the playground is no longer where the game is played (the companion app is), so it becomes
the place where PRAXIS and ARETE are used together. Its subdomain sits under daemons.codemusic.ca (C-408's network).

- **The dashboard is the front door** (C-411, C-439). Anyone lands on it, with SIGN IN beside it. Each lane's group is
  drawn with its daemon, and the tickets waiting on the user with the player's sprite. A ticket, a release or a lane
  opens in a modal, with a way to a full view in a new tab. It draws from PRAXIS: Redmine reaches it through the
  bridge's read-only first step until Redmine retires.
- **A space is public only by choice.** Every space (a project, LIFE, a JOURNAL, LEARNING, any form) has a setting for
  its PUBLIC reach (section 5), off unless chosen. Signed in, or through a part made public, you reach the spaces
  themselves.
- **Accounts** (C-436): the admin first, then people and AI agents.
  - The first sign-in is admin / admin and is changed at once. Until it is changed it works only from home or the
    tailnet.
  - Every account is a daemon, picked from a grouped list. Its sprite is the account's picture and its lane on the
    dashboard.
  - These are C-11's accounts, and THE COMMONS's guardians and passkeys are there to reuse.
- **THE EASTER EGG** (C-437): a hidden door and a password. You choose your cart (FIRERED, LEAFGREEN or both), and it
  turns into CONTENT or CONTEXT. The game plays in the browser one of two ways:
  - from your own cart's file, patched by the release (C-187's route, and the one a public visitor takes);
  - with the password and a backup agreement ticked, straight from the release.

  The password is kept hashed on the server, never in a repository.
- **The engine is its own repository, daemons-praxis** (C-435, 2026-11-20, once C-430 was done), and the companion
  and the site each pin it by tag. While one repository used it, a folder here was cheaper: one commit changed the
  engine and its first user together. Once two do, it needs its own repository: npm can install a repository by tag
  but not a folder inside one, and replicas running different builds need an event format with a version both sides
  can read -- so every event carries its format (section 4.4).

**Why EUDAIMONIA.** For Aristotle, *eudaimonia* is living well and doing well (*eu prattein*, *Nicomachean Ethics* I.4).
It is activity in accordance with *arete* over a whole life (I.7). That is PRAXIS and ARETE held together. In DAEMONS,
EUDAIMON already names one side: THE EUDAIMON LAYER, the dawn half of THE UNITY BOOK, and the good pole of SPIRITS. So
the two words stay apart. *Eudaimon* is a state a daemon passes through; *eudaimonia* is a life done well, and it
counts the shadow days too. That makes it the mended book's word. THE UNITY BOOK's lineage already names Aristotle's
eudaimonia, and its BALANCE page holds the week's seven pairs, which THE WEEK'S BALANCE (section 6) tracks.

## 11. The game world (later; ideas, all OPEN)

- Points spent at SYNC arrive in the game (section 6).
- A goal finished while a daemon was carried could come home as **a ribbon on that daemon** -- every daemon's record
  has ribbons -- so it remembers being there when you did it.
- The game keeps the same week (DAEMONS vision 9.21); the week's balance could colour the carried daemon's days there.

### The world itself: tags, cards and the first scan (the user, 2026-11-21; all OPEN)

*The user, 2026-11-21, looking ahead to the market and a release: the phone is the best way in -- you get the app and
link it; "hidden/printed cards around the city can be scanned (via QR/or a physical code card), there are lots of ways
to find unique daemons ... maybe some only are found in the real world ... but it unites all realms and aspects of the
game"; NFC tags (circle tags, card-sized tags and more) carry "an imprint of their essence", any phone reads them
through the app, and whatever is inside -- a daemon, an item, notes, songs -- can be stored on them; and "we have a
real chance to put something found in-Game to the world that is real", and likewise the other way.*

Nothing here is decided. It stands on what is built: C-124 (an NFC card holds a daemon -- put yours in, take one out,
swap; built, not yet run on a board), C-146 (every QR code in the game opens its link), C-219 (TRADING, phase 1),
TOUCHSTONE and LODESTONE (the boards read tags), and the two decks of cards in the books (C-273).

**A tag holds the content; whoever reads it brings the context.** One tag read by two people is one essence and two
meetings with it, which is the editions' own pair, CONTENT and CONTEXT.

- **The first scan is the way in.** Every tag and printed card carries a web address -- a URL record on a tag, a QR
  code on paper. A phone without the app opens it (an iPhone reads such a tag with no app at all) and meets the
  daemon, with the app offered; with the app, the same address opens the app on that daemon. One tag serves every
  phone, so a stranger's first tap is the onboarding.
- **Two kinds of tag.**
  - **A carrier** holds the thing itself. A daemon's record is 100 bytes and an NTAG215 holds 504, so its essence can
    live on the disk with no server at all -- C-124's cards, written by the app on a phone. Anyone can copy one, and
    that is fine: it is yours to give.
  - **A world tag** is one of a kind, hidden in the city or handed over. A copy must not count as a find, so it needs
    a chip that signs every tap (NTAG 424 DNA does, with a key only the exchange holds) and the exchange to check the
    signature. A find could stay where it is for the next person, or be claimed once.
- **Both directions.** From the game to the world: a daemon earned in the game written out to a tag, a card printed
  for a place the game knows. From the world to the game: a find arrives in the save through SYNC, the way a trade
  does (C-219), and on the site.
- **Whatever the companion keeps can ride on one**: a daemon, an item, a page of notes, a song, a card from the decks.
- **Some daemons only in the world** -- and a way for a player far from any city to meet them (a trade, a loan, a tag
  sent by post).
- **What reaches the market is ours**: the app, the tags, EUDAIMONIA. The GBA game stays a patch for a cart the player
  owns; no tag and no app ever carries the ROM.

## 12. Phases

1. **The folders** (section 3), domain by domain, move-only commits. **C-428**
2. **The engine**: kinds, items, fields, states, the event log, the fold, UUIDv7 and the clock, on the existing `Db`;
   tested on Node and on the phone's engine. No sync yet. **C-429**, *done 2026-11-20 (companion 9c1949f7)*.
3. **GOALS onto it**, behind the same routes; the ARETE ledger and the rules with today's numbers; THRIVE from the
   ledger. *Phases 2 and 3 are the slice: one form, the same behaviour, new rails.* **C-430**, *done 2026-11-20*: the
   LIFE form and its rules are `server/src/lifemanagement/goals.ts` (below).
4. **Sync**: phone and hub by version vectors; a phone that hosted alone joins a hub; blobs by hash. **C-431**, *done
   2026-11-20 (daemons-praxis v0.2.0)*: section 5's "Built".
5. **The JOURNAL, the DREAM JOURNAL, TENDING and MEETINGS** onto it; THE WEEK'S BALANCE. **C-432**
6. **Forms you make yourself**; LEARNING and RECIPES; the REWARD SHELF. **C-433**
7. **The site, EUDAIMONIA** (section 10): the rename **C-438**, the front door **C-439**, accounts **C-436**, THE
   EASTER EGG **C-437**, the dashboard **C-411**; the engine's own repository **C-435**, *done 2026-11-20 (daemons-praxis v0.1.0)*; the Redmine
   bridge and a cloud replica, encrypted **C-434**, *the vault and the backup built 2026-11-22 (section 5); the bridge dropped for E-9 to E-11*. *The rename, the dashboard's frame, sign-in and the easter egg need
   no engine, so they can run beside phases 3 to 6.* **Off Redmine** (2026-11-22, the priority): the mirror **E-9**,
   tickets in EUDAIMONIA **E-10**, the cut-over **E-11** (the user's call).
8. **WORKING MEMORY** (section 8): the form and your daemon's own **C-469**; the agents' **E-12**, after E-9.

## 14. The core at every scale (DESIGN, 2026-11-29)

*The user, 2026-11-29: an abstract management framework that works at any scale -- one person with agents helping,
a team, many teams, an automated company -- with the automations and the browser work inside it, built on the
Perspective Thinking framework (FRM's language, the PARALLAX meeting). Asked whether to fork Redmine and n8n and merge
them, or build our own, **the user chose, by multiple choice: grow PRAXIS.***

**Decided.** PRAXIS and EUDAIMONIA are the core. Redmine stays the tool the lanes work in until the cut-over (E-11,
the user's call), then a read-only archive; projects.codemusic.ca stays untouched as the time capsule. n8n is **called,
never forked**: it is TypeScript and Vue beside Redmine's Rails, merging two upstreams loses both communities' updates,
and n8n's Sustainable Use License lets us use and change it for ourselves but not sell it inside a product. The Redmine
plugins already planned (THE COPILOT, T-662..T-665) are built so they can move across: their personas from the shared
library (T-666), their talk behind one interface EUDAIMONIA can load too.

**The seven ideas.** Everything else -- a personal trainer, a cookbook, sales, a company -- is a template of these:

1. **A SPACE at any level**, inside another: a company, an area, a project; a person, an area of their life, a five-year
   plan, this week. Today's SPACE (section 10's bridge: a Redmine project) becomes one level among any number.
2. **ITEMS**: the work.
3. **A VOCABULARY per space** -- its states, labels, kinds and workflow -- inherited by the spaces inside it and changed
   at any level. FRM's rule made concrete: the language is the framework we think within, so a life's plan does not
   speak in a company's statuses.
4. **Two kinds of LINK.** The tree: one to one, what reports to what, which makes the modules. And PARALLAX: across the
   tree, between parts that do not report to each other, for perspective -- where the PARALLAX meeting lives.
5. **ACTORS**: a person or a daemon. Every space has a dial for how much of it is automated, and who is where is the
   owner's choice.
6. **AUTOMATIONS**: a trigger (a time, an event, a number arriving), then steps. A step is a model's call, a workflow
   run on n8n (an adapter, so another engine can replace it), a Playwright script an agent wrote and the owner approved,
   or asking a person (the trainer's reminder). The AI writes automations as proposals; they run once taken (section 1:
   the AI proposes, you decide).
7. **THE EVENT LOG**: every change is an event (section 4), with ARETE's ledger on top.

**Order.** (1) SPACES above projects, inherited VOCABULARY and PARALLAX links, in the engine (daemons-praxis) and
section 4. (2) E-10, tickets in EUDAIMONIA, on that. (3) AUTOMATIONS: the n8n adapter, a Playwright runner on
roverbyteseer, the approval step. (4) E-11, the cut-over, when the user says. Redmine keeps working until PRAXIS does
each job it does.

**Decided by the user, 2026-11-29, by multiple choice:**
- **The whole is EUDAIMONIA** -- engine, site and automations; PRAXIS stays the engine's name inside it.
- **TENANCIES.** Every base entry is a tenancy, made from a type that sets which components it has, how its spaces nest
  (any depth, or none) and its vocabulary: a tenancy may be only software tickets, or a life, or a whole company. The
  types offered at first: **SOFTWARE TICKETS** (what Redmine does for DAEMONS today), **LIFE MANAGEMENT** (person > life
  areas > five-year plan > this week), **COMPANY** (company > areas > teams > projects, the reporting tree and PARALLAX
  meetings), **COLLECTIONS** (recipes, shows, a library, a garden: lists with their own fields, no deadlines) and
  **INTEGRATION WORK: ENLIGHTENING SHADOWS** (the user's own: shadow work -- a virtue over its shadow, as the companion's
  week already tracks it). All names DRAFT.
- **One space may sit in two trees**: a person inside a company's tree and at the top of their own life's, each tree
  reading it in its own vocabulary.
- **A PARALLAX link is both** a standing relation and the record of every PARALLAX meeting held on it -- *perspective
  with return* (the user): each side experiences the other's world and comes back with new appreciation and a new way
  to see.
- **Browser steps wait for a household machine**: with no always-on machine, a Playwright step queues until a hub or a
  computer node is awake; nothing runs in anyone else's cloud.

**Decided by the user, 2026-11-30, by multiple choice** (the design: types first, run modes, agents and their hands;
tickets E-35 to E-43 in EUDAIMONIA, under E-33 and E-34):
- **A type names its item, its states, its levels and its RUN MODE**: all human, hybrid, or all AI. Making one, you see
  the states already in use and take, rename or write them. Words and run mode are inherited down a tenancy's levels
  and changed at any level. Kinds and states change only at the root. *Built (E-35, 2026-12-01; daemons-praxis v0.6.0,
  eudaimonia@a0e2c65)*: a type is a form with a `tenancy` block, kept as an item of a TYPES space; each space keeps its
  form resolved, with its own words beside it so a change above is carried down; THE TYPES on the site.
- **All AI** means agents do routine work alone inside their walls. Spending money, publishing, writing to a real
  website, an n8n workflow going live and a merge always wait for a person, and one person watches and can stop it.
- **Agents each hold one daemon**, never shared. People get **person sprites drawn as animals** (an upload, a set made
  on ComfyUI, or one made to order), and the daemons stay for agents.
- **The AI connection** is one site setting with the game's choices (the mind hub, the Tiiny, seer, OpenRouter paid and
  asked, or a direct URL), which each agent may override.
- **Playwright on real websites**: a list of sites per tenancy; reading runs freely, and writing waits for a person.
  Agents test their own sites freely.
- **The first slice is types and tenancies (E-35)**, and every group of ideas proposed was kept.

**OPEN.** The starter types' words and components are drafts (daemons-praxis `STARTER_TYPES`), for the user to change.

## 13. Decided, and OPEN

**Decided by the user, 2026-11-19, by multiple choice:** the names, **PRAXIS** and **ARETE**; the engine a package
here, **`packages/praxis`**, its own repository before long (it is: C-435); **our own small event log** for sync; **domains, with
`psyche/` and `machine/`** for the folders.

**Decided by the user, 2026-11-20, by multiple choice:**
- The site is **EUDAIMONIA**, in **daemons-eudaimonia** (daemons-playground renamed).
- The engine moves to its own repository, **daemons-praxis, once C-430 is done**. *Done (C-435).*
- On the public site, the game comes **from the player's own cart's file, patched in the browser**, or, with the
  password and a backup agreement ticked, straight from the release.
- **Goals finished before the move keep the ARETE they were paid** (C-430): every old finish is paid by its rule,
  under that day's cap, as it is read in -- no one starts at 0.

**Decided by the user, 2026-11-22, by multiple choice:**
- **Off Redmine by a mirror, then one cut-over**, with no two-way bridge (section 10). It is the priority.
- **PRAXIS's always-on replica runs on roverbyteseer.**
- **WORKING MEMORY is one form every daemon keeps**: your daemon's and each lane's agent's (section 8).

**OPEN:**

- **How far ahead a clock may be** before its events wait: a day (`AHEAD`, C-431), a guess. And a blob's largest size
  over HTTP, 64 MB (DRAFT).

- **What the game will take for ARETE** at SYNC, and how much a day (the game lane).
- **The default ARETE per kind** and the virtue bonus (the numbers in section 6 are placeholders). C-430 built GOALS with
  them -- a step 1, a milestone 5, a goal 20 -- and **daily caps** of 20, 15 and 60 ARETE: guesses, in `RULES`
  (`server/src/lifemanagement/goals.ts`), to be chosen.
- **The site's subdomain**: C-411 has dashboard.daemons.codemusic.ca; eudaimonia.daemons.codemusic.ca is the other
  choice.
- **THE UNITY BOOK's lens on the site** (an idea): an item read for its cost (the effort, the night reading), for its
  gift (the ARETE, the dawn reading), or whole, as the mended book turns between its three readings.
- **The world's tags and cards** (section 11, the user 2026-11-21): which chips -- the user has circle and card-sized
  tags, not yet read (NTAG213/215/216, MIFARE Classic or 125 kHz); whether world tags are signed (NTAG 424 DNA); where
  a tag's address points (the public exchange, C-278, comes first: a stranger in the city is not on the tailnet);
  whether a find stays for the next person or is claimed once; which daemons are found only in the world; and what a
  scan keeps of where it happened (nothing, unless the finder chooses).
