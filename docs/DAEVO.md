# DAEVO: the hub's side of the television

*DRAFT, 2026-12-31 (C-860; playing, C-874, 2027-01-02). Every word a person reads in it is a draft. This page says what the hub does today.*

DAEVO is the television part of DAEMONS: the daemons you have brought out sit on the sofa with the household. The hub
keeps what DAEVO remembers: which daemons are at each TV's party, who is watching, what each person thought of what they
saw, and which videos the household's machines can offer.

**A video goes straight from the machine that holds it to the TV** (Playing a film, below). The hub never carries it. Only
a file that Apple TV's own player is documented to open is played; no file is rewrapped or converted yet. The library
lists what there is and the exact facts of each file.

## The routes

All are under `/api/daevo/`, and the code is `server/src/daevo/`. The caller is a paired TV or a paired phone, each by
its key, or the hub's own machine. A paired TV asks for itself; a phone or the hub names the TV it means with
`?tv=<device id>`. A TV's key opens these routes and nothing else, and never from outside or through the relay.

| Route | What it does | TV | Paired phone | The hub's machine |
|---|---|---|---|---|
| `GET party`; `POST party {op: add, remove or lead, personality}` | the TV's party, and with GET who each daemon in it is (below); only a daemon that is out of the game can join | yes | yes | yes |
| `GET members` | the household's people, who is watching the TV, and which one this phone is | yes | yes | yes |
| `POST members {op: add, rename or remove}` | name the people | no | yes | yes |
| `POST members {op: me, id}` | this phone says which person it is | no | yes | no |
| `POST watching {members}` | who is watching the TV | yes | yes | yes |
| `POST rate {member, title, step, by?}` | one person's rating of one title, a step from -3 to 3 | yes | yes | yes |
| `GET ratings?member=` | that person's latest rating of each title | yes | yes | yes |
| `GET tvs`; `POST tvs/forget {device}` | the paired TVs; forgetting one ends its key | no | yes | yes |
| `POST tvs/code` | a code that pairs a TV and nothing else; at home only (below) | no | yes | yes |
| `GET library?from=&most=`; `GET library/<id>` | the household's videos by title, 200 at a time with their `total`; or one of them | yes | yes | yes |
| `POST play {id}` | a ticket for one film, and where to play it from (below) | yes | no | no |
| `GET library/held?node=` | what the hub holds from one machine | no | yes | yes |
| `POST library/offer {node, name, add?, gone?}` | a machine says what it has | no | yes | yes |
| `POST library/forget {node}` | drop every video of one machine | no | yes | yes |

A machine that offers videos uses the key it paired with, which counts as a paired phone's here. The three routes that
take a `node` answer 400 without one.

## Playing a film

Each video in the library says `plays`, and when that is `false`, why. The hub decides it from the file's facts.

`POST play {id}` answers `{ticket, urls, until}`. It is a 404 when there is no such video, and a 409 when the video cannot
play (`reason` says why) or when its machine has told the hub no port (`away`).

- **The ticket** is 32 random bytes and opens one file on one machine for 12 hours. The hub keeps only its hash, in
  memory: a hub that restarts ends every ticket, and the TV asks for another. A TV holds eight at most. Forgetting the
  TV, or pairing it again, ends its tickets.
- **The URLs** are `http://<address>:<port>/v/<ticket>`, one for each address the machine last told the hub. A TV that
  reached the hub from a home (private IPv4) address is given the home addresses first, then the tailnet ones, and so is
  one that reached it from the hub's own machine. Any other, over the tailnet, by IPv6 or through a proxy (a request that
  carries `x-forwarded-for`), is given tailnet addresses only.
- **The key is looked at again** once the request has been read: if the TV was forgotten or paired again meanwhile, the
  answer is a 403 and no ticket is made.

The machine that offers the folder listens on one port, 4761 unless `MESH_MEDIA_PORT` says another. A machine that offers
no folder listens on nothing. It listens on IPv4 only, as the addresses it gives are. If the port is
taken, its log says so and the scans go on, but no film plays from it.

