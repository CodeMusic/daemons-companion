# The widget's SITES, its settings, the lock screen and TALK: implementation plan (C-739)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Widget SITES / CARE with four configurable sites, a site pane that feels like its own app, DAEMON-tab widget
settings, two lock-screen keys, a TALK control with a conversational wave (and an iOS 18 lock-screen beta), trigger
words, and short jingles.

**Architecture:** One registry of places (tabs and sites) drives every dropdown, and one config JSON in the App Group
(`widgetConfig`) carries the user's choices to the widget. Widget presses are App Intents (as today's care keys are);
opening a site leaves `open` in the App Group for the app, as JOURNEY does. Pure rules (exclusivity, trigger words)
live in `server/src/shared/` so vitest covers them and the phone runs them.

**Tech Stack:** Expo SDK (see app/package.json), React Native, Tamagui, expo-audio, react-native-webview; SwiftUI
WidgetKit, AppIntents, ActivityKit (iOS 18 for controls and the beta); an Expo native module for `suspend`.

**Spec:** `docs/WIDGET-SITES.md`

## Global Constraints

- Deployment target stays iOS 17.0. Anything iOS 18 is behind `@available(iOS 18.0, *)` and hidden in settings below 18.
- Every word a player reads is marked DRAFT in a comment.
- Public repository: nothing personal, no private site (STARR) anywhere in it. Never write the frightening word; any
  new speech path goes through `sayable()` (it already does when it goes through `/api/ai/speak` or `sayHere`).
- The care jingles, music and speech are never gated by SOUND EFFECTS.
- Lint and typecheck before calling anything done: `cd app && npx tsc --noEmit`; `cd server && npx vitest run` for the touched tests.
- `LAYOUT.md` is updated in the same commit as any new folder; a new file in `server/src/shared/` is fine.
- Commit messages cite C-739.

## Review Focus

- A site removed from the registry (or never there) while it is still saved in a slot → the slot reads NONE; the widget never shows a dead key. (Task 1 test.)
- The widget before the app has ever written `widgetConfig` → today's defaults: JOURNEY fourth, SLEEP FROM 18, sites THE GATE, THE DASHBOARD, THE ENGINE ROOM, THE HOARD. (Tasks 1 and 4.)
- A hub site (THE ENGINE ROOM, THE HOARD) while the phone hosts ALONE or the hub doesn't answer → the pane says why, and does not hang on a blank page. (Task 3.)
- A trigger word with nothing after it ("paint") → treated as conversation, not an empty painting. (Task 6 test.)
- The wave left listening in a noisy room → it stops after 30 s of speech at most and ends the conversation after 2 empty turns. (Task 7.)

---

### Task 1: The places registry and the exclusivity rule

