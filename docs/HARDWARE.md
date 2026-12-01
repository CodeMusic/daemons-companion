# The devices (C-67)

*Researched 2026-10-07 from the makers' own repositories, schematics and product pages (sources at the end of each
section). What the companion runs on, what each board adds, and how one firmware stretches across them.*

## The T-Embed family

Three boards, two circuit boards. **The T-Embed and the T-Embed SI4732 are the same board**: the SI4732 version adds a
radio module on I2C. **The T-Embed CC1101 is a different board**: its display, encoder, sound and SD pins all differ,
and its I2C pins are swapped. Only the panel (ST7789, 170x320) and the encoder's button on GPIO0 match.

| | T-Embed CC1101 | T-Embed (and SI4732) |
|---|---|---|
| MCU | ESP32-S3, 16 MB flash, 8 MB PSRAM | ESP32-S3, 16 MB / 8 MB |
| LCD | CS 41, DC 16, SCLK 11, MOSI 9, BL 21 | CS 10, DC 13, CLK 12, MOSI 11, RST 9, BL 15 |
| Encoder | A 4, B 5, button 0; user key 6 | A 2, B 1, button 0 |
| I2C | **SDA 8, SCL 18** | **SDA 18, SCL 8** |
| Power enable | **IO15 HIGH** | **IO46 HIGH** |
| Microphone | PDM (SPM1423): DATA 42, CLK 39 | two, through an ES7210 ADC (0x40): BCLK 47, LRCK 21, DIN 14, MCLK 48 |
| Speaker | MAX98357A: BCLK 46, LRCLK 40, DIN 7 | MAX98357A: BCLK 7, WCLK 5, DOUT 6 |
| Battery | 1300 mAh; **BQ27220 gauge (0x55)** and **BQ25896 charger (0x6B)** | by voltage only: **ADC on IO4**, a 2x divider (SI4732 version: 900 mAh) |
| LEDs | 8x WS2812 on IO14 | 7x APA102 (CLK 45, DI 42) |
| Radios | Wi-Fi, BLE 5, CC1101 (SPI: SCK 11, MOSI 9, MISO 10, CS 12, GDO0 3, GDO2 38; band switch 47/48), PN532 NFC (0x24), IR TX 2 / RX 1 | Wi-Fi, BLE 5 |

**Telling them apart at start** (so one build runs on all three): set IO15 and IO46 HIGH (each is harmless on the other
board); start I2C on SDA 8 / SCL 18 and probe 0x55 or 0x6B -- an answer means the CC1101 board. Otherwise start I2C on
SDA 18 / SCL 8: 0x40 (the ES7210) means a plain T-Embed, and the SI4732 also answers there (0x63 or 0x11).

**What one firmware needs**: a pin table chosen at runtime, a display library that takes pins at runtime (LovyanGFX or
Arduino_GFX; TFT_eSPI fixes them at compile time), two battery backends (gauge + charger, or the ADC), and two microphone
backends (PDM, or the ES7210).

**The CC1101 PLUS** is the CC1101 with an **nRF24L01** added (CS 44, CE 43, on the shared SPI): a 2.4 GHz radio of its
own beside the CC1101 -- device-to-device links and cheap nRF24 sensor or mesh nodes. IO43/44 are UART0, so serial
moves to USB-CDC. Nothing else is listed as changed.

**The SI4732** (on the T-Embed's I2C, address 0x63 by its schematic; reset 16, mute 17 in LilyGO's example) receives
**FM 64-108 MHz and 150 kHz-30 MHz** -- long wave, medium wave (AM), short wave, the ham bands and CB -- with **RDS** on FM
and **SSB** (LSB/USB) through a patch. Its sound goes **straight to its own amplifier and speaker** (analog), not through
the ESP32. LilyGO's example is PU2CLR's SI4735 library.

*Sources: github.com/Xinyuan-LilyGO/T-Embed-CC1101 (examples/utilities.h, the V1.0 schematic, examples/factory/page_battery.h);
github.com/Xinyuan-LilyGO/T-Embed (examples/factory/pin_config.h, schematic/T-Embed-SI4732.pdf, examples/SI473x_Shield);
lilygo.cc product pages. Two conflicts in LilyGO's own material: the CC1101 page says the battery is read on IO04, but
IO4 is its encoder (copied from the T-Embed page); utilities.h also defines a "legacy" SDA 18 / SCL 8 for the CC1101,
which is backwards.*

## The T-Watch S3 (and S3 Plus)

ESP32-S3, 16 MB / 8 MB; **ST7789V3, 240x240**; **touch FT6336U** (0x38, its own bus: SDA 39, SCL 40, INT 16); **no
encoder** -- a power button (through the AXP2101) and BOOT. Main I2C SDA 10, SCL 11: **AXP2101 PMU (0x34)**, BMA423
accelerometer (0x19), **PCF8563 clock (0x51)**, **DRV2605 vibration (0x5A)**. Microphone PDM (DATA 47, CLK 44); speaker
MAX98357A (BCLK 48, WS 15, DOUT 46). **LoRa SX1262** (433/868/915; or SX1280 at 2.4 GHz): SCK 3, MISO 4, MOSI 1, CS 5,
RST 8, BUSY 7, DIO1 9. IR TX on 2. **The PMU switches every rail** (ALDO2 backlight, ALDO3 display and touch, ALDO4
radio), so they are turned on first. Battery through the PMU: percent, charging, voltage.

**The Plus**: a 940 mAh battery instead of 470 mAh (charging up to 300 mA), and **GNSS** (u-blox MIA-M10Q or Quectel
LS550G, RX 41 / TX 42). Otherwise the same.

**It is its own build**: power through the PMU first, touch and one button instead of an encoder, a square screen, LoRa
and a clock -- but it shares everything above the hardware layer.