- It answers `GET` and `HEAD` of `/v/<ticket>`, whole or a range, and nothing else. Anything else is a 404 with no body.
- It asks the hub what a ticket opens, and asks again every ten minutes while the film plays, so a ticket the hub ends
  stops within ten minutes. If the hub gives no answer then, the film goes on until the ticket's own end. Only the hub's
  own 404, `{error: "no"}`, is a refusal, and it is remembered for a minute. While the hub cannot be reached, is too slow,
  or answers anything else, a ticket not seen before is a 503, which means busy, not refused, and is asked about again the
  next time. Unknown ones are asked about at most 30 times a minute; one over that is a 503 too.
- It serves a file only when its name ends as a video's does, its real place is inside the offered folder, it is a plain
  file, and its size is the one the hub holds. It is sent as `video/quicktime` when its name ends in `.mov`, and as
  `video/mp4` otherwise, since only those two kinds are ever given a ticket.
- It answers 16 requests at once, over 64 connections at most; the next request is a 503. A connection that sends no
  request is closed after ten seconds or a little more, and one whose request is not all there after fifteen. Every refusal
  closes its connection.
- A player that takes nothing for 60 seconds, as one that is paused may, has its answer ended. In the simulator it asked
  again, from where it was, when it went on; that has not been seen on a real Apple TV.
- It asks the disk for two things at once at most. A read that gives nothing for 30 seconds ends its answer, and while the
  folder is not answering, films that are playing from it are ended too and a good ticket is a 503.
- Its log says that a film was asked for, with the first six characters of the ticket and never the whole of it.

The port is open to whoever can reach the machine, on the home network and the tailnet, and gives nothing without a
ticket. The ticket travels over plain http, as the TV's key does to the hub, so this is not safe on an open network.

**To prove on a real Apple TV**, because the simulator cannot show it:

- that Apple TV lets the app and its player open plain http to a tailnet address. If it does not, a TV in another house
  cannot play;
- that HDR10 and Dolby Vision in an MP4 arrive as themselves;
- how Apple's player takes the machine ending an answer nobody has read for 60 seconds, as when it is paused or its buffer
  is full;
- whether macOS asks, on the machine that holds the films, to allow incoming connections.

## Who is in the party

`GET party` answers `{party: {lead, daemons}, most, shown, readable}`. `readable` is `false` when the hub cannot read the
save. `shown` has one entry for each of `party.daemons`, in the
same order: `{personality, name, species, art}`. `art` is a path on the hub, under `/art/`. The picture is
fetched without a key: a request to `/art/` that carries a TV's key is refused. The path ends in `?p=<personality>`, so
that a TV that caches by address does not draw one daemon for another. A daemon
that has evolved on the hub is shown as what it became. `art` is `null` when the hub has no picture of the species, and
`name`, `species` and `art` are all `null` when the save cannot be read.

## Pairing a TV

A TV pairs like any other device, with a code the hub shows, and says that it is a TV:

```
POST /api/pair   {"code": "<the code>", "name": "<the TV's name>", "only": "tv", "device": "<the TV's own id>"}
```

The answer holds its key. Pairing the same TV again replaces the key.

A paired phone can show the code too: `POST /api/daevo/tvs/code` answers `{code, minutes, lan}`, as `POST /api/pair/code`
does on the hub's own machine. That code pairs a TV and nothing else: sent without `"only": "tv"` it is refused as a
wrong code, and stays good for a TV. It is answered on the home network and the tailnet only, never through the relay
or from outside.

## What the backup holds

The household's people and every rating are kept in a space of their own on PRAXIS, so a hub whose backup is on keeps
them at THE VAULT, sealed, and a hub restored with the recovery code has them again, each person with the same id. A
person who was removed stays removed, and what they rated is still kept.

Nothing else of DAEVO is in the backup, and no key is. After a restore:

- each TV is paired again, and its sofa and who is watching start empty;
- each phone is paired again and says again which person it is;
- the library is empty until the machines that offer videos are paired again and have scanned.

The space is also part of what a paired phone keeps in step with the hub, and that includes the people who were removed
and their ratings. No page of the app lists it.

A new hub on which a person has already been named is no longer fresh, even if that person is removed again, so it
refuses a restore from the site; the restore is then done from the command line (`server/src/restore_main.ts`), into a
new database.

