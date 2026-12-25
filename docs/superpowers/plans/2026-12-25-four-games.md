# Four Games, Four Saves Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every device holds up to four games, each with one save kept in step through the hub, and the companion follows one release game.

**Architecture:** A game is named by a key. The hub keeps a mirror per key and one setting for the followed key; a request with no key means the followed game, so older apps are unchanged. The device keeps a ROM, a save and an agreed SHA-1 per key.

**Tech Stack:** TypeScript (Node 22 server, Expo SDK 57 app), vitest, C++ for the Cardputer Zero.

**Spec:** `docs/superpowers/specs/2026-12-25-four-games-design.md`

## Global Constraints

- Keys, exactly: `content`, `content-testing`, `context`, `context-testing`.
- The followed game is always a release: `content` or `context`.
- Never write the user's own save; tests use synthetic saves and a temporary folder.
- Code the phone runs has no `node:` import (`server/src/game/games.ts`, `mirror.ts`).
- An older app against the new hub, and the new app against an older hub, behave as today with one save.
- Every new player-facing word is DRAFT. Nothing personal in the repository.
- Nothing is deleted in moving over: today's save file is copied and left where it is.
- Each task is its own branch and pull request, merged by the user.

## Review Focus

- A device moves over while offline: it keeps playing its one save and is asked once the hub answers (Task 3).
- Two devices answer "which game is this save?" differently: the first answer stands, the second is told (Task 2).
- A testing save begun as a copy shares its trainer and IDs with the real one: it never SYNCs (Tasks 2 and 4).
- The app is closed halfway through changing game: the save written is the one of the ROM that was running (Task 3).
- The followed game has no save yet: TODAY and the INDEX say so instead of failing (Task 4).

---

### Task 1: Never backwards without asking (C-838)

Built: branch `older-save-c838`. Produces `savePoint(bytes)`, `behind(a, b)` in `server/src/game/mirror.ts`, `furthest(cfg, game)` in `savehistory.ts`, and `chosen: true` on `POST /api/save/mirror`.

### Task 2: The hub keeps a save per game

**Files:**
- Create: `server/src/game/games.ts`
- Modify: `server/src/api.ts` (mirror functions and `/api/save/mirror`, `/api/saves*` routes), `server/src/game/savehistory.ts`
- Test: `server/test/four_games.test.ts`

**Interfaces:**
- Produces: `type GameId = "content" | "content-testing" | "context" | "context-testing"`; `gameId4(edition, testing): GameId`; `isGame(x): x is GameId`; `editionOf(g): "CONTENT" | "CONTEXT"`; `isTesting(g): boolean`.
- Produces: `GET /api/save/games` → `{ placed: boolean, followed: GameId | null, games: { game, name, playTime, marks, place, at, sha1 }[] }`; `POST /api/save/games/place { game, follow? }`; `game` on both `/api/save/mirror` calls (query on GET, body on POST).
- `SaveEvent` gains `slot?: GameId`; `furthest(cfg, game, slot?)`.

- [ ] **Step 1: Write the failing tests**, one per line:
  - with no key, before placing, both mirror calls behave as in `mirror.test.ts`
  - `place {game: "context"}` copies the current save to `games/context.sav`, follows it, and leaves `mirror.sav` byte-identical
  - a second `place` with another key answers 409 and names the first
  - `POST` to `content` then `GET` of `context` returns context's save unchanged
  - `POST` with no key after placing lands in the followed game
  - a different trainer's save into a filled slot is 409; `{ startOver: true }` replaces it, the old one in the trail
  - a new trainer's save into an empty slot is 200
  - `place {game: "content-testing"}` without a release in `follow` is 400
  - 500 saves to `content-testing` leave every `content` event in the trail
  - a `content-testing` save behind `content`'s is not refused, and `content`'s furthest ignores it
