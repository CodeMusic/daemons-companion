This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation (C-286)

**This app has no router.** It does not use Expo Router or any navigation library, and should not gain one without the
user deciding it. Navigation is local React state:

- `index.ts` -> `App.tsx`. `App` pairs (C-53) and picks the paper or the night (C-144), then renders `Shell`.
- **The tabs** are `TABS` in `state/types.ts`: `today, game, daemon, journey, library, you, places, aether, settings, dev` (C-298: JOURNEY holds GOALS and the JOURNAL; C-674: AETHER holds THE HOARD, FIND MY DAEMON, SHARED and FRIENDS). With eight on a phone, `shell/TabStrip.tsx` sets its type to fit the width before it scrolls.
  `SHOWN_TABS` hides `settings` (the gear opens it), `dev` (shown as `</>` only in DEVELOPER MODE, C-275) and, on the
  site, `game`. `Shell` keeps the open tab in `useState` and renders it from one table, `TAB_VIEW` (C-287).
- **The game view is mounted once and never remounted** (C-187): outside the page's `ScrollView`, hidden rather than
  unmounted. Remounting it loses what was played since the last save. Keep this.
- **An iPad on its side** (C-189) shows the game on the left and the companion on the right, a divider between them to
  drag; either side can be put away (C-260). In DEVELOPER MODE a LOGS pane sits at the right with its own divider (C-268).
- **Pages inside a tab are local `useState` unions**: the DAEMON tab's `seg`, the LIBRARY's `book`. There is no back
  stack and no deep link into one.
- **The open tab tapped again** bumps a counter in the page `ScrollView`'s `key`, remounting the tab: "back to its own
  first page" (the user, 2026-10-28). It is meant to be blunt.
- **Deep links**: only `daemons://link?device=<id>` (C-176), which opens PLACES and links that watch.

## Rules the layout depends on

- **The app imports server source** (`../server/src/*`, `../server/data/*`) so a phone can host the companion's rules
  itself (C-111; `metro.config.js` allows it). Those server files must stay free of Node-only APIs.
- **Phone-only modules load lazily**: `platform/net.ts` `require()`s `handheld`, `beacon`, `widget` and `local`, and
  `shared/ui/ui.tsx` `sound/careSound`, inside a check. A top-level import would pull native modules into the site's build.
- **Code comments cite tickets** (`// C-264: ...`) from the companion's `TODO.md`. Keep them when code moves.

## A player is gone before your cleanup runs (C-440)

`useAudioPlayer` (any `useReleasingSharedObject` hook) releases its object in its own effect cleanup, and that runs
before any cleanup the component declares after it. A call on a released object throws `SharedObject.NotFoundException`
on a phone, and an error thrown in an unmount cleanup crashes a release build: TestFlight 992 died leaving DAEMON >
Yours for any other page, because ITS SONG paused its player as it went. Release already silences a player (iOS tears it
down, the web removes its src), so do not pause one on unmount; where a cleanup must touch one, wrap it:
`try { player.pause(); } catch { /* gone */ }`. **The site never shows this** -- the web player's pause after release
does not throw -- so a page that holds a player is checked on a phone, or on the site with `pause()` patched to throw
once the element's `src` is removed.

## WHAT'S NEW, and its SET UP (C-318, C-339)

WHAT'S NEW (`shared/ui/whatsnew.tsx`) reads `server/data/whatsnew.json`, written from history by `server/tools/whatsnew.py`
(`--write --build N` before each TestFlight build, C-210). **Never edit whatsnew.json by hand** -- the next run
rewrites it. A section is `{ticket, title, lines, setup?}`.

**SET UP:** when a build brings something that needs a device, a server or a setting, add its ticket to
`server/data/whatsnew_setup.json` before running whatsnew.py, which copies the entry onto every section naming that
ticket. The dialog then shows SET UP › on the section and opens the steps. One entry per ticket, plain JSON:

```json
"C-334": {
  "title": "SLEEP SOUNDS",                       // the sheet's header (required)
  "steps": ["...", "..."],                       // what to do, in order (required); {hub} = the hub's address
  "needs": ["the hub", "headphones, for DRIFT DOWN"],   // devices, servers, settings
  "where": "DAEMON › DREAMS › SLEEP SOUNDS",     // where it lives in the app
  "wiki": "Nights-and-dreams",                   // a page in wiki/ (Page or Page#anchor)
  "book": "watch",                               // a HOW TO PLAY book: micro, quick, player, companion, watch, glass, cardputer, kodedot, retroid, tiiny, social
  "draft": true
}
```

Every step is DRAFT until the user reads it, and the repository is public: no personal detail, and never the
frightening word. `server/test/whatsnew_setup.test.ts` checks each entry (its wiki page exists, its book is known) and
that the notes carry it.

## A release brings the docs current (C-341)

Every TestFlight build, after `whatsnew.py --write --build N` and before archiving, looks back from WHAT'S NEW to the
build before it and brings every public word current (the user, 2026-11-11). From the DAEMONS repository:

```sh
python3 tools/releasedocs.py --companion --online
```

It groups the commits since the previous WHAT'S NEW build by ticket, joins each to its WHAT'S NEW section and SET UP,
and checks the READMEs, the five wikis (`wiki/`, published with `wiki/publish.sh` -- from HEAD when another session
has wiki edits open), `docs/`, the manuals the app shows (DAEMONS `docs/manual-companion`, `docs/manual-watch`, `docs/manual-glass`, `docs/manual-cardputer`, `docs/manual-kodedot`, `docs/manual-retroid`, `docs/manual-embodied` (a design, on the DESIGNS shelf, C-549), `docs/manual-eudaimonia` (THE SITE, EUDAIMONIA's manual, on MANUALS, DAEMONS), ...)
and `wiki/Server-API.md` (every `/api/...` a build's notes name). **STALE** lines are fixed in the same build;
each **CANDIDATE** is written or becomes a TODO row. Public writing: nothing personal, never the frightening word.

**A TestFlight build is a patch: it never regenerates a book's recording.** Only a major or minor release does (the
app.json version's first two numbers, or a new design bible group in DAEMONS), and only for books whose words changed;
DAEMONS `CLAUDE.md` "Releasing ROMs" has the rule.

## Where things live

**`LAYOUT.md` at the repository's root** is the map of `app/` and everything else, and says where a new file goes
(C-292). A commit that adds, moves or removes a folder updates it in the same commit; `server/test/layout.test.ts`
checks it.

## DAEMONS is said DAY-mons

Some readers, and every text-to-speech voice, will say "daemon" like the frightening word it is often taken for. It is
said **DAY-mon**: the Greek *daimon*, a guiding spirit, and the background process.

- **Never write that frightening word** in anything a player or reader sees, not even to say "not that". If a reader
  must be steered away from it, say "a similarly spelt but frightening word forked from it; this is not that one".
- **Every line handed to a voice goes through `sayable()`** (`server/src/machine/say.ts`). It respells any word ending in
  daemon(s) as daymon(s) and keeps the rest of the word (eudaemon becomes eudaymon). It changes only what is spoken,
  never what is shown or stored.
- **A new speech path must call it.** Today these do: the hub's `/api/ai/speak` (`server/src/api.ts`), the house module
  (`server/src/machine/module.ts`), the Tiiny (`server/src/machine/tiiny.ts`), the phone's own voice when it answers by itself (`app/platform/mind.ts` sayHere, reached through THE MIND, `app/platform/mesh.ts`,
  C-280), and n8n's daemon/voice, daemon/talk and
  daemon/chat (`seer/n8n/make_workflows.py`, `SAYABLE`). The book recordings respell the same way, and so does
  EUDAIMONIA's speaking dashboard (E-29, daemons-eudaimonia `src/speak.ts` `sayable`) before it hands a lane's daemon's
  words to `/api/ai/speak`.
- **The boards' own voices** respell with `firmware/common/say.h`: the LLM630's MeloTTS from the ESP32
  (`firmware/esp32/src/kit.cpp`) and from a Pi (`firmware/pizero/src/kit/kit.cpp`).
- **Not covered yet**: the BOX-3's Home Assistant voice pipeline, which speaks without going through the hub.
