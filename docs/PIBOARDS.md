# The Linux boards: one program, a file for each board (C-457)

*The user, 2026-11-21: the Cardputer Zero and the GamePi20 both run on a Pi Zero, so the code that works on any Pi
Zero device is shared, and each device adds only a thin layer for itself -- easier to write, lighter on memory, and
faster. The ESP32 boards already work this way: `firmware/esp32/` is one firmware, and each of its thirteen boards is
an `[env:]` in `platformio.ini` with its own pins.*

`firmware/pizero/` is one C++ program for every Linux board. What differs between them is in two places, and nothing
else in the program knows which board it is on:

| Where | What | How many |
|---|---|---|
| `src/hal/` | the **side**: `device.cpp` (a framebuffer, evdev, sysfs) or `window.cpp` (an SDL window on a computer) | two, for every board |
| `src/boards/<id>.cpp` | the **board**: its name, its screen's size, keyboard or pad, its input device, the game's ten keys, and what a pad's buttons mean on a page (`src/board.h`) | one per board |

CMake's `ZERO_BOARD` picks the board file (`BOARD=gamepi20 ./build.sh`); on a device it is kept in
`~/.config/daemons/board`, written once by `tools/install.sh` (`BOARD=gamepi20 tools/install.sh codemusic@daemons-gamepi`).
Everything above them -- the game on mGBA's core, the one save kept in step with the hub (C-380, C-397), the GAMES page
(C-395), every page, LINK, the caps (C-444) -- is the same program on every board.