*Sources: github.com/Xinyuan-LilyGO/TTGO_TWatch_Library (t-watch-s3 branch, src/utilities.h);
github.com/Xinyuan-LilyGO/LilyGoLib (docs/hardware); lilygo.cc.*

## The M5Stack StickS3 (C-74)

ESP32-S3-PICO-1-N8R8: **8 MB flash, 8 MB octal PSRAM**. **ST7789P3, 135x240** (MOSI 39, SCK 40, CS 41, DC 45, RST 21,
backlight 38; the panel at offset 52/40, inverted), used on its side as 240x135. **Two buttons, no dial**: KEY1 11 (the
face) and KEY2 12 (the side). I2C SDA 47, SCL 48: **M5PM1 power chip (0x6E)**, **ES8311 codec (0x18)**, BMI270 IMU
(0x68). The codec is both the **speaker** (an AW8737 amplifier and a 1 W speaker) and the **microphone**, on one set of
clocks: MCLK 18, BCLK 17, LRCK 15, DOUT 14 (to the codec), DIN 16 (from it). IR TX 46, RX 42. 250 mAh.

**The M5PM1 does what pins do elsewhere**: its GPIO 2 switches the screen's power on (before the screen is touched), its
GPIO 3 the speaker's amplifier; the cell's voltage is its register 0x22 and USB's 0x24 (mV, little-endian). Each of its
GPIOs is made an output by clearing 0x16 (function), setting 0x10 (direction) and clearing 0x13 (push-pull); 0x11 is
the level. Its I2C idle sleep (0x09) and watchdog (0x0A) are switched off first.

**Its own build** (`env:m5-sticks3`, `BOARD_STICKS3`): the face button is the dial's press (held at home it talks), the
side button the dial (a tap turns to the next, held half a second goes back, two seconds sleeps; asleep, only a hold
on it wakes). The speaker lets go of the codec's clocks while the microphone listens. **Built, not yet run.**

*Sources: docs.m5stack.com/en/core/StickS3 (the pins); github.com/m5stack/M5GFX src/M5GFX.cpp (the panel and the
screen's power through the M5PM1); github.com/m5stack/M5Unified src/M5Unified.inl (the amplifier and the ES8311's
speaker and microphone writes) and src/utility/power/M5PM1_Class.inl (its registers).*

## The M5StickC-Plus 1.1 and its Thermal HAT (C-148)

**The original ESP32 again**: an **ESP32-PICO-D4, 4 MB of flash, no PSRAM** (the user's: MAC 64:b7:08:80:cf:dc, chip
revision 1.0, read by esptool 2026-10-17). Its own build, `env:m5-stickc-plus` (`BOARD_STICKC_PLUS`): PlatformIO's
`m5stick-c` board, `huge_app` (no OTA), and none of the Fire's PSRAM flags. **USB is a USB-serial chip** with FTDI's id
(0403, "M5stack" by Hades2001): `/dev/cu.usbserial-<serial>`. **It holds only 115200 baud** -- every faster speed tried,
230400 to 1500000, lost the line -- so the upload is set to 115200 (a minute and a half).

