// C-691: the T5 E-Paper S3 Pro's 4.7" e-ink (960x540), driven by FastEPD as LilyGO's own FastEPD examples drive it
// (BB_PANEL_EPDIY_V7 at 26.67 MHz: the ED047TC1 on an 8-bit bus, the TPS651851's rails switched through the PCA9535).
//
// Every screen draws into the same 480x270 canvas as on any other board; here present() turns it into the panel's
// greys, each canvas pixel a 2x2 block of panel pixels. The panel is run at 2 bits a pixel -- FastEPD's partial update
// works at 1 or 2 bits, and a partial update changes only the pixels that differ, in a few hundred milliseconds and
// without the black-white flash of a full one. The 2x2 block is dithered between the four greys, so a canvas pixel can
// be any of seven.
//
// E-ink is slow and keeps what it shows with no power, so a frame is not shown the moment it is drawn:
//   - a frame that is the same as the one on the panel is dropped (most of them: the loop redraws whether or not
//     anything changed);
//   - a changed frame is shown at once if the panel has been still for PAUSE_MS, else held, and the newest frame held
//     is shown once that much time has passed (paperLoop) -- so a moving daemon becomes a few frames a second, and the
//     loop is never stuck behind the panel;
//   - partial updates leave ghosts, so after GHOSTS of them, or once the screen has been still for CLEAN_MS after any,
//     the panel is cleaned with a full update.
#if BOARD_T5EPAPER
#include "display.h"
#include "board.h"
#include <Preferences.h>

static const int PW = 960, PH = 540, PITCH = PW / 4;     // the panel: four pixels a byte, the first in the top two bits
static const uint32_t PAUSE_MS = 350, CLEAN_MS = 20000;
static const int GHOSTS = 40;
static uint8_t *shownBuf = nullptr, *nextBuf = nullptr;    // what the panel shows; the newest frame not yet shown
static bool up = false, held = false;
static uint32_t shownAt = 0;
static int partials = 0;
static uint8_t lightLevel = 0;                             // the front light, 0-255: off unless set (DRAFT)

void paperBegin() {
  int rc = tft.epd.initPanel(BB_PANEL_EPDIY_V7, 26666666);
  if (rc == BBEP_SUCCESS) rc = tft.epd.setPanelSize(PW, PH);
  if (rc == BBEP_SUCCESS) rc = tft.epd.setMode(BB_MODE_2BPP);
  shownBuf = (uint8_t *)heap_caps_malloc(PITCH * PH, MALLOC_CAP_SPIRAM);
  nextBuf = (uint8_t *)heap_caps_malloc(PITCH * PH, MALLOC_CAP_SPIRAM);
  up = rc == BBEP_SUCCESS && shownBuf && nextBuf && tft.epd.currentBuffer();
  if (up) {
    tft.epd.clearWhite();                                  // a known start: every pixel white, the panel's buffers too
    memset(shownBuf, 0xFF, PITCH * PH);
  }
  Preferences p; p.begin("paper", true); lightLevel = p.getUChar("light", 0); p.end();
  Serial.printf("boot: e-ink %s (%d)\n", up ? "up" : "not found", rc);
}

// The canvas's colours to the panel's greys. Its brightness (Rec. 601) TURNED OVER -- pale paper and dark ink (the user,
// 2026-11-30): the companion's dark screens drawn as they are would be a black slab of e-ink, so its dark ground comes
// out pale and its light letters dark (and a daemon's art as its negative, which the user chose knowing). Then
// stretched a little -- the companion's darkest INK and its palest PAPER are not quite black and white, and e-ink's own
// range is narrow -- then 0..12, a grey (0..3) and a remainder that the 2x2 ordered dither spends.
static inline uint8_t level(lgfx::swap565_t c) {
  int y = 255 - ((c.R8() * 77 + c.G8() * 150 + c.B8() * 29) >> 8);
  y = (y - 24) * 255 / (232 - 24);
  if (y < 0) y = 0; else if (y > 255) y = 255;
  return (uint8_t)(y * 12 / 255);
}
static void render(uint8_t *out) {
  static const uint8_t T[2][2] = {{0, 2}, {3, 1}};          // the 2x2 Bayer thresholds, out of four
  static uint8_t lv[480];
  const lgfx::swap565_t *src = (const lgfx::swap565_t *)canvas.getBuffer();
  const int w = min(W, 480), h = min(H, PH / 2);
  for (int y = 0; y < h; y++) {
    const lgfx::swap565_t *row = src + y * W;
    for (int x = 0; x < w; x++) lv[x] = level(row[x]);
    for (int r = 0; r < 2; r++) {
      uint8_t *o = out + (2 * y + r) * PITCH;
      for (int b = 0; b < w / 2; b++) {
        uint8_t v = 0;
        for (int k = 0; k < 4; k++) {                      // the four panel pixels of this byte: two canvas pixels' two columns
          uint8_t l = lv[2 * b + (k >> 1)];
          uint8_t g = (l >> 2) + ((l & 3) > T[r][k & 1] ? 1 : 0);
          v = (v << 2) | (g > 3 ? 3 : g);
        }
        o[b] = v;
      }
    }
  }
}

static void show(bool full) {
  memcpy(tft.epd.currentBuffer(), nextBuf, PITCH * PH);
  if (full || partials >= GHOSTS) { tft.epd.fullUpdate(CLEAR_FAST, false); partials = 0; }
  else { tft.epd.partialUpdate(false); partials++; }
  memcpy(shownBuf, nextBuf, PITCH * PH);
  held = false; shownAt = millis();
}

void paperPresent() {
  if (!up) return;
  render(nextBuf);
  if (memcmp(nextBuf, shownBuf, PITCH * PH) == 0) { held = false; return; }   // nothing changed: nothing to do
  if (millis() - shownAt >= PAUSE_MS) show(false); else held = true;
}

void paperLoop(uint32_t now) {
  if (!up) return;
  if (held && now - shownAt >= PAUSE_MS) { show(false); return; }
  if (!held && partials > 0 && now - shownAt >= CLEAN_MS) {   // still a while: wipe the ghosts once
    memcpy(nextBuf, shownBuf, PITCH * PH);
    show(true);
  }
}

// The front light (a PT4103 driven by PWM, which LilyGO keeps at or under 1 kHz): channel 6 at 1 kHz. E-ink needs no
// light to be read, so it stays off unless a level is kept in "paper"/"light" -- nothing sets one yet (DRAFT).
void paperLight(bool on) {
  static bool ready = false;
  if (!ready) { ledcSetup(6, 1000, 8); ledcAttachPin(board.lcdBl, 6); ready = true; }
  ledcWrite(6, on ? lightLevel : 0);
}
#endif
