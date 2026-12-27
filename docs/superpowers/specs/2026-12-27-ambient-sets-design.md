# Ambient sets grown through twilight (C-849)

Approved by the user, 2026-12-26 and 2026-12-27.

## Intent

The user heard SongGeneration's twilight sleep pieces and liked how much ambience and feel they had. The ask: keep sets
of them as background music and soundscapes that change over the year, and play them everywhere.

## Decided

- **The season sets the sound.** The house's own seasons (`server/data/seasons.json`, bible 9.21: winter from Dec 21,
  spring Mar 21, summer Jun 21, autumn Sep 22), one calendar with the game's seasonal forms. They follow the save's
  edition: CONTENT north, CONTEXT south, north when no save is known.
- **The month sets the key**, on the twelve-tone wheel (C-386, `Synesthesia.month`), as sleep pieces do. Three keys a
  season, one key calendar for the house. A month a season turns in has two sets (December: autumn, then winter).
- **The singing stays, under the mix.** SongGeneration sings even with `generation_type: "bgm"`; the piece keeps its
  voice, softened: the door dips the voice's band and rolls off the top, so it reads as texture, not words.
- **Plays everywhere**: the game, the app, the watch. This build does the hub and the app; the handheld, the watch and
  the game in the playground each get a ticket and read the same route.
- **Cultures** (in the ticket's title) is not decided and stays open on C-849.

## Approaches

1. **Reuse SleepTracks** (chosen): an ambient piece is a sleep piece kept on its own shelf (`ambient/`), asked through
   twilight. The door, the night lane, the restart handling, the three files and the file route already exist and were
   tested live on 2026-12-26. New code is only the recipe and the calendar.
2. A new machine beside SleepTracks: the same shape written twice.
3. SongGeneration's `separate` output, mixing the vocal stem under the bed on the hub: the right way to put the voice
   under the mix, but its output format is untested; left for later if the softened mix is not enough.

## Shape

- `server/src/psyche/ambient.ts` (runs on the phone too): `ambientRecipe(season, month, part)` for parts `bed`,
  `soundscape`, `hush`, each with its season's instruments, textures and sound-effect words (DRAFT), the month's key
  (its major), a slow tempo, a fixed seed; and `setFor(edition, date)`: the `{season, month}` playing on that day.
- `server/src/machine/ambientsets.ts`: `AmbientSets` holding a `SleepTracks` on `ambient/`. `ensure(edition, now)` asks,
  through twilight, every part of each set needed from today to ten days on (asked once; kept pieces found by key).
  `current(edition, now)`: today's set if all its parts are ready, else the newest ready set.
- The door takes `under: true`: after the loop is made, a voice-band dip and top roll-off.
- Routes: `GET /api/ambient` (this set: season, month, key, its pieces' files; and what is being made);
  `GET /api/ambient/track/<id>/<file>`. Device-door readable, like `/api/sleep`.
- The hub's minute check calls `ensure` (cheap: nothing is asked twice).
- The app: an AMBIENCE toggle (DRAFT) in the sound settings; on, it loops the current set's pieces, one after another,
  crossfaded, quiet under everything.

## Left to the builder

The exact season words, the toggle's placement, crossfade length, the dip's numbers (checked by ear on the live test).
