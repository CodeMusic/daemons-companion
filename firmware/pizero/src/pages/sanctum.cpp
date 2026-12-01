// C-628: THE SANCTUM -- the board's own things, reached from THE THRESHOLD so none of them needs a console: NETWORK
// (the Wi-Fi it has joined, and joining another), HUB (LINK, as HOME has it), PROGRAM (this program's build, and
// taking a newer one) and POWER (DAEMONS started again, the board restarted or turned off). Each row says how it
// stands now. Up and down (F X, or the arrows) choose, ENTER opens, ESC goes back to the front. The terminal page
// C-566 gives this room (THE LITANY) is not here yet. C-650 (THE GRIMOIRE, docs/OS.md 3): SOUND and THE SCREEN, changed
// where they stand with LEFT and RIGHT (levels.h); RADIOS, where the board has a cap header or radios of its own (CAPS);
// THE MIND, where each part of the daemon's mind runs (pages/mind.cpp). The list scrolls where it does not fit. Every
// word DRAFT.
#include <chrono>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <future>
#include <string>
#include <vector>
#include <algorithm>

#include "app.h"
#include "apps.h"
#include "board.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "pages/parts.h"
#include "update.h"
#include "wifi.h"
#include "caps/cap.h"
#include "levels.h"
#include "front.h"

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
  // the rows and where each leads: fixed for the board, so a key that arrives before the page is first drawn has a row
  // to open. C-650: SOUND and THE SCREEN change with LEFT and RIGHT where they are; RADIOS where the board has any
  enum Row { Network, Hub, Program, Power, Sound, Screen, Radios, Mind, BootInto, AfterApp };   // C-707: the last two where the board has a launcher
  std::vector<Row> rows;
  int sel = 0;
  std::future<wifi::Seen> asking;
  std::future<levels::Level> asking_sound, asking_screen;
  std::string network = "LOOKING...", sound = "...", screen = "...";
  bool drawn = false;

  Sanctum() {
    rows = { Network, Hub, Program, Power, Sound, Screen };
    if (board::CAP_HEADER || board::RADIOS) rows.push_back(Radios);
    rows.push_back(Mind);
    if (front::launcher()) { rows.push_back(BootInto); rows.push_back(AfterApp); }   // C-707
  }
  static const char *nameOf(Row r) {
    static const char *const n[] = { "NETWORK", "HUB", "PROGRAM", "POWER", "SOUND", "THE SCREEN", "RADIOS", "THE MIND", "BOOT INTO", "AFTER AN APP" };   // DRAFT
    return n[r];
  }
  static std::string words(const levels::Level &l) {
    if (l.percent < 0) return l.why.empty() ? "NOT KNOWN HERE" : l.why;   // DRAFT
    return std::to_string(l.percent) + "%" + (l.muted ? " (MUTED)" : "");
  }
  void enter() override {
    drawn = false;
    network = "LOOKING...";
    if (!asking.valid()) asking = std::async(std::launch::async, [] { return wifi::now(); });
    if (!asking_sound.valid()) asking_sound = std::async(std::launch::async, [] { return levels::volume(); });
    if (!asking_screen.valid()) asking_screen = std::async(std::launch::async, [] { return levels::brightness(); });
  }
  void tick() override {
    if (asking.valid() && asking.wait_for(std::chrono::seconds(0)) == std::future_status::ready) {
      wifi::Seen s = asking.get();
      network = !s.why.empty() && s.joined.empty() ? s.why : s.joined.empty() ? "NOT JOINED TO ONE" : s.joined + (s.address.empty() ? "" : "  " + s.address);
      drawn = false;
    }
    if (asking_sound.valid() && asking_sound.wait_for(std::chrono::seconds(0)) == std::future_status::ready) { sound = words(asking_sound.get()); drawn = false; }
    if (asking_screen.valid() && asking_screen.wait_for(std::chrono::seconds(0)) == std::future_status::ready) { screen = words(asking_screen.get()); drawn = false; }
  }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    drawn = false;
    if (e.key == Key::Esc) { goHome(); return; }
    const int n = (int)rows.size();
    const Dir d = dirOf(e.key);
    const Row r = rows[sel];
    if ((r == BootInto || r == AfterApp) && (d == Dir::Left || d == Dir::Right || e.key == Key::Enter)) {   // C-707: either way, the other
      front::Settings s = front::read();
      if (r == BootInto) s.bootThreshold = !s.bootThreshold;
      else s.afterThreshold = !s.afterThreshold;
      front::write(s);
      return;
    }
    if ((d == Dir::Left || d == Dir::Right) && (r == Sound || r == Screen)) {   // a step of a tenth, where it stands
      const int by = d == Dir::Right ? 10 : -10;
      if (r == Sound && !asking_sound.valid()) asking_sound = std::async(std::launch::async, [by] { return levels::changeVolume(by); });
      if (r == Screen && !asking_screen.valid()) asking_screen = std::async(std::launch::async, [by] { return levels::changeBrightness(by); });
      return;
    }
    if (d == Dir::Up) sel = (sel + n - 1) % n;
    else if (d == Dir::Down || e.key == Key::Tab) sel = (sel + 1) % n;
    else if (e.key == Key::Enter) {
      switch (r) {
        case Network: go(PageId::Network); break;
        case Hub: go(PageId::Pair); break;
        case Program: go(PageId::Program); break;
        case Power: go(PageId::Power); break;
        case Radios: go(PageId::Caps); break;
        case Mind: go(PageId::Mind); break;
        default: break;   // SOUND and THE SCREEN change with LEFT and RIGHT
      }
    }
  }
  bool changed() override { if (drawn) return false; drawn = true; return true; }
  std::string stateOf(Row r, const HubView &v) {
    std::string hubAt = hub::address();
    if (hubAt.find("//") != std::string::npos) hubAt = hubAt.substr(hubAt.find("//") + 2);
    switch (r) {   // how each stands now (DRAFT)
      case Network: return network;
      case Hub: return hub::paired() ? "LINKED TO " + hubAt : hubAt.empty() ? "NOT LINKED TO ONE" : "NOT LINKED (" + hubAt + ")";
      case Program: return "BUILT " + builtWords();
      case Power: return "START DAEMONS AGAIN, RESTART, TURN OFF";
      case Sound: return sound + "   < >: SOFTER, LOUDER";
      case Screen: return screen + "   < >: DIMMER, BRIGHTER";
      case Radios: { const caps::Found &f = caps::found(); return f.kind == caps::Kind::None ? "NONE FOUND" : f.name; }
      case Mind: return v.reached ? "HERE, AND THE HUB'S WHEN IN REACH" : "HERE ONLY: THE HUB IS NOT IN REACH";
      case BootInto: return std::string(front::read().bootThreshold ? "THE THRESHOLD" : front::launcher()) + "   < >: THE OTHER";   // DRAFT
      case AfterApp: return std::string(front::read().afterThreshold ? "BACK TO THE THRESHOLD" : std::string("OUT TO ") + front::launcher()) + "   < >";   // DRAFT
    }
    return "";
  }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    denUnder(v, day);
    drawBand("THE SANCTUM", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    canvas.setTextColor(DIM);
    canvas.setCursor(6, 20);
    canvas.print(upper(std::string("THE ") + board::NAME + "'S OWN").substr(0, lay::cols()).c_str());
    // as many rows as fit above the hint; the list scrolls with the choice
    const int pitch = 20, top = 32, fit = std::max(1, (lay::foot(156) - top - 4) / pitch), n = (int)rows.size();
    const int first = std::clamp(sel - fit + 1, 0, std::max(0, n - fit));
    for (int i = first; i < n && i < first + fit; i++) {
      const int y = top + (i - first) * pitch;
      if (i == sel) canvas.fillRoundRect(6, y, hal::W - 12, pitch - 3, 3, day);
      else canvas.drawRoundRect(6, y, hal::W - 12, pitch - 3, 3, rgb(0x50, 0x54, 0x60));
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(12, y + 5);
      canvas.print(nameOf(rows[i]));
      canvas.setTextColor(i == sel ? TFT_WHITE : SOFT);
      const int at = front::launcher() ? 90 : 78;   // C-707: AFTER AN APP is the longest name
      canvas.setCursor(at, y + 5);
      canvas.print(upper(stateOf(rows[i], v)).substr(0, (hal::W - at - 12) / 6).c_str());
    }
    if (first > 0 || first + fit < n) {   // more above or below: said at the hint's end
      canvas.setTextColor(SOFT);
      const char *more = first + fit < n ? (first > 0 ? "MORE ABOVE AND BELOW" : "MORE BELOW") : "MORE ABOVE";   // DRAFT
      canvas.setCursor(hal::W - 6 - 6 * (int)strlen(more), lay::foot(156));
      canvas.print(more);
    }
    canvas.setTextColor(DIM);
    canvas.setCursor(6, lay::foot(156));
    canvas.print(hint("F X: CHOOSE   ENTER: OPEN   ESC: BACK"));
  }
};
}  // namespace

Page *sanctumPage() { static Sanctum p; return &p; }
