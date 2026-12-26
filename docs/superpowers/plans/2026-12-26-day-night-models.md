# Day and night models (C-843) Implementation Plan

> Native execution (the user, 2026-12-26: "build C-843"). Steps use checkboxes.

**Goal:** the three song methods, their queues, and the night swap on the Tiiny.

**Architecture:** a new hub module `machine/musicsets.ts` holds the two sets, the night window, the method of a request,
the lanes (one song at a time per set) and the swap decision. The minute check (api.ts `checkTalk`) reads which set is
loaded, decides a swap and keeps the set of the moment loaded. `Songs` waits for its lane before asking the music door,
which now takes the Tiiny model to use.

**Spec:** `docs/superpowers/specs/2026-12-26-day-night-models-design.md`

## Global constraints

- Model ids: ACE `ACE-Step/AceStep-XL-Turbo`, SongGeneration `tencent/SongGeneration-v2-large`.
- Settings: `tiiny.keep` (day set, today's), `tiiny.night` (night set), `night.from` "01:00", `night.until` "06:00".
- Methods: `sunlight` (day set), `twilight` (night set), `sung` (shared). Names on screen: SPROUTED BY SUNLIGHT,
  GROWN THROUGH TWILIGHT, SUNG INTO BEING. Every word DRAFT.
- The keeper never loads a model of the other set; nothing loads ACE while SongGeneration runs.
- No new launch agents, nothing installed.

## Review focus

1. A twilight song waiting must never hold sunlight songs behind it (separate lanes).
2. A hub restart while songs wait: they wait again, not fail.
3. A swap that fails half way: the next minute's check sees the set as the device has it and carries on.
4. The night window crossing midnight (from > until) and not crossing it.
5. A twilight song still waiting after the window: made by ACE-Step in the morning.

### Task 1: musicsets.ts
- [ ] Tests `server/test/musicsets.test.ts`: `inNight` (01:00-06:00, and 22:00-06:00 across midnight); `methodOf`
  (explicit kept, none by the hour); `nightSetOf` (ACE swapped for SongGeneration); `loadedSetOf`; `decideSwap`
  (to night only with night work waiting in the window; back when the queue is idle or the window ends);
  `Lanes` (one at a time per set, waiting resolved by `setLoaded`, a demoted waiter made by day).
- [ ] Implement; `swapSet(at, to, from, f)` stops then starts through the gate and waits for running.
- [ ] LAYOUT.md MACHINE row.

### Task 2: the hub's minute check and keeper
- [ ] `checkTalk`: read the loaded set, `decideSwap`, swap (not while swapping), keep the set of the moment; health
  (`readWell`) checks the set of the moment.

### Task 3: songs
- [ ] `Song.method`, `caption`, `keyscale`, state `waiting`; `sing()` waits for its lane, asks the door with `tiiny`
  set, restart puts waiting songs back in their lane. Test in `songs.test.ts`.
- [ ] `/api/sing {method}`; `/api/creations` and `/api/songs` say waiting.

### Task 4: the music door
- [ ] `tiiny` in the make body (whitelisted); SongGeneration's config; no fallback here for it; never load ACE while
  SongGeneration runs.

### Task 5: the app
- [ ] Sing.tsx: the three methods (sung only with PROMPT, through the chat's own singAbout); waiting shown.
- [ ] Hub.tsx: the set loaded and the songs left.

### Task 6: ship
- [ ] Tests, tsc, deploy, a live night swap with one twilight song, swap back; close C-843.
