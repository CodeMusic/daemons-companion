# Day and night models on the Tiiny (C-843)

Approved in conversation, 2026-12-26. Short design: no plan written yet.

## Why

On 2026-12-22 the same song was made by both of the Tiiny's music models:

| | ACE-Step XL Turbo | SongGeneration v2 large |
|---|---|---|
| Work per second of song | about 0.8 s (60 s for 75 s) | about 4 s (198 s for 48.6 s) |
| Beside the thinker, ear and voice | yes, all four stay loaded | no, ACE-Step has to be unloaded |
| Length asked for | kept | ignored: set by the lyrics |
| Sound | very good | preferred by the user |

SongGeneration sounds better and ACE-Step is the practical one. So: **content can sprout now or grow overnight.**
Anything asked for now is made by the models loaded at that hour. Work nobody is waiting on can be queued for the
night, when SongGeneration is loaded in ACE-Step's place.

## Three paths for music

| Path | Models | When | What it is for | Sound |
|---|---|---|---|---|
| **Sprout now** (day set) | ACE-Step XL Turbo | any request made now, by day | songs and sleep pieces you wait for; a custom track asked for now | very good, fast |
| **Grow overnight** (night set) | SongGeneration v2 large | the night queue, and requests made during the night window | dream-space songs, tonight's sleep piece, anything marked to grow overnight | best, about five times slower |
| **In its own voice** (both sets) | the voice designer, plus tuning at the singing door | any hour, the same way | a daemon singing on its own tune: SUNG INTO BEING, the songbook, a new lyric to its own melody | its own voice on its own notes; a tuned speaking voice, not a trained singer |

The first two are the same kind of thing: a music model writes the arrangement and sings in its own singer's voice.
Which one makes a piece depends on the hour and the mark. The third is a different kind: the daemon's tune is note
data (DAEMONS `tools/gensongs.py`), its words are said once by the voice designer in its own voice recipe, then cut
into syllables, tuned onto its notes and laid in time (`seer/singing`, C-710). The voice designer is in both sets, so
this path is the same day and night, and the swap never touches it. It exists because a music model can sing neither
in the daemon's voice nor on its melody: here, *who* sings matters more than how well.

## Goals

- **Two sets of models**, named and kept in the hub's settings:
  - *day*: `Qwen/Qwen3.6-35B-A3B`, `Qwen/Qwen3-ASR-1.7B`, `Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign`,
    `ACE-Step/AceStep-XL-Turbo` (today's `KEEP`, about 91% of the NPU);
  - *night*: the same, with `tencent/SongGeneration-v2-large` in place of ACE-Step (about 84%). The ear stays loaded,
    so talking to the daemon at night still works.
- **Day is the default.** A request with no mark is made now, by what is loaded now: ACE-Step by day, SongGeneration
  if it is asked for during the night window (slower, but nothing is swapped to serve it).
- **"Grow overnight" is a choice** on any request that makes music: it goes into the night queue instead.
- **Work already made at night joins the queue by itself**: tonight's sleep piece and the dream-space songs.
- **The queue drives the night, not the clock.** At the window's start (setting `night.from`, default 01:00) the hub
  looks at the queue. With music work waiting, it unloads ACE-Step, loads SongGeneration and works the queue in turn.
  With none, the day set stays as it is. When the queue empties, or at `night.until` (default 06:00) at the latest, it
  swaps back.
- **THE HUB card** says which set is loaded and what is left: "night: 3 songs left". DRAFT.

## Non-goals

- **The third path is not touched** (above). Its takes are recorded once and kept (`~/.cache/daemons/singsong/shelf`,
  and DAEMONS `audio/sung-kept/`); a new lyric to a daemon's own tune is sung the same way. (A daemon singing over a
  full arrangement grown overnight would be a new feature.)
- No new launch agents and nothing on the Tiiny beyond loading and unloading the user's own models through the gate.
- No fixed night set loaded on empty nights: a swap costs minutes and the day set's warm cache.

## Anti-goals

- Never fight the keeper. Today `tiinykeep.ts` reloads any model in `KEEP` that a call finds gone: left alone it would
  load ACE-Step back over SongGeneration. It must keep **the set of the moment**.
- Never leave the Tiiny without a music model in the morning: the swap back happens even if a night job failed.
- Never hold a live request (talk, voice, a song asked for now) behind the queue.

## How (decided)

- **The keeper keeps the set of the moment.** `KEEP` becomes `keepNow()`: the day set, or the night set while a night is
  running. `tiiny.keep` still overrides the day set; a new `tiiny.night` holds the night set.
- **The swap goes through the gate**: `/tiiny/models/<id>/stop`, then `/start`, as the keeper already loads. It is told
  to the hub's ledger.
- **The queue is the hub's**: an item names the work (a sleep piece, a dream song, a song asked to grow overnight), its
  request, and `when: "now" | "night"`. Items are made through the music door with `model` set to SongGeneration. A
  night item not made by `night.until` is made by ACE-Step in the morning, so nothing asked for is lost.
- **SongGeneration's call** is the gate's `/v1/music/generate` with `{"model": "tencent/SongGeneration-v2-large",
  "config": {lyrics, caption, seconds_total}}`; it answers with `audio_data` (a base64 WAV), not a file to fetch.

## Left to the builder

- Where the "grow overnight" mark shows in the app (a toggle on THE DAEMON SINGS and on a sleep piece asked for by hand).
- Whether SongGeneration makes an instrumental sleep piece that loops cleanly. **Not tested**: if it cannot, sleep pieces
  stay on ACE-Step and only songs with words go into the night queue.
- Which code makes the dream-space songs today, so they can be queued (sleep pieces: `machine/sleeptracks.ts`; songs:
  `machine/songs.ts`).
- What the music door does when a day request arrives during a swap (today it falls back to roverbyteseer's own ACE-Step).
