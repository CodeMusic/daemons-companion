# THE RETROID: the companion on an Android handheld (C-696)

*The player's book is **DAEMONS FOR RETROID POCKET 5+** (DAEMONS `docs/manual-retroid/`, printed as
`docs/DAEMONS-retroid-manual.pdf`, C-834): bring it with any change a player meets here.*

*Design, 2026-11-30. Written for whoever builds it. Every new word a player reads is DRAFT.*

## Why

The user has a Retroid Pocket 5 (Android 13, a 5.5" 1080p touchscreen, a built-in game controller: d-pad, A B X Y,
L1 R1 L2 R2, two sticks, START, SELECT). They want DAEMONS on it as an app that **has everything the phone app has
and more**: it opens on the companion, and the game is played from inside it. Once they have tested it, they mean
to add a lot of features that are the handheld's own. So this first version is a foundation: everything the phone
app does already, working well with the Retroid's buttons. It is not a feature list of its own.

The Retroid is the first Android handheld it is made for. Nothing in it should be Retroid-only where "an Android
device with a built-in controller" would do, so that the AYN Odin, an Anbernic and the like can follow.

## Goals (done when)

1. A signed APK of the companion app installs on the Retroid and opens on the companion.
2. **Every screen can be used with the buttons alone**: every tab, every action and every setting is reached with
   the d-pad, pressed with A and left with B. Typing is the only exception (see Constraints). Touch keeps working
   everywhere, as it does on a phone.
3. The game plays from inside the app on the Retroid's own buttons, with its save kept and synced the way the phone
   keeps it (C-188, C-261).
4. A setting, **AT LAUNCH: COMPANION / GAME** (DRAFT), chooses what the app opens on. The default is the companion.
5. The screen is used **landscape**, filling the Retroid's screen (the user's rule: a device's interface fills its own
   screen): the game and the companion side by side, or either one alone.
6. The iOS app and the site are unchanged by any of it.

## Non-goals (for this version)

- The Play Store. It is sideloaded (installed from the APK file or over `adb`).
- Steps on Android (Health Connect). The Retroid counts none anyway; WALK shows what it shows on the site.
- The home-screen widget, Sign in with Apple, iOS's age check (C-345), the night (daemons-night), and any other
  iOS-only native piece. They are hidden on Android, not rebuilt.
- A native mGBA core. The game keeps EmulatorJS in a web view, as the phone does. If button lag is felt in testing,
  the fix is a native core *inside this same app*, as its own ticket.
- Testing on any handheld but the Retroid.
- The new handheld features. They come after the user has tried this version.

## Anti-goals (a failure even if it works)

- **A fork.** There is one app. The handheld is a mode of it, never a copy of its screens.
- **A screen only a finger can reach** in handheld mode, apart from typing.
- **Breaking the iPhone build** or changing how the phone app looks or behaves.
- **Anything personal, or a signing key, in this repository.** It is public.

## Constraints

- **iOS-only dependencies.** The app depends on `@kingstinct/react-native-healthkit`, `expo-apple-authentication`,
  `@bacons/apple-targets` (the widget) and seven native modules in `app/modules/` that have only an `ios/` half.
  Six of them load with `requireOptionalNativeModule` and are already null where absent. **`daemons-beacon` uses
  `requireNativeModule` and would crash on Android**: it must become optional, with its callers handling null.
  `daemons-age-range` and `daemons-pixels` have no `index.ts`; check how they are reached. Whatever imports
  HealthKit or Apple sign-in must be guarded by platform so that the Android build neither links nor calls it.
- **`app.json` locks the app to portrait.** Android has to be allowed landscape without changing iOS.
- **The controller.** On iOS, `daemons-pad` reads controllers with GameController because the web view's Gamepad API
  does not hear them (C-263). On Android the Retroid's buttons arrive as `KeyEvent`s (`KEYCODE_BUTTON_A`,
  `KEYCODE_DPAD_*`, ...) and the sticks as `MotionEvent`s. HOME belongs to the system and is never caught.