What the hub reads back from the space is only what its own routes could have written, and a paired phone, being a member
of the household, could still change or take back a rating by syncing, as it could already rate as anyone. By syncing
it could also add, rename, hide or remove a person, as it could already through the routes; where two people made apart
claim one name or the last of the twelve places, the one made earlier is listed.

## In the companion app

PLACES has a DAEVO card, for a phone or a site that has a hub; a phone hosting alone does not show it. For each paired TV
it shows the daemons on the sofa and lets you bring one, call one back, choose who leads, say who is watching, and forget
the TV. A daemon brought from a device or from another TV's sofa leaves it, and the card says so. Below the TVs, Pair a
TV shows a code and the address to type, at home only, and THE HOUSEHOLD names the people and says which one this phone
is (the hub's own site, which has no phone's key, leaves that out).

It asks the hub when PLACES opens, after each change and on Refresh. Only while a pairing code is showing does it ask
again by itself, every four seconds, for the list of TVs. The card is `app/screens/places/Daevo.tsx`, and what it decides
is `app/state/daevo.ts`. The card headed TV REMOTE, lower on PLACES, is the watch's remote and not part of DAEVO.

## Offering a folder of videos

Any Mac that can be a node of THE MESH can offer a folder to DAEVO. It needs ffprobe, which comes with ffmpeg.

```
MESH_MEDIA_DIR="/the/full/path/to/the/videos" hub/mesh.sh install
```

`install` keeps the setting beside the node's key, so it holds after a restart; on a node already installed it adds the
setting without pairing again. `MESH_MEDIA_EVERY_MIN` sets the minutes between scans (30 if unset, never under 5), and
`MESH_MEDIA_PORT` the port films are played from (4761 if unset, 1024 to 65535). To change any of them by hand, edit
`mesh.env` in `~/Library/Application Support/daemons-mesh/` and run `hub/mesh.sh restart`.
A path edited by hand keeps its quotes: a space in an unquoted path stops the whole node from starting.

Offer the drive's own folder, not a folder that a drive is mounted inside. When such a drive is unplugged and its
folder goes with it, as macOS does under `/Volumes`, its films are let go. Only a folder that stays behind is
protected: while a folder inside the offered one is there and has no video anywhere in it, none of the films the hub
holds from it is let go, and the log says so; delete the folder itself to let them go. Two machines that offer folders need different names,
because a node's id comes from the machine's name.

The node looks at the folder 10 seconds after it starts, then again that many minutes after each scan ends. Its log
(`hub/mesh.sh log`) says what each scan did, or why nothing was sent.

- **Files are read where they lie.** Nothing is copied, moved, renamed or written in the folder, and no video is sent to
  the hub: it goes only to a TV that holds a ticket for it. What is sent to the hub: each file's
  path inside the folder, its size and time, and its facts as ffprobe tells them.
- A file is read once, and again when its size or time changes. A file that could not be read is tried again at
  each scan. A film is let go for being unreadable only when the file has changed and ffprobe itself says it is no
  video; one that ffprobe could not be run on, or was stopped on, keeps what the hub holds. A fact ffprobe does not tell is left empty, and an audio track's lossless mark can be yes, no, or not known.
- Facts are kept until a file changes, or until an update changes how facts are read: each film is then read again at
  the next scan.
- Hidden files and links are passed over, and folders are followed eight deep.
- **A folder that cannot be read, or holds no video at all, never empties the library**: an unplugged drive looks
  like an empty folder.
- No file is read while the node's memory is under pressure.
- **A share that stops answering is left alone.** If the folder does not answer within 30 seconds, or reading one file
  takes over two and a half minutes, the scan ends and nothing is let go. No later scan asks the folder anything until
  that first question is answered. The node's other work goes on.
- If the node runs as a background service and macOS has not let it read the drive, the log says the folder cannot be
  read and nothing changes. This has not yet been tried on an external drive.

To stop offering, take the `MESH_MEDIA_DIR` line out of `mesh.env` and restart. The hub keeps listing what that node had
until it is told to drop it: `POST library/forget {node}`, where `node` is what the node's log gives in brackets as it
starts. The same goes for a node that is renamed.
