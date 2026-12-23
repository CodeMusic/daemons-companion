# THE HOARD: the household's own local cloud storage

*Part of THE AETHER, the household's own cloud (C-673): FIND MY DAEMON, FRIENDS and what each device can do with it are in [`AETHER.md`](AETHER.md).*

*DRAFT, 2026-11-27 (C-596). The user described all of it that day and asked for it built; this file says what was
built, how it works, and what is still to come. Every word a person reads in it is a draft.*

THE HOARD is to storage what THE MIND is to thought. The household's own machines offer room; a file put in is kept on
them, belongs to whoever put it there, and is shared only as its owner said; a file asked for comes from whichever
machine would deliver it soonest. Nothing is kept on anyone else's computers.

```
   a phone, a tablet, a computer                the hub                          the nodes
 +-----------------------------+        +-----------------------+        +--------------------------+
 | the app: THE HOARD's page   |  put   | THE LEDGER            |  beat  | the hub's own folder     |
 |  FILES, JOBS, CREATIONS     |------->|  every file, its owner|<-------| a computer running the   |
 |                             |        |  and share; every node|  want  |  standalone server       |
 |  a file fetched from the    |<-------|  and what it holds    |------->|  (EXTEND or REPLICA)     |
 |  node that is soonest       | ticket |  MAKINGS, one at a time|  drop |  each with a DOOR        |
 +-----------------------------+        +-----------------------+        +--------------------------+
              |                                                                     ^
              +--------------------- the file itself, for the ticket ---------------+
```

## 1. The nodes, shared with THE MIND (C-597)

The user asked that *the architecture code for THE MIND and THE HOARD be as common as possible*. What every network
of the household's machines keeps the same way is in one file, `server/src/shared/nodes.ts`, used by THE MESH
(`machine/procmesh.ts`) and by THE HOARD (`hoard/hoard.ts`):

| | THE MESH (work) | THE HOARD (files) |
|---|---|---|
| a NODE | dials out to the hub with a paired key, says what it can do and holds | the same |
| FRESH | heard from in the last 15 s | in the last 20 s (it beats every 5) |
| RELIABLE | (done + 1) / (done + failed + 2), over its last twenty | the same |
| the SCORE | potential x reliability x free | the same |
| potential | cores x measured speed | megabits a second it can deliver to whoever asks |
| free | (1 - load) / (1 + jobs held) | 1 / (1 + transfers in hand) |

A node of THE HOARD is known **by its paired key**, whatever it says its name is, as THE MESH knows a phone: no key can
speak for another's node, and a computer that is renamed is still the node it was.

## 2. Offers: EXTEND and REPLICA (C-599, C-575)

A machine offers a **drive or a folder** and **the most it will share**. THE HOARD keeps to a folder of its own inside
the one chosen (`daemons-hoard`) and never reads, counts or removes anything else there.

- **EXTEND** adds its room: a 1 TB hoard and a new 1 TB offer make 2 TB.
- **REPLICA** adds none and holds a copy of everything, in the same house or far away, so a file is still reachable
  while another source is offline.

