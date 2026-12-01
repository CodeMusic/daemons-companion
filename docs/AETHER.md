# THE AETHER: the household's own cloud

*DRAFT, 2026-11-30 (C-673). The user named it that day, by multiple choice: in old thought daemons lived in the aether,
between earth and sky, so it is a cloud by an older name. Every word a person reads in it is a draft.*

THE AETHER holds three things, each its own page in the app's **AETHER** tab (C-673) and its own part of the hub:

| | what it is | where |
|---|---|---|
| **THE HOARD** | the household's files, kept on its own machines; your own hoard beside the household's (C-639); daemons put in it (C-641) | `docs/HOARD.md`, `server/src/hoard/` |
| **FIND MY DAEMON** | where each of your daemons is now; PLAY A SOUND and LOST (C-642, C-675) | `server/src/aether/findmy.ts`, `server/src/where.ts` |
| **SHARED** | what others have shared with you, and what you have shared | the app (`app/screens/aether/`) over THE HOARD's own requests |
| **FRIENDS** | friends by invite code, to share with by name (C-644) | `server/src/aether/friends.ts` |
| **LEFT AT A PLACE** | a hoard daemon left where you are, found within fifty metres (C-676) | `server/src/commons/exchange.ts`, THE HOARD's DAEMONS |
| **BACK UP THIS PHONE** | a phone's photos into its owner's own hoard, at home and charging (C-678) | `server/src/hoard/hoard.ts` `backup`; `app/platform/backup.ts` |
| **TIME CAPSULES** | a share that opens on a day to come (C-677) | `server/src/hoard/rules.ts` |
| **LATELY** | what was put in or shared in the household, and its ROOM (C-680) | `server/src/hoard/hoard.ts` `roomOf`, `lately`; `app/screens/aether/Lately.tsx` |
| **RECENTLY DELETED** | what was removed, kept thirty days; a file's earlier versions (C-679) | `server/src/hoard/hoard.ts`, THE HOARD's DELETED tab |

Its own site is THE HOARD's gallery (C-648, `server/hoard-site/`), at aether.daemons.codemusic.ca. Its requests are
`/api/hoard/...` (`docs/HOARD.md` 8) and `/api/aether/...` (below), asked by a paired device: a member of the household.

## 1. FRIENDS (C-644)

A member MAKES A CODE: eight letters with no 0/O or 1/I, good for one person and a week. Whoever ENTERS it once is their
friend, until either of them REVOKES it. A member of the household enters it as themselves; someone from outside gives a
name and is handed a lasting key of their own, kept on the hub only as its hash. A file of your own can be shared with
**named friends** (THE HOARD's share is yourself, the household, a friend's link, or named friends): each reads it while
named and still a friend. Who else a file is shared with is its owner's to know.

