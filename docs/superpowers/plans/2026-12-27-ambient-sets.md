# Ambient sets (C-849) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the hub grows a looping ambient set for each (season, month) through twilight and serves it; the app plays it.

**Architecture:** a recipe module (season words, month key) feeds a `SleepTracks` kept on its own shelf; the door
softens the voice on `under: true`; two hub routes; an app module loops the set with a crossfade.

**Tech Stack:** TypeScript (server, Expo app), Python (the door), vitest.

**Spec:** `docs/superpowers/specs/2026-12-27-ambient-sets-design.md`

## Global Constraints

- Every new word a player or user reads is marked DRAFT.
- `psyche/ambient.ts` runs on the phone: no `node:` imports.
- New src files get a row in `LAYOUT.md` (the server test checks it).
- Nothing personal in this public repo.

## Review Focus

- A month a season turns in (December, CONTEXT's June): both sets are asked ahead, and the right one plays each day.
- A restart mid-wait: pieces waiting for the night are asked again (SleepTracks already does; the test pins it for the shelf).
- No set ready yet: `/api/ambient` answers `set: null` and the app plays nothing, without error.
- The app's AMBIENCE meets a sleep session: ambience pauses while sleep sounds play, and comes back after.
- `ensure` called every minute: it asks nothing twice.

---

### Task 1: The recipe and the calendar

**Files:** Create `server/src/psyche/ambient.ts`; test `server/test/ambient.test.ts`.

**Produces:** `type AmbientPart = "bed" | "soundscape" | "hush"`, `AMBIENT_PARTS`;
`setFor(edition: Edition, date: Date): { season: Season; month: number }`;
`ambientRecipe(season: Season, month: number, part: AmbientPart): SleepRecipe` (key `amb-<season>-m<month>-<part>`,
keyscale `Synesthesia.keyscale(Synesthesia.month(month), false)`, bpm 50..64, seconds 300, a seed from the key);
`setsAhead(edition, now, days = 10): {season, month}[]` (distinct, in order).

- [ ] Tests: `setFor("CONTENT", 2026-12-20)` is autumn/12, `2026-12-21` winter/12; CONTEXT's Dec 21 is summer/12;
  `setsAhead("CONTENT", 2026-12-15)` is `[autumn/12, winter/12]`; recipe keys differ by part and season; the keyscale
  is the month's; captions carry no "[" and are under 600 chars.
- [ ] Implement; run `npx vitest run test/ambient.test.ts`; PASS.

### Task 2: The shelf

**Files:** Create `server/src/machine/ambientsets.ts`; test `server/test/ambientsets.test.ts`; LAYOUT.md rows.

**Consumes:** Task 1; `SleepTracks` (its `ask(r, who, false, "twilight")`, `list`, `file`).
**Produces:** `class AmbientSets { constructor(dir, door, lanes, wait?, pollMs?); ensure(edition, now): number /* asked */;
current(edition, now): AmbientSet | null; making(): number; file(id, name): string | null }`,
`type AmbientSet = { season; month; keyscale; today: boolean; pieces: { id; part; seconds? }[] }`.

- [ ] Tests (fake door and lanes as in `sleeptwilight.test.ts`): `ensure` asks 6 pieces mid-December and 0 the second
  time; asked pieces wait in the night lane; `current` is null before any is ready, today's when ready, else the newest
  ready set with `today: false`; the door is posted `under: true`.
- [ ] `SleepTracks.ask` gains `under?: boolean` on the recipe passed through to the door body.
- [ ] Implement; run the two test files and `sleeptwilight`; PASS.

### Task 3: The door's softened voice

**Files:** Modify `seer/sleep-sounds/sleep_sounds.py`, `server/test/sleepdoor.test.ts`.

- [ ] Test: a body with `under: true` makes a piece (the fake gate's wav) and the job reports `under: true`.
- [ ] `under` read from the body; after `loopable`, `softened(dst)`: `equalizer=f=2800:t=q:w=1.2:g=-7,lowpass=f=7500`.
- [ ] Run `npx vitest run test/sleepdoor.test.ts`; PASS.

### Task 4: Routes and the minute check

**Files:** Modify `server/src/api.ts`; test `server/test/ambientroutes.test.ts` if the route helpers allow, else covered by Task 2.

- [ ] `GET /api/ambient` -> `{ set: AmbientSet & { files: Record<id, Record<file, url>> } | null, making }`;
  `GET /api/ambient/track/<id>/<file>`; both readable at the device door (as `/api/sleep`).
- [ ] The minute check calls `ambient.ensure(edition, now)` when the sleep door is set.
- [ ] `npx tsc --noEmit`; the full server suite; PASS.

### Task 5: AMBIENCE in the app

**Files:** Create `app/sound/ambience.ts`, `app/state/ambience.ts` (kept like `state/away.ts`); modify
`screens/settings/Settings.tsx` (a card in GENERAL).

- [ ] `ambience.ts`: `startAmbience()`, `stopAmbience()`; fetches `/api/ambient`, plays the pieces in turn on two
  players, 8 s crossfade, volume 0.25, `mixWithOthers`; pauses while `sleepState().playing`, resumes after.
- [ ] The card: AMBIENCE, Yes / No, "This month's music from the hub, quiet under everything. DRAFT".
- [ ] App `npx tsc --noEmit`; clean.

### Task 6: Ship and test live

- [ ] Commit by path, push, deploy the hub, restart the door; open tickets for the handheld, the watch and the game.
- [ ] Live: set the night window now, let January's... (the current set: winter/12) grow, check the seam and the voice,
  send the pieces; reset the window.