The hub makes its own offer in THE ENGINE ROOM (THE HOARD, *THE HUB'S OWN OFFER*); any computer makes one in the
**standalone server** ([CodeMusic/daemons-server](https://github.com/CodeMusic/daemons-server), its THE HOARD card),
which carries the same node file the hub uses (`server/src/hoard/node.ts`, byte for byte). A machine that only has the
companion's code can run `server/src/hoard/hoard_node_main.ts`.

**Where a file is kept** (`rules.ts`, `plan`): one copy on the EXTEND node with the most room (a node that is here before
one that is away), and one on every REPLICA. A file is kept **whole on one node**, so a new file needs a node with that
much room, not only that much room in all. Nodes dial out, so each learns at its next beat what to fetch (from the
hub, or from another node's door), what to let go of, and what to hand back.

**Taking an offer back** drains it first: the node says its offer is gone and holds on, its door open, until every file
it held is held elsewhere, then lets go. The hub's own folder fetches what it is asked to keep the same way.

**WHEN** (C-601): a node takes part at any time, only on Wi-Fi (or a cable: never over a phone's data), and/or only
while plugged in. While it rests it says so, tells no door and moves nothing. The app keeps the same choice for what it
sends.

## 3. Files, owners and shares (C-598, C-576)

A file is put in as a **COPY** (a backup: the device keeps its own) or a **MOVE** (the device lets go, only after the
hub's hash of what arrived matches its own, and only where the file is the app's to remove). On the way in its owner
says who it is shared with and for how long:

| who | for how long |
|---|---|
| only yourself | -- |
| the household | always; a limited time (days, hours, minutes); or only until someone else has downloaded it |
| a friend outside the household (a link that opens that one file) | the same |
| **named friends** (C-644): friends made by an invite code, picked by name | the same |

**Your own hoard and the household's** (C-639, the user, 2026-11-30, by multiple choice): every member has their own
hoard beside the household's. A file in your own is yours, shared as you say (above); a file in the household's is every
member's to open. Anything is **copied or moved either way, back and forth** (`POST /api/hoard/files/<id>/carry`,
`{to: "own"|"household", how: "copy"|"move"}`): a copy is a second row over the same bytes, so it takes no more room; a
move changes which hoard the one file is in. You send a file of your own to the household's; any member takes one from
the household's into their own (taken as the file itself, it leaves the household's and is theirs). A file shared with you
stays its owner's: it is not yours to copy (DRAFT). A file can also be put straight into the household's (`place=household`).

The hub alone decides who may read what (`server/src/hoard/rules.ts`, tested against a real server in
`server/test/hoard.test.ts`):

- its **owner** always reads it; the household while a household share lasts; a link's holder while a friend share lasts;
- a share may be a **time capsule** (C-677, `AETHER.md` 7): shut, but for its name and the day it opens, until that day;
- when a share **ends** the file is its owner's alone again -- it is not removed (DRAFT);
- **until downloaded**: the first whole download by someone else ends the share; such a file comes only through the hub,
  which sees it arrive whole (a part of it is not a download);
- **only the owner who posted it removes it**; a keeper of THE HOARD, in THE ENGINE ROOM, may delete any. A removed file
  waits thirty days in RECENTLY DELETED, and a file put in again under its name keeps the one before as an earlier
  version (C-679, `AETHER.md` 5);
- one person's several devices (a phone, a tablet) can be set together by a keeper, so each reads what the other kept
  to itself.

**Friends by invite code** (C-644, the user, 2026-11-30, by multiple choice): a member MAKES A CODE (eight letters, one
use, a week; `POST /api/aether/friends/invite`) and gives it to someone, who ENTERS it once (`.../enter`): they are friends
until either of them REVOKES it (`.../revoke`). A member of the household enters it as themselves; someone from outside
gives a name and is handed a lasting key of their own, kept on the hub only as its hash. A file of your own can then be
shared with **named friends** (`share=friends&friends=<id>,<id>`): each friend reads it while it is shared with them and
while they are still friends; a revoked friendship opens nothing. Who else a file is shared with is its owner's to know.
A friend from outside reaches what is shared with them on THE AETHER's site (C-613, the user, 2026-12-01): they redeem
the invite code there with a new passkey, sign in with it after, and see and download only what is shared with them --
section 9 and `docs/AETHER.md` 1.

A friend's link works wherever the hub can be reached (the home network, the tailnet, and the site's public name).

## 4. Where a file comes from (C-574)

`GET /api/hoard/files/<id>/sources` answers every node that holds the file and can be reached from where the asker is,
the soonest first (`server/src/hoard/route.ts`, which the app runs too with its own pings):

```
time = ping + size / (megabits a second x reliability x 1 / (1 + transfers in hand))
megabits a second = what its deliveries that near have measured, once there is one; else
                    its link's (Ethernet 400, Wi-Fi 80; DRAFT) when the asker is on its network,
                    and no more than its internet's upload when the asker is away
```

So it weighs how far away the node is, the upload speed of its internet, Ethernet or Wi-Fi, its current traffic, its
ping, and how its last deliveries went. Each source is an address that carries a **ticket**: the file's hash and an
hour it ends, signed by the hub with a secret only the hub and that node have. A node's door checks the ticket and
nothing else; the hub decided who may have one. The hub's own copy is a source too, and the hub **passing on** another
node's copy is the last resort. After each download the app says how it went, and the node's measured speed and
reliability change with it.

## 5. THE ENGINE ROOM's HOARD (C-600)

`/admin/#hoard` (`server/admin/hoard.js`): how much is used and whether every file is held, and held twice; each node,
its kind, its room, whether it is here and how it is linked; the hub's own offer; **WHEN IT IS FULL** -- *by hand* (a
new file is refused) or *the oldest first* (only as many as the new file needs; a dry run shows what would go) -- and a
**PROTECTED** file is never removed that way; every file with its owner and share, PROTECT, and delete; and its
**keepers**. The hub has no separate admin sign-in (C-330): until keepers are named, anyone with a paired key manages
THE HOARD, and the page says so. A keeper sees that a file is there; seeing is not reading.

## 6. In the app (C-501, C-602, C-603)

THE AETHER's tab (C-674; PLACES had it before) holds THE HOARD's page: **FILES** (mine, shared with me), **JOBS**, **CREATIONS**. Audio plays in the
app; video plays (a web view on the phone: no new module); a text is read; a picture is shown; any file is saved or
shared as the original. A text can be **READ ALOUD** in a voice cast from the file itself, by a daemon the reader
picks, or by the daemon on the device (the default). SETTINGS has THE HOARD's WHEN and the default share.

## 7. Makings: JOBS and CREATIONS (C-605, C-577, C-604, C-606)

What the house's mind makes of a file is **queued and built one at a time** (`server/src/hoard/makings.ts`); a job says
its step and progress; a finished one is a **creation** kept in THE HOARD, its asker's alone until they share it.

| making | what happens |
|---|---|
| **SPOKEN** | a text file read aloud, in breaths of one voice |
| **MAGIC** | a picture is looked at by the house's own seeing model, given something to say and a voice cast to sound as it looks, and rendered as a video in which its mouth moves with the voice |
| **VIDEO** | a sequence of pictures, each speaking by magic, in the person's own words, or as a daemon they have -- with music under the voices; or silent, with a song that carries the words |
| **ANSWER** | a picture, a recording, a text or a creation asked a question, typed or spoken, answering as itself in its voice |

The mind's words are `server/src/psyche/photovoice.ts` (what is asked, how answers are read); the machine's doors are
handed in by `api.ts`: the seeing model (`machine/seeing.ts` -- a picture is shown only to the house's own models, never
one on someone else's machines), the house's writer, the voice door, the hearing, the music door
(`machine/musicdoor.ts`) and THE MESH's ffmpeg. **The mouth** (`hoard/render.ts`) needs no model and no browser: the
seeing model says where the mouth is; five stills are made with the jaw dropped a little more in each; the voice's
loudness picks the still for each frame; ffmpeg plays them under the voice.

Seen on the hub with the household's own models, 2026-11-27: a drawn test fox was looked at (about ten seconds), given
a line and a "bright and youthful" voice, and rendered as a nine-second video with its mouth on the right spot; asked
what it liked best about being a fox, it answered aloud in that voice.

### THE PEOPLE in its pictures, and a surer mouth (C-577)

A household's pictures are full of the same few people. THE HOARD can know that -- which faces are one person, across
every picture an asker may read -- and a speaking picture's mouth is then placed by its face's own shape rather than
by the seeing model's guess. **Every word here is DRAFT.**

**Who reads a face.** Not the hub: a face model is too much for it. A node of THE MESH does, where its keeper has
given it one -- a python with insightface and the model **already on the machine**, named to the node as
`MESH_FACES_PY` (`machine/mesh_worker_main.ts`). Such a node says `faces` in its caps, and THE MESH has a job kind for
it (`machine/procmesh.ts`: like a build, work the hub cannot do itself; it waits for a node that can, and the hub names
nothing to run). The node runs its own copy of `server/tools/faces_read.py` on the job's own pictures and sends one
file back; the script fetches nothing and keeps nothing. With no such node on, nothing is read and the requests say so.
(The model, insightface's buffalo_l, is published for non-commercial use only; this repository ships none.)

**What it is shown, and what comes back.** Each picture as the same 720 square the makings use (so a place read from
it is a place the renderer can use), eight at a time. For each face: its box, how sure the model is, where its mouth
is (the lips' landmarks; the chin from the box), and its **direction** -- the 512 numbers two faces of one person
share. Places are fractions of the square.

**Which faces are one person** is arithmetic on the hub (`hoard/faces.ts`): a face joins the person whose faces it
is, **on average**, most alike to, when that is at least `SAME` (0.5); people who have grown alike are merged until none
are; the answer is the same whatever order the pictures were read in. A person is known by their first face, so a name
given to them stays with them as pictures are added. The line is drawn on the careful side -- a household's pictures
are full of relatives: one person shown twice can be seen and put right, two people shown as one cannot be told apart
again. (There is no way yet to say by hand "these are one" or "these are two": it comes with the page.)

**What is kept, and who may ask** (`hoard/people.ts`). A reading is kept by the picture's hash, once, however many
files hold that picture. A person is put together **for each asker, from the pictures that asker may read** -- so a
picture that is yours alone adds nobody to anyone else's people, and the same person can be in three pictures for you
and two for the household. A **name** is the namer's own: nobody else is shown it. A face's direction never leaves the
hub -- no request returns it -- and it is forgotten with its picture.

**The mouth.** A making asks the reader first (`Makers.mouth`): the picture's largest face's mouth, read now if the
picture was not read before and a reader is on. No face, no reader, or a reader that fails: the seeing model's guess
stands, as before. The mouth used is recorded on the creation.

Seen with the real model, 2026-12-22, on roverbyteseer in a scratch hub of its own with made-up pictures (the
household's image model painted the portraits; nobody's photographs): nine pictures' faces read in under ten seconds,
through THE MESH's own requests, by a node started with `MESH_FACES_PY`. One made-up person across pictures made from
one another (mirrored, dimmed, beside someone else, as a HEIC) is 0.95 or more alike; the same person painted again in
a genuinely different picture 0.52 to 0.55; a different made-up person by the same painter -- a look-alike -- 0.43 to
0.45; the strangers in the face library's own sample picture 0.21 at most. **The first rule here (0.42, measured
against a person's average direction) took the look-alike for the same person**; the rule above is what that taught.
Each asker was shown only what they may read; a name was its namer's alone; a portrait was made to speak with its
mouth where its face's is, where a deliberately low guess had put it on the chin.

At home since 2026-12-22 (C-829, the user's word): roverbyteseer's node of THE MESH has a reader -- `MESH_FACES_PY` in
its `mesh.env` names a python already on that machine -- and the hub says `able: true`. Seen on the real hub with a
made-up portrait (a phone's HEIC): made to speak before, its mouth was the seeing model's guess, a little left of the
lips; made to speak after, the node read its face in two seconds and the mouth sat on the lips. The household's own
pictures are read when someone asks for it, or one at a time as a picture is made to speak; nothing reads them unasked.

**Formats.** A picture is squared by ffmpeg before anything looks at it, and THE MESH tries a squaring on each of its
machines in turn, so a phone's HEIC is read wherever one machine's ffmpeg opens it. ffmpeg 7 and newer does; the hub's
own (Debian 12's 5.1) does not -- seen 2026-12-22 with a made-up HEIC: refused on the hub, opened on roverbyteseer. A
picture no machine here opens (or a broken file) is **set aside**: the rest are read, the answer counts it as
`unopened`, and it is tried again whenever a reading is asked for.

## 8. The requests

| | |
|---|---|
| `GET /api/hoard` | how much is used, the nodes, who is asking |
| `GET /api/hoard/files?scope=mine\|household\|shared\|all` | the files the caller may read: your own, the household's (C-639), shared with you |
| `POST /api/hoard/upload?name=&share=&friend=&minutes=&once=1&how=copy\|move&place=own\|household` | a file put in (its bytes as the body) |
| `GET /api/hoard/files/<id>`, `POST` (name, share, how, protected), `POST .../remove` | one file; its owner's changes (C-679: remove keeps it thirty days) |
| `POST /api/hoard/backup`, `POST /api/hoard/backup/have` | C-678: BACK UP THIS PHONE (`AETHER.md` 9) |
| `GET /api/hoard/room`, `GET /api/hoard/lately` | C-680: ROOM and LATELY (`AETHER.md` 6) |
| `GET /api/hoard/deleted`, `POST .../deleted/<id>/restore\|purge`; `GET .../files/<id>/versions`, `POST .../versions/<vid>/restore\|purge` | C-679 |
| `POST /api/hoard/files/<id>/carry` (`{to, how}`) | C-639: copied or moved between your own hoard and the household's |
| `GET /api/hoard/files/<id>/sources`, `POST .../fetched` | where from, and how the download went |
| `GET /api/hoard/files/<id>/text` | a text file's words |
| `POST /api/hoard/make`, `GET /api/hoard/jobs`, `POST /api/hoard/jobs/<id>/stop\|again` | makings |
| `POST /api/hoard/files/<id>/ask` (`{text}`, or `?spoken=1` with a recording) | ASK A FILE |
| `GET /api/hoard/people`, `POST /api/hoard/people/read`, `POST /api/hoard/people/name` (`{id, label}`) | C-577: THE PEOPLE in the pictures the caller may read; READ THE FACES (503 with no reader on); a name, the namer's own |
| `POST /api/hoard/beat`, `GET\|POST /api/hoard/blob/<sha>` | a node's own |
| `GET /hoard/d/<sha>?e=&t=`, `/hoard/ping`, `/hoard/s/<token>` | the door: a blob for a ticket; a friend's link |
| `GET /api/engine/hoard`, `POST .../offer\|policy\|protect\|delete\|cleanup\|node\|person\|keepers` | THE ENGINE ROOM's |

## 9. THE HOARD's own site (C-648)

*The user, 2026-11-30, by multiple choice: a page on the hub and a link from the app; a name and a passkey; its own
public name.* The hub serves the household's **gallery** at `/hoard/` (`server/hoard-site/`, served by
`src/hoard/site.ts`), beside THE ENGINE ROOM; the app's HOARD page opens it with the phone's own key handed in, as it
opens THE ENGINE ROOM. By its public name, **aether.daemons.codemusic.ca** (through the Mac mini's proxy, as C-499's
engine.daemons is), only the site, THE HOARD's requests, its door and its sign-in answer; anything else goes to the site.

**Signing in** (`src/hoard/signin.ts`): a keeper makes a **member** in THE ENGINE ROOM (THE HOARD, *ITS MEMBERS*): a
name, and the paired key they already are, if any. They are handed a **one-time code** (eight letters, fifteen
minutes). On the site the member types it once and makes a **passkey** (Face ID, Touch ID, a security key); every
sign-in after is the passkey alone. Signing in hands the browser what pairing hands a phone, a key of its own in the
phones table set together with the member's person, so everything THE HOARD decides by person holds on the site too.
SIGN OUT forgets that one key. ANOTHER DEVICE makes a code from a device already signed in. A passkey needs a secure
page, so at home over plain http the site pairs with a code instead. A few wrong codes or passkeys from one visitor, then
a ten-minute pause (counted by the visitor, not the proxy). Passkeys are checked by `commons/webauthn.ts`, the
accounts' own (C-226).

**The gallery**: ALL, MINE, SHARED, MADE (the creations) and the QUEUE, with a kind filter (pictures, films, sound,
words). Each tile is the thing itself, shown through the hub's door with a ticket (`/api/hoard/files?doors=1`). A
once-only file is never shown to anyone but its owner, since showing it would end its share. Opened whole, it has
**its versions as tabs** (the original, then each creation made of it, swiped through on a phone), DOWNLOAD, DELETE
(its owner's), and the **SPELLS** that can be cast on it (`src/hoard/spells.ts`, C-624): **SPEAK** (a picture made to
speak), **RECITE** (words read aloud), **ASK** (a question answered as itself) and **WEAVE** (several pictures picked,
made one film). Each spell's name shows what it does on hover, or after its dash on a narrow screen. Keepers rename or
put away a spell in THE ENGINE ROOM (*ITS SPELLS*). A cast is queued as a MAKING and appears beside the original when
it is done. PUT IN (or a file dropped on the page) puts files in for the household.

The containing site is **THE AETHER** (the user's choice by multiple choice, 2026-11-30): in old thought daemons lived
in the aether, between earth and sky, so it is a cloud by an older name. It holds THE HOARD (the files), FIND MY DAEMON
(C-642) and FRIENDS (C-644); its name is `NAME` in `hoard.js`, and ether.daemons.codemusic.ca redirects to it at the proxy.

**A friend from outside** (C-613, the user, 2026-12-01, by multiple choice) signs in here too. The gate's *INVITED BY A
FRIEND?* takes a member's invite code and a name, and makes a passkey bound to the friendship the code makes
(`src/aether/friendsite.ts`); the SIGN IN button signs in a member or a friend, whichever the passkey is. A friend is
handed a token of their own, never a key in the phones table, so THE HOARD's requests (`/api/hoard/...`) stay closed to
them: they see SHARED WITH YOU (what `canRead` opens for their friendship, a time capsule shut until its day) and
DOWNLOAD, at `/api/aether-friend/...`. A revoked friendship ends their passkey and every sign-in with it (DRAFT).

## 10. Not yet

- **On a phone**: the app's pages have been used on the site, not yet on a phone (the next TestFlight build).
- **The devices** (C-607 the Linux boards, C-608 the handhelds): THE HOARD's files, JOBS and ASK A FILE on a device
  with a keyboard or a microphone. The hub needs nothing new for them.
- **The standalone server's reward** (C-609), its install from inside the app (C-610), and a phone or tablet version
  (C-611, the user's decision).
- **A friend's gallery is a list**: what is shared with a friend is downloaded, not yet shown in place as a member's is
  (C-613's first piece); gamified sharing (C-502).
- **Other paths** for a transfer -- Bluetooth, radio, LoRa (C-574's remainder).
- **Cloud providers** as another kind of offer (C-612): later.
- **THE PEOPLE has no page yet**: the hub groups faces and answers for them (section 7), and no app or site page
  shows them or starts a reading (C-827); nothing yet says by hand that two are one or one is two (C-828). A HEIC
  picture is read only while a machine whose ffmpeg opens it is on.
- **A file larger than any one node** is refused: files are not split across nodes.
- **Linux and Windows nodes**: the Ethernet/Wi-Fi and on-power readings are written and untried there.
