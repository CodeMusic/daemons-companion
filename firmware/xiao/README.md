# A DAEMONS board on the XIAO ESP32-S3 Sense (C-698)

Seeed Studio's **XIAO ESP32-S3 Sense** -- the board Omi's own DevKit is built on -- made a DAEMONS board: no screen, one
button, one light and a microphone, in a case that is its daemon's body. It is the companion's ear for a meeting, worn or
set on the table. *Every word here is DRAFT.*

## What it does

| | |
|---|---|
| **Carries a daemon** | the one the hub says (its `STATE` down the cable, or `GET /api/device/state` at home), kept in flash |
| **Meets others nearby** | the beacon every board sends (C-15, `firmware/esp32/src/meet.cpp`): one service UUID, a new random tag every hour; a four-second listen every three minutes; what it hears told to the hub |
| **Records a meeting** | press the button to begin, press again to end. **The light is on the whole time it records**, so the people in the room can see it. Half-minute parts go to the hub as the watch's do (`/api/device/meeting/start`, `part`, `end`), and the hub hears them and writes the meeting up -- its summary, take-aways, action items and your daemon's day-dream -- in MEETINGS |
| **Is linked by its cable** | as every board is: `usb_bridge.py` gives it its key and its networks |

**The light**: on, recording; one short blink every four seconds, at home; two, no network; three quick blinks, it could
not do what you asked (not linked, the hub did not answer, or a part was lost).

## Setting one up

1. Build and flash it (hold **BOOT** while plugging it in the first time):
   ```sh
   cd firmware/xiao && pio run -t upload
   ```
2. Link it at home, once, by its cable: `python3 firmware/esp32/usb_bridge.py`. The bridge hands it its own key (which
   only the cable ever carries) and the daemon it carries.
3. Give it your network from the site's YOUR DEVICES, while the bridge runs (the password goes only down the cable).
4. Unplug it. It joins the network on its own; press the button at your next meeting.

Down the cable, `MEETING?` says what it is doing, and `MEETING START` / `MEETING STOP` work as the button does.

## Limits, for now

- **A meeting needs the home network.** Away from it, a meeting through the phone over Bluetooth is C-698's next part.
- **Up to two and a half minutes are kept** while the network drops mid-meeting (five half-minute parts in PSRAM); a
  part beyond that, or one still unsent two minutes after STOP, is told to the hub as lost, and the rest is written up.
- **No SD card**: on the Sense board the card's chip-select is GPIO 21, which is also the light.
- **No battery reading**: the XIAO charges a LiPo but has no gauge or divider on a pin.

## Pins (Seeed's own)

| | GPIO |
|---|---|
| PDM microphone, clock / data | 42 / 41 |
| the user light (lit LOW) | 21 |
| BOOT, the button | 0 |
