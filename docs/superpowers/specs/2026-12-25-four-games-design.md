# Four games, four saves (C-837)

*Approved by the user, 2026-12-25, for every device. Its first step is C-838; the plan is
`docs/superpowers/plans/2026-12-25-four-games.md`.*

## What it is for

The user, 2026-12-25: with both ROMs owned, a device should hold **both editions**, each as its **release** or its
**testing build**, and each of the four should have **one save** that is kept in step through the hub on every device.

| | Release | Testing |
|---|---|---|
| **CONTENT** (from FireRed) | `content` | `content-testing` |
| **CONTEXT** (from LeafGreen) | `context` | `context-testing` |

These are the Cardputer Zero's own keys (C-395), used everywhere. **This reverses C-397** (one save for every game,
2026-11-17) for the app, the hub and the Zero.

**Done looks like this:** CONTENT is saved on the Retroid, and CONTINUE on the iPhone goes on from there. CONTEXT, played
in between on either one, has not touched it. An hour in a testing build changes nothing in either adventure.

**Not in this:** more than one save for the same game, several people's games on one hub, trading between one's own two
games, or a computer's own emulator save becoming one of the four.

**It has failed if** a save is ever replaced without the player being told, or a testing daemon reaches a real adventure.

## What the player sees

GAME opens on its title as now. A new row there, GAMES, lists what this device can play:

```
  GAMES
  > CONTENT            4:12   3 marks   THE COMPANION'S GAME
    CONTEXT            0:52   1 mark
    CONTENT  testing   0:20   8 marks
    CONTEXT  testing   not made yet
    ADD A ROM
```

- Picking a game makes it this device's game, and PLAY opens it. Each device remembers its own choice, so the iPhone can
  be on CONTENT while the Retroid is on CONTEXT.
- ADD A ROM takes FireRed or LeafGreen as today, and **adds** that edition instead of replacing the other.
- A testing build appears once its edition's ROM is here and a paired hub has the testing patches, as today.
- An empty game starts new. A testing game also offers START FROM A COPY of its edition's release save. The copy goes
  one way only.
- Every word is DRAFT.

## The game the companion follows

The daemons you carry come out of one save (C-22). That stays: **the companion follows one game at a time.** The followed
game is chosen in YOUR SAVES, and it is always a release.

- **All four games' saves are mirrored. Only the followed one is SYNCed:** SEND, RETURN, experience, the CASINO's coins,
  trades and gifts. A daemon SENT from another game waits in that game, and the app says so.
- **It goes by the game's key, not only by the trainer.** A testing save begun as a copy has the same trainer and IDs as
  the real one, so today's check on name and IDs would accept it.
- **Changing it:** every daemon out must be home first, and one last SYNC settles the old game. If either cannot be done,
  nothing changes and the app says what is still out.
- **What changes with it:** the party, the INDEX and its edition's voice, and the season where it is set to follow the
  edition. **What does not:** goals, the day, chats and bonds, which are the player's.

## Approaches

1. **A place for each game on the hub and the device, one of them followed (recommended).** Keeps the mirror, the trail and
   SYNC as they are, each given a key. Older apps keep working, because a request without a key means the followed game.
2. **One mirror, switched between games.** The smallest change, using YOUR SAVES as it is. But choosing CONTEXT on the
   Retroid would switch the iPhone too, and an unsent save on one device could land in the wrong game.
3. **A whole companion for each game**, with its own goals, daemons and chats. The cleanest separation, but it splits the
   player's life four ways, which is not what was asked.

## How it works

**On the device** (`app/game/rom.ts`, `app/game/save.ts`)

- `game/<key>.gba` and `<key>.json` for each game made; the player's originals kept once per edition; `saves/<key>.sav`;
  the last agreed copy and KEEP IT's answer kept per key; and which key is playing. All four with both originals are about
  100 MB.
- Hosting alone (`app/platform/local.ts`) reads the followed game's save.
- The emulator's page is given the key's own ROM and name, so its own storage never mixes two games.

**On the hub** (`server/src/api.ts`, `server/src/game/saves.ts`, `savehistory.ts`)

- One mirror per key, in a folder beside the database. `savePathOf` gives the followed game's.
- `/api/save/games/<key>` reads and writes one game's save, as `/api/save/mirror` does the one save. An address of its own, so a companion older than this answers "not found" and can never file one game's save as another's. `/api/save/mirror` stays for an app older than this: once the one save has its place, it means the game it was placed in.
- Each game remembers whose it is from its first save. A different trainer's save is refused with a 409, as now, and the
  player may KEEP IT or, asked plainly, start that game over.
- The trail records the key and **prunes each game separately**. Today it keeps the newest 400 moves of everything, so a
  long testing session could push out a real adventure's history.
- The hub's edition comes from the followed game, instead of only from its config.
- What is counted once for the companion and written into a save (the CASINO, the house's take, companions met) is kept
  per game, so a newly followed game is not handed another game's history.

## Never backwards without asking

Found on 2026-12-25: a newly paired device was given an older save than the newest one the hub had in its trail, and its
next game save became the hub's copy. Nothing was lost, because the trail had both, but nobody was told.

- A Gen 3 save counts its own saves. **When a save arrives with a lower count than the newest the hub has for that game,
  the hub refuses it and the device asks**, showing both: play time, place and when.
- A device with no save for a game is offered the **newest** save the hub knows for it, never the one from SETTINGS when a
  newer one exists.
- Going back on purpose (THE ENGINE ROOM, SAVES) still works, and starts the count again from there.
- **This part is worth building first, on its own.** It protects today's single save too. Why the hub gave the older save
  is to be found and tested before it is fixed.

## Moving over from one save

1. The first time the new version opens, it asks which of the four today's save belongs to. **It never guesses.**
2. The save is **copied** there, and the old file is left where it is.
3. The other three start empty. If the answer is a release, the companion goes on following it. If it is a testing game,
   daemons that are out come home first, and then a release is chosen.
4. The ROM a device already holds becomes that key's game, as the Zero's `moveOnce` does.
5. A device not updated yet goes on with the followed game only. The same-trainer check still protects the others.

## Order of work

Each step is of use on its own, and each has its own pull request.

1. **Never backwards without asking**, for today's one save.
2. **The hub**: a mirror and a trail per game, with older apps working unchanged.
3. **The app**: several games held, GAMES, a save each, and moving over. iPhone, iPad and Android handhelds together.
4. **Changing the followed game.**
5. **The Cardputer Zero**, which already holds four games and needs their saves apart again.

## Checks

- Two devices, two games, played in turn and offline: each save ends where it was last played.
- An older app against the new hub, and the new app against an older hub (which then offers one save, as today).
- A testing copy with the same trainer cannot SYNC, trade or bring a daemon home.
- An older save is refused, in both directions, and accepted when going back on purpose.
- 500 testing saves leave a release's trail whole.
- Changing the followed game with a daemon out is refused.
- All on copies and a scratch companion, never the user's own save.

## For the user to decide

1. **Which of the four is today's save?** Asked by the app when it moves over, so it does not hold up the work.
2. **May the companion follow a testing game?** Recommended: no.
3. **Should a testing game offer to start from a copy of the real save?** Recommended: yes, one way.
