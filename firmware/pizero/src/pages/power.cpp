// C-628: POWER, in THE SANCTUM -- DAEMONS started again (the save kept first; an update taken runs from then), the
// board restarted, the board turned off. Each asks once more before it goes. Restarting and turning off are the
// board's own (systemctl): the page first finds whether this user may do them -- as it stands, or through sudo where
// sudo asks no password -- and where neither is so it says what to type at the console and does nothing. On a
// computer (a window) only the first is offered. Up and down choose, ENTER does it, ESC goes back. Every word DRAFT.
#include <chrono>
#include <future>
#include <string>

#include "app.h"
#include "apps.h"
#include "board.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "pages/parts.h"
#include "sys.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432, WARN = 0xFD20;

enum class Way { Unknown, No, Plain, Sudo };
Way find() {
  if (!ZERO_DEVICE) return Way::No;
  sys::Ran can = sys::run({ "busctl", "call", "org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager", "CanPowerOff" }, 5);
  if (can.code == 0 && can.out.find("\"yes\"") != std::string::npos) return Way::Plain;
  if (sys::run({ "sudo", "-n", "true" }, 5).code == 0) return Way::Sudo;
  return Way::No;
}

struct Power : Page {
  struct Row { const char *name; After does; const char *about; };
  const Row rows[3] = {
    { "START DAEMONS AGAIN", After::Again, "The save is kept, then the program stops and starts again. An update taken runs from then." },
    { "RESTART THE BOARD", After::Restart, "The save is kept, then the whole board starts again." },
    { "TURN THE BOARD OFF", After::Off, "The save is kept, then the board turns off. Its own switch turns it on again." },
  };
  int sel = 0;
  bool sure = false, drawn = false;
  Way way = Way::Unknown;
  std::future<Way> finding;

  void enter() override {
    drawn = sure = false;
    sel = 0;
    if (way == Way::Unknown && !finding.valid()) finding = std::async(std::launch::async, find);
  }
  void tick() override {
    if (finding.valid() && finding.wait_for(std::chrono::seconds(0)) == std::future_status::ready) { way = finding.get(); drawn = false; }
  }
  bool may(const Row &r) const { return r.does == After::Again || way == Way::Plain || way == Way::Sudo; }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    drawn = false;
    if (e.key == Key::Esc) { if (sure) sure = false; else goHome(); return; }
    const Dir d = dirOf(e.key);
    if (d == Dir::Up) { sel = (sel + 2) % 3; sure = false; }
    else if (d == Dir::Down || e.key == Key::Tab) { sel = (sel + 1) % 3; sure = false; }
    else if (e.key == Key::Enter && may(rows[sel])) {
      if (!sure) { sure = true; return; }
      leaveTo(rows[sel].does, way == Way::Sudo);
    }
  }
  bool changed() override { if (drawn) return false; drawn = true; return true; }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    denUnder(v, day);
    drawBand("POWER", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    for (int i = 0; i < 3; i++) {
      const int y = 22 + i * 24;
      if (i == sel) canvas.fillRoundRect(6, y, hal::W - 12, 21, 3, sure ? WARN : day);
      else canvas.drawRoundRect(6, y, hal::W - 12, 21, 3, rgb(0x50, 0x54, 0x60));
      canvas.setTextColor(i == sel ? TFT_WHITE : may(rows[i]) ? SOFT : DIM);
      canvas.setCursor(12, y + 7);
      canvas.print(rows[i].name);
    }
    const Row &r = rows[sel];
    canvas.setTextColor(may(r) ? SOFT : WARN);
    const std::string about = may(r) ? r.about
                            : way == Way::Unknown ? "Asking the board whether it may..."
                            : !ZERO_DEVICE ? "Only on the board itself."
                            : std::string("This board asks a password for that. At its console: sudo ") + (r.does == After::Off ? "poweroff" : "reboot");
    wrap(about, 6, 98, lay::cols(), 3, 10);
    canvas.setTextColor(sure ? WARN : DIM);
    canvas.setCursor(6, lay::foot(156));
    canvas.print(sure ? hint("ENTER AGAIN: DO IT    ESC: NOT NOW") : hint("F X: CHOOSE   ENTER: DO IT   ESC: BACK"));
  }
};
}  // namespace

Page *powerPage() { static Power p; return &p; }
