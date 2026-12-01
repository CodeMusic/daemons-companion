// C-628: NETWORK, in THE SANCTUM -- the Wi-Fi this board has joined and the ones it hears (wifi.h), and joining one:
// up and down choose, ENTER joins (an open network, or one this card keeps the passphrase of, at once; any other asks
// for its passphrase, typed on the keys and shown as it is typed, since these keys are small), R listens again, ESC
// goes back. A board with no letters of its own (a pad, a touch screen) types the passphrase through LETTERS (C-671,
// letters.h), and listens again on SPACE (a pad's X) as well as R. A refusal for want of the right passphrase is
// said as that, where NetworkManager says only that secrets were required. Nothing here is kept by this program:
// NetworkManager keeps the network, as it does when its console joins one. Every word DRAFT.
#include <algorithm>
#include <chrono>
#include <future>
#include <string>

#include "app.h"
#include "apps.h"
#include "board.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "letters.h"
#include "pages/parts.h"
#include "wifi.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432, WARN = 0xFD20, GOOD = 0x6E8F;

struct Network : Page {
  wifi::Seen seen;
  std::future<wifi::Seen> looking;
  std::future<std::string> joining;
  std::string told, passphrase, joiningTo, typingFor;   // typingFor: the network the passphrase is for, whatever the list does meanwhile
  int sel = 0;
  bool known = false, typing = false, drawn = false;