**Files:** Create `server/src/shared/places.ts`, `server/test/places.test.ts`; create `app/state/places.ts` (the app's view, with icons and URLs).

**Produces:**
- `type PlaceId = string` (`"tab:<tab>"`, `"site:<id>"`, `"none"`, `"talk"`).
- `SITE_IDS = ["gate", "dashboard", "eudaimonia", "engine", "hoard"] as const`
- `type WidgetConfig = { sleepFrom: number; fourth: PlaceId; sites: PlaceId[4]; home: PlaceId; lock: [PlaceId, PlaceId]; lockTalk: boolean; sfx: boolean }`
- `DEFAULT_CONFIG: WidgetConfig` = `{ sleepFrom: 18, fourth: "tab:journey", sites: ["site:gate","site:dashboard","site:engine","site:hoard"], home: "tab:today", lock: ["none","none"], lockTalk: false, sfx: true }`
- `free(chosen: PlaceId[], i: number, all: PlaceId[]): PlaceId[]`: every option in `all` not chosen in another slot; `"none"` always.
- `clean(c: Partial<WidgetConfig>, known: PlaceId[]): WidgetConfig`: unknown ids become `"none"` (a site slot) or the default (fourth, home), duplicates after the first become `"none"`, `sleepFrom` clamped to 12..23.
- App: `SITES: Record<SiteId, { name: string; url: () => string | null; hub: boolean; icon: number; keyName?: string }>` and `placeOptions(kind: "fourth"|"home"|"site"|"lock"): { id: PlaceId; label: string }[]`: tabs from `SHOWN_TABS` plus sites; `home` offers tabs only, `site` offers sites only, `fourth` and `lock` offer both (and `lock` offers `talk`).

- [ ] Test `free`: with sites `["site:gate","site:hoard","none","none"]`, `free(..., 2, all)` contains no `site:gate` or `site:hoard`, contains `none`; `free(..., 0, all)` contains `site:gate`.
- [ ] Test `clean`: `{sites:["site:gate","site:gate","site:starr","x"]}` gives `["site:gate","none","none","none"]`; `{sleepFrom: 3}` gives 12; `{}` equals `DEFAULT_CONFIG`.
- [ ] Run `cd server && npx vitest run test/places.test.ts`: FAIL, then implement, then PASS.
- [ ] Commit.

### Task 2: Widget settings: kept, shared, and the DAEMON tab's gear and fold

**Files:** Create `app/state/widgetConfig.ts`, `app/damagotchi/WidgetSettings.tsx`; modify `app/damagotchi/Daemon.tsx` (`LifeCard`'s `CareStats` folded; the gear above the daemon), `app/platform/widget.ts` (`shareConfig`), `app/screens/settings/Settings.tsx` (the SOUND EFFECTS switch).

**Consumes:** Task 1. **Produces:** `useWidgetConfig(): [WidgetConfig, (c: Partial<WidgetConfig>) => void]` (SecureStore key `widget.config`, a cleaned JSON; every change also calls `shareConfig(c)`, which writes the App Group key `widgetConfig` and reloads the widget); `sfxOn(): boolean` (sync, for Task 8).

- [ ] Fold: `CareStats` behind `SHOW` / `HIDE` (DRAFT), collapsed on every mount.
- [ ] Gear: an icon button, top right above the daemon in `DaemonScreen`, opens `WidgetSettings` as a `Modal`.
- [ ] Settings rows: SLEEP FROM (12..23), THE FOURTH KEY, THE FOUR SITES (each from `free`), HOME GOES TO, FIRST and SECOND LOCK KEY (each from `free` over the two), TALK ON THE LOCK SCREEN (BETA; only when `Platform.Version >= 18`), SOUND EFFECTS. A picker is a small list modal (Tamagui has no native select here); follow an existing picker in `screens/settings/`.
- [ ] `npx tsc --noEmit` passes; commit.

### Task 3: The site pane, and ✕ that hides the app

**Files:** Create `app/shared/ui/SitePane.tsx`, `app/modules/daemons-hide/` (`expo-module.config.json`, `index.ts`, `ios/DaemonsHide.podspec`, `ios/DaemonsHideModule.swift`); modify `app/shared/ui/engineRoom.tsx` (export `hubBase()` and the key hand-off so the pane shares them), `app/shell/sync.ts` (`open` = `site:<id>` / `tab:<t>` / `talk`; `daemons://open?to=<id>`), `app/App.tsx` (mount the pane once), `LAYOUT.md` (modules list).

**Produces:** `openSite(id: SiteId)`, a module-level opener the shell calls; `hideApp(): void` (native: `UIApplication.shared.perform(#selector(NSXPCConnection.suspend))`; a no-op on the web).

- [ ] Pane: full-screen `Modal`. Header about 44 pt: home button at far left (goes to `config.home` and closes), the site's icon and name, ✕ at far right. Below, a `WebView` (hub sites: the base from `hubBase()` and the key injected as `HubPage` does).
- [ ] ✕: set App Group `keepSites = "1"`, then `hideApp()`; the pane stays open, so coming back shows the site.
- [ ] App to background (`AppState`): if `keepSites` is set, clear it and leave the mode alone; otherwise set App Group `widgetMode = "care"` and reload the widget.
- [ ] Hub site with ALONE or no answer: the pane shows the same words as `HubPage`'s `why`, never a blank page.
- [ ] Typecheck; commit.

### Task 4: The widget: SITES / CARE, the site keys, the fourth key, SLEEP FROM

**Files:** Modify `app/targets/widget/DaemonWidget.swift` (`Buttons`, the top row), `_shared/Care.swift` (intents), `_shared/Shared.swift` (`WidgetConfig` decoding, `isNight` from `sleepFrom`); add `Assets.xcassets/site-<id>.imageset` ×5.

**Produces (Swift):** `struct WidgetConfig: Codable` mirroring Task 1 (missing → defaults); `Shared.config`; `Shared.mode: "care" | "sites"`; `ModeIntent: AudioPlaybackIntent` (flips the mode, plays its 3-note jingle, reloads); `SiteIntent(site: String)` and `PlaceIntent(place: String)`, both `openAppWhenRun`, writing `open`.

- [ ] The top of the widget (small, medium, large): a small outlined SITES / CARE chip in the den's glow.
- [ ] In SITES, the four keys show `Image("site-<id>")` (pixel, `.interpolation(.none)`); NONE shows an empty, quieter key.
- [ ] The fourth key in CARE: `PlaceIntent(config.fourth)` with that place's symbol (JOURNEY keeps `map.fill`).
- [ ] `isNight` uses `config.sleepFrom`; `nextTurn` uses it too.
- [ ] Build the widget target (`xcodebuild ... build`, Task 9's command); commit.

### Task 5: The lock screen: two keys and TALK

**Files:** Modify `DaemonWidget.swift` (the bundle); create `app/targets/widget/LockKeys.swift`, `app/targets/widget/TalkControl.swift`.

- [ ] `LockKeyOne` / `LockKeyTwo`: `StaticConfiguration`, `.accessoryCircular`, showing the slot's icon (NONE: the daemon), `widgetURL(URL(string: "daemons://open?to=\(id)"))`.
- [ ] `TalkControl` (iOS 18): `ControlWidgetButton` running `TalkIntent`: `openAppWhenRun`, `open = "talk"`; with `config.lockTalk` on, `LockTalkIntent` instead (Task 7).
- [ ] Commit.

### Task 6: Trigger words

**Files:** Create `server/src/shared/voicecommands.ts`, `server/test/voicecommands.test.ts`.

**Produces:** `type Command = { kind: "paint" | "sing" | "singOwn" | "singOwnAbout" | "open" | "dream" | "talk"; rest: string; place?: string }` and `command(heard: string, places: { id: string; names: string[] }[]): Command`.

- [ ] Tests: "Paint a fox in snow" → paint/"a fox in snow"; "draw, a tree" → paint/"a tree"; "sing about rain" → sing/"rain"; "sing the blues" → talk; "sing along" and "sing your song" → singOwn; "sing your song about the sea" → singOwnAbout/"the sea"; "open the hoard" → open/`site:hoard`; "open journey" → open/`tab:journey`; "open nowhere" → talk; "dream of a slow river" → dream/"a slow river"; "paint" → talk; "I want to paint" → talk.
- [ ] Run: FAIL, implement, PASS; commit.

### Task 7: The wave, the conversation, and the beta on the lock screen

**Files:** Create `app/shared/ui/TalkWave.tsx`, `app/platform/commandsRun.ts`; modify `app/platform/mesh.ts` (`meshHear(recording): Promise<string>`: the phone's ear, else the hub's new `/api/ai/hear`), `server/src/api.ts` (`POST /api/ai/hear {audioBase64, audioMime}` → `{heard}`, through `hearAs`), `server/test/` (a test for `/api/ai/hear`'s 400 on no audio); create `app/targets/widget/LockTalk.swift` (iOS 18: `LockTalkIntent: AudioRecordingIntent`, `TalkActivityAttributes`, its Live Activity view); `app/app.json` (`NSSupportsLiveActivities`).

- [ ] Wave: recorder with metering; a wave drawn from the last 40 levels; stops on 1.2 s under the silence threshold after speech, on a tap, or at 30 s; then `meshHear` → `command()` → `run(cmd)` (paint: `/api/paint`; sing: `/api/sing` prompt; singOwn: play its own song (`sound/ownSong.ts`); singOwnAbout: Task 7b; open: `openSite` or `setTab`; dream: `/api/reverie/make`; talk: `meshTalk({ text })`). Speak the answer, then listen again. Two empty turns or ✕ ends it.
- [ ] 7b, `singOwnAbout`: `POST /api/sing/own-words {about}` on the hub (the persona writes one line per phrase of its own part, `server/src/psyche/sing.ts` beside the others); the phone plays the melody with `soundOf` and speaks each line at its phrase's start through `/api/ai/speak`. File a follow-up ticket for pitch-true singing.
- [ ] Beta: `LockTalkIntent` records with `AVAudioRecorder` until 1.2 s of silence (max 30 s), posts to `<server>/api/ai/talk` with the App Group's token (as `Companion` posts care), plays the answer's `audioBase64`, and shows LISTENING / THINKING / the answer on the Live Activity. A trigger word is left in the App Group (`pendingCommand`) for the app.
- [ ] Typecheck, vitest for the hub route; commit.

### Task 8: Jingles and their switches

**Files:** Create `app/sound/jingles.ts`; modify `SitePane.tsx`, `WidgetSettings.tsx`, `Daemon.tsx`, `Care.swift` (`ModeIntent`'s jingle, gated on `config.sfx`).

**Produces:** `jingle(name: "site:<id>" | "close" | "home" | "back" | "sites" | "care" | "gear" | "show" | "hide"): void`. It does nothing when `sfxOn()` is false. A site motif is 5 to 7 notes; close, home and back are 2 to 3; sites, care, gear, show and hide are 2 to 3. Built with `soundOf(id, notes, dayRoot(today's note))`.

- [ ] Wire: opening a site plays its motif; ✕ "close"; the home button "home"; the gear, SHOW and HIDE their own.
- [ ] Commit.

### Task 9: The icons, the verification and the build

- [ ] The five icons and their review sheet: pixel art drawn at 512, 24×24 logical, saved into the asset catalog at @2x and @3x.
- [ ] `cd server && npx vitest run`; `cd app && npx tsc --noEmit && npx expo lint`.
- [ ] Release build and run on the simulator: screenshots of the widget in CARE and in SITES, the settings, the pane.
- [ ] WHAT'S NEW: `server/tools/whatsnew.py --write --build N` plus a SET UP entry for the lock screen and the beta; `releasedocs.py --companion --online`.
- [ ] Archive (`xcodebuild archive`, the build number one past the last), so it shows in Organizer; upload (`xcodebuild -exportArchive`, destination upload); record the build on C-210; merge to main and push.
