# THE WIDGET'S SITES, ITS SETTINGS, THE LOCK SCREEN AND TALK (C-739)

*The user, 2026-12-04, then their answers to a round of multiple choice the same day. Every word a player reads is DRAFT.*

## Why

Sites can already be opened inside the app, and the user likes how seamless that is. They also want it to stay
manageable. So the home-screen widget becomes the way in: four sites you choose, one tap each, each one opening as if it
were its own app. The DAEMON tab gets quieter (its numbers folded away) and gains one place, a gear, where the widget and
the lock screen are set up. The daemon can also be talked to straight from the lock screen, and the conversation carries on.

## What the user decided

- **DAEMON tab.** The care numbers (MOOD, REST, FED, the meals: `CareStats` in `damagotchi/CareStats.tsx`) start
  **collapsed**, behind a SHOW button that turns into HIDE.
- **A gear at the upper right, above the daemon**, opens **WIDGET SETTINGS** (a modal):
  - **SLEEP FROM**: the hour the widget's LEARN key turns into SLEEP. It is 18:00 today (`DUSK_HOUR`).
  - **THE FOURTH KEY**: JOURNEY by default, or any other place in the app. The list comes from one registry, so it
    stays current as places are added.
  - **THE FOUR SITES**: four dropdowns. A site chosen in one is removed from the other three, so no site can sit on two
    keys.
  - **HOME GOES TO**: the tab the site pane's home button opens. TODAY by default.
  - **LOCK SCREEN**: the first and second lock-screen keys, each set to a tab or a site, or NONE. A choice made for one
    is removed from the other.
  - **TALK ON THE LOCK SCREEN (BETA)**: offered only on iOS 18 and later. Off by default.
  - **SOUND EFFECTS**: the new jingles, on or off.
- **The app's own SETTINGS has the same SOUND EFFECTS switch** (one setting, shown in both places). The care jingles,
  music and speech are untouched and always play. To silence them you mute the phone.
- **The widget's SITES / CARE.** A small button at the top of the widget reads SITES. Pressing it turns the four bottom
  keys into the four chosen sites, and the button then reads CARE; pressing CARE turns them back.
