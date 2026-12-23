# THE HOARD

*DRAFT, every word. THE HOARD is built and on the hub; it has not yet been tried on a phone by its first household.*

**THE HOARD** is the household's own storage: a cloud of your own, kept on your own machines. It is to files what
[THE MIND](The-hub-and-its-AI#the-mind-c-307) is to thought. The hub, and any computer you choose, each offer some
room; a file put in is kept there, belongs to whoever put it in, and is shared only as they say. Nothing is kept on
anyone else's computers.

It is in the app's **PLACES**, on THE HOARD's card (**OPEN THE HOARD ›**), and in THE ENGINE ROOM for whoever looks after
the house. A phone on its own has no HOARD: pair it with a companion first. The design, for anyone building on it, is
[docs/HOARD.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/HOARD.md).

- [In the app](#in-the-app)
- [Who may read a file](#who-may-read-a-file)
- [What the house's mind makes of a file](#what-the-houses-mind-makes-of-a-file)
- [Offering a drive](#offering-a-drive)
- [Where a file comes from](#where-a-file-comes-from)
- [In THE ENGINE ROOM](#in-the-engine-room)
- [Coming](#coming)

## In the app

THE HOARD's page has **FILES** (**MINE** and **SHARED WITH ME**), **JOBS** and **CREATIONS**.

- **PUT A FILE IN** -- choose a file from the phone's Files or photos, or from the computer the site is open on. A
  **COPY** is a backup, and the device keeps its own; a **MOVE** lets go of it on the device, only once the hub's hash
  of what arrived matches the device's own.
- **Opening one** -- a picture is shown, audio and video play, a text is shown; a long one shows its first part.
  **SAVE OR SHARE THE ORIGINAL** hands over the file itself, exactly as it went in.
- **SETTINGS, THE HOARD** -- **WHEN THIS PHONE SENDS A FILE** (**ANY TIME**, **ONLY ON WI-FI**, **ONLY PLUGGED IN**, or
  **WI-FI AND PLUGGED IN**; a file held back waits in FILES with **SEND IT NOW**), and who **A NEW FILE IS SHARED WITH**
  unless you say otherwise.

## Who may read a file

As a file goes in, its owner says who it is shared with, and for how long:

| who | for how long |
|---|---|
| **ONLY YOU** | -- |
| **THE HOUSEHOLD** | **ALWAYS**; **A LIMITED TIME** (days, hours or minutes); or **UNTIL THEY HAVE DOWNLOADED IT** |
| **A FRIEND** -- a link that opens that one file | the same |

The hub alone decides who may read what:

- the **owner** always reads it; the household while a household share lasts; a link's holder while a friend share
  lasts;
- when a share **ends**, the file is not removed: it is its owner's alone again;
- **until downloaded** ends the share at the first whole download by someone else;
- **only its owner** changes who it is shared with (a friend's link is made again, and the old one stops opening it) or
  removes it -- from every machine that holds it, for good;
- a **PROTECTED** file is never removed to make room.

A friend's link works wherever the hub can be reached: the home network and the tailnet today.

## What the house's mind makes of a file

Made by the hub **one at a time**, in the order asked, and shown in **JOBS** (**STOP**, **TRY AGAIN**). A finished one is
a creation, in **CREATIONS**, its asker's alone until they share it.

| | what happens |
|---|---|
| **READ IT ALOUD** | a text read aloud and kept: in **ITS OWN VOICE** (one cast from the text), **YOUR DAEMON**'s, or a daemon you **PICK** |
| **MAKE IT SPEAK** | a picture looked at by the house's own seeing model, given something to say and a voice that sounds the way it looks, and made into a video whose mouth moves with it |
| **MAKE A MAGIC VIDEO** | pictures in the order you tap them, each saying what **IT DECIDES**, **YOUR WORDS**, or **A DAEMON**'s; **ITS MUSIC** none, music under the voices, or **A SONG** |
| **ASK** | a picture, a recording, a text or a creation asked something, typed or with **HOLD TO ASK ALOUD**; it answers as itself, aloud |

A picture is only ever shown to the house's own models.

## Offering a drive

THE HOARD has as much room as the household's machines offer it. Each offer is a drive or a folder, the most it will
share, and one of two kinds:

| | what it does |
|---|---|
| **EXTEND** | adds its room: a 1 TB hoard and a new 1 TB offer make 2 TB |
| **REPLICA** | adds no room, and keeps a copy of everything, so a file can still be reached while another machine is off |

A file is kept whole on one EXTEND (the one with the most room, one at home before one away) and on every REPLICA.
THE HOARD keeps to a folder of its own, `daemons-hoard`, inside the one chosen, and never reads, counts or removes
anything else there.

**The hub's own drive** -- in [THE ENGINE ROOM](The-hub-and-its-AI#the-engine-room-c-330), THE HOARD, **THE HUB'S OWN
OFFER**: a folder on a drive plugged into the hub, the most it may use, EXTEND or REPLICA.

**Any other computer** -- install [DAEMONS Server](https://github.com/CodeMusic/daemons-server) on it, pair it from its
dashboard's CIRCLES with a code from THE ENGINE ROOM, and on its **THE HOARD** card choose the drive or folder, the size,
EXTEND or REPLICA, and its **WHEN** (any time, only on Wi-Fi, only while plugged in). Its door, which hands a file only
to a ticket the hub signed, listens on port **4772** while the offer is on; the first time, the computer's firewall may
ask whether to let it. Its [wiki](https://github.com/CodeMusic/daemons-server/wiki/Offering-storage) has the rest.

**Taking an offer back** drains it first: the machine holds on, its door open, until every file it held is held
elsewhere, then lets go.

## Where a file comes from

A file you open comes from whichever machine would bring it to you soonest -- weighing how near it is, its internet's
upload speed, Ethernet or Wi-Fi, how busy it is, its ping, and how its last deliveries went -- and the hub's own copy,
or the hub passing on another's, when nothing nearer can. After each download the app says how it went, and the
machine's measured speed changes with it.

## In THE ENGINE ROOM

**`/admin/#hoard`**: how much is used, and whether every file is held, and held twice; each machine, its kind, its room,
whether it is here; the hub's own offer; **WHEN IT IS FULL** -- **BY HAND** (a new file is refused) or **THE OLDEST
FIRST** (only as many as the new file needs, with a dry run first; a PROTECTED file never goes); every file with its
owner and share, PROTECT and delete; and its **keepers**. A keeper sees that a file is there, never what is in it.

## Coming

Decided, not yet built:

- **Your hoard and the household's** -- each member keeps a hoard of their own beside the household's, and anything can
  be copied or moved between them.
- **Daemons in THE HOARD** -- one put in the household's hoard leaves your game, as a real trade does; anyone at home can
  bring it into theirs.
- **FIND MY DAEMON** -- a map of where each daemon is now. Only its owner sees it, unless they show the household.
- **Every device** -- THE HOARD on the site and on each device, as its hardware allows.
- **Friends by invite code** -- entered once, a lasting friend you can share with, until you take it back.
- **A site of your own** -- a household's things, or a chosen few, made into a site with its own way in.
- **THE PEOPLE in your pictures** -- where a computer of the household has a face reader, the hub can tell which
  faces are one person across the pictures you may read, and a speaking picture's mouth is placed by its face. The hub's
  half is built; its page, and a reader switched on, are to come. A face is only ever read on the household's own
  machines.
- **A cloud provider**, later, as one more kind of offer: paid, never automatic, only for what its owner sends there.

THE HOARD is the one name for all of it.
