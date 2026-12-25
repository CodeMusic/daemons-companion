# One app: the game, the companion and the books (C-186)

*The user, 2026-10-24 to 26: "the phone/tablet is the game, and also is the companion app, and the site/library ... a
unified experience where you can play, bind and send the bound daemons into your phone or device ... and later return
them to the game ... as you read and explore the notes you found in the game -- right from the phone/tablet."
"We will start internals, and test as a full app -- then we can review at a later point if we can make it fully public
or adapt -- but right now, the all in 1 experience is the goal."*

Internal first: built and tested as one app on the user's own iPad and iPhone. Whether it can be
published, and how, is reviewed later. Nothing of Nintendo's is ever in the app either way.

## The one idea: one save, on the device

The game plays in the app and keeps its save in the app's own storage. The companion runs in the app (hosting alone,
C-111: `app/platform/local.ts` runs `server/src/routes.ts` on the device) and reads and writes **that same file**. So everything
the companion already does with a save -- SYNC, a daemon SENT away to the phone or a board, its routines, its
experience, RETURNED to the game -- happens on one file, with no computer and no hub.

The one rule SYNC has always had -- *the game must not be running while the save is written* -- becomes the app's
rhythm, as the playground already does it: **the game pauses** whenever the companion is shown; the companion takes the
game's save memory, SYNCs, and gives it back; **the game restarts from it** (CONTINUE) when it is shown again.

The device's save is the real one. The hub, when paired, keeps a mirror (as the Mac's copy is today) so the boards at
home and the hub's AI see the same daemons.

**The mirror (C-188, the user's choice 2026-10-27).** A paired app that plays the game sends its save after each game
save (`POST /api/save/mirror`); the companion keeps it beside its database as `mirror.sav` -- never the save path the
user set -- and while the mirror is on, everything there reads it and SYNC writes it. A SYNC from the app pauses the game
and waits for its save to cross first; the app takes the mirror back (`GET /api/save/mirror`) before the game goes on,
and when the app opens. The two are known by SHA-1 with the one both last held: the mirror comes back only while the
device's save has not moved since; when only the device's moved, it goes out (C-384); when both moved, the truth
decides -- the companion's by default, the device's set aside in its trail first (C-365, `server/src/game/mirror.ts`).
C-838: a save never goes backwards unasked. The game counts its own saves and keeps its play time; a save lower in
either than the furthest the companion knows is refused (409, `code: "older"`), and a device further on than the
companion's copy keeps its own. GAME then shows both and asks, and the one not chosen stays in the trail. A device with no save is given the furthest one known, never an
older one from SETTINGS. Going back in THE ENGINE ROOM still works, and the count starts again from there.

**Four games, a save each (C-837).** A device holds CONTENT and CONTEXT, each as its release or its testing build
(`app/game/slots.ts` says where each is kept), and GAMES on the title chooses. Each has one save, kept in step on the hub
under its own name. The first time, the app asks which game the one save there was is from; it is copied to that place and
its old file is left as it was. Until then, or with the companion away or older than this, there is one save as before.
The companion follows one release, and only that game is SYNCed. Which one is chosen in
SETTINGS, YOUR GAMES: the game followed until then is SYNCed one last time, and every daemon must be home first. This reverses C-397's one save for every game.
Choosing a save path in SETTINGS ends the mirror.

## The steps, in order

1. **The game in the app (C-187).** The player gives their own FireRed or LeafGreen once (from Files). The app
   checks it against `server/data/patches.json` (SHA-1 and CRC32 of each retail ROM a patch accepts), downloads our BPS
   patch from the release on GitHub, applies it on the device and checks the result against the target's SHA-1; the
   patched ROM stays in the app's storage. It plays with the mGBA core in a web view -- EmulatorJS, as the playground
   does -- with the save read out and written in through the page. A native mGBA later, if the iPad 8 needs the speed
   or the battery (measured first).
2. **One save for both (C-188).** The game's save memory is the companion's `daemons.sav`. Pausing hands it over:
   SYNC, SEND and RETURN, then the game restarts from what was written. The bound daemons reach the widget, TODAY and
   the boards at once.
3. **The iPad as one screen (C-189).** Landscape: the game on one side, the companion on the other -- the NOTEBOOK page
   or the INDEX card of the daemon just met, open beside the game. Portrait and the phone: GAME is one more tab.
4. **The library while you play.** Already in the app and read from the save: the NOTEBOOK, the GUIDE, THE SUBTLE
   LAYER, the full INDEX cards in their colours (C-186's first piece). Each opens the moment the game gives it.
5. **Devices from the app (C-190).** The boards over Bluetooth, as the phone already carries them (C-55); the hub
   when it is there -- paired, its mirror, its AI and its LoRa. Without the hub the app does everything but the AI.
6. **The planner (C-191).** From the game lane's T-453 data: where the save is, what is next, the wild daemons and
   trainers ahead -- everything past the next step hidden until it is reached, and no secrets or hidden books at all.

## What the game lane supplies (DAEMONS T-453)

`patches.json` and `index_cards.json` (in `server/data/`, both landed 2026-10-24); next, for the planner: where each
event happens and in what order, how the maps connect, wild encounters and trainers per map, a level curve.

## Rules it keeps

- **No ROM, no patch bytes and nothing of Nintendo's in the app or this repository.** The player's own ROM is the
  source; the patch is fetched from the release, checked by hash, and applied on the device.
- **Never the user's own save without a copy.** A save brought in from Files (or Delta) is copied into the app; the
  original is left as it was.
- **The game is paused before the save is written**, always.
- `server/src` that `core.ts` or `routes.ts` reaches runs on the phone: no `node:` imports there (only `api.ts`).
