# The hub: a CoreMP135 that never sleeps (C-168)

*Planned 2026-10-18 by a research workflow (M5Stack's documents, schematics, device trees and buildroot overlay; the
companion's own code read line by line; a critic pass), then brought up on the bench. The user: "I was thinking it could
be a server ... it would host bind and link companions", "and also serve lora and LLM". What has been run on the board
says so; everything else is the plan.*

## What it is

An **M5Stack CoreMP135**: an STM32MP135 (one Cortex-A7, 32-bit ARM), about 441 MB of memory that Linux can use, a
microSD card, two Ethernet ports, two USB-A ports behind a hub chip, a 320x240 touch screen, and the M5-Bus. Stacked on
it: a **LoRa433 v1.1** module and a **Module LLM** on its **LLM Mate**. It runs M5's Debian 12 image (kernel 5.15.118).

It can be the always-on home for everything the Mac does today while awake:

| | how | phase |
|---|---|---|
| **the companion server** (bindCompanion) | Node 22 (the last Node with a 32-bit ARM build), as a systemd unit | 1, 2 |
| **the cable bridges** (linkCompanion) | one bridge per board, started by udev, for boards on an allow-list | 3 |
| **a screen** | the framebuffer and touch, a small status app; PAIR A PHONE behind a confirm | 4 |
| **the daemons' offline AI** | the Module LLM over the Mate's Ethernet on the second port, as a talk provider | 5 |
| **a LoRa gateway** | the LoRa433 on SPI, a small userspace driver, relaying broadcasts (C-134) | 6 |

## Two ways to run the companion

Either works; choose by whether a computer is always on.

| | **the Mac (or any computer) serves** | **the hub serves** |
|---|---|---|
| start | `./bindCompanion.sh always` (a login agent; the Mac kept awake on power) | `hub/phase0.sh`, `phase1.sh`, `phase2.sh` (below), once |
| the store | `server/companion.sqlite` beside the code | `/var/lib/daemons-companion/` on the hub, backed up nightly |
| the save | the file `savePath` names, read in place | a copy in the hub's shared folder; `./syncCompanion.sh` keeps it and the computer's in step, both ways |
| when the computer sleeps | the phone, the boards and the relay lose the companion | nothing changes |
| the site | `./bindCompanion.sh`, at localhost:8081 | the hub serves it: `http://<hub>:4730` at home, or its tailnet name anywhere; a browser pairs once with a code from the hub's screen. `./syncCompanion.sh site` sends a new build. Machine-only settings (pairing codes, network, relay, Home Assistant) show only through the tunnel |
| THE ENGINE ROOM (C-330, C-342) | -- | the hub's admin, one web app at `http://daemons-hearth:4730/admin/` (home network and tailnet only), added to the phone's home screen; pairs once with a code from the hub's screen or from any paired ENGINE ROOM (KEYS). Its JOBS do what the command line did: the save, art, DEBUG patches, backups, deploy and the commons' keeper, run by THE HANDS on the computer (`hub/hands.sh install`, once); the site is built on GitHub at every push and the hub fetches it by itself. DEVICES also flashes a board from the browser it is open in (C-475, DRAFT), on its HTTPS name: the builds come from the `firmware` release, and the hub learns NEVER_FLASH from a LOOK by THE HANDS -- until it has, it refuses every board |
| pairing a phone | the site's PAIR A PHONE | hold the hub's screen for two seconds: a code, the address and the tailnet name (C-170) |
| linking a board by cable | `./linkCompanion.sh` | the same, through the tunnel (the board then finds the hub over Wi-Fi) |

Moving from one to the other is "The cut-over" below, and the way back is at its end. `.hub`'s `SERVER_ON_HUB=1` is what
tells a computer's scripts that the hub is the server.

## Decided (the user, 2026-10-18)

- **The hub if it works well, roverbyteseer if it does not.** Either way the server stops depending on the Mac being
  awake (C-82).
- **The save comes to the hub as a copy**: from a share, or pulled off the GBA to where the server can see it. Never the
  user's own save.
- **The hub may transmit on 433 MHz** in this setting. An **868 MHz module comes later**, so the hub relays across both
  bands -- the boards are split between the two today.
- **The Module LLM answers if it answers well**, and n8n takes over when it is busy. n8n stays where it is: it does not
  move onto the hub.

## Before the cut-over: what the critic found

Five things the plan has to settle before the hub takes over from the Mac (Phase 2). None is a hardware question.

1. **The save must go both ways.** SYNC writes the save (LINKED, the AWAY answers, met daemons, experience, the casino)
   and marks those gains applied in the same transaction. A written copy that never returns to the game loses them for
   good. The hub has no save picker, so it needs `POST /api/save` (upload a copy, check it, back up, write) and
   `GET /api/save` (the written bytes), gated like SYNC; the phone already carries Delta saves through Files.
2. **The copied store carries settings that beat config.json.** A `savePath` row (a Mac path), a `host` row, and the
   marriage to one game's trainer. After copying it: clear `savePath` from the hub's loopback, check that settings
   report config.json, and decide which game the hub serves -- a different game means a fresh store or an explicit,
   local-only "marry this save" action, never a hand edit.
3. **Backups.** The hub would hold the only copy of the goals, the ledgers, every phone and board key, the relay and
   Home Assistant secrets and the shared Wi-Fi list, on a microSD card in a box that can lose power. Keep the store, its
   config and the save copy outside the clone; snapshot it consistently (`VACUUM INTO`, never a copy of the live file),
   encrypt it, and push it off the card; rehearse a restore once.
4. **Only one server.** linkCompanion.sh, `updateCompanion.sh --link` and `./bindCompanion.sh` all start a server on the
   Mac when none answers on 4730, which would bring the Mac's old store back and split phones between two. At the
   cut-over the Mac's store is renamed, and the scripts learn to refuse and say "open the tunnel" instead.
5. **Every client follows the address.** Wi-Fi boards keep the server's address from their state, so the address the
   hub advertises must be its LAN port's, never the LLM link's or a tunnel's (a `lanInterface` setting, with a test).
   Then: the relay's Forward, the Tab5 and the phones re-paired, the BOX-3's companion address, Home Assistant's
   `/ollama` URL.

## The phases

**Phase 0 -- bring-up** (`hub/phase0.sh`, run on the hub twice). New passwords, SSH by key only with fresh host keys,
the timezone, the root partition grown to the whole card; then the upgrade, the packages, and a read-only probe.
Each Ethernet port's MAC is pinned, because the board makes up a new one at every boot and the router gave it a new
address each time.

**Phase 1 -- the server by hand.** Node 22.23.3 in `/opt/node22`, a `daemons` user, the code in `/opt`, the data in
`/var/lib/daemons-companion`. `npm ci`, the typecheck and the tests on the board, then the server against a scratch
store, timed. Answers "can it run bindCompanion", with `bindCompanion.sh`'s Node gate the one expected blocker.

**Phase 2 -- always on, and the cut-over.** A systemd unit (memory-capped, waits for the clock), the five things above,
and `./bindCompanion.sh never` on the Mac.

**Phase 3 -- cable bridges.** One bridge per board by its USB serial, per-device queues in the server so boards do not
wait on each other.

*Built 2026-11-11* (`hub/bridges.py`, `hub/systemd/daemons-companion-bridges.service`, `hub/phase3.sh`). A supervisor
scans the hub's serial ports every 3 s and gives each board **on the allow-list** one `usb_bridge.py`, which already
follows that board by its serial if it is unplugged and comes back on another port. The allow-list is
`/var/lib/daemons-companion/boards.allow`, one USB serial per line (an ESP32-S3's is its MAC); it is read again each
scan, so adding a line links the board within seconds and removing one lets it go. A board not on the list is never
opened -- it is noted once in `boards.seen` and in the journal, with the line that would add it. Stopping sends each
bridge SIGTERM, so each lets its board go cleanly (a killed bridge left the Ultra waiting for a download). Each deploy
restarts the bridges on the new code. Installed once with the user's password:
`ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/phase3.sh'`; then `python3 hub/bridges.py --once` lists
what is plugged in and whether each is linked, and `journalctl -u daemons-companion-bridges` says what each board said,
its serial in front.

The server's command queue is one for every board (C-32 was written for one device); a command naming its board
(`to`, C-335) is taken by that board only. The site's commands (run, Wi-Fi, IR, remotes, networks) now take an optional
`device` in their body, which becomes `to` -- an unaimed command still goes to whoever asks first, and a Wi-Fi password
still only down a cable. The site and app do not aim yet: that waits on a board picker beside DEVICE.

**Phase 4 -- the screen.** Status, the boards on the hub, and pairing. **C-170** (decided 2026-10-20): the hub's
screen shows PAIR A PHONE -- a code and the address, after a hold and a confirm, so a visitor cannot pair themselves --
and the hub serves the site itself, so a browser anywhere at home opens the hub's address and pairs once with a code
from that screen, as a phone does. Until then the site runs on a computer, through the tunnel; a browser pointed at
the hub's port gets "pair this phone first", by design.

*The screen, built 2026-10-21* (`hub/screen.py`; every word on it DRAFT). Three pages, turned by a short touch anywhere:
**DAEMONS** -- how many companions are linked (heard from in the last 15 minutes) and the daemons on them, in colour
when linked and dimmed when asleep; **DEVICES** -- each one, how it is reached and when it was last heard; **THE HUB**
-- its address, the server, uptime, heat and memory, and the day. **Hold anywhere for two seconds** and it shows a
pairing code with the address, for ten minutes; a touch closes it. The touch is used without coordinates (its axes are
swapped against the panel and not yet calibrated), so nothing needs a precise tap. It draws with Pillow alone (no
numpy on the hub) into the panel's RGB565, only when what it shows has changed: 25 MB, about 4 s of CPU a minute.
`hub/phase4.sh` makes it a service (`daemons-companion-screen`, as the daemons user with the video and input groups).

**Phase 5 -- the Module LLM (C-180).** The Mate's RJ45 to the hub's second port on its own small network; a module
provider alongside n8n, extending the existing talk setting rather than adding a second one; the talk prompt rebuilt for
the module's short window.

*The rule it is built to (the user, 2026-10-22: "many boards connect to this device and we need it to be as quick as
possible for replies to not lag the device ui"): one small model is shared by every board, so no screen may ever wait
on it.*

1. **No device waits on a reply.** A talk is answered at once with an id ("heard you"); the device shows its daemon
   thinking and stays usable, and fetches the answer -- words, then voice -- when it is ready. The old one-request form
   stays for boards not yet moved. *(Server, app, Tab5: first. Boards: the hardware lane, once it is in.)*
2. **Most replies need no model.** Greetings, care (FEED, WATER, SLEEP), the CASINO's cheers and the like come from
   written lines, chosen by the daemon's mood and the day, at once. The model is for talk only. The same question in
   the same mood is answered from what was said before.
3. **One model, one queue.** The model is loaded at start and kept loaded. One queue in the server, by priority: the
   device in the user's hand first, daemons talking among themselves last. Replies for a board are a sentence or two
   (a token cap), and the first sentence goes as soon as it is made.
4. **A deadline, then the way it goes today.** If the module has not begun an answer within about two seconds, or its
   queue is long, the talk goes to n8n (the user's own model, then OpenRouter). With no internet it waits for the module.
5. **The voice on the module.** Text to speech made there, as the 16 kHz PCM the boards play -- no ffmpeg (5.5 s a call
   here, the slowest thing on the hub). Speech to text there too, so a recording never leaves the house.
6. **Measured before it is trusted.** Time to the first word and words a second, for each model the AX630C can hold
   (around 0.5-1.5B), before it answers anyone. *(The hardware lane: the module, its network, its models, the numbers.
   The companion lane: the queue, the deadline, the written lines, and the waiting on every device.)*
7. **Who speaks with which voice** (the user, 2026-10-22: "maybe we eventually make n8n for the index, and ax630 for
   talking to the daemon since I presume it cannot have multiple cloned voices"). The module's voice is MeloTTS: a few
   set voices a language, no cloning. So the INDEX keeps its cloned voice on n8n, and talking with a daemon moves to the
   module -- its thinking, its voice and its hearing, all in the house. *Earlier the same day the user had readings
   going to the module first; this takes its place until the benchmark says otherwise.*
8. **More than one module, later.** The user has several; each would be one more worker on the same queue (it already
   runs a number of jobs at once), every one loaded and answering in turn. One first, measured; then a second if the
   queue is often long.
9. **The benchmark** (`server/tools/ax630bench.ts`), run where the module can be reached -- on the hub, from the
   clone: `node --import tsx tools/ax630bench.ts http://<module>:8000 --out /tmp/ax630`. It lists what the module
   holds (`llm-openai-api` must be installed and restarted after each model), times each model thinking as a daemon
   would (first words, the whole answer, words a second), saves every voice as a WAV to listen to, and hears those
   voices back (and `--wav` a real recording). `report.md` holds the table. It only reads.

10. **Built (2026-10-27): the house provider** (`server/src/machine/house.ts`). Every module listed in the store's
   `ai.modules` -- the hub's own on its link, the standalone AX630 board on the network, more later -- is one worker,
   one talk at a time each. `talk.provider` "module" asks the first free one (hearing, thinking, voice); none free, or
   no first words in 2 s, and the talk goes to n8n; with n8n unreachable the module is waited on. One global
   `index.voice` chooses the INDEX's reader: n8n's cloned voice (the default) or the module. The list is written by the
   hub's discovery (`ai/discover.ts`, the hardware lane) through `setModules`, which keeps only modules that answer; the
   server never scans the network.
11. **Two boards, and the phone alone (C-197).** With the Compute Kit's address given beside the hub's module, a talk goes
   to an idle board already set up as that daemon, else to any idle one; a board that fails at once hands it to the other
   (what it heard is kept), and a deadline spent waiting on one still sends the talk to n8n. A watch linked to the phone
   asks the hub through it first, every time; when the hub does not answer, the phone does (`app/platform/watchTalk.ts`):
   its own speech recognition, the player's endpoint or else Apple's model, and its own voice, within THE MIND's ring.
   So the hub takes over again with the first talk it answers. With no relay set, a silent home costs up to 8 s an address
   (home, then the tailnet) before the phone begins; when under 45 s of the board's 150 are left, it does not begin. A
   daemon neither board is set up for is set up on one of them. Tested against stand-ins; not yet with two real boards,
   nor on a phone.

**The module as it stands (2026-10-28).** On the hub's own link (`hub/phase5.sh`): the hub 192.168.50.1/30, the module
.2 by DHCP. The hub cannot share its internet (no nftables NAT in its kernel), so the module fetches packages through the
hub's SSH: `ssh -R 1080 root@192.168.50.2` and apt's `Acquire::https::Proxy socks5h://127.0.0.1:1080` (set its clock
from the hub first, or apt refuses the lists). The hub's key logs in as root. Installed on M5's v1.4 image: the core
llm-* units brought up to lib-llm 1.10, `llm-openai-api` (port 8000), MeloTTS `melotts-en-us`, `whisper-tiny` (needs
`language=en`), `qwen2.5-0.5B-p256-ax630c` (the thinker, over StackFlow on 10001 with the persona as its setup prompt --
the OpenAI plugin keeps a pooled client's first system message and returns nothing for a user turn past ~70 characters).
**llm-llm leaks about 26 file handles a setup** (exit does not close the model's files): its limit is raised
(`/etc/systemd/system/llm-llm.service.d/nofile.conf`, 65536) and `llm-nightly.timer` restarts the AI units at 04:00
the hub's time (the user approved it). **The module has no internet, so no clock of its own**: it came up on Shanghai
time a year behind, and the 04:00 restart fired at a random hour. Since 2026-11-11 (the user approved it) the module is
on America/Toronto, its timer says `OnCalendar=*-*-* 04:00:00`, and the hub's `debian` crontab sets its clock every 15
minutes: `ssh -o BatchMode=yes root@192.168.50.2 date -s @$(date +\%s)`. Restart them together, never llm-openai-api
alone (it leaks the llm unit's slots): llm-sys, then llm-llm, llm-melotts, llm-whisper, llm-openai-api.

**Phase 6 -- LoRa.** The 433 gateway on SPI (CS, IRQ and RST on the module's DIP switches). The hub's own broadcasts are
registered as its own before it ever transmits, so it never answers itself.

*Built 2026-12-09, not yet run* (`hub/lora433.py`, `hub/lora433_test.py`, `hub/systemd/daemons-companion-lora.service`,
`hub/phase6.sh`). The LoRa433 v1.1 is a Ra-02 (an SX1278), driven straight over `/dev/spidev0.0` (SPI4) with the
boards' exact radio (lora.cpp: 125 kHz, SF9, 4/5, sync 0x12, preamble 12, CRC, 10 dBm) at 433 MHz -- an SX1278 reaches
no other band. **Nothing on the bus drives the module's chip select** (found 2026-12-16, after a crash loop whose
version reads came back 0x12 once and then 0x00, 0x0C, 0x5C): SPI4 has no `cs-gpios`, the 5.15 kernel's `spi-stm32`
never drives the NSS pin in master mode (it sets SSM), and the CoreMP135's M5-Bus carries no NSS pin anyway. The CS
switch's choices are M5-Bus pins 20, 21, 23 and 24: here pin 20 is PF2, **I2C2's clock** (never that one), 21 is PA6,
23 is PA5 and 24 is PC13. So the switch goes on pin 21 or 23 and `lora433.py` holds that GPIO low around every
transfer: `/var/lib/daemons-companion/lora.json`'s `"cs"`, e.g. `{"cs": {"chip": "gpiochip0", "line": 6}}` (the chip
and line as `gpiodetect` and `gpioinfo` name them). `--probe` reads the version a hundred times and passes only when
every read is 0x12, and the unit gives up after five failed starts in ten minutes. IRQ is not used (the chip's flags
are read twice a second) and RST is optional (`"rst"`, the same shape; its switch's choices are pins 8, PB13, and 22,
PB10), and `relay`, `send`, `dbm`. What it does: a broadcast heard on the air (SAY to everyone, ACT, REPLY) is told to the companion as heard by
LoRa (`/api/device/broadcast`, `via: lora`, as the device `hub-lora433`); a broadcast the companion has that has not
been on the air -- made on the app, the site or the Tab5, or a board's that came over Wi-Fi -- goes out once with its
own FROM and ID, so a board that had it by another way drops it, and the companion is told it went by LoRa so it is
never sent twice (only ones made after the gateway started: a restart never floods the air); a frame with hops left is
passed on once with one fewer, as the boards' mesh does. Its own frames' echoes are never told or passed on, and it
answers no act itself. `python3 hub/lora433_test.py` checks it against lora.cpp's frames byte for byte, a stub
companion and a pretend radio (29 checks). On the hub: `sudo bash /opt/daemons-companion/hub/phase6.sh` -- a udev rule
gives the daemons user the SPI and GPIO chips, `lora433.py --probe` reads the version register (0x12) and nothing is
installed if it does not answer; `lora433.py --listen 60` prints what is heard and sends nothing. **Left**: the CS
switch set and the first run (the user's hands); RELAY frames (8) from our boards out of reach of Wi-Fi -- a board in
reach tells the companion for them today; the hub would need the list of our tags first.

**Phase 7 -- later.** The 868 module; Node after Node 22's end of life (2027-04-30).

*The 868 module, chosen 2026-10-20:* M5Stack's **LoRaWAN EU868 Module** (SKU M148; an STM32WLE5, the RAK3172). It is
driven over a **UART with AT commands** -- LoRaWAN 1.0.3 class A, B and C, and LoRa P2P -- so the hub talks to it like a
modem, not through an SPI driver like the LoRa433's. The boards are split between 868 and 433 MHz (none on 915), and the
hub relays both. Transmitting on 868 is fine for this use where the hub runs; a product would need a module for each
region (US915 in North America, for one). When it arrives: set its UART DIP switches clear of the Module LLM's UART;
and P2P hears the 868 boards only if frequency, spreading factor, bandwidth, coding rate, sync word and preamble all
match theirs (docs/LORA.md).

## The cut-over (Phase 2)

*Decided 2026-10-20: the hub takes **the Mac's store** (goals, ledgers, paired phones, board keys, secrets), and serves
**the same save the Mac does**. The playground (the game in a browser, T-428) stays on another computer: a demo site is
a different job from this board's.*

**The save, both ways: `./syncCompanion.sh`.** SYNC writes the save, so a copy that only went to the hub would lose
what SYNC wrote at the next push. The script remembers the save as it was at the last sync and moves only the side that
changed; if both did, it stops and keeps both (`push` or `pull` chooses). It refuses to bring the hub's copy back while
the emulator has the save open. `art` sends DAEMONS' own pictures; `backups` brings the hub's nightly store snapshots
off its card. Its settings are in `.hub` (see `.hub.example`; never committed).

**In order:**

1. On the hub: `sudo bash ~/phase2.sh install` -- starts nothing. Then `sudo tailscale up` and approve the link, so
   talk reaches the voice server by its Tailscale name.
2. On the Mac: fill in `.hub`; `./syncCompanion.sh art`; `./syncCompanion.sh push` (the first copy of the save).
3. On the Mac: `./bindCompanion.sh never`, and stop any server still on 4730. Snapshot the store with the server
   stopped (`sqlite3 server/companion.sqlite ".backup companion.sqlite.cutover"`), copy it to the hub's home, and rename
   the Mac's to `companion.sqlite.migrated-<date>`.
4. On the hub: `sudo bash ~/phase2.sh cutover ~/companion.sqlite` -- installs it, starts the server, clears the
   store's own save path (a Mac path) so the shared save is read, and says so.
5. On the Mac: `SERVER_ON_HUB=1` in `.hub`. From then on `bindCompanion`, `linkCompanion` and `updateCompanion --link`
   start no server here; they say to open the tunnel (`ssh -N -L 4730:127.0.0.1:4730 <hub>`), through which the site,
   the bench tools and a cable bridge on the Mac reach the hub as if it were local.
6. Clients follow: the public relay's companion Forward to the hub's address (and a DHCP reservation for the hub's
   pinned MAC, so the address stays); Wi-Fi boards take the hub's address from their next state; re-pair the phones and
   the Tab5 (through the tunnel's site); the BOX-3's companion address and Home Assistant's `/ollama` URL.

**Updating the hub's server** after a push: `ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/deploy.sh'`
-- it pulls main, runs npm ci only when the lockfile changed, restarts, and goes back to the commit it was on if the
new one does not answer within a minute.

**Going back**: stop the hub's unit, `./syncCompanion.sh pull`, copy the hub's newest backup to the Mac's
`server/companion.sqlite`, take `SERVER_ON_HUB` out of `.hub`, point the relay back, `./bindCompanion.sh always`.

## Its name

**`daemons-hearth`** (the user, 2026-11-11; it was `CoreMP135`, M5's): `daemons-hearth:4730` on the tailnet,
`daemons-hearth.local` at home, `ssh debian@daemons-hearth`. `hub/rename.sh <name>` changes it everywhere the hub itself
keeps it (its own name, `/etc/hosts`, avahi, Tailscale) and restarts the companion. What the hub is told by **address**
(10.0.0.69: the pairing QR, every board) never notices; what was told its **name** -- a phone or a site pointed at it, a
companion that joined THE EXCHANGE through it, the n8n relay -- is told the new one.

## Rebuilding the hub from nothing

Everything that makes the hub is in this repo; what is not is listed after.

1. **The card.** M5's `M5_CoreMP135_debian12_20260626.7z` (docs.m5stack.com/en/compute/coremp135/image; 235,054,081
   bytes, SHA-256 `cb7ae58d22fdff062d67d446866f53c7d9810f5b9c5fa6b749f59204db73645a`), unpacked with 7-Zip and written
   to a microSD card of 16 GB or more (`dd` to the raw disk, or balenaEtcher). Into the hub, Ethernet to the router.
2. **Your key.** `ssh-copy-id debian@CoreMP135.local` (M5's default password, `temppwd`, once; phase 0 changes it).
3. `scp hub/phase0.sh debian@CoreMP135.local:` then `ssh -t debian@CoreMP135.local 'sudo bash ~/phase0.sh Area/City'`
   -- it reboots; `ssh-keygen -R CoreMP135.local` (new host keys), and the same command again.
4. `hub/phase1.sh` (Node 22, the `daemons` user, the clone; the tests, as a check), detached as its header says.
5. `hub/phase2.sh install`, then `sudo tailscale up` and approve it.
6. On the computer: `.hub` from `.hub.example`, `./syncCompanion.sh art`, `./syncCompanion.sh push`.
7. The store: a fresh hub starts from the newest backup -- roverbyteseer keeps the last 14 nights' (`ROVER_DATA/ARCHIVES/
   HUB BACKUPS/`, below), and `./syncCompanion.sh backups` keeps them on the computer too --
   `hub/phase2.sh cutover <it>` -- or, moving from a computer, "The cut-over" above.

**Or from its weekly image** (C-618): once `hub/image-setup.sh` has run, the hub streams an image of its whole card to
roverbyteseer's backup drive every Sunday at 03:30 (`ROVER_DATA/ARCHIVES/HUB IMAGES/`, the newest four kept), over
its own key, which there can only run `hub/image-receive.sh`. Write the newest to a card at least as large as the
hub's -- 64 GB since 2026-12-22 (`zstd -dc hearth-<date>.img.zst | sudo dd of=/dev/rdiskN bs=4m` on a Mac) -- and the
hub boots as it was that Sunday.
It is taken while the hub runs, so its data folder may be mid-write: restore the store from the newest backup (step
7) after. **Moving to a new card**, take a still one instead -- `ssh -t debian@daemons-hearth 'sudo
/usr/local/sbin/daemons-hearth-image --still'` stops the companion while the card is read and starts it again after,
so the store in the image is whole -- then write that one. The monthly starter image anyone can flash is not built
yet -- it needs every key, password and the household's data taken out first.

*Until 2026-12-22 no image was ever kept*: root's batch ssh had no host key for roverbyteseer and could accept none
("Host key verification failed", 6 and 13 December), and on 20 December, just after a reboot, roverbyteseer's name did
not resolve and one try was all the week had. Now `image-setup.sh` pins roverbyteseer's host key
(`/etc/daemons-hearth-image.known_hosts`; compare the fingerprint it prints with `ssh-keygen -lf
/etc/ssh/ssh_host_ed25519_key.pub` on roverbyteseer), asks roverbyteseer with the hub's key before it finishes, and with
`--now` takes the first image at once; the image asks again every 30 s for up to 15 minutes before it gives up, and
stops at once on a host key that is not the pinned one (`image-setup.sh --rescan` pins it again).

**Its nightly backups, off the card** (C-824): the store and the save are snapshotted every night at 03:30
(`hub/backup.sh`, 14 kept), and until 2026-12-22 those snapshots lived only on the same card. Now, at 04:15, the hub sends
roverbyteseer whatever of them it does not hold yet (`hub/offcard.sh`, run as root by `daemons-hearth-offcard.timer`)
over the image's own key, which there may also put backups -- named `companion-<date>.sqlite` or `save-<date>.sav`, and
nothing else -- into `ROVER_DATA/ARCHIVES/HUB BACKUPS/` (readable by roverbyteseer's user alone; the newest 14 of each
kept). Each is kept only once every byte has arrived; a snapshot written in the last ten minutes waits for the next night.
`image-setup.sh` installs it with the image, and `--backups-now` sends them at once. Neither these nor the image are
encrypted yet: the drive's share needs a sign-in (no guest access), and the vault's sealed backup (C-434) is the copy
that leaves home.

**Moving the hub to a new card** (C-825; done 2026-12-22, from the first 32 GB card to a 64 GB one, the hub off about
ninety minutes): a clone on the Mac is quicker than a `--still` image, which would stop the companion for hours at the
hub's pace.

1. `ssh -t debian@daemons-hearth 'sudo poweroff'`; once it is down, unplug it and take its card out.
2. The old card in the Mac's reader (macOS cannot read it: **Ignore**, never Initialize). Find it by its exact size and
   partitions (`system_profiler SPCardReaderDataType`, `diskutil list`) -- `dd` to the wrong disk erases it -- then
   `diskutil unmountDisk /dev/diskN` and read it:
   `sudo dd if=/dev/rdiskN bs=4m status=progress | tee >(shasum -a 256 > hearth.sha256) | zstd -1 -T0 -q > hearth.img.zst`
   (about 15 minutes; mostly empty, it comes to about 3 GB). Check it unpacks to the card's size with the same SHA-256.
3. The new card in, found and unmounted the same way, and written, then read back:
   `zstd -dc hearth.img.zst | sudo dd of=/dev/rdiskM bs=4m status=progress && sync && sudo dd if=/dev/rdiskM bs=1m
   count=<ceil(card bytes / 1 MiB)> | head -c <card bytes> | shasum -a 256` -- the same SHA-256 as the old card's.
4. The new card in the hub, and power. **It may not start the first time** (2026-12-22: a dark screen, no network);
   unplug it, seat the card again firmly, and power again. It comes up as it was: the same keys, address and tailnet name.
5. A bigger card: `ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/grow-root.sh'` (`--check` says
   first what it would do) moves the GPT's backup copy to the card's end and the root partition's end with it -- its
   start, name, type, GUID and flags kept -- and reboots; the filesystem grows as the hub starts.

Keep the old card, untouched, until the hub has run a day on the new one.

**Not in the repo, on purpose**: the store and its backups (every key and secret the companion has), `.hub`, your SSH
key, the Tailscale login, the relay's Forward address, and the router's reservation for the hub's MAC.

## Measured on the board

*Filled in as each phase runs. Raw output, addresses and serials stay out of this repo.*

### Phase 0

*Run 2026-10-18 and 19.* **Passed.** The first run took the 1 GB root filesystem to the whole card (28 GB) in one
reboot. M5's own `resize_mmc.sh` would have left it at 1 GB: the image's GPT ends at 1 GB, so the backup header has to
move first (`sgdisk -e`), and its fsck of the mounted root is skipped. The second run upgraded the image's packages and
installed the hub's (374 in all, ffmpeg most of them) in fifteen minutes: ten for the upgrade, four for the packages.
The single core was about 85% busy unpacking, so the card was not the limit.

| | found |
|---|---|
| system | Debian 12, kernel 5.15.118 (M5's build: apt does not update it) |
| memory | 441 MB; 378 MB available with nothing of ours running |
| card | 28 GB root, 6% used after the upgrade |
| clock | a hardware RTC (`/dev/rtc0`) and NTP synchronised; holding time through a power cut is test 17 |
| heat | 67 C idle, 75-76 C with the core flat out |
| Tailscale | `CONFIG_TUN=m`: kernel mode works, so talk can keep roverbyteseer's Tailscale name |
| boards' USB serial | `cdc_acm`, `cp210x`, `ftdi_sio` built; **`ch341` is not** (CH340 boards will not appear) |
| memory limits | `CONFIG_MEMCG=y` (systemd's MemoryMax works); no zram |
| overlays | `CONFIG_OF_OVERLAY=y` |
| LoRa's SPI | `spidev0.0` is SPI4 (`spi@4c002000`), the LoRa433's bus: no overlay needed |
| screen and touch | `fb1` is the ILI9342C; the touch is `EP0110M09` on `event0` |
| watchdog | `/dev/watchdog0` (listed, never opened: it reboots the board 32 s after) |
| M5-Bus power | not driven by Linux yet (PI3 unexported); measure 5 V before touching it (test 11) |
| the MACs | made up again at every boot; pinned per port in NetworkManager by `phase0.sh` |
| listening | SSH; avahi (mDNS); M5's nginx serving Debian's welcome page on 80 (disabled at boot, restarted by the upgrade) |
| in the way | **ModemManager** is enabled: it probes every new `/dev/ttyACM*` with AT commands, which would talk over each board on the hub. Masked in Phase 1. |

### Phase 1

*Run 2026-10-19 (`hub/phase1.sh`, detached under `systemd-run`).* **Passed: the hub runs the companion server.** The
one thing that refused was `bindCompanion.sh`'s Node gate, as expected.

| | on the hub (one Cortex-A7) | |
|---|---|---|
| Node | 22.23.3 armv7l, SQLite 3.51.3 | needs `libatomic1`, which M5's image lacks; V8's default heap here is 130 MB |
| `npm ci` | 58 s; largest process 108 MB | rolldown's ARM binding wants glibc 2.16, lightningcss 2.18 (Debian has 2.36); both load |
| typecheck (TypeScript 7) | 19 s, 101 MB, clean | `--singleThreaded` |
| tests | 5 min 15 s, one worker; **306 passed, 3 skipped, 2 failed** | the Mac, Node 22.23.3: the same suite in 5 s |
| least memory free | 271 MB, during the tests | the 1 GB swapfile was never touched (0 pages out) |
| ffmpeg | **5.5 s** for one second of sound | almost all of it start-up: Debian's build loads every codec; a handheld's talk runs it twice |
| server, cold | first answer in 15.0 s; 79 MB (94 MB with tsx's esbuild child) | |
| server, warm | first answer in 7.1 s; 65 MB, 64 MB idle, 66 MB after faces and routes | |
| a face | 0.3 s each | |
| routes | 10-15 ms (`/api/today`, `/api/goals`, `/api/broadcast/acts`) | `/api/index` answers 404 with no save, as it should |
| heat | 73 C at the end | |

**The two failures are the board's surroundings, not the server.** `api.test.ts` "the art (C-05)" asks for a daemon's
picture from DAEMONS' own art beside the clone, which arrives in Phase 2. `generated.test.ts` re-runs
`casino_art.py`, which compares PNG **bytes**: Debian's Pillow (9.4, classic zlib) compresses the same pixels
differently from the Mac's (11.1, zlib-ng), so it reports 25 files to write. The three skips include the two voice
conversions, whose check looks for Homebrew's ffmpeg and not `/usr/bin/ffmpeg`.

**Since fixed, and green on the hub** (the same day). The controller session gave the art test a folder of its own,
made the voice tests skip on `voice.ts`'s own list of converters (so they find `/usr/bin/ffmpeg`), and made
`toDevicePcm` read from a file, never a pipe: a phone's m4a with its index at the end reads as nothing from a pipe past
ffmpeg's buffer, and the hub has no afconvert to rescue it (43b6cea). The casino session made `casino_art.py` compare
decoded pictures, then refuse to check or write on a Pillow older than 11: Pillow 9.4 rounds one edge pixel
differently in four of the pictures, so only the Mac redraws them (0069d02, 9a6f24d). At 43b6cea the hub passes the
**whole suite: 311 passed, 1 skipped, all 45 files, in 5 min 18 s**; the voice tests run there now (6 in 11 s).

**What it changes in the plan**

- Memory is not the limit it looked like: the server runs in a sixth of what is free, with room for the bridges, the
  LoRa gateway and the screen.
- Start-up is: 7 s warm is inside linkCompanion's wait, but a unit should not restart it often, and the cold start
  (15 s) happens after every update. A bundle built on the Mac (one file, no tsx) is worth measuring before Phase 2.
- ffmpeg's 5.5 s is the slowest thing on the board. Before the hub answers talk (Phase 5), the voice wants a lean
  ffmpeg (only the codecs it uses) or one kept running.
- Run the hub's scripts as the `daemons` user with `/opt/node22/bin` first; the clone and the store are its.
