// C-650: THE MIND -- where each part of the daemon's mind runs on this board, as THE BRAIN names them (docs/BRAIN.md,
// docs/OS.md 4): here, at home (the hub's mind, when it is in reach), or not yet. It only tells; what runs where is
// chosen by C-530 (the low road on the body) and C-462 (HANDS). ESC goes back to THE SANCTUM. Every word DRAFT.
#include <string>

#include "app.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "kit/kit.h"
#include "pages/parts.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;

struct Mind : Page {
  bool drawn = false;
  void enter() override { drawn = false; }
  void key(const KeyEvent &e) override {
    if (e.down && (e.key == Key::Esc || e.key == Key::Enter)) go(PageId::Sanctum);
  }
  bool changed() override { if (drawn) return false; drawn = true; return true; }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    const std::string home = v.reached ? "AT HOME, IN REACH" : "AT HOME, NOT IN REACH NOW";
    struct Part { const char *name; std::string where; };
    const Part parts[] = {   // DRAFT, every word
      { "BRAINSTEM", "HERE: THE CELL, HEAT, REFLEXES" },
      { "THALAMUS", "HERE, ROUTING: " + upper(kit::viaName(kit::via())) },
      { "LANGUAGE", home },
      { "HEARING, VOICE", "AT HOME; HERE TO COME (C-530)" },
      { "MEMORY", "AT HOME; HERE TO COME (C-651)" },
      { "HANDS", "TO COME (C-462)" },
      { "THE RING", "ANYTHING OF YOURS STAYS HOME" },
    };
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    drawBand("THE MIND", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    canvas.setTextColor(DIM);
    canvas.setCursor(6, 20);
    canvas.print("WHERE EACH PART OF THE DAEMON'S MIND RUNS");
    int y = 36;
    for (const Part &p : parts) {
      if (y > lay::foot(156) - 12) break;
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(6, y);
      canvas.print(p.name);
      canvas.setTextColor(SOFT);
      canvas.setCursor(96, y);
      canvas.print(p.where.substr(0, (hal::W - 96 - 6) / 6).c_str());
      y += 15;
    }
    canvas.setTextColor(DIM);
    canvas.setCursor(6, lay::foot(156));
    canvas.print(hint("ESC: BACK"));
  }
};
}  // namespace

Page *mindPage() { static Mind p; return &p; }