- **Typing.** Fields are typed with Android's on-screen keyboard by touch. Reaching a field with the buttons and
  pressing A opens that keyboard, and that is enough for now.
- **The Retroid's face buttons.** Its A and B may be in Nintendo's places or Xbox's, depending on its own setting.
  Mapping is by keycode, so whatever Android calls A is A.
- **Building.** `adb` is on this Mac; the Android SDK is not at its usual place. Installing it (Android Studio's
  command-line tools, an SDK and JDK 17) is part of the work, through Homebrew without sudo.

## Approaches considered

| | How | Trades off |
|---|---|---|
| **A. The same app, built for Android, with a handheld mode** (*chosen by the user, 2026-11-30*) | Expo's Android build of `app/`; an Android half for `daemons-pad`; button focus through the shared UI; landscape on Android | One codebase: everything added to the phone reaches the handheld, and the handheld's own features switch on only there. The cheapest first version. Every shared screen has to be made focusable once. |
| B. A separate app in its own repo, sharing the companion's code | A new Expo app importing `app/` | Free to diverge, but every phone feature has to be carried across by hand forever. |
| C. A native Android app (Kotlin) with mGBA built in | Rewrite | The best button feel and emulator speed, but months before it matches the phone. |

## The design (decided)

### 1. One app, a handheld mode

`app/` builds for Android with Expo (`npx expo prebuild -p android`, then a release build signed with the project's
own Android key, which is kept outside the repository and backed up like the other private files). The package
id is `com.codemusic.daemonscompanion`, as on iOS. `bindCompanion.sh android` already exists for the dev build;
a target that makes and installs the release APK on a device over `adb` joins it, following `ios`/`phone`.

**Handheld mode** is on when the device has a built-in controller: Android reports an `InputDevice` with
`SOURCE_GAMEPAD` that is not external. The settings can force it on or off (**HANDHELD MODE: AUTO / ON / OFF**,
DRAFT), so a phone with a controller clipped on can use it too. Every handheld-only behaviour asks this one
switch. None of them asks "is this a Retroid".

### 2. The buttons: `daemons-pad` on Android

`daemons-pad` gains an `android/` half with **the same events the iOS half sends**, `onPad` (the controllers held)
and `onButton` (`{b, v}` in EmulatorJS's GBA numbering), so `Game.tsx` hears the Retroid exactly as it hears the
Pocket Taco. The Android half catches the activity's key and motion events (the left stick works as the d-pad,
as on iOS).

It also sends a third event, **`onNav`**, with what the UI needs: `up down left right a b x y l r start select`.

**While the game has the buttons** they go to the game and not to the UI. The Android half consumes each press so
that Android's own focus and BACK never also act on it.

### 3. Moving through the companion with the buttons

There is a **focus layer in the shared UI**, not one per screen. `Action`, `Card`, the tab strip, toggles, list rows
and the panes' knobs register themselves as focusable when handheld mode is on. Registering means: their place on
screen, and what A does. On `onNav`:

| Button | In the companion |
|---|---|
| d-pad / left stick | moves the focus to the nearest focusable in that direction |
| A | presses what has focus |
| B | goes back (closes a sheet, a page, a picker); at a tab's top level it does nothing |
| L / R | the tab before / after |
| START | the app's menu (what the long-press menu or header menu gives on the phone) |
| R2 | swaps the game and the companion, in the game too (as built: SELECT and START are the game's own while it plays) |
| L2 | the app's menu, in the game too |
| right stick | scrolls what has focus |

What has focus shows a clear ring drawn in the theme's accent, and it is scrolled into view. A screen that opens
puts the focus on its first action. A screen that closes gives it back to whatever opened it.

About half the app's `onPress` handlers sit on bare stacks rather than `Action` or `Card` (the panes' `Knob`, for
one). The builder may move every one onto a focusable primitive in `shared/ui`, screen by screen, **provided the
phone looks and behaves exactly as before**. "Not one per screen" forbids handheld copies of screens. It does not
forbid touching a screen to make its controls focusable. *(the designer's call)*

The layer is written in TypeScript in the shared UI, not with Android's native view focus. That way it can be
tried on the site with a keyboard's arrow keys, and an iPad with a controller can use it later.

### 4. The game

`Game.tsx` runs on Android as it does on iOS: EmulatorJS's mGBA core in a web view, and the ROM made on the device
from the player's own (`game/rom.ts`), which on the Retroid is picked from its storage with the document picker.
The save path does not change. The buttons come from `daemons-pad` (section 2).

### 5. The screen

On Android the app is allowed landscape. On a handheld it opens landscape, at the system's own display density
(nothing changes Android's settings). The Retroid is about 360-410 points tall, well under the 700 at which
`shell/split.ts`'s `isBeside` turns the iPad split on. So *(the designer's call)*:

- **The companion fills the screen, with GAME as one of its tabs, as on a phone.** In the game, the game fills the
  screen, centred at its largest whole size, with the buttons its own.
- **Side by side is not offered on the Retroid**: both halves do not fit their minimum widths. R2 swaps them.
- Every screen is laid out for a short, wide screen. One that does not fit is fixed in the shared screen, never with
  a handheld copy.

### 6. AT LAUNCH

A setting in the companion's settings, **AT LAUNCH: COMPANION / GAME** (DRAFT; as built, shown on Android
only, so the iPhone is unchanged). It is kept on the device. GAME opens straight into the game alone, from the save, past the
title choice when there is a save to continue. R2 brings the companion back.

### 7. Room for what comes next

The user means to add many features of the handheld's own. The handheld mode switch (section 1) is where they
hang. A feature that only makes sense here is shown only when it is on. That is the whole mechanism; nothing
more is built ahead of the features.

## Left to the builder

- How the focus layer finds "nearest in a direction" (rectangles from `onLayout`/`measure`, and a sensible tie-break).
- Which Expo config plugin or `Platform.OS` guard keeps each iOS-only dependency out of the Android build.
- How `onNav` is consumed while the game has the buttons, and the exact stick dead-zone.
- The release-APK target's name in `bindCompanion.sh`, and where the signing key is stored outside the repo (it
  joins the private files' backup).
- The order of the work, provided the first thing tried on the Retroid is the app opening and the game playing on
  its buttons, before the focus layer is finished.

## As built (2026-12-22)

- **The focus layer** is `app/shared/pad/`: `focus.ts` (which control is next; plain, tested in `server/test/app-pad.test.ts`),
  `layer.ts` (what each button does), and `controls.tsx` / `native.tsx`, the shared controls every screen imports instead of
  Tamagui's and React Native's own. A control with something to press joins by itself; a test fails on a screen that imports
  the plain ones. On the iPhone, the iPad and the site those files hand back the plain controls untouched.
- **A sheet or a menu keeps the buttons inside it** (`role="dialog"`, a `Modal`, or `PadScope`). B presses its own way back.
- **An instrument** (the harp, the flute) takes left, right and A while it has the focus; a slider moves with left and right.
- **The ring** is an outline on the control itself, in the day's colour. A finger on the screen puts it away.
- **AUTO** is also on from the first press of a controller joined to any other Android device, until it goes.
- **Books**: Android's web view draws no PDF, so PDF.js does (`shared/ui/pdfPages.tsx`), fetched the first time.
- **Trying it without one**: the site with `?handheld=1`: the arrows, Enter (A), Escape (B), `[` `]` (L R), `\` (START), `=` (R2).
- **The build** is GitHub's (`.github/workflows/android.yml`), so no computer here needs Android's tools. The run also starts
  the app in an emulator at the Retroid's shape and keeps pictures of it. `./bindCompanion.sh retroid [branch]` installs it.
- **Signing**: with the public debug key of Expo's template, as any sideloaded test build. The project's own key is not made
  yet. Changing to it later means removing the app from the device once and pairing it again.
- **Not there on Android**: the widget and its settings, meeting friends over Bluetooth (`daemons-beacon`), Apple Health.
