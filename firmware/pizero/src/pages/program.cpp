// C-628: PROGRAM, in THE SANCTUM -- this program's own build and the newest there is for this board (update.h, C-515:
// GitHub's, or the household's volunteers'), with `--update check`, `take` and `back` as choices on the keys instead
// of words typed at a console: LOOK AGAIN, TAKE IT when there is a newer one, GO BACK ONE to the copy before, and
// START DAEMONS AGAIN once either has changed which copy the next start runs. Left and right choose, ENTER does it,
// ESC goes back. Every word DRAFT.
#include <chrono>
#include <cstdlib>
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

std::string builtWords();   // pages/sanctum.cpp

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432, WARN = 0xFD20, GOOD = 0x6E8F;

struct Program : Page {
  update::Offer offer;
  std::future<update::Offer> looking;
  std::future<std::string> taking;
  std::string told;
  bool known = false, moved = false, good = false, drawn = false;   // moved: the next start runs another copy than this one
  Choices choices;

  static bool busy(const std::future<update::Offer> &f) { return f.valid() && f.wait_for(std::chrono::seconds(0)) != std::future_status::ready; }
  static bool busy(const std::future<std::string> &f) { return f.valid() && f.wait_for(std::chrono::seconds(0)) != std::future_status::ready; }
  void build() {
    const std::string was = choices.items.empty() ? "" : choices.chosen();
    choices.items.clear();
    if (moved) choices.items.push_back("START DAEMONS AGAIN");
    if (known && offer.found && offer.newer) choices.items.push_back("TAKE IT");
    choices.items.push_back("LOOK AGAIN");
    choices.items.push_back("GO BACK ONE");
    choices.sel = 0;
    for (size_t i = 0; i < choices.items.size(); i++) if (choices.items[i] == was) choices.sel = (int)i;
  }
  void look() {
    if (busy(looking)) return;
    known = false;
    looking = std::async(std::launch::async, [] { return update::look(); });
  }
  void enter() override {
    drawn = false;
    told.clear();
    build();
    look();
  }
  void tick() override {
    if (looking.valid() && !busy(looking)) {
      offer = looking.get();
      known = true;
      build();
      if (offer.found && offer.newer && !moved) choices.sel = 0;   // TAKE IT, under the thumb
      drawn = false;
    }
    if (taking.valid() && !busy(taking)) {
      const std::string why = taking.get();
      good = why.empty();
      told = good ? "Kept. START DAEMONS AGAIN runs it." : why;
      if (good) { moved = true; offer.newer = false; }
      build();
      if (good) choices.sel = 0;
      drawn = false;
    }
  }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    drawn = false;
    if (e.key == Key::Esc) { goHome(); return; }
    if (busy(taking)) return;
    if (choices.key(e.key)) return;
    if (e.key != Key::Enter) return;
    const std::string what = choices.chosen();
    if (what == "LOOK AGAIN") { told.clear(); look(); }
    else if (what == "TAKE IT") {
      good = true;
      told = "Taking it...";
      taking = std::async(std::launch::async, [] { return update::take(); });
    } else if (what == "GO BACK ONE") {
      const std::string why = update::back();
      good = why.empty();
      told = good ? "Back to the copy before. START DAEMONS AGAIN runs it." : why;
      if (good) moved = true;
      build();
      if (good) choices.sel = 0;
    } else if (what == "START DAEMONS AGAIN") leaveTo(After::Again);
  }
  bool changed() override { if (drawn) return false; drawn = true; return true; }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    denUnder(v, day);
    drawBand("PROGRAM", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    canvas.setTextColor(DIM);
    canvas.setCursor(6, 20);
    canvas.print(upper(std::string("THIS PROGRAM, FOR THE ") + board::NAME).substr(0, lay::cols()).c_str());
    canvas.setTextColor(TFT_WHITE);
    canvas.setCursor(6, 32);
    canvas.print(("BUILT " + builtWords() + (getenv("DAEMONS_HOPPED") ? "  (KEPT HERE)" : "")).substr(0, lay::cols()).c_str());
    canvas.setTextColor(DIM);
    canvas.setCursor(6, 50);
    canvas.print("THE NEWEST THERE IS");
    canvas.setCursor(6, 62);
    if (!known) canvas.print("ASKING...");
    else if (!offer.found) { canvas.setTextColor(WARN); wrap(upper(offer.why), 6, 62, lay::cols(), 2, 10); }
    else {
      canvas.setTextColor(TFT_WHITE);
      std::string at = offer.at.substr(0, 16);   // "2026-11-30T15:04:00Z", to the minute
      for (auto &c : at) if (c == 'T') c = ' ';
      canvas.print(upper(offer.where + ": " + offer.commit.substr(0, 12) + "  " + at).substr(0, lay::cols()).c_str());
      canvas.setTextColor(offer.newer ? GOOD : SOFT);
      canvas.setCursor(6, 74);
      canvas.print(offer.newer ? "NEWER THAN THIS ONE" : moved ? "KEPT HERE: THE NEXT START RUNS IT" : "THIS IS IT");
    }
    if (!told.empty()) {
      canvas.setTextColor(good ? GOOD : WARN);
      wrap(upper(told), 6, 92, lay::cols(), 3, 10);
    }
    choices.draw(lay::foot(146), day);
  }
};
}  // namespace

Page *programPage() { static Program p; return &p; }