**The canvas.** Every board has a canvas of its own size, and the pages fill it (C-593; the user, 2026-11-27: "each
device should take full advantage of its screen"). A board file names it (`board::CANVAS_W`, `CANVAS_H`): the screen
itself, or the screen at a whole fraction of its size where its pixels are small, shown a whole number of times over
so they stay square and sharp (C-468).

| Board | Screen | Canvas | Shown | The game |
|---|---|---|---|---|
| Cardputer Zero | 320x170 | 320x170 | once | 240x160, once, the companion either side |
| GamePi20 | 320x240 | 320x240 | once | once, in the middle (DRAFT: drawn unseen) |
| Game HAT | 640x480 | 320x240 | twice | twice, in the middle (DRAFT: drawn unseen) |
| uConsole | 1280x720 | 320x180 | four times | four times (DRAFT: drawn unseen) |
| DAEMICOM | 480x320 | 480x320 | once | twice: the whole screen (DRAFT: drawn unseen) |
| HackberryPi | 720x720 | 360x360 | twice | three times, 720x480 across the top, the companion's strip under it |

The pages were first drawn for 320x170 and are still drawn so there, pixel for pixel. On another canvas they place what
they draw from its edges (`src/app.h`'s `lay`): more letters across, the rows that fit, the last lines at the bottom
edge. A page with a picture (HOME, CARE, PARTY) puts it beside its words on a wide canvas and across the top on a tall
one (300 high or more), the daemon as big as fits whole. A page of words (STEP, SAY, TALK, LINK, GAMES) on a tall
canvas, with a daemon carried, keeps its words to the top and has the daemon's strip under them, 120 high, where PLAY
has its own under the game (`denUnder`, `src/pages/parts.h`): the daemon in its den on the right, and beside it its
name, how it is, what it is doing and the day's care; with no daemon carried the page has its whole height. PLAY
shows the game as many whole times as fit the screen;
where that is bigger than the canvas shows things (the HackberryPi: a canvas pixel is two of the screen's, a pixel of
the game three), the hardware layer draws the game's picture over the canvas itself (`hal::game`). A new board needs
only its two numbers. `daemons-zero --canvas 360x360@2` draws as another board would, for pictures of one that is not
here.

**A pad.** A board with no keyboard (its behaviour is `src/boards/pad.cpp`, shared by every pad board) reads its buttons as the keys the pages listen for (`board::forPage`): A is ENTER, B
is ESC, SELECT is TAB, START is ENTER, Y is BACKSPACE, X is SPACE, L and R move along a row. In the game every button is
the game's, and **SELECT and START held together** go back to HOME. A page's hint is printed through `hint()`, so
"ENTER: DONE    ESC: BACK" reads "A: DONE    B: BACK" on a pad. LINK needs the hub's code typed: on a pad it is
`daemons-zero --pair CODE` over SSH until a page for picking it with the d-pad is written.

## THE THRESHOLD, and THE SANCTUM (C-628)

*The user, 2026-11-30: "you're riding right into the DAEMONS world ... a lot of features that are in the Pi Zero
within the DAEMONS launcher app, there should be ways to access it in the unified manner." By multiple choice: doors on
one screen now, a place that is walked later (C-640). The names are C-564's; every word is DRAFT.*

A board that starts in DAEMONS and has no launcher of its own starts on **THE THRESHOLD** (`board::THRESHOLD`): the
HackberryPi first, the uConsole (C-646), and the GamePi20, the Game HAT and the DAEMICOM (the user, 2026-11-30, asked
whether the other boards should have the same front: "Yes, all of them"). The Cardputer Zero keeps APPLaunch as its
front, with an icon for each app; `--page threshold` shows the doors on any board. It is one screen of doors, sized to
the canvas, and nothing behind any of them needs a console:

| the door | what is behind it |
|---|---|
| **EVOCATION** | the game, where it was left -- or, with none made yet, the page that makes it from the player's own ROM |
| **DAEMONS** | HOME and its row: the daemon, its care and its steps (LEAVE, or the way back, comes back to the doors) |
| **ENGINE ROOM, DASHBOARD, ACCOUNT, TALK** (and **CAPS** and the **KIT** where the board has them) | each app the program is. Until now an app was chosen only as the program started (`--app`, a launcher's icon), so a board with no launcher could not reach them |
| **THE SANCTUM** | the board's own things, below |
| **DEPART** | out of DAEMONS, to the board's desktop or console; it asks once more first. Only on a board with letters (below) |

The arrows (or F X Z C) choose and ENTER opens. The way back from an app's first page ends at the doors, where it used
to leave the program (`leaveApp`, `src/apps.h`); a run that is one app (`--app`) still leaves, as a launcher expects.
On a tall canvas the daemon carried is in its strip under the doors, as on PLAY and the pages of words; with none
carried the strip says why (not linked, the hub not answering, none sent).

**THE SANCTUM** has eight rows (seven on a board with neither a cap header nor radios of its own), each saying how
it stands; the list scrolls where the screen does not hold them all, and says MORE BELOW:

- **NETWORK** (`src/wifi.h`, `src/pages/network.cpp`): the Wi-Fi the board is on and the ones it hears, asked of
  NetworkManager (`nmcli`) as its console would. ENTER joins: an open network, or one the card already keeps the
  passphrase of, at once; any other asks for its passphrase, typed on the keys and shown as it is typed. R listens
  again. NetworkManager keeps the network, not this program. A program started at boot is not a person at the board's
  screen, so NetworkManager may refuse it: sudo is then tried, only where sudo asks no password (a Raspberry Pi's first
  user). A card with no NetworkManager says so. A pad, with no letters, joins only what needs no typing.
- **HUB**: LINK, the page HOME's row has.
- **PROGRAM** (`src/pages/program.cpp`): this program's build and the newest there is for the board -- `--update check`,
  `take` and `back` (C-515) as LOOK AGAIN, TAKE IT and GO BACK ONE, and START DAEMONS AGAIN to run what was taken.
- **POWER** (`src/pages/power.cpp`): START DAEMONS AGAIN (the save kept, the program stopped and started afresh, so its
  newest kept copy runs), RESTART THE BOARD, TURN THE BOARD OFF. Each asks once more. The last two are `systemctl`'s:
  the page first asks whether this user may (logind's `CanPowerOff`, else sudo with no password), and where neither is
  so it says what to type at the console and does nothing.
- **SOUND** (C-650, `src/levels.h`): the volume, LEFT and RIGHT a tenth softer or louder where the row stands --
  PipeWire's `wpctl` (never past full), else ALSA's `amixer` (Master, else PCM). Pairing a Bluetooth speaker is C-645.
- **THE SCREEN** (C-650): the first `/sys/class/backlight`'s brightness, LEFT and RIGHT a tenth, never below a twentieth;
  the board's setup lets the video group write it (the uConsole's: a udev rule), else the row says it cannot.
- **RADIOS** (C-650): CAPS (`docs/CAPS.md`), where the board has the cap header or radios of its own.
- **THE MIND** (C-650, `src/pages/mind.cpp`): where each part of the daemon's mind runs on this board, as THE BRAIN names
  them -- the brainstem and the thalamus here, language at home when the hub is in reach, hearing and voice, memory and
  HANDS to come (C-530, C-651, C-462), and the ring: anything of yours stays home. It tells; it does not yet choose.

Every program these pages run is started without a shell (`src/sys.h`), so a network's name or a passphrase is one
argument however it is spelled; `test/tests.cpp` checks that, and how nmcli's lines are read.

**On a board with no letters** (`board::KEYBOARD` false: the GamePi20's and the Game HAT's pad, the DAEMICOM's touch
screen) the front is fitted to what the hand has:

- **No DEPART door.** It would leave a player at a console with no keys. POWER is how such a board is started again,
  restarted or turned off; `sudo systemctl stop daemons@<user>` over SSH still ends the program.
- **LETTERS** (C-671; `src/letters.h`, `src/lettergrid.h`): a panel of keys at the foot of the screen, so what the
  doors ask to be typed is typed on the board itself -- LINK's hub and code, NETWORK's passphrase, ACCOUNT's code,
  the DASHBOARD's sign-in, TALK's words. It comes up by itself while the page in front is taking letters
  (`Page::letters`), and the page lays its last lines above it. Thirteen keys across: two rows of characters on one of
  four layers (abc, ABC, the digits with the marks an address needs, every other mark: all 94 printable characters,
  which `test/tests.cpp` checks) and a row of ABC, 123, SPACE, DEL, NEXT and ENTER.
  - **By a pad**: the d-pad moves, A presses the key under it, L and R change the layer; X is SPACE, Y is DEL, SELECT
    is NEXT (TAB), **START is ENTER** (the hints say so while it is up), B is the page's ESC.
  - **By touch**: a tap on a key presses it (`hal::touched` says where the tap was); a hold is ESC, as everywhere.
  - **For one key** -- a hint's R, S or L, which a pad has not: START (the band shows START: ABC), or a tap on the
    ABC tab in the band of a touch screen, brings the panel up; the key pressed is sent and the panel goes. B, START
    again, or a tap off the keys puts it away with nothing sent.
  A board with a keyboard never sees it, and its canvas has no room for it. `--tap FRAME:X:Y` scripts a touch for
  pictures, as `--press` does a key; in a window, a click is a tap on a board whose screen is touched.
- **NETWORK** also listens again on SPACE (a pad's X), and the hint names it. A refusal for want of the right
  passphrase is said as that, on every board, where NetworkManager says only "Secrets were required".
- **Not yet**: TALK's held key (speaking) cannot be held on a touch screen alone -- a SIGIL's SELECT holds it; and a
  tap still lands on the door chosen, not the door under the finger.

**Not here yet**: Bluetooth sound (a speaker or headset paired from inside; C-645), THE LITANY (C-566's terminal page),
and the place that is walked (C-640). **Seen**: on a Mac, as the HackberryPi's
canvas -- every door opened and left by scripted keys, NETWORK against a pretend `nmcli` (the list, a join with a
passphrase, a refusal in NetworkManager's words, an open one), PROGRAM against a pretend release, POWER as far as a
computer goes -- and as the GamePi20's, the Game HAT's and the DAEMICOM's canvases, by scripted buttons: the doors,
THE SANCTUM, its NETWORK, HUB, PROGRAM and POWER, HOME and back to the doors, and LETTERS by scripted buttons (the
GamePi20's canvas) and scripted taps (the DAEMICOM's): a code and a passphrase typed, one key sent. **Not on a device**:
the handheld was off the network on 2026-11-30, so whether NetworkManager lets the boot service's user join a network
there, and which way that board turns off, are not known until it answers; and no GamePi20, Game HAT or DAEMICOM has
run any of it -- so LETTERS has not been under a thumb or a finger, and the DAEMICOM's touch has not been seen to land
where it is aimed (its axes are `touch.conf`'s to set).

## The boards

| Board | `ZERO_BOARD` | Pi | Screen | Keys | Sound | Started by |
|---|---|---|---|---|---|---|
| **Cardputer Zero** (C-377) | `cardputer-zero` | CM0 (a Zero 2 W's chip) | 320x170 ST7789, `panel-mipi-dbi` | the TCA8418's 56 keys | ES8389, PipeWire | M5Stack's APPLaunch (an entry per app, C-509) |
| **Game HAT** (Waveshare; C-468) | `gamehat` | a full Pi: 3B, 3B+ or 4 | 3.5-inch 480x320 IPS on the HDMI (sent 640x480) | d-pad, A B X Y, START, SELECT, L, R on GPIO | the HDMI's sound, to its speaker | `daemons@<user>.service` at boot |
| **GamePi20** (Waveshare) | `gamepi20` | Zero 2 W (a first Zero or Zero W runs the companion; the game at full speed is unlikely) | 2-inch 320x240 ST7789VW on SPI0 | d-pad, A B X Y, START, SELECT, L, R on GPIO | a speaker on PWM (GPIO 18) | `daemons@<user>.service` at boot |
| **uConsole** (ClockworkPi; C-514) | `uconsole` | CM4 (to confirm) | 5-inch 1280x720 IPS on DSI (a 720x1280 panel, turned; the canvas four times its size) | its own keyboard (a USB HID: keys, a trackball, a joystick), d-pad, A B X Y, SELECT, START | PWM to two speakers and the jack; a microphone through the jack | the desktop, or `daemons@<user>.service` with `boot` |
| **DAEMICOM** (C-512; a Pi 5, DRAFT) | `daemicom` | Pi 5, booting from its SSD | 3.5-inch 480x320 ILI9486 on SPI0 (`piscreen`), XPT2046 **touch** | touch (a tap ENTER, a hold ESC, a swipe an arrow); a SIGIL read as a pad | the Pi's own, to a speaker; a USB microphone | `daemons@<user>.service` at boot, the desktop kept on HDMI |
| **HackberryPi** (ZitaoTech; C-593) | `hackberry` | Zero 2 W | 4-inch 720x720 on DPI (`vc4-kms-dpi-hyperpixel4sq`); the canvas twice its size | a BlackBerry keyboard (Q10, Q20 or 9900) and its trackpad, one USB HID | none of its own: the HDMI's, or Bluetooth | `daemons` from its console, or `daemons@<user>.service` with `boot` |

### The GamePi20

Waveshare's wiki (GamePi20) gives the pins; `tools/boards/gamepi20.sh` turns them on, once, with sudo, then a reboot:

- **The screen**: `dtoverlay=mipi-dbi-spi` on SPI0 CE0, DC 25, RESET 27, backlight 24, told the ST7789VW's start-up by
  `/lib/firmware/panel.bin`, which the script writes (the kernel's own form for it; MADCTL 0x60 turns it 320 wide, and
  `GAMEPI_MADCTL=0xA0` turns it the other way up). Waveshare's own image used `fbcp-ili9341` instead; the kernel's
  driver needs nothing built. `hal/device.cpp` finds the panel's framebuffer by its name, so a monitor in the HDMI
  never takes it.
- **The buttons**: one `gpio-keys` device, `daemons-pad.dtbo`, compiled by the script: UP 12, DOWN 20, LEFT 21, RIGHT 13,
  A 23, B 4, X 22, Y 17, START 26, SELECT 16, L 5, R 6 (BCM), pulled up and pressed low, each sending the gamepad code
  it is named for (BTN_A, BTN_START...). One device, not twelve `gpio-key` lines: the program reads one.
- **The sound**: `audremap,pins_18_19` puts the Pi's PWM audio on the speaker's pin; no mic.
- **The cell**: a 14500, not included. No fuel gauge the kernel knows, so the bar shows no percentage.
- **It starts on THE THRESHOLD** (C-628, above): the doors fill its 320x240, chosen with the d-pad, A opens and B goes
  back. No DEPART (it has no keys for a console): POWER, in THE SANCTUM, turns it off. What a page asks to be typed is
  typed with LETTERS (C-671, above): START brings it up for one key.
- **Seen on the device: not yet** (DRAFT). The overlay's parameter names and the panel's turn are the first things to
  check when it first boots.

**Setting one up**: Raspberry Pi Imager writes **Raspberry Pi OS Lite** to a microSD (64-bit for a Zero 2 W, 32-bit for a
first Zero), with the hostname `daemons-gamepi`, the user, the Wi-Fi (2.4 GHz) and SSH set there. The Pi Zero has no
storage of its own: without a card it does nothing, and the screen stays dark. Then from the computer:
`BOARD=gamepi20 tools/install.sh codemusic@daemons-gamepi`, which builds on the device and prints the two lines to run
there with sudo (the setup and the package), and a reboot.

### The Game HAT

A HAT for a full-size Pi (3B, 3B+, 4B), from Waveshare's wiki (Game_HAT); `tools/boards/gamehat.sh` makes it ready:

- **The screen** is on the Pi's **HDMI**, not SPI: a short HDMI bridge from the Pi to the HAT. Waveshare sends it
  640x480 (`hdmi_cvt=640 480 60 1 0 0 0`), which the HAT fits to its 480x320 panel; the kernel's driver ignores
  `hdmi_cvt`, so the script also puts `video=HDMI-A-1:640x480@60D` in `cmdline.txt`. The program draws on that HDMI's
  framebuffer, the canvas twice its size. A Pi 4 has a second HDMI, free for a TV (THE DESK, C-449); a Pi 3 has one.
- **The buttons**: UP 5, DOWN 6, LEFT 13, RIGHT 19, A 26, B 12, X 16, Y 20, START 21, SELECT 4, L 18, R 23 (BCM). Waveshare
  read them with `mk_arcade_joystick_rpi`; we make the same one gpio-keys device as the GamePi20's.
- **The sound** comes down the HDMI to its speaker and earphone jack: nothing to turn on.
- **The cell**: an 18650, not included; 1 to 2 hours of play by Waveshare's count. Its switch is OFF before the cell goes
  in, and nothing over 7 V may reach its charger.
- **It starts on THE THRESHOLD** (C-628, above), as the GamePi20 does: the same canvas, the same buttons, no DEPART.
- **Seen on the device: not yet** (DRAFT).

**Setting one up**: Raspberry Pi OS Lite (64-bit) on a microSD with Raspberry Pi Imager (hostname, user, Wi-Fi, SSH),
then `BOARD=gamehat tools/install.sh codemusic@<its name>`, the two lines it prints, and a reboot.

### The uConsole (C-514)

ClockworkPi's uConsole is a whole computer, keyboard and desktop included, on a Raspberry Pi CM4 (the user's, to be
confirmed on the device), with HackerGadgets' AIO board in its expansion slot (also to confirm). Its screen, keys, sound
and cells already work under its desktop, so `tools/boards/uconsole.sh` adds only what DAEMONS needs:

- **The screen**: a 5-inch 720x1280 panel held landscape, so the canvas is turned a quarter (`ZERO_ROTATE`, a drop-in for
  `daemons@.service`) and drawn four times its size: a 320x180 canvas, the whole 1280x720 (C-593; DRAFT, drawn unseen). It draws on the framebuffer, so the
  desktop must not hold the screen.
- **It boots into DAEMONS** (C-646; the user, 2026-11-30: "it does boot right into it, though you can exit to go back
  ... an entire OS, like a next level AI embedded one"): the whole screen, starting on **THE THRESHOLD**. **DEPART**
  ends DAEMONS and the desktop starts (a drop-in for `daemons@.service`: the two conflict, and after a clean stop the
  display manager is started, unless the uConsole is shutting down). On the desktop, the **DAEMONS** launcher starts the
  service again, which closes the desktop (a polkit rule lets this user start that one service, nothing else).
  `uconsole.sh <user> desktop` keeps the desktop first instead. The whole operating system it is to become -- the
  BRAIN's regions on it (C-530), and what an OS needs beyond the doors -- is C-646, designed in `docs/OS.md`.
- **THE GRIMOIRE's session** (C-649): DAEMONS runs under **labwc** as a kiosk -- the service starts `labwc -S
  daemons-zero` on the seventh console with its own PAM session, so DEPART ends both. This board alone draws with SDL on
  the device (`ZERO_SCREEN_SDL`, CMake turns it on for `uconsole`; `hal/window.cpp` full screen, its joystick by
  `board::rawKey`, its cell from `hal/sysinfo.cpp`), so its build needs `libsdl2-dev` (install.sh, and GitHub's uconsole
  job only: SDL's headers would turn every other board's LovyanGFX to SDL; the volunteers' list leaves it out for now).
  **ROOMS** on THE THRESHOLD opens `~/.config/daemons/rooms.conf`'s programs full screen (THE LITANY `foot`, the browser,
  SDR++, PCManFM at first); **SUPER + ESC** brings DAEMONS back with the room still running. **SUPER alone** is the
  SUMMON key (C-462): what you want, typed, done by HANDS (`docs/ZEROKIT.md` 5). The panel is turned by
  `wlr-randr` in labwc's autostart (`UCONSOLE_TRANSFORM`, 90 until seen).
- **The keys**: one USB HID from the keyboard's own chip -- the keys, the trackball as a mouse, and a joystick. A switch
  on its back sets A B X Y SELECT START to keys (A `j`, B `k`, X `u`, Y `i`, SELECT space, START enter) or to joystick
  buttons; the d-pad is always the arrows. **Either mode plays**: the keyboard and the joystick are read together
  (`hal/device.cpp` opens every input a board reads; `board::rawKey` names the joystick's buttons 1 to 10). No shoulder
  buttons: X and Y are L and R.
- **The sound**: PWM on GPIO 12 and 13 (`audremap,pins_12_13`, in the uConsole's own config) to its amplifier and the
  jack; the jack takes a headset's microphone. Nothing is turned on for sound.
- **The cells**: two 18650s read by the AXP228 (`axp20x-battery`): the percentage shows.
- **The radios**: the AIO's, in `docs/CAPS.md`. The script adds its lines to config.txt where missing (SPI1, the UART,
  I2C, the RTC) and takes the serial console off the GPS's UART; it powers nothing on.
- **AI on it**: a placeholder. Every AI harness takes THE BRAIN's shape (`docs/BRAIN.md`, C-517); the uConsole's part is
  C-530 (brainstem, cerebellum, HANDS, its own thalamus when the hub is away, a small CPU cortex where it fits).
- **Seen on the device: not yet** (DRAFT).

**Its probe**: `BOARD=uconsole tools/install.sh <user>@<its name> probe` runs `tools/probe.sh` and then
`tools/boards/uconsole-probe.sh` (a board's own `<board>-probe.sh` follows the common one), reading only: the core and
which image, the desktop holding the screen, the keyboard's devices, the AIO's USB ids, SPI1, UART and power lines
(`pinctrl get`), the modem, sound and the cells.

**Setting one up**: put it on Tailscale, then `BOARD=uconsole tools/install.sh <user>@<its name>`, the lines it prints,
and a reboot -- the probe first, to read what it has.

### The DAEMICOM (C-512)

The console (DRAFT: *the DAEMICOM Interactive Computer*, DCM-001, "It's running even when you're not."): a Raspberry Pi 5
booting from its SSD, the generic **3.5inch RPi Display** on its pins, a microphone and a speaker. The plan for the
console as a whole -- THE THRESHOLD, the SHEWSTONE modes (DUET, SPLIT, MIRROR, OFF), THE SANCTUM -- is C-564 to C-568.

- **The screen**: LCD35 / MPI3501, an ILI9486 at 480x320 behind shift registers on SPI0 CE0 (DC 24, RESET 25), driven by
  the kernel's own `piscreen` overlay (`tools/boards/daemicom.sh`: `dtoverlay=piscreen,speed=16000000,rotate=90`). Its
  framebuffer is found by the driver's name (`ili9486`), so the desktop's HDMI framebuffer is never drawn on. Its
  canvas is the whole 480x320 (C-593; DRAFT, drawn unseen).
- **Touch** -- the first board with it: the XPT2046 on CE1 (PENIRQ 17) is the kernel's `ads7846`, raw 0..4095 on each
  axis. `src/touch.cpp` reads it as the keys every page already listens for: **a tap is ENTER, a hold (600 ms) is ESC**
  -- in the game, back to HOME -- **and a swipe is an arrow**, as the companion's swipes move on the phone. Any board with
  a touch screen gets it: `hal/device.cpp` finds the device by what it reports (BTN_TOUCH with ABS_X and ABS_Y;
  `ZERO_TOUCHDEV` names one). A screen whose axes lie differently is calibrated with one line in
  `~/.config/daemons/touch.conf` (or `ZERO_TOUCH`): `minX maxX minY maxY swapXY invX invY`, e.g. `200 3900 300 3800 1 1 0`.
- **A SIGIL** (any USB or Bluetooth game controller) is found by its gamepad buttons and read as a pad (`boards/pad.cpp`).
- **The desktop stays**: the user keeps Raspberry Pi OS with its desktop on the HDMI ports; DAEMONS starts at boot on the
  small screen only.
- **It starts on THE THRESHOLD** (C-628, above): the doors over the daemon's strip on its 480x320. A swipe chooses, a
  tap opens the door chosen, a hold goes back (`touch.h` reads the screen as keys, so a tap does not yet land on the
  door under the finger). No DEPART. LETTERS (C-671, above) is the first thing on it tapped where it is drawn: its
  keys are 36 pixels square. What this screen is to be in the end -- the daemon's own, C-567 -- is still that ticket's.
- **AI on it**: THE BRAIN's shape (C-530): a small CPU cortex, whisper and piper locally, and a node of THE MESH.
- **Seen on the device: not yet** (DRAFT). First to check: the overlay loads on a Pi 5, the screen's turn, and the
  touch's axes.

**Setting one up**: `BOARD=daemicom tools/install.sh <user>@<its name>`, the lines it prints, and a reboot.

### The HackberryPi (C-593)

ZitaoTech's HackberryPi Zero: a Raspberry Pi Zero 2 W in the body of a BlackBerry, the first board with a square screen.
From the maker's pages (github.com/ZitaoTech/Hackberry-Pi_Zero: Screen, Keyboard, I2C-Port) and `tools/probe.sh` on the
first one (2026-11-27: Raspberry Pi OS Lite, Debian 12, 64-bit, kernel 6.12, the 9900 keyboard):

- **The screen**: 720x720 on DPI, turned on by one line, `dtoverlay=vc4-kms-dpi-hyperpixel4sq`. One framebuffer
  (`vc4drmfb`, 16 bits), so it is fb0. DPI takes nearly every pin: no SPI, no cap header, and **I2C must stay off**
  (`dtparam=i2c_arm=on` leaves the screen black, the maker warns); a STEMMA port on GPIO 10 and 11 is the one bus left.
  The kernel can only turn the backlight on or off; its brightness is a button on the top edge. **Its canvas is
  360x360, shown twice over: the whole square** (C-593; it was 640x340 in the middle, nearly half the screen dark, until
  the user saw it). HOME and CARE have the den across the top, 352x200, the daemon three times its size in it, and the
  words under it; the lists have more rows; and **a page of words (STEP, SAY, TALK, LINK, GAMES) has the daemon under
  it**, in the strip PLAY has under the game, so the daemon stays where it was from page to page (the user,
  2026-11-27). **The game is three times its size, 720x480, across the top**, drawn
  straight onto the screen, and under it a strip of 240 with the daemon in its den, the hour, the save's mark, and the
  game's keys as this keyboard has them (MOVE W A S D, A L, B K, START ENTER, SELECT SPACE, L Q, R P, MENU the back
  key): a keyboard's keys are not a pad's, so they are said. DRAFT words.
- **The keys**: the keyboard and trackpad have a chip of their own (Vial firmware) and reach the Pi as one USB device,
  `ZitaoTech HackberryPi9900`: a keyboard, a mouse (the trackpad; not read), and two control devices. A red switch on
  the side sends them to the Pi or out of the lower USB-C to another computer, and a red button beside it powers the
  USB hub: without it there are no keys. **The keyboard can leave and come back while DAEMONS runs** -- on its first
  day the hub left the bus twice. When every input has left, the program looks for its inputs again once a second and
  takes the keys again; the keys that were down as it left are let go.
- **Its keymap, read from the chip** (Vial's raw HID, read commands only, 2026-11-27; a keymap can be changed in Vial,
  so another one may differ). Plain, then with the **right aA key** held:

  | the keys | plain | right aA held |
  |---|---|---|
  | top row: call, menu, trackpad, back, end | TAB, keypad `.`, a mouse button, keypad `/`, the keys' light | the light's steps, the other mouse button, PAGE UP, PAGE DOWN |
  | Q W E R T Y U I O P | the letters | `# 1 2 3 ( ) _ - + @` |
  | A S D F G H J K L del | the letters, BACKSPACE | `* 4 5 6 / : ; ' "` DELETE |
  | alt Z X C V B N M $ enter | SHIFT, the letters, `$` (Shift and 4), ENTER | SHIFT `7 8 9 ? ! , . ;` ENTER |
  | aA 0 space sym aA | CTRL, ALT, SPACE, nothing sent, the layer | CTRL `0` SPACE |

  A third layer holds the arrows on W A S D, the brackets and the light; no key of the plain layer turns it on as the
  map stands (the maker's page says a held key does: not pressed yet). **No key is ESC, on any layer**, and ESC is how
  every page and the game are left. So on this board (`src/boards/hackberry.cpp`):
  - **the back key goes back** (keypad `/`) and **the menu key is SYM** (keypad `.`) -- DRAFT: the chip's own program
    may send something else for a tap, and `ZERO_KEYLOG=1` prints any code still unread;
  - **the left aA key held and the delete key pressed goes back** too, on a page and in the game: both are plain keys
    in every keymap, so no page is one a player cannot leave;
  - **the marks type themselves**: `. , : / - ' ?` and the rest reach a page as what they type (`Key::Mark`), and a
    digit with Shift held types the mark over it. An address is typed on LINK as it is written.

  The game's keys (DRAFT) are all plain ones: the pad on W A S D, A `l`, B `k`, START enter, SELECT space, L `q`, R `p`
  (`~/.config/daemons/keys.conf` changes any). On a page: F X Z C move as on the Cardputer Zero, ENTER chooses.
- **The sound**: none of its own -- no speaker, no microphone, no jack; ALSA lists only the HDMI. Bluetooth is there
  (a headset or a speaker: to come).
- **The cells**: two Nokia BL-5C, swapped one at a time without stopping (5 hours on the command line by the maker's
  count). Nothing the kernel reads: the bar shows no percentage.
- **It has a console of its own**: a login on its screen reads the same keyboard and draws on the same framebuffer.
  `tools/boards/hackberry.sh` writes `daemons`, a command that takes the keys while DAEMONS runs and hides the console's
  cursor; DEPART on THE THRESHOLD gives both back. With `boot`, DAEMONS starts at boot on a console of its own (the
  eighth), and the first console is shown again when it stops.
- **It starts on THE THRESHOLD** (C-628, above): the game, every app and THE SANCTUM -- its network, its hub, its
  program and its power -- are doors on one screen, so nothing on it needs that console. To take a new build:
  THE SANCTUM, PROGRAM, TAKE IT, START DAEMONS AGAIN.
- **Its system is Debian 12**, a release behind the other boards' 13 (the first one's card: Raspberry Pi OS Lite from
  mid-2025). A program built in 13 does not start there (`GLIBC_2.38 not found`); one built in 12 starts on both. So
  GitHub builds this board in Debian 12 (`system: bookworm` in the workflow's matrix), and the hub's volunteers' list
  leaves it out until their container does the same (`tools/build.Dockerfile` takes `SYSTEM=bookworm`). `--update`
  asks a new build to say its version before keeping it, so one that will not start is refused ("would not run here")
  and never made current.
- **Seen on the device** (2026-11-27): the package built in Debian 12 (`tools/package.sh` in a container on arm64, two
  minutes) installed and started. With `boot`: DAEMONS on the screen 12.7 seconds after power on, on the eighth
  console, the keyboard held, 15 MB of memory and about one hundredth of a core on HOME; stopped, the first console
  shown again as it was. Sound: nothing opens with no screen in the HDMI, and the program carries on. The key path,
  with a test keyboard made in the kernel (uinput) sending the chip's codes: an address typed on LINK with its marks,
  SYM and H, the `$` key, the back key, CTRL with delete, and the keyboard leaving with CTRL held and coming back. The
  first build on the device itself stopped at step 40 of 167: the handheld lost power or froze (no clean shutdown in
  its records, and its journal is kept in memory only, so which is not known) -- so it is installed from the package.
  **The whole screen** (C-593, the same day): HOME and LINK filling the 720x720 framebuffer; a testing build of the
  game from a folder in memory, three times its size across the top, about two thirds of one core (it runs 126 frames
  a second flat out, the GBA 59.7), 52 degrees, never throttled; the test keyboard pressing START, A and the pad,
  the back key to HOME and ENTER back into the game where it was; and the picture drawn point by point as a turned
  screen's is (`ZERO_ROTATE=2`), whole. The folder was removed after: no game is kept on it.
- **Not yet** (DRAFT): a key pressed by a thumb (what the menu and back keys really send; how the arrows' layer is
  reached); the glass itself seen (the framebuffer was read); the player's own ROM made into the game on the device;
  HOME with a daemon carried (it is not linked to a hub), and so the daemon under the pages of words, which shows
  only with one carried (drawn on a Mac through a hub that changes nothing; the handheld was off the network that
  evening); `daemons` typed at its console and DEPART pressed on THE THRESHOLD; THE THRESHOLD and THE SANCTUM
  themselves (C-628: drawn and driven on a Mac; the build that has them reaches the handheld with
  `daemons-zero --update take` over SSH this once, and from then by PROGRAM's TAKE IT);
  sound by Bluetooth (C-645); a line on HOME when no keyboard is found (C-595).

**Setting one up**: Raspberry Pi OS Lite (64-bit) on a microSD with Raspberry Pi Imager (hostname, user, Wi-Fi, SSH) and
the screen's line in `config.txt`; then `BOARD=hackberry tools/install.sh <user>@<its name>`, which builds on the device,
installs, and writes `daemons` -- a long build for a Zero 2 W, so on its charger; or the package GitHub builds for it,
`daemons-zero-hackberry.deb` in the `pizero` release, with `sudo dpkg -i`, and the setup script from a copy of
`firmware/pizero/tools/`. `sudo ~/daemons-zero/src/tools/boards/hackberry.sh <user> boot` starts it at boot.
`tools/install.sh <user>@<its name> probe` first, to read what it has.

**What the two handhelds' setups share** is `tools/boards/common.sh`: the buttons as one gpio-keys device from twelve pins
(`pad_buttons`), our lines in config.txt between two marks (`config_lines`), and DAEMONS at boot (`start_at_boot`). A
board's own script is then only its pins and its screen.

## Adding a board

1. `src/boards/<id>.cpp`, from the nearest of the six (a pad board calls `boards/pad.cpp`): its `ID` (the start of the name it gives the hub), `NAME`, screen,
   `KEYBOARD`, `INPUTS` (every one that opens is read), the game's keys, `forPage`, `word`, `rawKey` (codes of its own,
   or none), `CAP_HEADER` (the Cardputer's EXT header: only the Zero), `RADIOS` and `builtInRadios` (C-514).
2. If it has no launcher: `tools/boards/<id>.sh`, its pins and screen, using `common.sh` for the rest.
3. A row in the table above, and in `LAYOUT.md` if a folder moved.

Next in line: a 3.5-inch 480x320 SPI screen on a Zero 2 W (the user, 2026-11-21) -- a board file, and the canvas once
its size (480 is not two times 320).

## Mind and machine

The companion's rule (`LAYOUT.md`, C-387) holds here too: what is the daemon's own mind is written in the words of
psychology, what renders or routes a model in the words of machines, and a mind module never calls a model itself. The
Linux program has no mind module yet -- its daemon is the hub's -- so a board, a screen or a radio is neither.