**A friend from outside, on THE AETHER's site** (C-613; *the user, 2026-12-01, by multiple choice*: they sign in at
aether.daemons.codemusic.ca with a passkey made from their invite, and the share opens there). On the gate, *INVITED BY
A FRIEND?* takes the invite code and the name they want their friend to see; the browser makes a **passkey**, and only
when it is made is the code ENTERED (once -- a second browser racing it is refused): the friend is made and the passkey
is bound to that friendship (`server/src/aether/friendsite.ts`, the passkeys and sign-ins kept by `friends.ts`). Every
sign-in after is the passkey alone, on the same SIGN IN a member uses: a passkey that is not a member's is handed to the
friends' side (`SignIn.outsider`). A friend's browser is **never handed a paired key**: its token (`x-aether-friend`)
opens their own requests and nothing of THE HOARD's or THE AETHER's. Signed in, they see **SHARED WITH YOU**: only what
`rules.ts` `canRead` opens for their friendship (named friends naming it; never the household's, never their friend's
own); a **time capsule** (C-677) by its name, who it is from and the day it opens, and nothing else until then. Each is
shown by its name, who it is from, its size and how long it lasts -- never its owner's key, its hash or who else it is
for -- and DOWNLOAD hands it over (a once-only file ends its share as a link's does). **Revoked** by either side -- the
member in FRIENDS, or the friend with END THE FRIENDSHIP -- the friendship's passkeys and every sign-in go with it: the
token opens nothing and the passkey signs no one in. Every word DRAFT.

## 2. FIND MY DAEMON (C-642)

Like Find My: each daemon AWAY, and where it is now, worked out from what the hub already knows.

- **Which device**: the one that carries it (`damagotchi/carry.ts`: the watch, the phone's widget, a handheld), or none, when
  it is at the hub.
- **Where**: the newest fix a carrying device told (C-174's `where`, the GNSS the walks read, C-333), or home -- the hub's
  place, once a keeper of THE HOARD says where that is. A device with no GNSS is shown by when it was last heard.
- **Whose**: a member CLAIMS a daemon. Its place is its owner's alone unless they choose to **SHOW THE HOUSEHOLD**; never a
  friend's, never a link's, never public. One no one has claimed is listed to members with no place at all, to be claimed;
  someone else's that is not shown is not listed at all.
- **The map** is sketched -- dots in a box, north up -- and fetches no map tiles, so no one else's servers learn where anyone
  is (as the walk's trail does, C-174). OPEN IN MAPS hands one place to the phone's Maps when asked.

## 3. PLAY A SOUND and LOST (C-675)

- **PLAY A SOUND** asks FIND (C-174, `where.ts askFind`) of every device that carries the daemon: the device sounds the next
  time it checks in, for ten minutes or until it is stopped. Anyone who may see where the daemon is may ask it.
- **LOST** is its owner's alone. Each carrying device is marked; its own state carries `lost` -- a message and a way home,
  for its screen -- until FOUND IT. The page says whether the device has been heard from since, and its next fix puts it on
  the map.
- **No firmware was changed** (nothing flashed). Today only a board built with a GNSS (the T-Watch Ultra) sounds for FIND
  (`firmware/esp32/src/gps.cpp`); every other board ignores `find` and `lost` until its firmware learns them (C-608).

## 4. On every surface (C-643)

What each device can do with THE AETHER, as its hardware allows, and what is **built today** (bold). *small*: small files
only (a text, a short sound, a small picture). The same table is `server/src/aether/abilities.ts`, and the hub reports each
device it has heard with its row at `GET /api/aether/abilities`.

| surface | list | fetch | upload from its Files | play | its place | sound | LOST on its screen | ticket |
|---|---|---|---|---|---|---|---|---|
| the app on a phone | **yes** | **yes** | **yes** | **yes** | yes | yes | yes | C-596 |
| the app on an iPad or a Mac | **yes** | **yes** | **yes** | **yes** | -- | -- | -- | C-596 |
| the site in a browser (THE AETHER's gallery) | **yes** | **yes** | **yes** | **yes** | -- | -- | -- | C-648 |
| a watch with a GNSS (T-Watch Ultra) | small | small | -- | small | **yes** | **yes** | yes | C-608 |
| a watch without one (T-Watch S3) | small | small | -- | small | -- | yes | yes | C-608 |
| a handheld with a keyboard (Cardputer, T-Deck, T-Embed) | small | small | -- | small | -- | yes | yes | C-608 |
| a small handheld or dial (M5StickS3, CoreS3, Fire, M5GO, Dial, T-Display, Kode Dot) | small | small | -- | small | -- | yes | yes | C-608 |
| a tablet board (M5Stack Tab5) | yes | yes | -- | yes | -- | yes | yes | C-608 |
| a Linux board (Cardputer Zero, GamePi20, Game HAT) | yes | yes | small | yes | -- | yes | yes | C-607 |
| the ESP32-S3-BOX-3 (Home Assistant) | -- | -- | -- | small | -- | yes | -- | C-643 |

The phone's own place is not told to the hub yet (the app has no location module), so a daemon carried only on the
phone's widget is shown by when the phone last checked in.

## 5. RECENTLY DELETED and EARLIER VERSIONS (C-679)

*DRAFT, 2026-12-01.* Nothing removed from THE AETHER is gone at once.

- **A file removed** (by its owner, or by a keeper in THE ENGINE ROOM) leaves every list but keeps its bytes for **thirty
  days**, in RECENTLY DELETED (THE HOARD's DELETED tab). Its owner, or whoever removed it, BRINGS IT BACK -- as it was, shared
  as it was -- or DELETES IT NOW. `hoard_files` keeps it with `gone` (when), `gone_why` (`deleted`), `gone_by` (who).
- **A file put in again under the same name** (the same person, the same hoard: their own or the household's) **replaces**
  it: the one before becomes an EARLIER VERSION (`gone_why` `replaced`, `gone_for` the file), kept thirty days after it was
  replaced. The very same bytes again replace nothing. Anyone who may open the file sees its versions; its owner MAKES ONE
  THIS ONE (the file keeps its id, name and share; what it was becomes the newest earlier version) or deletes one now. A
  removed file takes its versions with it into RECENTLY DELETED, and back.
- **A daemon in the household's hoard** (C-641) is deleted only while HELD -- in no game, taken by no one -- and only by
  the one who put it in (DRAFT: the user may want any member to). It waits thirty days in their RECENTLY DELETED; brought
  back it is HELD again; deleted now, its record is let go (the LEDGER still says it left its game, so no restored save
  brings it back).
- **THE SWEEP** (`Hoard.sweep`, `exchange.hoardSweep`; api.ts, at start and every hour) lets go of what is older, bytes and
  all. When THE HOARD is full and clears its oldest, what was removed or replaced goes first, before any file still listed.

## 6. ROOM and LATELY (C-680)

*DRAFT, 2026-12-01.* THE AETHER's **LATELY** page, with its **ROOM** above it.

- **ROOM**: how much THE HOARD holds and has free; how much **each member's own hoard** takes, by name (never a key), and
  the household's; what RECENTLY DELETED still keeps; and the **hub's own disk**, free and whole. A blob two of one
  person's files share is counted once. The hub's disk is read by `api.ts` (`HOARD.hubDisk`), the only file that asks the
  machine. Any member may see it.
- **LATELY**: what was **put in, made or shared** where someone besides its owner may open it -- the household's hoard, a
  share -- the latest first, and each item **only to those who may read it** (`rules.ts canRead`). A file kept to its owner
  is not news to anyone, and is not listed. **What anyone opens or reads is never recorded or shown.** `hoard_files.shared_at`
  says when a file was last shared beyond its owner (a share changed, or sent to the household's hoard).
- Not yet in LATELY: a daemon put in the household's hoard (it rides THE EXCHANGE; its own list is THE HOARD's DAEMONS).

## 7. TIME CAPSULES (C-677)

*DRAFT, 2026-12-01.* A share may carry the day it **OPENS** (`opens`, "2027-06-01", at midnight UTC; in the future, within
fifty years). Until then whoever it is shared with -- the household, named friends, a friend's link, the household's
hoard itself -- sees **its name, who it is from and that day only**: not its size, its kind of content or its hash, and
nothing of it can be fetched (its doors, its words, a making of it, a link's download all wait; a link's page says the
day). **Its owner always sees and opens it.** From that day it opens as any share does; a limited time is counted from
then. Its owner moves the day, or opens it now by changing the share without one. `rules.ts` `sealed`, `canKnow`,
`opensOf`; `hoard_files.opens_at`. In the app: WHEN IT OPENS in the share editor, and a shut capsule's own small page.

## 8. DAEMONS LEFT AT A PLACE (C-676)

*DRAFT, 2026-12-01.* A daemon HELD in the household's hoard (C-641) is **LEFT** at a latitude and longitude by the one who
put it in, **for the household** or **for their friends too** (THE EXCHANGE's friends, C-223: on THE COMMONS, players of
another home). It is **found by being there**: whoever says they are within **fifty metres** (`NEAR_M`) sees it in NEAR
YOU -- its name, who left it and how far, never where anything else is -- and may **TAKE IT HERE**: a move, as any take
from the hoard is (C-641), never a copy, and it arrives in their game at their next SYNC. Taken from afar, it is refused.
While it is left it is not in the household's list; only its owner sees where it is, and **CALLS IT BACK** into the
household's hoard. Deleting it (C-679) takes it from its place. `commons/exchange.ts` `hoardLeave`, `hoardNear`,
`hoardCallBack`, `metresBetween`; `fromHoard` checks the place.

- **Where the app is**: the site asks the browser (`navigator.geolocation`, which asks the person first). The phone has
  **no location module in this build** (expo-location is native: it waits on a TestFlight build), so there a latitude and
  longitude are typed in (`app/platform/position.ts`). A position is only sent in a request's body, when the person asks.
- **A device** (a watch with a GNSS) does not look around yet: its firmware would ask the hub with its fix (C-608).

## 9. BACK UP THIS PHONE (C-678)

*DRAFT, 2026-12-01.* A switch in THE HOARD's FILES, **off** until its owner turns it on. The phone's photos go into **its
owner's own hoard**, kept to them (only you; a COPY), and **each is kept once**: a hash the phone can say beforehand is
asked of the hub first (`/api/hoard/backup/have`) and not sent; bytes that arrive and are already in their own hoard
are let go (`/api/hoard/backup`). A photo removed on purpose is not sent back while it waits in RECENTLY DELETED. A
backup is nobody else's news (LATELY leaves it out) and takes no earlier versions (two photos may share a name).

It runs **only at home and only while charging** (`rules.ts mayBackUp`, the same answer the phone gives and the tests
ask): home is the hub reached on the home network, not through the relay nor over the tailnet; charging is the battery's
own word (expo-battery, already in the build).

**The native half waits on a TestFlight build.** Reading the photo library needs `expo-media-library`, a native module
this build does not have, and none was added: `app/platform/backup.ts` `photoSource()` is null, and the card says the
build cannot read photos yet. A build that adds it gives a source of the same shape (each photo's file, name, kind and
when it was taken) and nothing else changes. A photo's hash is made only where the runtime has `crypto.subtle`; without
it the hub still finds the same bytes when they arrive. The site has no switch: only a phone backs itself up.

## 10. The requests

| | |
|---|---|
| `GET /api/aether` | who is asking, their friends and their codes waiting |
| `GET /api/aether/friends`, `POST .../invite`, `.../enter` (`{code}`), `.../revoke` (`{id}`) | C-644 |
| `POST /api/aether-friend/code` (`{code, name}`), `.../made` (`{challenge, credential}`) | C-613: a friend from outside redeems an invite with a new passkey (no key: the code is the leave) |
| `GET /api/aether-friend`, `.../files`, `.../files/<id>/file`; `POST .../out`, `.../leave` | C-613: a friend signed in (`x-aether-friend`): who, what is shared with them, one downloaded, signed out, the friendship ended |
| `GET /api/aether/find` | C-642: the daemons the asker may know of, and where those they may see are |
| `POST /api/aether/find/claim\|letgo` (`{personality}`), `.../show` (`{personality, household}`), `.../home` (`{lat, lon}` or `{clear}`, a keeper's) | C-642 |
| `POST /api/aether/find/sound` (`{personality, stop?}`), `.../lost` (`{personality, on, message, home}`) | C-675 |
| `GET /api/aether/abilities` | C-643: the table, and each device heard with its row |
| `POST /api/trade/hoard/put\|take\|calloff` | C-641: a daemon into the household's hoard and out (`docs/TRADING.md`) |
| `GET /api/hoard/deleted`, `POST /api/hoard/deleted/<id>/restore\|purge` | C-679: RECENTLY DELETED |
| `POST /api/hoard/upload?...&opens=`, `POST /api/hoard/files/<id>` (`{share, opens}`) | C-677: a time capsule |
| `POST /api/trade/hoard/leave` (`{id, lat, lon, for}`), `.../callback` (`{id}`), `.../near` (`{lat, lon}`), `.../take` (`{id, lat, lon}`) | C-676: left at a place |
| `POST /api/hoard/backup?name=&mime=&taken=&sha=` (the bytes), `POST /api/hoard/backup/have` (`{shas}`) | C-678: a phone backing itself up |
| `GET /api/hoard/room` | C-680: ROOM -- THE HOARD, each member's own, the household's, the hub's disk |
| `GET /api/hoard/lately?most=` | C-680: LATELY -- what was put in, made or shared, as the asker may read it |
| `GET /api/hoard/files/<id>/versions`, `POST .../versions/<vid>/restore\|purge` | C-679: EARLIER VERSIONS |
| `POST /api/trade/hoard/delete\|restore\|purge` (`{id}`) | C-679: a daemon deleted from the household's hoard, brought back, let go |