- **The sites:** THE GATE (the game's front door, daemons.codemusic.ca), THE DASHBOARD, EUDAIMONIA, THE ENGINE ROOM and
  THE HOARD. Since C-793 also THE BLOG, DOWNDRIFT and
  PROJECTS, and since the SOCIAL impulses design (2026-12-13) SOCIAL, also a key beside the DAEMON tab's gear; the four to begin with are THE GATE, THE BLOG, EUDAIMONIA and THE ENGINE ROOM. Anything private (STARR) is never offered. On the widget each site is a **pixel icon** drawn for it; its
  name appears only in settings and in the pane's header.
- **Opening a site** opens the app with the site nearly full screen. A thin header holds, at the far left, a **home**
  button (to HOME GOES TO), then the site's logo and name, and at the far right a **✕**.
- **✕ hides the app, the same as the phone's home button.** You land back on the Home Screen with the widget **still
  in SITES**, so another site is one tap away. **Only ✕ keeps SITES.** Leaving any other way (the home button, the
  swipe, the pane's home button) puts the widget back to CARE.
- **The lock screen** (iOS gives a lock-screen widget one tap and nothing else; holding is iOS's own edit gesture):
  - **two small lock-screen widgets**, each opening what its slot is set to;
  - **a TALK control** (iOS 18 lock-screen control). With the beta off, or before iOS 18, TALK opens the app on a
    full-screen **wave**: it listens, the daemon answers aloud, then it listens again, keeping the conversation's context.
    With the beta on, it listens and answers **on the lock screen**, under a Live Activity, without unlocking.
- **Trigger words**, the first word of what you say:
  - **paint / draw …** → THE EASEL paints the rest.
  - **sing about …** → IT SINGS makes a song about the rest (`/api/sing`, mode prompt). *"sing" without "about" does
    not route here.*
  - **sing along** or **sing your song** → it sings its own song, the part it is learning, as it knows it.
  - **sing your song about …** → its own song's melody with new words about the rest, sung in its voice to that tune.
  - **open …** → that site or tab.
  - **dream …** → REVERIE makes a drift about the rest.
  - Anything else is conversation.

## Approaches considered

1. **Chosen.** The widget reads its keys, sites and sleep hour from the App Group, which the app writes from WIDGET
   SETTINGS. SITES / CARE is an App Intent that flips a flag there. A site key is an `openAppWhenRun` intent that leaves
   the site in `open`, as JOURNEY already does. Everything stays in today's mechanism (`platform/widget.ts`,
   `Care.swift`), and a configuration the user sets in the app shows up in the widget at once.
2. Widget configuration through iOS's own *Edit Widget* (an `AppIntentConfiguration`). It is native, but it puts the
   settings in two places, cannot enforce "never the same site on two keys", and means a long press on the home screen
   every time. Rejected.
3. Sites opened in Safari or as web clips. That loses the "its own app" feel, the injected hub key and the header.
   Rejected.

## The parts

- **One registry of places** (`state/places.ts`): every tab (from `TABS`, so it is never stale), every non-private site
  (name, address or hub path, icon asset, its jingle) and the special targets (NONE, TALK). Every dropdown reads it.
  Adding a site is one row.
- **WIDGET SETTINGS** are kept in SecureStore on the phone and written into the App Group as one JSON (`widgetConfig`),
  so the widget reads them. The exclusivity rule lives in one function, `free(slots, i)`, tested.
- **The site pane** (`shared/ui/SitePane.tsx`): a full-screen `Modal`, the header, a `WebView`. The hub's sites go through
  the same base and key hand-off as `HubPage` (the code is shared, not copied). ✕ sets `keepSites` in the App Group, then
  hides the app. **Hiding uses UIKit's private `suspend` message, the only way an app can send itself to the Home
  Screen.** It is a native module of our own (`modules/`). The user chose this knowing an App Store review could object;
  internal TestFlight builds are not reviewed. When the app goes to the background without `keepSites`, the App Group's
  mode goes back to CARE and the widget is reloaded.
- **The widget**: SITES / CARE (`ModeIntent`), the site keys (`SiteIntent(id)`), the fourth key (`PlaceIntent(id)`) and
  SLEEP FROM, all from `widgetConfig`. The icons go in the widget's `Assets.xcassets`, drawn at 512 and scaled down.
- **The lock screen**: two new widget kinds, `LockKeyOne` and `LockKeyTwo` (accessoryCircular), each showing its slot's
  icon, with `widgetURL(daemons://open?to=<id>)`. A slot set to NONE shows the daemon and opens the app where it was.
  `TalkControl` (iOS 18 `ControlWidget`) opens the wave, or, with the beta on, runs `LockTalkIntent`.
- **The wave** (`shared/ui/TalkWave.tsx`): full screen, a live level meter drawn as a wave from the recorder's metering.
  It stops on about 1.2 s of silence or a tap, then runs the turn through `meshTalk` (which keeps the thread). The answer
  is spoken, then it listens again. ✕ or a long silence ends it.
- **Trigger words** (`lifemanagement/` or `damagotchi/` `commands.ts`): a pure function from what was heard to an action,
  tested. The phone hears first where it can. Where only the hub can hear, the wave asks the hub to hear the clip alone
  (a small `/api/ai/hear` added beside `/api/ai/talk`), then routes.
- **sing your song about …**: the hub writes one line of words for each phrase of its own song's melody (the same
  persona), and the phone plays the melody on its instrument while its voice says each line in time with its phrase.
  *Pitch-true singing synthesis is not something the house has. This is the honest first version, and the follow-up for
  real singing is filed as its own ticket.*
- **Beta lock-screen talk** (iOS 18): `LockTalkIntent: AudioRecordingIntent` starts a Live Activity (required for
  recording from the background), records until silence, posts the clip to the hub's `/api/ai/talk` with the widget's
  key (the App Group already holds the address and the key), and plays the answer's voice. The Live Activity shows
  LISTENING, THINKING, then the answer's words. Trigger words are passed to the app and done there the next time it
  opens. Where it fails, it says so on the Live Activity.
- **Jingles** (`sound/jingles.ts`): built with `soundOf` on the day's note and the save's instrument, like the care
  phrases. Each site gets a motif of 5 to 7 notes; ✕, home and back get 2 or 3; SITES and CARE get 3; the app's own
  buttons (the gear, SHOW and HIDE) get 2 or 3. The widget's SITES / CARE plays its jingle through the AudioPlaybackIntent
  path the care keys use, so iOS lets it sound. All of them are gated on SOUND EFFECTS.

## Non-goals

- No conversation history drawn on the lock screen.
- No change to the care keys' own sounds, the music or the voice.
- Nothing private offered as a site, and nothing personal in this public repository.

## Left to the builder

The pixel art for the five icons and the gear; each jingle's notes; the wave's look; the exact header height; the copy
(all DRAFT).
