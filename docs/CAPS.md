# Caps: what is fitted, and what it can do (C-444)

*The user, 2026-11-21: "If the device supports the hat, it will have that support for that hat (e.g. LoRa, CC1101 +
NFC, and any others)." A cap is the module that clips onto a Cardputer's EXT header. This is one layer for every board
that takes one: it finds which cap is fitted, and offers what that cap can do, under the ROUTINES names the boards
already use (C-28). The Cardputer Zero has its own version of each piece (C++ on Linux); the Cardputer ADV shares the
same table and the same rules in its Arduino firmware. Every word a player reads is DRAFT.*

## The caps

| Cap | Chips | What it offers (ROUTINES type) | Boards |
|---|---|---|---|
| **Cap CC1101 + NFC** (U219) | CC1101 (315 / 433 / 868-915 MHz by an RF switch, up to +10 dBm); ST25R3916 (NFC) | **LONGWAVE** (Sub-GHz: listening, and ROLL CALL between the user's own devices); **TOUCHSTONE** (NFC: READ MY TAG, HOLD A CARD) | Zero, ADV |
| **Cap LoRa-1262** | SX1262 (LoRa, 868-923 MHz); a PI4IOE5V6408 at I2C 0x43 switches its antenna | **MESH** (C-72's frames, NEARBY, CALL OUT) | Zero, ADV (C-136, built) |
| **Cap LoRa-1262 + GPS** | the same, and an ATGM336H on a UART | **MESH**, and where the board is (C-174's GPS) | Zero, ADV |
| none, or one not known | | the CAPS page says so, and what is supported | every board with a header |

The **original Cardputer** has no EXT header, only Grove: it takes no cap. Its CAPS page is not shown.

## Finding the cap

No cap carries an ID chip (M5Stack's own apps do not detect one either: each opens its own chip and fails if it is
absent). So the layer **asks the chips, cheapest and safest first**, and never writes to a chip until it has named it:

1. **The cap's power on**, as M5Stack's apps do it (Zero: the header's lines routed to the cap, not to USB --
   `ext_usb_gpio_fun` 0 -- then `ext_5v_out` 1 and GPIO26 high).
2. **I2C 0x43 answers** on the header's I2C: the **LoRa-1262** (its antenna switch). This is the ADV's rule already
   (`board.cpp`). With the GPS variant, its UART speaks NMEA within two seconds.
3. **Otherwise, the CC1101's two status registers** over the cap's SPI (PARTNUM 0x30 and VERSION 0x31, read only):
   PARTNUM 0x00 and a VERSION M5Stack's driver accepts (0x04, 0x14, 0x20, ...) is the **CC1101 + NFC**. Its NFC chip is
   then asked for its identity (register 0x3F, `(id & 0xF8) == 0x28`).
4. **Otherwise, none**. A cap that answers none of these is "a cap this build does not know yet".

The answer is kept for the run: **a cap is never fitted or removed while the Zero is on** (it is not hot-swappable), so
it is found once at start and again only when CAPS is opened. On the ADV it is found at boot, as the LoRa cap is now.

## The Cardputer Zero's wiring (from M5Stack's apps and overlay, MIT; not yet seen on the device)

| | CC1101 + NFC | LoRa-1262 |
|---|---|---|
| SPI | `/dev/spidev0.1` (CS GPIO7), mode 0 | `/dev/spidev0.1`, mode 0, 1 MHz |
| second chip | ST25R3916: `/dev/spidev0.2` (CS GPIO22, made at run time by the `spi0-spidev2-gpio22` overlay, which needs root), mode 1, IRQ GPIO23 | -- |
| lines (`/dev/gpiochip0`) | GDO0 GPIO15; **RF_SW0 GPIO14** | DIO1 GPIO23, RESET GPIO26, BUSY GPIO22 |
| band switch | **RF_SW0** a GPIO; **RF_SW1 is the CC1101's own GDO2 pin**, set by writing IOCFG2 (0x6F high, 0x2F low) | DIO2 as the RF switch; P0 of 0x43 high |
| power | GPIO26 POWER_EN, `ext_5v_out` | `ext_5v_out`, `grove_5v_out` |

**The band switch** (M5Stack's table, the same on the ADV):

| Band | RF_SW0 | RF_SW1 |
|---|---|---|
| 315 MHz | 0 | 1 |
| 433 MHz | 1 | 0 |
| 868 / 915 MHz | 1 | 1 |

The ADV's pins (M5Stack's Cap CC1101 page): CS G5, GDO0 G15, RF_SW0 G13, SCK G40, MOSI G14, MISO G39, NFC CS G6, NFC IRQ
G4. Its LoRa pins are C-136's.

**The GPS variant's UART is `/dev/ttyS0` on GPIO14 and 15**, the very pins the CC1101 cap uses for RF_SW0 and GDO0. The
layer drives those two lines only after it has found a CC1101.

## Where the user is: the band rule

**The user is in North America.** The layer has a **region**, North America by default, and it decides which bands a
routine may transmit on:

| Band | Listening | Transmitting (North America) |
|---|---|---|
| 315 MHz | yes | **never** (left to the gadgets that live there) |
| 433.92 MHz | yes | yes: short bursts, long quiet (below) |
| 868 MHz | yes | **never** -- Europe's band |
| 902-928 MHz (915) | yes | yes, at low power |

The antenna on the cap is part of the rule: the user tells CAPS which antenna is on (433 or 868/915, as fitted), and
**nothing transmits on a band whose antenna is not on**, nor with none.

## LONGWAVE ROLL CALL: radio tests between the user's own devices (C-447)

*The user, 2026-11-21: authorized indoor tests between their own devices, one, some, many or all talking at once.*
Only the user's own devices, indoors, at the lowest power that crosses the house. **Nothing here listens for, records
or replays anyone else's signals**: a roll call hears only frames that carry the DAEMONS mark and a device id the hub
knows as the user's; everything else is counted as noise and dropped unread.

**One call, many answers.** A device calls ROLL CALL with a number; every device that hears it answers in **its own
slot**, so answers do not collide; the caller draws a table, one row each: who, the signal strength both ways, and how
many of the call's packets arrived. The modes:

| Mode | What it tests |
|---|---|
| **ONE** | a device calls; one named device answers (two devices: range, walls, the antenna) |
| **SOME** | named devices answer, each in its slot |
| **ALL** | every device that hears answers, each in its slot |
| **ALL AT ONCE** | every device answers in the same slot, on purpose: how many survive a collision |

**The frame**: the DAEMONS mark, the frame kind, the call's number, the device's hourly tag (the same one its
Bluetooth beacon and C-72's LoRa frames carry, so the hub already knows the user's own from strangers), the slot, the
power it sent at, and a CRC. 2-FSK (GFSK), the same rate and sync word on every CC1101. **The SX1262 can speak the
same GFSK** (it is not LoRa), so a LoRa-capped board can join a roll call on 915 later.

**Power and time**: low power by default (the CC1101 at -10 dBm, never above 0 dBm in a roll call), every burst under
a second, and at 433 MHz a call at most every ten seconds and the band quiet between: Part 15's rules for an unlicensed
periodic transmitter as the user reads them, kept in the code as limits a setting cannot pass. *This is a design, not
legal advice; the user is the licensee of nothing and transmits only on their own gear.*

**As built (C-447, 2026-11-24; the Zero only, the ADV with C-448)**: `firmware/common/rollcall.h` holds the frame (26
bytes: the mark DM, kind, mode, call number, the sender's short id, packet or slot, packets, power, the call's loudness
as heard, slots, the named devices or the answerer's name, a version, and a check), the slots and the limits;
`firmware/pizero/src/caps/longwave.cpp` the call and the answering, and `pages/rollcall.cpp` the page. **Whose devices
answer**: the frame's check is made from a key and the hour; the key is the user's own in `~/.config/daemons/rollcall.key`
if one is written there, else the paired hub's name (every device of the household pairs with the same hub), else
none, when any DAEMONS device answers and the page says so. The hourly tag C-72's frames carry replaces this when the
hub hands it out. **Timing**: a call is 3 packets 25 ms apart; the first slot opens 30 ms after the last, each slot
25 ms; ALL has eight slots, a device's slot its short id modulo eight (two devices can share one: both are then
counted as broken, and ONE or SOME tells them apart). The whole of a call, answers and all, is under 0.4 s.

**Results go to the hub** (`/api/device/rollcall`, later): each run's table kept, so a run on Tuesday and one on
Friday can be read side by side.

**Who can take part**, today and later: the Zero with the CC1101 cap; the ADV with it; the T-Embed CC1101 (C-28's
LONGWAVE board); the hub's own 433 MHz CC1101 downstairs; on 915, the LoRa boards through GFSK.

## How it is built

**On the Zero** (`firmware/pizero/src/caps/`): `spi` (spidev, by ioctl), `gpio` (the kernel's GPIO character device,
v2, by ioctl -- no library to install), `cap` (finding it, and the table above), `cc1101` (the chip: reset, status,
the band switch, tuning, listening, later the roll call's frames), and later `st25r3916` and `sx1262`. A **CAPS** page
on HOME's row says what is fitted, what it can do, the band and the antenna, and runs its routines. On a computer
(the SDL window) `--cap cc1101|lora|none` stands a pretend cap in, so the pages are drawn and checked without one.

**On the ADV** (`firmware/esp32/`): the same table and the same order of asking, in `board.cpp` at boot beside the LoRa
cap's 0x43, and LONGWAVE's routines given the CC1101 + NFC cap's pins. The frame, the slots and the limits are one
header both firmwares share (`firmware/common/`), as the LoRa frame is.

## Built-in radios: the uConsole's AIO board (C-514)

*The user, 2026-11-24.* A board can carry radios of its own rather than a cap on a header. The ClockworkPi uConsole's
are on HackerGadgets' **AIO** in its expansion slot (the user's board to be confirmed from its photos; v2 below), and CAPS
lists them under the same ROUTINES names. **The Cardputer's cap is looked for only on a board with its header**
(`board::CAP_HEADER`, the Zero alone): its POWER_EN is GPIO26, the Game HAT's A, the GamePi20's START and the AIO's LoRa
DIO1, and before C-514 it was held high at start on every board. A board's own radios come from `board::builtInRadios`,
found without asking a chip (USB ids and device nodes); CAPS shows on a board with either.

| Radio | Chip | Wiring (HackerGadgets' guide) | What it offers | The rule |
|---|---|---|---|---|
| **SDR** | RTL2832U + R860, 100 kHz-1.74 GHz | USB (found by its USB id, 0bda:2838); v2 power GPIO7 | listening: how loud each band is, nothing decoded (**DRAFT**) | **receive only**, always |
| **LoRa** | SX1262, 860-960 MHz, up to 22 dBm | `/dev/spidev1.0` (SPI1 CE0, GPIO18), DIO1 GPIO26, BUSY 24, RESET 25, DIO2 the RF switch; v2 power GPIO16 | **MESH** (C-446's frames, the same as every LoRa board; THE MESH, C-360) | 902-928 MHz only, at the boards' 10 dBm; **never 868** |
| **GPS** | GPS/BeiDou | `/dev/ttyS0`, 9600 baud, PPS GPIO6; v2 power GPIO27 | where the board is (C-174) | receive only |
| **RTC** | PCF85063A at I2C 0x51 | `i2c-rtc,pcf85063a` | the time, kept with no network | -- |
| **cellular** | the modem with the SIM (ClockworkPi's 4G board's SIM7600G-H, if that is the one) | USB: AT on `/dev/ttyUSB2` | **a way online** for the companion, as Wi-Fi is | the carrier's network, through the modem's own stack |

**The AIO v2 starts with every module off.** DAEMONS powers a module only while a routine uses it, and lets it go after,
and the LoRa module's line (GPIO16) only once `~/.config/daemons/aio.conf` says `power = on` -- written `off` by
`tools/boards/uconsole.sh`, since a v1 has no such line and GPIO16 is then the uConsole's own.

**What is built (C-514, DRAFT, not yet run on the device):**

- **The SX1262 heard, never sent** (`src/caps/sx1262.cpp`, the chip C-446 will share): found by reading its own name
  back (register 0x0320, "SX1262...") before any line is driven; then reset and tuned to THE MESH's settings on 915
  (125 kHz, SF9, 4/5, sync word 0x12, a preamble of 12, its CRC) and listening. **There is no function in it that
  transmits.** A frame heard is read only as far as the DAEMONS mark and its kind; anything else is counted, unread.
  `daemons-zero --mesh-listen 60` listens for a minute and says what it heard; CAPS says MESH *listens* once the chip
  has named itself.
- **The SDR's LISTEN** (`src/caps/sdr.cpp`): one sweep of rtl-sdr's `rtl_power` over 433-435 and 902-928 MHz, read as
  the loudest and the mean level -- nothing demodulated, decoded or recorded. `daemons-zero --sdr-listen`.

**An antenna loose is no antenna.** The user's longest antenna came unsoldered (2026-11-24). Until it is repaired,
the radio it belongs to is set to *antenna: none* and transmits nothing (`mayTransmit` is false). Listening with it is
harmless. The longest is most likely the SDR's, which never transmits anyway; if it is the LoRa's, MESH listens only.

**Nothing decodes anyone else's signals.** The SDR shows how loud the air is, not what it says; MESH hears only frames
with the DAEMONS mark from a device the hub knows as the user's, as ROLL CALL does.

## MESH on the Zero's LoRa-1262 (C-446)

**As built (C-446, 2026-11-30; DRAFT, checked on the Mac with a pretend cap, not yet on the device)**: the uConsole's
SX1262 driver (`firmware/pizero/src/caps/sx1262.cpp`, C-514) with the cap's own wiring, `CAP_LORA1262`
(`/dev/spidev0.1`, RESET GPIO26, BUSY GPIO22, a 3.0 V TCXO on DIO3, DIO2 its RF switch), its antenna path switched on
through 0x43's P0 as the ADV does it (`caps::loraAntennaOn()`: 0x03 = 0x01, 0x07 = 0x00, 0x05 = 0x01), and one new
function, `send()`. GPIO26 is let go by the cap layer once 0x43 answers: on this cap it is RESET, not a power line.
`src/caps/mesh.cpp` is the ESP32 boards' `lora.cpp` step for step -- **C-72's frame byte for byte** (the tests pack
one and compare it with the ESP32's layout), its flood (a frame passed on once, a hop fewer, after a moment; two hops),
a CALL answered with a beacon, a beacon every two minutes while a daemon is carried, and each daemon heard told to the
hub once an hour (`/api/device/met`, `how: lora`, its hops); FROM is the hour's tag SAY already uses, told to the hub
(`/api/device/beacon`) so the user's other boards do not count the Zero a stranger. **MESH** (CAPS, M) is NEARBY and
CALL OUT together: who is near, a WAVE, one of the four set words or a word typed to one of them or everyone, and O to
call out (thirty seconds of answers). A DAEMONS frame is read whole; anything else on the air is counted and dropped
unread. It runs only while its page is open.

**It sends only at 915 MHz** (868 never), **only with the 868/915 antenna said to be on** (CAPS, F X) and a daemon
carried, at **0 dBm** unless P steps it (-9, -5, 0, 5, 10) and **never above 10 dBm**, the other boards' own power.
Otherwise it listens. `daemons-zero --mesh 60 [--mesh-call]` does the same over SSH and prints who was heard.

## Tickets

| Ticket | What |
|---|---|
| **C-444** | the cap layer on the Zero: finding the cap, CAPS, and the CC1101's band switch (first) |
| **C-445** | the CC1101 + NFC cap's NFC on the Zero: TOUCHSTONE through the ST25R3916 (C-391's second half) |
| **C-446** | the LoRa-1262 cap on the Zero: MESH (C-382's LoRa) -- built, DRAFT |
| **C-447** | LONGWAVE ROLL CALL between the user's own devices |
| **C-448** | the cap layer on the Cardputer ADV |
| **C-514** | the uConsole as a board, and its AIO's radios in CAPS |

*Sources: github.com/CardputerZero/Cap-CC1101-NFC, Cap-CC1101-SubG-Chat, Cap-LoRa-1262, Cap-LoRa-1262-GPS (MIT,
2026); github.com/m5stack/m5stack-linux-dtoverlays (`modules/CardputerZero/cardputerzero-v5-overlay.dts`); docs.m5stack.com
/en/cap/Cap_CC1101, /en/cap/Cap_LoRa-1262, /en/arduino/projects/cap/cap_cc1101.*
