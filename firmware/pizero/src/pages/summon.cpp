// C-462: SUMMON -- the SUMMON key (the uConsole's Super key) from any page: what you want, typed, and the daemon does it
// by HANDS (hands.h). A harmless action goes at once; one that moves or ends anything asks here first, ENTER yes and ESC
// no; anything with no hand is refused and said so. Every call is logged. ESC with nothing waiting goes back to the page
// it was called from. Speaking it (whisper) is C-530's; the hub's mind choosing is C-695. Every word DRAFT.
#include <string>

#include "app.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hands.h"
#include "hub/hub.h"
#include "pages/parts.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;
PageId from = PageId::Home;

struct Summon : Page {
  std::string typed, said;
  hands::Choice waiting;   // an ask, until ENTER or ESC
  bool asking = false;
  int askedAt = 0;         // hands::epoch() when it was asked: a STOP since drops it
  bool drawn = false;

  void enter() override { typed.clear(); said.clear(); asking = false; drawn = false; }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    drawn = false;
    if (asking && hands::epoch() != askedAt) { asking = false; said = "Stopped"; }
    if (asking) {
      if (e.key == Key::Enter) {
        asking = false;
        const std::string out = hands::act(waiting);
        hands::log(typed, waiting, "yes: " + out);
        if (current() == PageId::Summon) said = out;
      } else if (e.key == Key::Esc) {
        asking = false;
        hands::log(typed, waiting, "no");
        said = "Left alone";
      }
      return;
    }
    if (e.key == Key::Esc) { go(from); return; }
    if (e.key == Key::Backspace) { if (!typed.empty()) typed.pop_back(); return; }
    if (e.key == Key::Enter) {
      if (typed.empty()) return;
      hands::Choice c = hands::select(typed);
      if (!c.found || c.action.gate == hands::Gate::NoGo) {
        hands::log(typed, c, "refused");
        said = "I have no hand for that";
        return;
      }
      if (c.action.gate == hands::Gate::Ask) {
        waiting = c;
        asking = true;
        askedAt = hands::epoch();
        return;
      }
      const std::string out = hands::act(c);
      hands::log(typed, c, out);
      if (current() == PageId::Summon) { said = out; typed.clear(); }
      return;
    }
    if (e.ch >= ' ' && e.ch < 127 && typed.size() < 60) typed += e.ch;
  }
  bool changed() override { if (drawn) return false; drawn = true; return true; }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    denUnder(v, day);
    drawBand("SUMMON", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    canvas.setTextColor(DIM);
    canvas.setCursor(6, 20);
    canvas.print(v.carrying && !v.name.empty() ? upper("What should " + v.name + " do?").c_str() : "WHAT SHOULD BE DONE?");
    canvas.drawRoundRect(6, 32, hal::W - 12, 18, 3, day);
    canvas.setTextColor(TFT_WHITE);
    canvas.setCursor(12, 37);
    const int fit = (hal::W - 24) / 6 - 1;
    const std::string shown = typed.size() > (size_t)fit ? typed.substr(typed.size() - fit) : typed;
    canvas.print((shown + (asking ? "" : "_")).c_str());
    int y = 60;
    if (asking) {
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(6, y);
      canvas.print(upper(waiting.action.about + (waiting.arg.empty() ? "" : ": " + waiting.arg) + "?").substr(0, lay::cols()).c_str());
      canvas.setTextColor(SOFT);
      canvas.setCursor(6, y + 14);
      canvas.print("THIS ONE ASKS FIRST.");
    } else if (!said.empty()) {
      canvas.setTextColor(SOFT);
      canvas.setCursor(6, y);
      canvas.print(upper(said).substr(0, lay::cols()).c_str());
    } else {
      canvas.setTextColor(DIM);
      canvas.setCursor(6, y);
      canvas.print("SAY IT PLAINLY: LOUDER, THE CELL, OPEN THE BROWSER.");
    }
    canvas.setTextColor(DIM);
    canvas.setCursor(6, lay::foot(156));
    canvas.print(asking ? hint("ENTER: YES    ESC: NO") : hint("ENTER: DO IT    ESC: BACK"));
  }
};
}  // namespace

Page *summonPage() { static Summon p; return &p; }
void summonFrom(PageId p) { from = p; }
