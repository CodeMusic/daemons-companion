# THE GRIMOIRE: DAEMONS as an operating system, the uConsole first (C-646)

*DRAFT, 2026-11-30. The shape below is the user's choice, by multiple choice; every name and every verb in it is DRAFT,
and nothing past step 1 is built. The board itself is `docs/PIBOARDS.md`; its radios are `docs/CAPS.md`; the mind's
shape is `docs/BRAIN.md`.*

The user, 2026-11-30, about the ClockworkPi uConsole: *"I'd like to make an entire OS -- so it does boot right into it
(though you can exit to go back) -- but what we make should be an entire OS, like a next level AI embedded one!!!"*

## 1. What was chosen

| question | the user's choice |
|---|---|
| what it is built on | **our shell on Raspberry Pi OS**: the Linux underneath stays (its drivers, Wi-Fi, updates); DAEMONS replaces the desktop as the whole face of it. A flashable image comes later, from the same pieces |
| other Linux apps | **yes, as ROOMS**: a browser, a terminal, an SDR tool open full screen, and one key returns to THE THRESHOLD |
| where the mind runs | **both**: the low road on the uConsole (it thinks offline), the high road on the house's hub and Tiiny when home is in reach |
| how the AI is present | **the daemon runs it with you**: you say or type what you want and it does it through named actions; harmless ones go, anything that spends, sends or deletes asks on the screen first; it also notices things and says so |

Nothing here is the uConsole's alone. The DAEMICOM (a Pi 5, C-512) and the Game HAT's Pi 4 can run the same OS; the
uConsole goes first because it is a whole computer in the hand -- a keyboard, a 1280x720 screen, a cell, its radios.

## 2. The layers

```
  the daemon (MIND: its self, feelings, memory -- the companion's, carried)
  ------------------------------------------------------------------------
  THE BRAIN on this body (MACHINE: regions, section 4)        HANDS (go / ask / no-go)
  ------------------------------------------------------------------------
  THE THRESHOLD and its pages (daemons-zero)   |   ROOMS (any Linux app, full screen)
  ------------------------------------------------------------------------
  labwc, as a kiosk: every window full screen, no frames, one key back home
  ------------------------------------------------------------------------
  Raspberry Pi OS (the CM4's kernel, the uConsole's overlay, NetworkManager, PipeWire, systemd)
```

**The compositor.** The option offered said `cage`, the simplest kiosk; it shows one app at a time and has no way back
to DAEMONS while a room is open. **labwc** -- the compositor Raspberry Pi OS itself has used since 2024 -- does the same
full-screen kiosk with a configuration file, and adds the key: **every window maximised and undecorated, and SUPER + ESC
raises THE THRESHOLD while the room keeps running.** That is the one change from the option's wording, made for the
behaviour that was chosen.

**The program changes side, not code.** On the uConsole today `daemons-zero` draws on the framebuffer at boot (step 1).
Under labwc it runs as its **window side** (SDL on Wayland, the side the Mac already uses), full screen. Both sides are
one program (`hal/device.cpp`, `hal/window.cpp`); the board file is the same.

## 3. THE THRESHOLD as the OS's front

Its doors today (C-628): EVOCATION (the game), the apps (DAEMONS, ENGINE ROOM, DASHBOARD, ACCOUNT, CAPS, TALK), THE
SANCTUM and DEPART. The OS adds:

- **ROOMS** -- a door to the Linux apps: a short list kept by the user, at first THE LITANY, Chromium, SDR++ and
  PCManFM (the user's choice), each opened full screen. A room's window is the app's own; **SUPER + ESC** comes back (the SUMMON key and ESC); the room is still there.
- **THE LITANY** -- the terminal (the DAEMICOM plan's name), a room: `foot` with our font and colours, INCANTATIONS typed.
- **THE SANCTUM** grows: NETWORK, HUB, PROGRAM, POWER (C-628), and here also SOUND, THE SCREEN (brightness, the turn),
  RADIOS (CAPS's built-in list, C-514) and THE MIND (which regions run here, which go home, the ring; section 4).
- **DEPART** -- the plain desktop, as today (step 1), for anything the OS does not do yet.

## 4. The mind on this body (THE BRAIN, C-530)

The regions BRAIN.md names, as the uConsole runs them. **The low road here, the high road home** (the user's choice):

| region | on the uConsole | when home is in reach |
|---|---|---|
| **brainstem** | vitals (the AXP228's cell, heat, load, the link); reflexes with no model; STOP | the same: it never leaves the body |
| **hypothalamus** | a copy of the clock and the drives, for offline | the hub's are the truth |
| **thalamus** | its own: routes every signal by ring and deadline | defers to the hub's for anything the hub runs better |
| **salience / amygdala** (System One) | typed questions on a small local model (llama.cpp, 0.5-1.5B: is this an action? which one? does it need the cortex? is the person upset?) | the Tiiny's, when it is faster |
| **cortex: language** | the short self, a 1B model, offline | the Tiiny's: the daemon's own words |
| **cortex: auditory / motor speech** | whisper (tiny or base) from the headset's microphone; piper for its voice | the Tiiny's ASR and voices |
| **hippocampus** | the day's episodes as PRAXIS events, kept offline | taken in at home; the night's consolidation runs there |
| **basal ganglia: HANDS** | the OS's actions (section 5), chosen and gated here, always run here | the same |
| **cerebellum** | how long each region takes here and at home, so the thalamus routes by it | the same |

**The ring holds** (BRAIN.md 3): anything of a person is `home` at most; nothing goes to the world without the user's
own switch. What fits on the CM4 (its RAM is 1 to 8 GB; the probe says which) is measured before it is trusted.

## 5. The daemon runs it with you

**A CFM loop** (the user's Contextual Feedback Model): *content* comes in -- a typed or spoken intent, or an event (the
cell low, a LoRa frame heard, the network gone, a goal due); *context* is the daemon's state, its memory and the user's
goals in PRAXIS; it *attends* by salience (the thalamus's order: a person waiting first); it acts, sees what happened,
and that is the *feedback* the next turn starts from.

**Calling it**: **the SUMMON key**, the Super (menu) key held (the user's choice), then typed or spoken; or TALK. Its
answer is words on the strip under the page and, when it acts, the action named before it runs.

**What it can do: the OS's repertoire** (HANDS, C-462: a manifest of named actions, each with its class):

| class | actions (DRAFT) |
|---|---|
| **go** (harmless) | open a room or a page; back to THE THRESHOLD; the cell, the time, what is near; brightness, volume; a radio LISTEN or MESH listen (receive only); find a note or a file by name; read a goal |
| **ask** (on the screen first) | join a network; take an update; close a room with work unsaved; delete, move or send anything; spend anything; start a long job (a recording, a model download); DEPART |
| **no-go** | anything not in the manifest; a shell command a model wrote; transmitting on a radio whose antenna is not said to be on, on 868, or above the band rule (CAPS.md); anything of a person to the world ring |

**Nothing a model wrote reaches a driver or a shell**: a model only *chooses* among named actions, and the action's
code is ours. STOP (the brainstem's) halts every action on the body at once.

**It notices** (the "ambient" part of the choice, kept small): the cell under a fifth, a friend's daemon heard on THE
MESH, a goal due today, the hub back in reach -- one line on the strip, never a sound unless the user allows it.

## 6. The order (each step a ticket; FRM refines them into cycles)

1. **Boot into DAEMONS on THE THRESHOLD; DEPART to the desktop and its launcher back** -- built, C-646 (companion
   8a4d8777); not yet seen on the device.
2. **The session** (C-649) -- built (DRAFT, not yet on the device): labwc as the kiosk (`daemons@.service` runs
   `labwc -S daemons-zero` on the seventh console, its own PAM session, so DEPART ends both), `daemons-zero`'s window
   side as its home (`ZERO_SCREEN_SDL`: SDL's screen on a device that is still the device), ROOMS on THE THRESHOLD from
   `rooms.conf`, every window maximised and unframed, and **SUPER + ESC** back to DAEMONS (by `wlrctl`). The way back
   is SUPER + ESC rather than a lone HOME key: HOME is the line's start in the terminal and the browser.
3. **THE SANCTUM's new rows** (C-650) -- built (DRAFT, drawn on the Mac, not on a device): SOUND and THE SCREEN changed
   where they stand with LEFT and RIGHT, RADIOS to CAPS, THE MIND saying where each region runs; on every board.
4. **HANDS on the uConsole** (C-462) -- the device's half built (DRAFT, on the Mac, not on a device): the repertoire
   (`src/hands_act.cpp`: pages, ROOMS, sound and screen a step, the cell and the time go; starting DAEMONS again and
   DEPART ask; updating and powering open their own pages, which ask), the SUMMON key (Super) from any page to SUMMON,
   typed words matched against each action's words (the low road's crudest form), the ask on the screen, every call in
   `hands.log`, `--hands` (the manifest as JSON) and `--hands-do` (what it would do, nothing done). **The hub's mind
   choosing from the manifest is C-695** (the hub's lane); speaking it is C-530's.
5. **The low road on the body** (C-530): llama.cpp's small model for the typed questions and the short self, whisper,
   piper; offline talk; the cerebellum's timings.
6. **The hippocampus offline** (C-651): the day's episodes kept as PRAXIS events and taken in at home.
7. **The image** (C-652): a flashable DAEMONS OS card built by `pi-gen` from steps 1-6, with its own boot picture.

**Chosen by the user, 2026-11-30**: the name **THE GRIMOIRE**, "for now" (DRAFT: DAEMONS OS was liked too, and THE
GRIMOIRE can carry it as its plain description, *THE GRIMOIRE, a DAEMONS OS*); **the SUMMON key is the Super (menu)
key**, held; **the first ROOMS** are THE LITANY (`foot`), a web browser (Chromium), an SDR tool (SDR++, receive only)
and a file manager (PCManFM).
