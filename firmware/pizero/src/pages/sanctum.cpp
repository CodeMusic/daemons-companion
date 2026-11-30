// C-628: THE SANCTUM -- the board's own things, reached from THE THRESHOLD so none of them needs a console: NETWORK
// (the Wi-Fi it has joined, and joining another), HUB (LINK, as HOME has it), PROGRAM (this program's build, and
// taking a newer one) and POWER (DAEMONS started again, the board restarted or turned off). Each row says how it
// stands now. Up and down (F X, or the arrows) choose, ENTER opens, ESC goes back to the front. The terminal page
// C-566 gives this room (THE LITANY) is not here yet. Every word DRAFT.
#include <chrono>
#include <cstdlib>
#include <ctime>
#include <future>
#include <string>

#include "app.h"
#include "apps.h"
#include "board.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "pages/parts.h"
#include "update.h"
#include "wifi.h"

std::string builtWords() {   // "27 NOV 2026 22:55  8E3AB66D24FB": when this program was built and from what
  char when[32] = "";
  time_t t = (time_t)update::built();
  strftime(when, sizeof when, "%d %b %Y %H:%M", localtime(&t));
  const std::string kept = getenv("DAEMONS_HOPPED") ? update::keptCommit() : "";
  return upper(std::string(when) + "  " + (kept.empty() ? std::string(update::commit()) : kept).substr(0, 12));
}

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;

struct Sanctum : Page {
  // the rows and where each leads: fixed, so a key that arrives before the page is first drawn has a row to open
  static constexpr int N = 4;
  const char *const names[N] = { "NETWORK", "HUB", "PROGRAM", "POWER" };
  const PageId leads[N] = { PageId::Network, PageId::Pair, PageId::Program, PageId::Power };
  int sel = 0;
  std::future<wifi::Seen> asking;
  std::string network = "LOOKING...";
  bool drawn = false;

  void enter() override {
    drawn = false;
    network = "LOOKING...";
    if (!asking.valid()) asking = std::async(std::launch::async, [] { return wifi::now(); });
  }
  void tick() override {
    if (asking.valid() && asking.wait_for(std::chrono::seconds(0)) == std::future_status::ready) {
      wifi::Seen s = asking.get();
      network = !s.why.empty() && s.joined.empty() ? s.why : s.joined.empty() ? "NOT JOINED TO ONE" : s.joined + (s.address.empty() ? "" : "  " + s.address);
      drawn = false;
    }
  }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    drawn = false;
    if (e.key == Key::Esc) { goHome(); return; }
    const Dir d = dirOf(e.key);
    if (d == Dir::Up) sel = (sel + N - 1) % N;
    else if (d == Dir::Down || e.key == Key::Tab) sel = (sel + 1) % N;
    else if (e.key == Key::Enter) go(leads[sel]);
  }
  bool changed() override { if (drawn) return false; drawn = true; return true; }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    std::string hubAt = hub::address();
    if (hubAt.find("//") != std::string::npos) hubAt = hubAt.substr(hubAt.find("//") + 2);
    const std::string states[N] = {   // how each stands now
      network,
      hub::paired() ? "LINKED TO " + hubAt : hubAt.empty() ? "NOT LINKED TO ONE" : "NOT LINKED (" + hubAt + ")",
      "BUILT " + builtWords(),
      "START DAEMONS AGAIN, RESTART, TURN OFF",
    };
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    denUnder(v, day);
    drawBand("THE SANCTUM", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    canvas.setTextColor(DIM);
    canvas.setCursor(6, 20);
    canvas.print(upper(std::string("THE ") + board::NAME + "'S OWN").substr(0, lay::cols()).c_str());
    for (int i = 0; i < N; i++) {
      const int y = 34 + i * 24;
      if (i == sel) canvas.fillRoundRect(6, y, hal::W - 12, 21, 3, day);
      else canvas.drawRoundRect(6, y, hal::W - 12, 21, 3, rgb(0x50, 0x54, 0x60));
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(12, y + 7);
      canvas.print(names[i]);
      canvas.setTextColor(i == sel ? TFT_WHITE : SOFT);
      canvas.setCursor(66, y + 7);
      canvas.print(upper(states[i]).substr(0, (hal::W - 66 - 12) / 6).c_str());
    }
    canvas.setTextColor(DIM);
    canvas.setCursor(6, lay::foot(156));
    canvas.print(hint("F X: CHOOSE   ENTER: OPEN   ESC: BACK"));
  }
};
}  // namespace

Page *sanctumPage() { static Sanctum p; return &p; }
