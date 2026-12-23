# REVERIE -- sleep, meditation, nature and simulated states, each with its own drift (DESIGN)

SLEEP SOUNDS (C-334) grows into REVERIE: one place to make a piece to sink into, of any kind, each with a DOWN DRIFT
under it that is no longer one fixed ramp. Every word a player sees here is DRAFT.

Tickets: **C-505** REVERIE in the app, **C-506** drifts as files and the starter library, **C-507** the site,
**C-508** the hub's bytes; then **C-550** the door, **C-551** the library renamed, **C-552** new drifts, **C-553** a
daemon's sound, **C-554** making one (with its AI), **C-555** the spiralling eyes, **C-562** TWILIGHT.

## The user's choices (2026-11-24, by multiple choice)

| | |
|---|---|
| The name | **REVERIE** -- a waking dream, beside DREAMS and the night. |
| Where drifts are made | **downdrift.daemons.codemusic.ca**, a site of its own: PulseEntrain's Studio carried over, served from roverbyteseer behind the tunnel as the dashboard is, saving to the hub. |
| The simulations | **Named by what they feel like**: a family, TINCTURES, each tincture named for its effect ("a quickening draught", "the long exhale"); the substance it was modelled on only in a private note, never on a screen. |
| What the hub keeps | **Both**: the drift and its music apart, so either can be used again, and a finished render for a device that cannot play a binaural beat (the Ultra's one speaker). *"Keep an eye on space"*: see below. |

## The kinds

A reverie is one of: **SLEEP** (today's sleep sounds), **MEDITATION**, **NATURE** (immersion: rain, wind, surf, a
forest -- PulseEntrain's procedural textures and made pieces), **TINCTURES** (the simulations). More may come; a kind is
a label, a default drift and a default way of making its music, nothing more.

## The drift is a file now

DRIFT DOWN today is one fixed ramp -- 10 Hz, then 6, then 2 -- which is why it always feels the same. A drift becomes
a **PulseEntrain session (`.imed` v2, PulseEntrain `docs/SESSION_FORMAT.md`)**: a timeline of scenes, each with its
beat and carrier, ramped between, with noise beds and textures held forward; its light and stimulation axes are kept
and ignored here. The player picks a premade drift or one made on the site; the phone plays it under the music
(headphones), as DRIFT DOWN does now. The old ramp becomes one drift among many ("THE LONG FALL", DRAFT).

**The starter library** is PulseEntrain's 93 programs (2.3 MB): Pure, Dream Chill, Focus and Energy, Emotions,
Spirituality, Sex and Intimacy and Experimental as they are, and the 36 of Pharmacy renamed as TINCTURES by how they
feel. PulseEntrain is the user's own; it is carried over, not re-derived.

## The door: you, or a daemon (C-550; the user, 2026-11-24)

REVERIE opens on a question with no words: your own sprite (the monkey) above, a few daemons' sprites, chosen at random,
overlaid below. The choice has no labels; hovering (a long press on the phone) shows a phrase that says what it is.

| yours | a daemon's | |
|---|---|---|
| SLEEP | **SUSPEND** | falling asleep; for a daemon, its state held while it rests |
| MEDITATION | **DEFRAG** | stillness; for a daemon, its fragments gathered quietly back into order |
| NATURE | **SANDBOX** | immersion in the world; for a daemon, an open world safe to wander |
| TINCTURES | **DEV CONSOLE** | a state taken on for a while; for a daemon, its own settings changed by hand |

A daemon's drifts sound like a machine (C-553, low priority): square-wave tones, modulated and glitching; isochronic
glitch pulses at a rate; and the binaural beat wavering -- the beat, the carrier or both -- by a set amount (at most the
beat) over a set period.

## The library, sorted and renamed (C-551; the user, 2026-11-24, by multiple choice)

PulseEntrain's 93 are the reference library -- "training data from an alpha project" -- and every one is renamed:

- **SLEEP**: Dream Chill, and Pure's delta and theta.
- **MEDITATION**: the rest of Pure, Spirituality and Emotions (the Emotions set was made by a local AI: renamed, and its
  artwork generated).
- **TINCTURES**: Pharmacy, Focus and Energy, Sex and Intimacy and Experimental.
- **NATURE**: none yet; C-552 makes its first.

Every name trademark-safe and none a drug's name or near one. A TINCTURE is still a physical thing, so it is named for
its effect, with a very subtle nod to what it was -- and otherwise with some fun. Each is checked against what is known of
its bands and tweaked where that helps. All of it is reviewed on a private picking page. **The phone carries 3 of each
kind; the hub keeps the whole library.** C-552 then makes four new drifts for each kind, yours and a daemon's.

## Making one, in the app

REVERIE (where SLEEP SOUNDS is now): choose a kind, then a drift (premade, the site's, or the kind's default), then the
music -- a piece already on the hub, one made now from the daemon's context (sleep sounds' recipe, widened per kind), or
none. Play it; keep it. The watch plays a reverie's render from its card, as it plays sleep sounds now.

**Making one** (C-554), as SING does: yours or a daemon's, the daemon it is made by, an optional prompt for the sound and
one for the style. Its AI (the user: "u can choose as many or few options"; chosen, DRAFT): THE MIND writes a drift
from the sound prompt (a `.imed` v2 file, checked before it is kept); the music from the style prompt and the daemon's
context, on ACE-Step; its name and hover line in the chosen daemon's voice; its cover by THE EASEL. Each falls back
when no mind answers.

**TWILIGHT** (C-562; every number and word DRAFT) is THE TWILIGHT GATE begun from where your mind is. Before it plays it
asks: you tap, from memory, the beat of a song one of your daemons sings. In step with the song, it begins at 12 Hz, where
alpha meets beta; quicker, higher, to 18 Hz for a quarter faster or more; slower, lower, to 9 Hz for a quarter slower.
Every other beat, or two a beat, counts as in step. Or your latest heart rate, on an iPhone whose Health has one from the
last half hour (50 a minute or fewer is 9 Hz, 100 or more is 18 Hz; read when you press for it, never sent to the hub or
kept). Or skip, and it is the gate itself, from 10 Hz. Then the gate's ratchet: down two, up one, to 7 Hz; slowly to 4;
back to 7 a while; home to 10. From high up its steps are shorter, so it always ends in the thirty minutes. The song's own
tempo is told, and can be heard, only after the tapping. What was found lasts an hour, on that phone. From the same page a
mind can write one that begins there; where none answers, TWILIGHT itself is chosen. The NOVA's light stays under its own
ceiling whatever the drift begins at. It chooses a beginning; it measures nothing about anyone's health. The arithmetic is
`server/src/psyche/twilight.ts`, the page `app/damagotchi/Twilight.tsx`.

**While it plays** (C-555): the daemon chosen for it is on screen, a spiral turning in each eye, outlined in black and
filled in its kind's colour -- counterclockwise while the beat falls (winding down), clockwise while it rises, as fast
as the beat.

## The site: downdrift.daemons.codemusic.ca

PulseEntrain's Studio, carried over: the scene timeline, each scene's beat and carrier, the beds. A music track is
chosen from the hub's library or made there with the same code the app asks. Saved to the hub as a drift, and -- if
asked -- as a finished render.

## Space

The hub keeps everything (28 GB, 24 free on 2026-11-24). roverbyteseer runs the site and the music maker but **keeps
nothing** once the hub has fetched a piece, as sleep sounds already does (27 GB free there; the user does not want it
filling). Drifts are kilobytes; music and renders are the cost: a render is made on asking, not by default; the hub
counts REVERIE's bytes in THE ENGINE ROOM; past a limit the oldest unplayed renders go first (their drift and music are
kept, so a render can always be made again). If space becomes a problem, the hub's part is reviewed with the user.

## OPEN

- Whether a TINCTURE's strength (PulseEntrain's `strength`) is shown, and how.
- Whether the Ultra's render keeps a mono trace of the drift (an amplitude pulse at the beat) or only the music.