- [ ] **Step 2: Run them**: `npx vitest run test/four_games.test.ts`. Expected: FAIL, no such route.
- [ ] **Step 3: Implement.** Files at `games/<key>.sav` beside the database; settings `save.follow` and `save.placed`. `mirrorPath(cfg, store, game?)` gives `mirror.sav` until placed. The trail prunes to `KEEP` per slot, events with no slot counting as one.
- [ ] **Step 4: Run the whole server suite and `npx tsc --noEmit`.** Expected: no failures.
- [ ] **Step 5: Commit** as `C-837: the hub keeps a save per game`.

### Task 3: The app holds several games

**Files:**
- Modify: `app/game/rom.ts`, `app/game/save.ts`, `app/game/page.ts`, `app/platform/local.ts`, `app/screens/game/Game.tsx`, `app/screens/game/GameTitle.tsx`
- Create: `app/screens/game/Games.tsx`
- Test: `server/test/four_games_app.test.ts` (the app's code as devices, as `two_saves_app.test.ts` does)

**Interfaces:**
- Consumes: Task 2's routes and `GameId`.
- Produces: `heldGames(): Game[]`, `playingKey(): GameId | null`, `choosePlaying(g: GameId)`, `saveFile(g?: GameId)`, `agreed(g?)`, `moveOnce(answer?: GameId)`.

- [ ] **Step 1: Write the failing tests:**
  - adding LeafGreen when FireRed is held keeps both
  - two devices play `content` and `context` in turn, one offline; each save ends where it was last played
  - `moveOnce` keeps `daemons.sav` and copies it to the answered key; a crash after the copy and before the mark repeats safely
  - a hub without `/api/save/games` leaves the app on its one save
  - changing game while one runs writes the running game's save to its own key
  - START FROM A COPY fills only an empty testing slot
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**, with GAMES on the title and the one question at moving over. Each game's page is given its own ROM name so EmulatorJS's own storage is apart.
- [ ] **Step 4: Run the server suite and both type checks**, then look at GAMES in the Android emulator and the iOS Simulator.
- [ ] **Step 5: Commit** as `C-837: several games on one device`.

### Task 4: Changing the followed game

**Files:**
- Modify: `server/src/core.ts` (`sync`), `server/src/game/casino.ts`, `server/src/shared/store.ts` (`married`, `marry`), `server/src/api.ts`, `app/screens/settings/Saves.tsx`
- Test: `server/test/follow.test.ts`

**Interfaces:**
- Produces: `POST /api/save/games/follow { game }`; `store.married(game?)`; settings `met.applied`, `casino.applied`, `casino.clamp`, `casino.house.written` read and written per followed game, the present values staying with today's game.

- [ ] **Step 1: Write the failing tests:**
  - a testing key is 400; an empty release is 409
  - with a daemon out it is 409 and names the daemon; with all home it is 200
  - changing there and back gives neither game coins, meetings or experience twice
  - `hostOf` gives the followed game's edition
  - a SYNC with a testing save of the same trainer changes neither save
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** A newly followed game's counters start at the present, never at zero.
- [ ] **Step 4: Run the server suite and both type checks.** Expected: no failures.
- [ ] **Step 5: Commit** as `C-837: the game the companion follows`.

### Task 5: The Cardputer Zero

**Files:**
- Modify: `firmware/pizero/src/game/rom.cpp`, `src/hub/mirror.cpp`, `src/hub/mirror.h`, `src/pages/home.cpp`, `src/pages/play.cpp`, `docs/CARDPUTERZERO.md`
- Test: `firmware/pizero/test/tests.cpp`

- [ ] **Step 1: Write the failing checks:** `savePath()` is `saves/<key>.sav` for the game playing; the C-395 saves still in `saves/` are never overwritten in moving over.
- [ ] **Step 2: Implement**, sending `game` with each mirror call, and HOME asking C-838's question.
- [ ] **Step 3: Run `./build.sh window`.** Expected: `checks: all passed`.
- [ ] **Step 4: Commit** as `C-837: the Zero's four saves`.