  static bool busy(const std::future<wifi::Seen> &f) { return f.valid() && f.wait_for(std::chrono::seconds(0)) != std::future_status::ready; }
  static bool busy(const std::future<std::string> &f) { return f.valid() && f.wait_for(std::chrono::seconds(0)) != std::future_status::ready; }
  void look(bool rescan) {
    if (busy(looking)) return;
    looking = std::async(std::launch::async, [rescan] { return wifi::look(rescan); });
  }
  void join(const std::string &ssid, const std::string &pass) {
    joiningTo = ssid;
    told = "JOINING " + ssid + "...";
    joining = std::async(std::launch::async, [ssid, pass] { return wifi::join(ssid, pass); });
  }
  bool letters() override { return typing; }
  void enter() override {
    drawn = typing = false;
    told.clear();
    passphrase.clear();
    look(false);
  }
  void tick() override {
    if (looking.valid() && !busy(looking)) {
      const std::string was = known && sel < (int)seen.nets.size() ? seen.nets[sel].ssid : "";
      seen = looking.get();
      known = true;
      sel = 0;
      for (size_t i = 0; i < seen.nets.size(); i++) if (seen.nets[i].ssid == was) sel = (int)i;
      drawn = false;
    }
    if (joining.valid() && !busy(joining)) {
      const std::string why = joining.get();
      told = why.empty() ? "JOINED " + joiningTo + "."
           : wifi::wantsPassphrase(why) ? "Not let in: its passphrase is wrong, or none was given."
           : why;
      if (why.empty()) hub::refresh();   // the hub may answer now
      look(false);
      drawn = false;
    }
  }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    drawn = false;
    if (busy(joining)) return;
    if (typing) {
      if (e.key == Key::Esc) { typing = false; passphrase.clear(); return; }
      if (e.key == Key::Backspace) { if (!passphrase.empty()) passphrase.pop_back(); return; }
      if (e.key == Key::Enter) { typing = false; join(typingFor, passphrase); passphrase.clear(); return; }
      if (e.ch && passphrase.size() < 63) passphrase += e.ch;
      return;
    }
    if (e.key == Key::Esc) { goHome(); return; }
    if (e.key == Key::R || e.key == Key::Space) { told.clear(); look(true); return; }   // SPACE: a pad's X
    const int n = (int)seen.nets.size();
    if (!n) return;
    const Dir d = dirOf(e.key);
    if (d == Dir::Up) sel = (sel + n - 1) % n;
    else if (d == Dir::Down || e.key == Key::Tab) sel = (sel + 1) % n;
    else if (e.key == Key::Enter) {
      const wifi::Net &net = seen.nets[sel];
      if (net.joined) { told = "THIS BOARD IS ON IT NOW."; return; }
      told.clear();
      if (net.open() || !(board::KEYBOARD || letters::here())) join(net.ssid, "");   // no letters at all: what the card keeps, or nothing
      else { typing = true; typingFor = net.ssid; }
    }
  }
  bool changed() override { if (drawn) return false; drawn = true; return true; }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    denUnder(v, day);
    drawBand("NETWORK", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    canvas.setCursor(6, 20);
    if (!known) { canvas.setTextColor(DIM); canvas.print("LISTENING..."); return; }
    canvas.setTextColor(seen.joined.empty() ? SOFT : GOOD);
    canvas.print((seen.joined.empty() ? std::string("NOT JOINED TO A NETWORK") : "ON " + seen.joined + (seen.address.empty() ? "" : "   " + seen.address)).substr(0, lay::cols()).c_str());
    if (typing) {
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(6, 40);
      canvas.print(("JOIN " + typingFor).substr(0, lay::cols()).c_str());
      canvas.setTextColor(DIM);
      canvas.setCursor(6, 56);
      canvas.print("ITS PASSPHRASE");
      canvas.drawRect(6, 68, hal::W - 12, 16, day);
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(10, 72);
      const size_t fits = (size_t)(hal::W - 20) / 6 - 1;
      canvas.print(((passphrase.size() > fits ? "~" + passphrase.substr(passphrase.size() - (fits - 1)) : passphrase) + "_").c_str());
      canvas.setTextColor(DIM);
      wrap("Left empty, the one this card already keeps for it is used.", 6, 92, lay::cols(), 2, 10);
      canvas.setCursor(6, lay::foot(156));
      canvas.print(hint("ENTER: JOIN   ESC: NOT NOW"));
      return;
    }
    const int top = 34, lineH = 11, shown = std::max(1, lay::rows(9, lineH));   // nine on the first canvas, above the last two lines
    if (seen.nets.empty()) {
      canvas.setTextColor(SOFT);
      wrap(!seen.why.empty() ? seen.why : "It hears no network here.", 6, top, lay::cols(), 4, 10);
    }
    const int first = std::max(0, std::min(sel - shown / 2, (int)seen.nets.size() - shown));
    for (int i = first; i < (int)seen.nets.size() && i < first + shown; i++) {
      const wifi::Net &net = seen.nets[i];
      const int y = top + (i - first) * lineH;
      if (i == sel) canvas.fillRect(4, y - 2, hal::W - 8, lineH, day);
      canvas.setTextColor(i == sel ? TFT_WHITE : net.joined ? GOOD : SOFT);
      canvas.setCursor(8, y);
      canvas.print(net.ssid.substr(0, lay::cols(8) - 14).c_str());
      canvas.setTextColor(i == sel ? TFT_WHITE : DIM);
      canvas.setCursor(hal::W - 8 - 6 * 13, y);
      canvas.printf("%-6s %3d%%", net.joined ? "ON IT" : net.open() ? "OPEN" : "KEY", net.signal);
    }
    if (!told.empty()) {   // what joining did, in NetworkManager's own words: two lines of it
      canvas.setTextColor(busy(joining) || told.rfind("JOINED ", 0) == 0 ? GOOD : WARN);
      wrap(told, 6, lay::foot(146), lay::cols(), 2, 10);
      return;
    }
    canvas.setTextColor(DIM);
    canvas.setCursor(6, lay::foot(156));
    const std::string again = board::KEYBOARD ? "R" : board::word(Key::Space);   // the key that listens again, as this board names it
    canvas.print(busy(looking) ? "LISTENING AGAIN..." : hint(("F X: CHOOSE   ENTER: JOIN   " + again + ": AGAIN   ESC: BACK").c_str()));
  }
};
}  // namespace

Page *networkPage() { static Network p; return &p; }