**ST7789v2, 135x240** (MOSI 15, SCK 13, DC 23, CS 5, RST 18; offsets 52/40, inverted, as the StickS3's), on its side as
240x135 (rotation 1, as M5Stack's own thermal example turns it), in 16-bit colour (64 KB, which fits without PSRAM).
**Button A 37 is the face, B 39 the side**, pulled up on the board -- the StickS3's two buttons, read the same way: the
face presses (held at home it talks), the side turns (a tap), goes back (held half a second) and sleeps (two seconds).
A **passive buzzer on 2** plays the tunes (LEDC, as the Dial's); no voice. **An SPM1423 PDM microphone, CLK 0 / DATA 34**,
powered by the AXP192's GPIO0 as an LDO. The **red LED on 10** (lit low) is held dark. **IR out on 9** only, no receiver:
since C-150 (each board's own IR pins) FLARE is there as `FLARE (IR out)`, its sending routines only -- POWER, VOLUME UP,
VOLUME DOWN, THEATER MODE, CHOOSE A REMOTE; a remote is learnt on a board that can hear one, or added by brand on the site.

**AXP192 (0x34) on SDA 21 / SCL 22** (the MPU6886 at 0x68 and the BM8563 clock at 0x51 share it, unused): started as
M5Stack's `AXP192::begin()` starts it -- LDO2 (the backlight) and LDO3 (the screen) at 3.0 V, the cell charged to 4.2 V at
100 mA, EXTEN, LDO2, LDO3 and DCDC1 on, GPIO0 an LDO. The backlight is LDO2 (`0x12` bit 2); the cell is 12 bits at
`0x78`-`0x79`, 1.1 mV each; `0x00` bit 7 / bit 5 say ACIN / VBUS, `0x01` bit 6 charging and bit 5 a cell there. **Off is
`0x32` bit 7**, and its power button (on the AXP192, not a GPIO) starts it again; held 4 s it switches off by itself.

**The HAT header's I2C is SDA 0 / SCL 26** (M5Stack's THERMAL_MLX90640 example: `Wire.begin(0, 26, 400000)`), on the
second I2C port (`Wire1`). **The Thermal HAT (U062)** is an **MLX90640** -- 32x24 pixels across 110x75 degrees, -40 to
300 C, +-1.5 C, I2C 0x33, 3.3 V, 23 mA -- read with Melexis's own driver (`lib/mlx90640`, unchanged, Apache 2.0) in chess
mode at 8 subpages a second, four whole pictures. Its calibration (`MLX90640_ExtractParameters`) keeps three 768-float
tables on the stack, more than the loop's 8 KB leaves inside a routine, so it runs in a task of its own. **0 is also the
microphone's clock**: the HAT's port is up only while a GLOW routine runs and lets go of the pin after, so talk and
GLOW take turns. The picture is mirrored left to right, as M5Stack's example draws it, and each pixel drawn is half
itself and half its four neighbours: chess mode's two subpages differ a little, and stretched across a room's few
degrees that showed as a chessboard (the temperatures shown stay the pixels' own).

**Its memory, with a daemon on it**: 88 KB free at start, but **33 KB (22 KB in one piece)** once the state, the daemon's
picture and its links are in -- and GLOW asked for 14 KB of tables and then a 12 KB stack at once, so on the user's
stick every routine said not enough memory. Now it asks for at most 13 KB, no piece over 6 KB (the calibration's task:
it uses ~4.3 KB of it), and holds ~10 KB while it runs; a failure says how much there was. The HAT's bus runs at
200 kHz, not M5Stack's 400 -- the HAT has no pull-up on SCL, only the chip's own -- and a pixel no sensor could read
(-135.9 C was seen) takes its neighbours' mean. At 200 kHz the next subpage is always ready, so the buttons are heard
between the reads, not only in the wait.

**Two things that cost a night (2026-10-17), both from code written for the S3s:**
- **The firmware hung before printing a word.** Adafruit's PN532 object, made before `setup()`, sets its pins' modes,
  and its IRQ pin, 17, is a line of the PICO-D4's own flash: taken as an input, the flash stopped. IRrecv's pin, 1, is the
  UART's TX here. The stick has neither NFC nor an IR receiver, so it gives the PN532 two harmless input-only pins (36,
  38) and IRrecv is the M5GO's stub (`src/radios.cpp`).
- **Every reset came up in the ROM's download mode** (`boot:0x3`, "waiting for download"): the HAT's MLX90640 was holding
  SDA -- G0, a strapping pin -- low. M5Stack's own firmware had been reading it when esptool reset the chip to flash it,
  and with SCL left floating afterwards the sensor can be clocked into it again. Now both lines are pulled up from the
  start and whenever GLOW is not running, and a start that finds SDA held clocks SCL until it lets go. But the ROM reads
  G0 before any of that: a reset in the middle of a GLOW read can still strand it. **`firmware/esp32/hatfree.py`**
  clocks it free from the ROM's loader and starts the firmware; by hand, hold the power button six seconds, then press it.

*Sources: docs.m5stack.com/en/core/StickC-Plus (the pins); github.com/m5stack/M5StickC-Plus src/AXP192.cpp and
examples/Hat/THERMAL_MLX90640 (the AXP192's start, the HAT's pins and its picture); docs.m5stack.com/en/products/sku/U062
and shop.m5stack.com (the HAT); github.com/melexis/mlx90640-library (the driver); PlatformIO's board m5stick-c.json.*

## The M5Stack CoreS3 (C-75)

ESP32-S3: **16 MB flash, 8 MB quad PSRAM** (PlatformIO's own `m5stack-cores3` board; not the octal PSRAM of the
T-Embeds). **ILI9342, 320x240**, touch over it (FT6336, I2C 0x38): SPI MOSI 37, SCK 36, CS 3, and **GPIO 35 both the
screen's D/C and the SD card's MISO** -- M5GFX swaps the pin's role on every chip select; this firmware never reads
the screen or the card, so 35 is only D/C. The panel turns 3 before the app's rotation 1. **Later boards carry an
ILI9342E**, which needs its own start-up (M5GFX tells the two apart by reading the panel back through that shared pin):
this firmware starts the C, and **`PANEL E` down the cable** stores the E and restarts (`PANEL C` goes back).

One I2C bus, SDA 12 / SCL 11: **AXP2101 power chip (0x34)**, **AW9523 expander (0x58)**, **AW88298 amplifier (0x36)**,
**ES7210 microphones (0x40)**, BM8563 clock (0x51), BMI270 IMU (0x69), the touch, and the GC0308 camera (0x21; not on
the SE). **The AW9523 does what pins do elsewhere**: P0_0 the touch's reset, P0_1 the bus's 5 V out (left off), P0_2 the
amplifier's reset, P1_1 the screen's reset, P1_7 the boost converter. **The AXP2101's LDOs are the rails**: ALDO1 1.8 V
the amplifier, ALDO2 3.3 V the microphones, ALDO3 the camera, ALDO4 the SD card, and **DLDO1 the backlight** -- its
voltage is the brightness (0x99; M5GFX's full is 28). **The power key reaches only the AXP2101** and its interrupt pin is
shared with the clock's and not wired to the ESP32, so the key is read by asking the AXP ten times a second.

**Sound**: the speaker (AW88298, 16-bit registers, big-endian) and the microphones (ES7210) **share BCLK 34 and LRCK
33**; the speaker's data is 13, the microphones' 14, their MCLK **GPIO 0** -- so the BOOT pin is not a button here.

**Its own build** (`env:m5-cores3`, `BOARD_CORES3`): it shares the watch's code for the AXP2101, the clock and the touch
(`src/watch.cpp`) -- the face first, swipe to turn, tap to press, hold to go back, TALK held on the face; the power key
wakes it or goes back, held a second it sleeps; at 5% it switches itself off through the AXP2101 and the power key
starts it again. No step counter (its IMU is a BMI270). The speaker lets go of the shared clocks while the microphones
listen. **Built, not yet run**: the touch's way round is a guess to check, as the watch's was.

*Sources: github.com/m5stack/M5GFX src/M5GFX.cpp (the autodetect: the AW9523's start-up, the panel, its backlight and
touch) and src/lgfx/v1/panel/Panel_ILI9342.hpp (the E's start-up); github.com/m5stack/M5Unified src/M5Unified.inl (the
pin tables, the AW88298's and the ES7210's writes) and src/utility/Power_Class.inl (the AXP2101's rails, the power
key, and why only touch can wake it from deep sleep); PlatformIO's boards/m5stack-cores3.json.*

## The M5GO and the M5Stack Fire (C-75)

**The original ESP32, not an S3** -- so a platform of its own in the build. The Fire has 16 MB of flash and 4 MB of PSRAM;
the M5GO's Core has none, which the firmware takes as how to tell them apart (`m5-fire` / `m5go`). One build for both
(`env:m5-core`): 4 MB of flash laid out as `huge_app` (no OTA), PSRAM on for the Fire as PlatformIO's own
`m5stack-fire` board has it. **USB is a USB-serial chip** (CP2104, or CH9102 on later Cores): `/dev/cu.usbserial*` or
`wchusbserial*`, whose DTR and RTS reset the chip -- `firmware/esp32/boardport.py` finds them and opens them with both
held off, so the bridge does not restart the board.

**ILI9342C, 320x240** on SPI MOSI 23, MISO 19 (shared with the SD card), SCK 18, CS 14, D/C 27, RST 33, backlight 32;
the panel turns 3 before the app's rotation 1, and **whether it is inverted is read off RST** (driven low, then read with
a pull-down -- M5GFX's own test; the boards differ). **Buttons A 39, B 38, C 37** (pulled up on the board): A and C turn,
B presses and held at home talks, held A goes back (and undoes), C held two seconds sleeps; asleep only a held B wakes.

I2C SDA 21 / SCL 22: **IP5306 power chip (0x75)** -- set up as M5Unified sets it, but with its boost kept on under a light
load, or it switches a sleeping companion off; the charge only in quarters (0x78), charging and full from 0x70 and 0x71.
**The speaker is the ESP32's own DAC on GPIO 25** (I2S_NUM_0 in built-in DAC mode: unsigned samples, each doubled into
both halves of the frame). **The M5GO base** adds the **microphone, analog on GPIO 34** (read with the ADC at 16 kHz,
its resting level learnt as it listens) and **ten SK6812 lights on GPIO 15**; on a bare Core there are none.

**Its instruction RAM is nearly full** (about 400 bytes left): this SDK puts the Bluetooth controller (30 KB), libc's time
and stdio, and the drivers there. To fit: `strptime` is a stub on this chip (only HTTPClient's unused cookie jar calls
it, `src/esp32_classic.cpp`), the lights go out over SPI instead of Adafruit's RMT driver (`src/leds.cpp`), the IR
receiver is a stub (there is none, `src/radios.cpp`), and the Wi-Fi motion callback is not IRAM. Without PSRAM the M5GO
draws in 256 colours (a 16-bit screen will not fit beside Wi-Fi and Bluetooth) and records as long a talk as the heap
allows, down to two seconds. **Built, not yet run.**

*Sources: github.com/m5stack/M5GFX src/M5GFX.cpp (the M5Stack autodetect: the bus, the panel, its invert test, the
backlight); github.com/m5stack/M5Unified src/M5Unified.inl (the pin tables, the DAC speaker and the M5GO base's
microphone) and src/utility/Power_Class.inl, power/IP5306_Class.inl (the IP5306); PlatformIO's boards
m5stack-core-esp32.json and m5stack-fire.json.*

## The M5Stack Dial (C-102)

An **M5StampS3** (ESP32-S3FN8: **8 MB flash, no PSRAM**) behind a **round 1.28" GC9A01, 240x240** (SPI: MOSI 5, SCK 6,
D/C 4, CS 7, RST 8; backlight PWM on 9), with **touch** (an FT3267, FT5x06 registers, 0x38 on SDA 11 / SCL 12, INT 14),
a **rotary knob** (A 41, B 40) whose press is **the button (42)**, a **clock** (RTC8563, 0x51), an **RFID reader**
(WS1850S, the MFRC522's registers, 0x28 on the same bus), a **passive buzzer** (3) and **its power held by GPIO 46**
(on its battery it stays on only while 46 is high; on USB it always is). Port A is SDA 13 / SCL 15, Port B 1 / 2.

**Its own build** (`env:m5-dial`, `BOARD_DIAL`): M5GFX starts the screen (it recognises the Dial by reading the
panel's id), and gives the touch's pins back to `Wire` after. The clock and the touch go through `watch.cpp` as the
CoreS3's do (the touch read directly, as C-98's); there is no power chip, so no battery reading. **The round screen**:
the companion's screens are drawn in a 200x200 square standing inside the 240 circle (at 20, 20), the top band and the
footers centred, and the DAEMON page and the face laid out for it. **Sound** is the buzzer, one LEDC square wave a note
(channel 2; M5GFX's backlight has 7): every tune plays, a voice cannot. **RFID** is read with a small MFRC522 driver in
`radios.cpp` (REQA, anticollision and SELECT at each cascade level) for TOUCHSTONE's READ MY TAG.

*Sources: M5GFX 0.2.32 (`M5GFX.cpp`, its board_M5Dial autodetect), M5Unified 0.2.5 (`M5Unified.cpp`: the I2C pins,
power hold, button and buzzer), m5stack/M5Dial (`M5Dial.h`: the encoder pins; `MFRC522.h`: 0x28).*

## The T-Deck and T-Deck Plus (C-104)

A hand-sized **ESP32-S3** (16 MB flash, 8 MB octal PSRAM) behind a **2.8" ST7789, 320x240**, with a **QWERTY keyboard**,
a **trackball**, a **touch screen**, an **SX1262 LoRa radio**, two microphones and a speaker, a microSD, a battery and --
on the Plus -- a **GPS**. **The Plus is the same circuit board** with the GPS fitted on its Grove UART and a 2000 mAh
battery in a finished case; one build serves both. Everything the ESP32 drives is switched on by **IO10 HIGH** first.

| | pins | notes |
|---|---|---|
| LCD | CS 12, DC 11, SCLK 40, MOSI 41, MISO 38, BL 42; no reset pin | 240x320 memory, turned 1 for landscape, not inverted |
| **keyboard** | its own **ESP32-C3**, I2C **0x55** on SDA 18 / SCL 8 | **one character a read** (0 when none); its backlight by a write (`0x01`, 0-255); needs half a second after power to start. The six-pin header on the back reaches this chip |
| **trackball** | up 3, down 15, left 1, right 2 (each toggles as the ball rolls); **its press is BOOT (0)** | Meshtastic's threshold: three toggles make a step |
| touch | GT911, I2C **0x5D**, INT 16 | not read yet (the keyboard and ball are the controls) |
| **LoRa** | SX1262 on the screen's SPI bus: **CS 9, RST 17, BUSY 13, DIO1 45**; DIO2 the RF switch; a TCXO at 1.8 V on DIO3 | **433, 868 or 915 MHz by the board bought** -- the same chip, a different antenna match; nothing on the board says which |
| speaker | MAX98357A: BCLK 7, WS 5, DOUT 6 | the plain T-Embed's |
| microphones | two through an **ES7210** (0x40): MCLK 48, LRCK 21, SCK 47, DIN 14 | the plain T-Embed's codec and pins |
| battery | **ADC on IO4**, a 2x divider; a TP4065 charger | the Plus 2000 mAh; the bare T-Deck takes its own cell |
| microSD | CS 39 on the shared bus | held HIGH, off the bus |
| **GPS** (the Plus) | a u-blox MIA-M10Q (or an L76K on earlier boards) on **RX 44 / TX 43**, 9600 baud, NMEA | takes the Grove connector, so there is no spare port on the Plus |
| Wi-Fi, BLE 5 | the ESP32-S3's | |

**What one firmware needs** (and `env:t-deck` has): the T-Embed's screen with new pins and no inversion; the trackball
feeding the dial's step and BOOT as its press; the keyboard read every 40 ms, Enter a press and Backspace a back, the
letters typing on a password screen or into a routine; the plain T-Embed's microphone and speaker code unchanged; the
voltage battery. **Not yet used**: the touch screen, the GPS, the SD card.

**What it is good for here**: it is the one board that can **type** -- a word to another daemon over LoRa (MESH /
NEARBY, docs/LORA.md), a Wi-Fi password without the wheel -- and, with the watch, one of the two that **hear each other
at a distance** over LoRa. The GPS could set its clock, or later say where a meeting happened; the touch screen could
make it the Tab5's smaller sibling.

*Sources: github.com/Xinyuan-LilyGO/T-Deck (examples/UnitTest/utilities.h and UnitTest.ino for every pin, the trackball's
directions and the GPS's set-up; examples/Keyboard_T_Deck_Master for the keyboard's protocol); meshtastic/firmware
variants/esp32s3/t-deck/variant.h (the same pins, the GT911's address, the TCXO's voltage, the trackball's threshold);
wiki.lilygo.cc's T-Deck Plus page and cnx-software's review (the Plus's battery, GPS and case).*

## The T-Display-S3 Pro (C-105)

An **ESP32-S3R8** (16 MB flash, 8 MB octal PSRAM) behind a **2.33" ST7796U IPS screen, 222x480** -- its memory is
320x480 and the glass starts at column 49 -- with a **CST226SE touch screen** (0x5A) that has a **home key** under the
glass, **three buttons**, an **SY6970 charger** that reads the cell, an **LTR-553ALS** light and proximity sensor
(missing on the "External" version), a green LED and a microSD. **No speaker and no microphone** on the board itself:
LilyGO's MVSR shield adds them (and a LoRa shield exists); neither is supported yet.

| | pins | notes |
|---|---|---|
| LCD | CS 39, DC 9, SCLK 18, MOSI 17, MISO 8, RST 47, BL 48 | turned 1 for landscape (480x222), inverted (IPS) |
| backlight | 48 | V1.1: a constant-current driver dimmed in 16 steps by pulses; HIGH is full, LOW is off |
| touch | CST226SE, I2C 0x5A; RST 13, INT 21 | landscape: X and Y swapped, Y mirrored (LilyGO's own setting) |
| buttons | **BOOT 0** at the left end (below RESET); **12** and **16** at the right end, top and bottom | |
| I2C | SDA 5, SCL 6 | the touch, the charger, the light sensor and a camera share it |
| charger | **SY6970, 0x6A** | charges at 192 mA here (LilyGO: under 200 mA for the 470 mAh cell); with USB in, the cell's reading is the charger's |
| light sensor | LTR-553ALS, 0x23 | not used yet (it could dim the screen) |
| green LED | 38 | the camera's light on camera boards; kept off |
| microSD | CS 14 on the screen's bus | held HIGH, off the bus |
| QWIIC | left: 44, 43 (UART / I2C / GPIO); right: the I2C bus | |

**Its own build** (`env:t-display-pro`, `BOARD_TDISPLAY_PRO`): the screen through LovyanGFX's ST7796; the touch through
`watch.cpp` as the CoreS3's (SensorLib's CST226SE driver), with the home key going home; the three buttons read as the
M5GO's A, B and C (left BOOT, lower right 16, upper right 12); the battery from the SY6970 through XPowersLib. **Not
yet**: the light sensor, the backlight's 16 steps, the LED, the SD card, the shields.

*Sources: github.com/Xinyuan-LilyGO/T-Display-S3-Pro (README: pins, I2C addresses, buttons, the charger's notes;
examples/Cellphone/utilities.h; examples/Arduino_GFX_HelloWorld for the panel's size and offset; examples/CapacitiveTouch
for the touch's orientation; examples/AdjustBacklight; examples/PMU_Example for the SY6970).*

## The T5 E-Paper S3 Pro (C-691)

LilyGO's **H752-01**: an **ESP32-S3** (16 MB flash, 8 MB octal PSRAM) behind a **4.7" ED047TC1 e-ink panel, 960x540**
(16 greys), on an **8-bit parallel bus**; its high voltages come from a **TPS651851** (0x68), switched through a
**PCA9535** expander (0x20). A **GT911** touch screen, an **SX1262** LoRa radio, a **GPS** (an L76K or a u-blox
MIA-M10Q -- the same footprint, told apart only by asking), a microSD, a **BQ25896** charger and **BQ27220** gauge (the
T-Embed CC1101's pair), a **PCF8563** clock with a coin cell, a front light, BOOT and one more button. **No speaker and
no microphone.** (The *Lite* is the same board without LoRa or GPS; the older *H752* has no TPS65185 and is not this.)

| | pins | notes |
|---|---|---|
| e-ink | D0-D7 5, 6, 7, 15, 16, 17, 18, 8; CKH 4, STV 45, CKV 48, STH 41, LE 42 | OE, MODE and VCOM through the expander and the TPS |
| expander | PCA9535, 0x20, INT 38 | IO0_0 **LORA_EN** (the radio's and the GPS's 3.3 V rail); IO1_0 OE, IO1_1 MODE, IO1_2 the **button**, IO1_3 TPS PWRUP, IO1_4 VCOM_CTRL, IO1_5 TPS WAKEUP, IO1_6 PWR_GOOD, IO1_7 TPS INT |
| touch | GT911, 0x5D; INT 3, RST 9 | its points are the panel's own 960x540, upright in landscape |
| SPI | SCK 14, MISO 21, MOSI 13 | LoRa and the SD card share it |
| LoRa | SX1262: CS 46, RST 1, BUSY 47, DIO1 10 | its rail is LORA_EN, raised at start |
| microSD | CS 12 | held HIGH, off the bus |
| GPS | ESP32 TX 43 -> GPS RX, RX 44 <- GPS TX | L76K at 9600, MIA-M10Q at 38400; on LORA_EN's rail; not read yet |
| I2C | SDA 39, SCL 40 | everything: the expander, the TPS, the touch, the clock, the gauge, the charger |
| battery | BQ27220 gauge 0x55, BQ25896 charger 0x6B | read as the T-Embed CC1101's |
| clock | PCF8563, 0x51, INT 2 | a coin cell behind it |
| front light | BL_EN 11 | a PT4103 driven by PWM at 1 kHz or less |
| buttons | **BOOT 0**; the second on the expander (IO1_2) | the second not read yet |

**Its own build** (`env:t5-epaper`, `BOARD_T5EPAPER`): the screens are drawn into the same LovyanGFX canvas as every
other board, at **480x270**, and shown **twice as large** -- at 960x540 the companion's fonts would be 2 mm high.
`src/paper.cpp` turns the canvas into the panel's greys -- **turned over, pale paper and dark ink** (the user, 2026-11-30: the
companion's dark screens would otherwise be a black slab; a daemon's art comes out as its negative) -- through **FastEPD 2.2.0** (bitbank2), as LilyGO's own FastEPD
examples drive this board (`BB_PANEL_EPDIY_V7` at 26.67 MHz, 960x540 -- **not** FastEPD's `BB_PANEL_LILYGO_T5PRO`,
which is the older shift-register T5). It runs at 2 bits a pixel, each canvas pixel a 2x2 block dithered between the
four greys (seven in all), because FastEPD's **partial update** -- only the changed pixels, a few hundred
milliseconds, no flash -- works at 1 or 2 bits. A frame identical to the one shown is dropped; a changed one is shown at
once if the panel has been still 350 ms, else held and the newest shown when that time is up (a moving daemon becomes a
few frames a second, and the loop is never stuck behind the panel); after 40 partial updates, or 20 seconds still after
any, a full update wipes the ghosts. The touch is read through `watch.cpp` as the CoreS3's (SensorLib's GT911); BOOT
alone presses and, held, goes back; the screen swipes. LoRa as the T-Deck's, on its own SPI bus. **Not yet**: the
second button, the GPS, the SD card, the front light's level (it stays off), sleep that leaves the last screen up.

*Sources: github.com/Xinyuan-LilyGO/T5S3-4.7-e-paper-PRO (docs/pinmap.md, compiled from the V1.0 24-12-24 schematic;
examples/factory/main/utilities.h and main.cpp for the touch; examples/FastEPD/* for the panel); bitbank2/FastEPD 2.2.0
(src/FastEPD.inl: the EPDiy V7 board, its PCA9535 and TPS65185).*

## The T-Display-S3 AMOLED 1.91 (C-135)

An **ESP32-S3R8** (16 MB flash, 8 MB octal PSRAM) behind an **RM67162 AMOLED, 240x536**, on a **QSPI** bus (CS 6, SCK 47,
D0-D3 18 / 7 / 48 / 5, RST 17, TE 9), turned to 536x240. **LovyanGFX 1.1.16 cannot drive it** (no RM67162, no quad SPI):
`env:t-display-amoled` alone uses **LovyanGFX 1.2.19**, whose `Panel_RM67162` and quad `Bus_SPI` it takes as
`lgfx_user/Lilygo_T_Display_S3_AMOLED.hpp` sets them -- except that file drives GPIO 9 as the panel's power, and on this
board 9 is TE: the power is **GPIO 38** (V2.0; the green LED on V1.0, so it is driven high either way). Brightness is
the panel's register 0x51, not a pin. The RM67162 ignores a window with an odd x or width; the companion pushes its whole
even canvas, so it never asks for one.

**Two versions**: with touch, a **CST816 (I2C 0x15, SDA 3 / SCL 2, its interrupt on 21)**; without, a second button on
21. The board tells which at start by asking 0x15 -- **the CST816 sleeps when idle and then does not answer**, so it is
asked six times and, once seen, remembered; the driver starts when a finger first wakes it if it slept through the
start. **It repeats its last point while no finger is down**, so it is read only while its interrupt is low (as LilyGO's
own library reads it), and turned to the landscape screen by hand (its panel is 240 wide). Touch: BOOT alone presses (held,
back); the screen swipes. No touch: 21 presses, BOOT turns, held goes back, two seconds sleeps. **Battery** by voltage on
IO4, halved. No speaker, microphone or radio beyond Wi-Fi and Bluetooth.

*Sources: github.com/Xinyuan-LilyGO/T-Display-S3-AMOLED (examples/factory/pins_config.h, rm67162.cpp);
Xinyuan-LilyGO/LilyGo-AMOLED-Series (README, src/LilyGo_AMOLED.h/.cpp, initSequence.cpp); lovyan03/LovyanGFX 1.2.19.*

## The T-Glass (C-262)

Glasses: an **ESP32-S3FN4R2** (**4 MB flash, 2 MB quad PSRAM** -- the smallest the companion runs on: `env:t-glass` has
one 3 MB app partition, `huge_app.csv`, and no second to update into) behind a **1.1" JD9613 LTPS AMOLED, 126x294**, on
plain **SPI** (SPI3: SCK 15, MOSI 16, CS 17, DC 21, RST 18), reflected through a prism that shows only a **126x126
square** of it. Neither LovyanGFX has a JD9613: `Panel_JD9613` (display.h) is a `Panel_LCD` with LilyGO's start-up list.
**Its RAM is half the screen, so it cannot be turned** (no MADCTL MV): the panel stays upright and `present()` turns the
126 canvas and places it in the panel's rows itself. **How it lands on the prism differs between V1 and V2** (the board is
the same; V2 changed the reflection) and is set by eye down the cable: `GLASS TURN 0..3`, `GLASS MIRROR 0|1` (LilyGO's
MADCTL bit 0x02), `GLASS ROW n` (where the seen square starts; 168, the last 126 rows, as LilyGO's V2 examples), `GLASS
BRIGHT n`, `GLASS?`; kept in flash. Brightness is the register 0x51.

**Input: one capacitive touch button on GPIO 14** (the S3's own touch pad -- read with `touchRead`, a touch reading
higher) **and BOOT (0)**: a tap turns a note's page (asleep, it only wakes), a hold goes HOME, two taps go DARK; held three seconds it shows the pairing code (PAIR MY PHONE: the glasses
have no menus; `GLASS PAIR` from the computer); `GLASS TAP|TWICE|HOLD` presses it from the computer. **A vibration motor on 38** (a 1 kHz tone, as LilyGO drives it): one buzz
when something new is sent. **Battery** by voltage on **IO13, halved** (LilyGO gives no capacity). A PCF85063A (I2C SDA
9 / SCL 8), a **BHI260AP** on its own SPI (33-37, enabled by 48: off until read -- it needs its firmware loaded, as the
Ultra's), a PDM microphone (data 5, clock 6) not yet used. **No speaker.** Its LilyGO figures: about 300 uA asleep, 90-230+
mA with Wi-Fi on -- so it reaches the companion through the phone's Bluetooth, glance first.

*Sources: github.com/Xinyuan-LilyGO/LilyGO-T-Wristband-and-T-Glass (src/LilyGo_Wristband.h/.cpp, src/initSequence.cpp,
examples/GlassV2); wiki.lilygo.cc/products/other/t-glass.*

## The Cardputer and Cardputer ADV (C-136)

**One build** (`env:m5-cardputer`): a **Stamp-S3 (ESP32-S3FN8: 8 MB flash, no PSRAM)**, an **ST7789V2 135x240** turned to
240x135 (MOSI 35, SCK 36, DC 34, CS 37, RST 33, backlight 38; offsets 52/40, inverted), **BOOT (0)** its one button, the
**battery by voltage on IO10**, halved, a **WS2812 on 21**, an SD card (SCK 40, MISO 39, MOSI 14, CS 12). Told apart at
start as M5Stack's own libraries tell them: on the ADV a TCA8418 (0x34) or an ES8311 (0x18) answers on SDA 8 / SCL 9; on
the original those two pins are the keyboard matrix's address lines, which a probe only wiggles.

| | Cardputer | Cardputer ADV |
|---|---|---|
| keyboard | a **74HC138 matrix**: address 8 / 9 / 11, read on 13, 15, 3, 4, 5, 6, 7 (low: down) | a **TCA8418, I2C 0x34** (SDA 8 / SCL 9; INT 11, polled here) |
| speaker | NS4168 on I2S: BCLK 41, LRCK 43, DATA 42 | **ES8311 (0x18)**, the StickS3's writes (MCLK from BCLK), then I2S 41 / 43 / 42 |
| microphone | PDM: CLK 43 (the speaker's LRCK), DATA 46 -- not used yet | the ES8311 -- not used yet |
| LoRa | -- (its pins are the keyboard's) | the **Cap LoRa-1262**: SX1262, CS 5, RST 3, BUSY 6, DIO1 4, on the SD card's bus; TCXO 1.8 V; **its antenna switch is a PI4IOE5V6408 (0x43)**, switched on with Meshtastic's writes; found when 0x43 answers. GPS on RX 15 / TX 13 (not used yet) |

**The keys** (cardputer.cpp): M5Cardputer's map, four rows of fourteen; Shift held gives capitals; **Fn with ; . , /** are
the arrows printed on them, and where nothing is typed **; , . /** alone move too (there is no ball). Enter presses, del
goes back. They type a Wi-Fi password, and a word to every daemon (CHORUS, C-134).

**The Cap's band**: it is made for **868-923 MHz**. The site's LoRa band is one for every board, and most of the user's are
433; on this board a band below 850 is taken as **868** (`board.loraMinMhz`), so it hears the 868 boards and the 433 ones
reach it by Bluetooth and the companion instead.

*Sources: docs.m5stack.com (Cardputer, Cardputer-Adv, Cap_LoRa-1262); m5stack/M5GFX src/M5GFX.cpp (the panel and the
board autodetect); m5stack/M5Unified (sound, battery, LED); m5stack/M5Cardputer (the key map, the matrix and the
TCA8418); meshtastic/firmware variants/esp32s3/m5stack_cardputer_adv (the cap's pins, TCXO and antenna switch).*

## The Cardputer Zero (C-377)

**A Linux board, not an ESP32**: a **Raspberry Pi CM0** (RP3A0, four A53 at 1 GHz, 512 MB, microSD) with an **ST7789V3
320x170** on SPI (`/dev/fb0`), **46 keys on a TCA8418 (0x34)** read through evdev (no arrow keys: **F Z X C** are the
arrows), an **ES8389** codec (0x10) and **AW8737A** amplifier into a 1 W speaker, a MEMS microphone and a 3.5 mm jack,
a **1750 mAh** cell on a **BQ27220** gauge, an RX8130CE clock (0x32), the M5IOE1 expander (0x4F; backlight, LCD reset,
the key lights), IR in (13) and out (12), USB-A, two USB-C, Ethernet, an HD output, Grove and the EXT 14-pin cap header
(the Cap LoRa-1262 fits it). The full model adds a BMI270 + BMM150 and an IMX219 camera; the Lite has neither. Its own
program, `firmware/pizero/`; the plan, its software and its first day are **docs/CARDPUTERZERO.md**. *Published
figures, not yet seen on the device: `firmware/pizero/tools/probe.sh` checks them.*

*Sources: docs.m5stack.com/en/CardputerZero (the pin map and I2C addresses), /compute/cardputerzero/usage and /image;
github.com/CardputerZero (AppBuilder, Template, launcher).*

## The Seeed XIAO ESP32-S3 Sense (C-698)

The board Omi's own DevKit is built on, made a DAEMONS board: an ESP32-S3 with 8 MB of flash and 8 MB of octal PSRAM, and
the Sense board's PDM microphone (clock GPIO 42, data 41). No screen: its one button is BOOT (GPIO 0) and its one light the
user LED (GPIO 21, lit LOW). **Its own firmware** (`firmware/xiao/`, `README.md` there), not a build of `firmware/esp32/`,
which draws a screen at every step. It carries a daemon, sends the meeting beacon (C-15), and records a meeting in the
watch's half-minute parts -- the light on the whole time -- linked by its cable at home as every board is. The Sense
board's SD card shares GPIO 21 with the light, so the card is not used; nor is a battery read (there is no gauge).

## The M5Stack Tab5 (C-77)

**ESP32-P4** (RISC-V, 360 MHz, 32 MB PSRAM, 16 MB flash) with an **ESP32-C6** beside it for Wi-Fi 6 and Bluetooth 5,
reached through ESP-Hosted over SDIO. A 5-inch **1280x720** MIPI-DSI screen -- an ILI9881C, ST7121 or ST7123 by when it
was made -- with GT911 or ST touch; **ES8388** speaker codec and **ES7210** microphones; a battery; microSD; a camera.
**M5Stack's own libraries drive all of it** (M5GFX finds the panel and touch at start, M5Unified the sound, microphones
and power), so the firmware names no pins. Its own project: `firmware/tab5/` -- **docs/TAB5.md** has the build, the
toolchain and what is done.

*Sources: docs.m5stack.com/en/core/Tab5; M5GFX src/M5GFX.cpp (its panels and touch); M5Unified src/M5Unified.inl;
pioarduino's boards/m5stack-tab5-p4.json.*

## The AX630C boards (on-device AI, C-75 / C-76)

**LLM630 Compute Kit**: AX630C (two A53 cores at 1.2 GHz; NPU 3.2 TOPS INT8), 4 GB RAM (2 for the NPU), 32 GB eMMC,
Gigabit Ethernet, Wi-Fi 6 through an on-board ESP32-C6, two USB-C, **PortC UART** and PortA I2C, a MIPI display and
camera connector, an IMU, **a 3.7 V battery socket with its own charger and BQ27220 gauge**; 5 V 2 A in. **No microphone,
speaker or battery in the box** -- a 5-pin MIC/SPK header with an amplifier. **90.3 x 31.6 x 12 mm**: shorter and
narrower than a T-Embed (about 120 x 45), so it fits inside a T-Embed-sized back but nothing lines up. Power draw is not
published: measure it.

**LLM Module Kit** (for the M5Stack Cores): the same AX630C (1 GB system, 3 GB NPU), **with a microphone and a 1 W
speaker**, two stacked 54 x 54 mm boards, 5 V, about 0.5 W idle and 1.5 W at full load.

**Software (StackFlow)**: units for keyword wake (kws), voice activity (vad), speech to text (whisper tiny/base/small,
sherpa), the LLM, vision (vlm, yolo) and speech (tts, **melotts**: English, Spanish, Japanese, Chinese -- one fixed voice
per language, **no custom voices** on this chip). Driven by **JSON over UART at 115200** (the Arduino library
**M5Module-LLM**, whose examples include a full KWS -> VAD -> Whisper -> LLM -> TTS voice assistant) or over TCP; and an
**OpenAI-compatible HTTP server** (`/v1/chat/completions`, `/v1/audio/transcriptions`, `/v1/audio/speech`).

| model | first token | speed |
|---|---|---|
| Qwen2.5-0.5B / Qwen3-0.6B | 0.36 s | 10.3 tokens/s |
| Llama 3.2 1B | 0.9 s | 4.5 tokens/s |
| Qwen2.5-1.5B | 3.1 s | 3.6 (4.6 at Int4) tokens/s |

About 1,000 tokens of context. **What it means**: fully offline push to talk at a few seconds a turn on a 0.5B model;
1-1.5B holds a character better, at half the speed; one stock voice (not the INDEX voice). Wired to a T-Embed by three
wires (TX, RX, GND) to its PortC; the LLM630's own battery input is the cleanest power.

*Sources: docs.m5stack.com (LLM630_Compute_Kit, Module-LLM, stackflow/models/benchmark, stackflow/openai_api,
module_llm/arduino_api, voice_assistant); github.com/m5stack/StackFlow, M5Module-LLM, ModuleLLM-OpenAI-Plugin;
cnx-software.com (2025-01-21).*
