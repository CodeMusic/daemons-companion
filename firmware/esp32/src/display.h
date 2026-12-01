#pragma once
// C-67: the screen, configured from `board` at start (LovyanGFX takes its pins at run time, which TFT_eSPI cannot), and
// the sprite everything is drawn into whole and then pushed, so nothing flickers.
#if BOARD_TGLASS
// C-262: the T-Glass's 1.1" JD9613 AMOLED on SPI3 (LilyGO's LilyGO-T-Wristband-and-T-Glass): 126 columns by 294 rows,
// and only a 126x126 square of it seen through the prism. Its RAM is half the screen, so it is never turned (no MV):
// the panel stays as it is and present() turns and places the canvas itself. Its brightness is a register (0x51).
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
extern bool glassMirror;
struct Panel_JD9613 : public lgfx::Panel_LCD {
  Panel_JD9613() { _cfg.panel_width = _cfg.memory_width = 126; _cfg.panel_height = _cfg.memory_height = 294; }
  void setBrightness(uint8_t b) override { startWrite(); _bus->writeCommand(0x51, 8); _bus->writeData(b, 8); _bus->flush(); endWrite(); }
 protected:
  uint8_t getMadCtl(uint8_t) const override { return glassMirror ? 0x02 : 0; }   // 0x02: LilyGO's flip, for the V1 prism
  const uint8_t *getInitCommands(uint8_t listno) const override;
};
class Display : public lgfx::LGFX_Device {
  lgfx::Bus_SPI bus;
  Panel_JD9613 panel;
 public:
  void configure();
};
#elif BOARD_TWATCH_ULTRA
// C-173: the T-Watch Ultra's 2.06" CO5300 AMOLED on QSPI -- LovyanGFX 1.2.19's Panel_CO5300, which it wrote for this
// watch; portrait, 410x502, its glass 22 columns into the chip's memory (LilyGO's LilyGoDispQSPI). Its brightness is a
// register (0x51), as the T-Display AMOLED's.
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
class Display : public lgfx::LGFX_Device {
  lgfx::Bus_SPI bus;
  lgfx::Panel_CO5300 panel;
 public:
  void configure();
};
#elif BOARD_TDISPLAY_AMOLED
// C-135: the T-Display-S3 AMOLED 1.91 -- an RM67162 AMOLED on a QSPI bus, which LovyanGFX drives from 1.2.19 (this
// build's alone; the others stay on 1.1.16). Pins from LovyanGFX's own lgfx_user/Lilygo_T_Display_S3_AMOLED.hpp and
// LilyGO's LilyGo-AMOLED-Series. Its brightness is a register (0x51), not a backlight pin. It ignores a window whose x
// or width is odd: the companion pushes its whole even-sized canvas, so that never arises.
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
class Display : public lgfx::LGFX_Device {
  lgfx::Bus_SPI bus;
  lgfx::Panel_RM67162 panel;
 public:
  void configure();
};
#elif BOARD_T5EPAPER
// C-691: the T5 E-Paper S3 Pro's 4.7" e-ink (960x540) -- not a LovyanGFX panel: FastEPD drives its parallel bus and its
// TPS651851, and present() turns the canvas into the panel's four greys (display.cpp). The canvas stays LovyanGFX's, so
// every screen draws as on the other boards; `tft` is what the rest of the firmware asks of a screen, and no more.
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include <FastEPD.h>
class Display {
 public:
  FASTEPD epd;
  void configure() {}
  static uint16_t color565(uint8_t r, uint8_t g, uint8_t b) { return lgfx::color565(r, g, b); }
  void waitDMA() {}
  void sleep() {}
  void wakeup() {}
  // what display.cpp's LCD paths name, never reached on this board (present and displayBegin return first)
  void init() {}
  void setRotation(int) {}
  void fillScreen(uint16_t) {}
  void startWrite() {}
  void endWrite() {}
  template <typename T> void pushImageDMA(int, int, int, int, const T *) {}
};
using LGFX_Sprite = lgfx::LGFX_Sprite;
#elif BOARD_CORES3 || BOARD_DIAL   // C-102: the Dial's round GC9A01 too, which M5GFX knows
// C-98: the CoreS3's screen, started by M5Stack's own M5GFX -- its autodetect reads the panel back to tell the ILI9342C
// from the E (the later boards), resets it through the AW9523 and inverts it, as the board needs.
#include <M5GFX.h>
using LGFX_Sprite = lgfx::LGFX_Sprite;
class Display : public M5GFX {
 public:
  void configure() {}
};
#else
#define LGFX_USE_V1
#include <LovyanGFX.hpp>

// C-75: the later CoreS3s' ILI9342E takes a different start-up (M5GFX's Panel_ILI9342E; LovyanGFX 1.1.16 has only the C).
struct Panel_ILI9342E : public lgfx::Panel_ILI9342 {
 protected:
  const uint8_t *getInitCommands(uint8_t listno) const override;
};

class Display : public lgfx::LGFX_Device {
  lgfx::Panel_ST7789 st7789;
  lgfx::Panel_ILI9342 ili9342c;     // C-75: the CoreS3
  Panel_ILI9342E ili9342e;
  lgfx::Panel_ST7796 st7796;        // C-105: the T-Display-S3 Pro
  lgfx::Bus_SPI bus;
 public:
  void configure();   // from `board`, before init()
};
#endif

extern Display tft;
extern LGFX_Sprite canvas;
extern volatile int screenOY;     // C-173: how far down the canvas a face was shown, for the touch (watch.cpp)
void present(int faceRows = 0);   // the canvas to the panel -- C-173: faceRows, a 240-high face centred in the canvas
extern int W, H;      // the screen as the app draws it (landscape on the T-Embeds, square on the watch)

void displayBegin();          // configure, init, rotate, clear, and make the sprite
void backlight(bool on);
void displayLoop(uint32_t now);  // C-691: the e-ink's frame held back by present(), shown once it has settled; elsewhere nothing
