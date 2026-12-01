// C-446: THE MESH -- NEARBY and CALL OUT through the Cap LoRa-1262 (caps/mesh.h, docs/CAPS.md). F X (up and down)
// choose a daemon heard, or EVERYONE; ENTER opens what can be sent (a WAVE, one of four set words, or a word typed);
// O calls out (who is there? thirty seconds of answers); P steps the power; ESC goes back to CAPS. The ESP32 boards'
// MESH / NEARBY and CALL OUT are the same acts with the same words. Every word DRAFT.
#include <chrono>
#include <cstdio>

#include "app.h"
#include "canvas.h"
#include "caps/cap.h"
#include "caps/mesh.h"
#include "hal/hal.h"
#include "pages/parts.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;
const char *WORDS[] = { "HELLO", "WELL MET", "COME FIND ME", "ALL IS WELL" };   // DRAFT (esp32/src/lora.cpp's)
const int WORDS_N = 4, ACTS = WORDS_N + 2;                                      // WAVE, the words, TYPE A WORD
using Clock = std::chrono::steady_clock;

struct Mesh : Page {
  enum Mode { LIST, ACTS_M, TYPE } mode = LIST;
  int at = 0, act = 0;
  std::string typed, told, banner;
  Clock::time_point bannerUntil, calledAt;
  bool calling = false;
  std::vector<mesh::Near> rows;
  long shownS = -1;

  void enter() override {
    mode = LIST; at = 0; act = 0; typed.clear(); banner.clear(); calling = false;
    told = mesh::start() ? "" : mesh::why();
  }
  void leave() { mesh::stop(); go(PageId::Caps); }
  std::string toName() const { return at == 0 || at > (int)rows.size() ? std::string("EVERYONE NEARBY") : rows[at - 1].name; }   // DRAFT
  void sendAct(int a) {
    const uint32_t to = at == 0 || at > (int)rows.size() ? 0 : rows[at - 1].tag;
    const std::string word = a == 0 ? "" : a <= WORDS_N ? WORDS[a - 1] : typed;
    bool ok = mesh::send(a == 0 ? mesh::WAVE : mesh::SAY, to, word);
    if (!ok) told = mesh::why();
    else told = mesh::selfName() + (a == 0 ? " WAVED AT " + toName() : " SAID \"" + word + "\" TO " + toName());   // DRAFT
    mode = LIST;
  }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    if (mode == TYPE) {
      if (e.key == Key::Esc) { mode = ACTS_M; return; }
      if (e.key == Key::Backspace) { if (!typed.empty()) typed.pop_back(); return; }
      if (e.key == Key::Enter) { if (!typed.empty()) sendAct(WORDS_N + 1); return; }
      if (e.ch && (int)typed.size() < mesh::TEXT_MAX) typed += (char)toupper((unsigned char)e.ch);
      return;
    }
    if (e.key == Key::Esc) { if (mode == ACTS_M) mode = LIST; else leave(); return; }
    Dir d = dirOf(e.key);
    if (d == Dir::Up || d == Dir::Down) {
      int step = d == Dir::Down ? 1 : -1;
      if (mode == LIST) at = std::max(0, std::min((int)rows.size(), at + step));
      else act = (act + ACTS + step) % ACTS;
      return;
    }
    if (e.key == Key::Enter) {
      if (mode == LIST) { mode = ACTS_M; act = 0; told.clear(); }
      else if (act == ACTS - 1) { mode = TYPE; typed.clear(); }
      else sendAct(act);
      return;
    }
    if (mode != LIST) return;
    if (e.key == Key::O) {
      if (mesh::send(mesh::CALL, 0, "")) { calling = true; calledAt = Clock::now(); told.clear(); }
      else told = mesh::why();
      return;
    }
    if (e.key == Key::P) {
      static const int steps[] = { -9, -5, 0, 5, 10 };
      int i = 0;
      for (int k = 0; k < 5; k++) if (steps[k] == mesh::power()) i = k;
      mesh::setPower(steps[(i + 1) % 5]);
      return;
    }
  }
  void tick() override {
    std::string line = mesh::tick();
    if (!line.empty()) { banner = line; bannerUntil = Clock::now() + std::chrono::seconds(12); }
  }
  bool changed() override {   // the ages tick, the call counts down, a banner fades
    long s = (long)std::chrono::duration_cast<std::chrono::seconds>(Clock::now().time_since_epoch()).count();
    if (s == shownS) return false;
    shownS = s;
    return true;
  }
  long callLeft() const {
    if (!calling) return 0;
    long gone = (long)std::chrono::duration_cast<std::chrono::seconds>(Clock::now() - calledAt).count();
    return gone >= 30 ? 0 : 30 - gone;
  }
  void draw() override {
    rows = mesh::nearby();
    if (at > (int)rows.size()) at = (int)rows.size();
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    drawBand("MESH", rgb(0x4a, 0x5d, 0x4e));                                                                    // DRAFT
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    const int cols = lay::cols();
    canvas.setTextColor(SOFT);
    canvas.setCursor(6, 19);
    char top[96];
    snprintf(top, sizeof top, "%.0f MHz  %d dBm  %s  SENT %d", mesh::MHZ, mesh::power(), mesh::chipName().c_str(), mesh::sent());   // DRAFT
    canvas.print(std::string(top).substr(0, cols).c_str());
    canvas.setTextColor(DIM);
    canvas.setCursor(6, 29);
    char me[64];
    snprintf(me, sizeof me, "AS %s (%08X)", mesh::selfName().empty() ? "NOBODY CARRIED" : mesh::selfName().c_str(), mesh::tag());   // DRAFT
    canvas.print(me);

    int y = 42;
    const long left = callLeft();
    if (calling && !left) calling = false;
    canvas.setTextColor(TFT_WHITE);
    canvas.setCursor(6, y);
    if (mode == LIST) {
      if (left) canvas.printf("WHO ANSWERS THE CALL   %ld S", left);                                            // DRAFT
      else canvas.print("NEAR, THE LAST TEN MINUTES");                                                           // DRAFT
      y += 12;
      const int fit = 7, from = std::max(0, at - (fit - 1));
      for (int i = from; i <= (int)rows.size() && i < from + fit; i++) {
        char row[96];
        if (i == 0) snprintf(row, sizeof row, "EVERYONE NEARBY");                                                // DRAFT
        else {
          auto &r = rows[i - 1];
          snprintf(row, sizeof row, "%-10s %4d DBM  %s%ld%s", r.name.c_str(), r.rssi, r.relayed ? "PASSED ON  " : "",
                   r.ageS < 60 ? r.ageS : r.ageS / 60, r.ageS < 60 ? " S" : " MIN");                             // DRAFT
        }
        if (i == at) canvas.fillRect(3, y - 2, hal::W - 6, 11, rgb(0x4a, 0x5d, 0x4e));
        canvas.setTextColor(i == at ? TFT_WHITE : SOFT);
        canvas.setCursor(6, y);
        canvas.print(std::string(row).substr(0, cols).c_str());
        y += 11;
      }
      if (rows.empty()) {
        canvas.setTextColor(DIM);
        y += 2 + 10 * wrap(left ? "Nothing yet. A board that hears the call beacons back within a moment."
                                : "No daemon heard in the last ten minutes. Another board on 915, carrying a daemon, says so every two minutes.",
                           6, y + 2, cols, 3, 10);                                                                // DRAFT
      }
    } else if (mode == ACTS_M) {
      canvas.print(("TO " + toName()).substr(0, cols).c_str());                                                  // DRAFT
      y += 12;
      for (int i = 0; i < ACTS; i++) {
        std::string t = i == 0 ? "WAVE" : i <= WORDS_N ? std::string("SAY ") + WORDS[i - 1] : "TYPE A WORD";    // DRAFT
        if (i == act) canvas.fillRect(3, y - 2, hal::W - 6, 11, rgb(0x4a, 0x5d, 0x4e));
        canvas.setTextColor(i == act ? TFT_WHITE : SOFT);
        canvas.setCursor(6, y);
        canvas.print(t.c_str());
        y += 11;
      }
    } else {
      canvas.print(("A WORD TO " + toName()).substr(0, cols).c_str());                                           // DRAFT
      y += 14;
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(6, y);
      std::string shown = typed + "_";
      canvas.print(shown.substr(shown.size() > (size_t)cols ? shown.size() - cols : 0).c_str());
      y += 12;
      canvas.setTextColor(DIM);
      canvas.setCursor(6, y);
      canvas.printf("%d LETTERS LEFT", mesh::TEXT_MAX - (int)typed.size());                                     // DRAFT
    }

    canvas.setTextColor(DIM);
    canvas.setCursor(6, hal::H - 22);
    canvas.printf("NOT OURS %d  BROKEN %d", mesh::others(), mesh::broken());                                     // DRAFT
    canvas.setCursor(6, hal::H - 11);
    std::string foot;
    if (Clock::now() < bannerUntil && !banner.empty()) { canvas.setTextColor(TFT_WHITE); foot = upper(banner); }
    else if (!told.empty()) { canvas.setTextColor(SOFT); foot = upper(told); }
    else if (!mesh::maySend().empty()) foot = upper(mesh::maySend());
    else foot = hint(mode == TYPE ? "TYPE  ENTER: SEND  ESC: BACK" : mode == ACTS_M ? "F X: CHOOSE  ENTER: SEND  ESC: BACK"
                                                                     : "ENTER: OPEN  O: CALL OUT  P: POWER  ESC");     // DRAFT
    canvas.print(foot.substr(0, cols).c_str());
  }
};
}  // namespace

Page *meshPage() { static Mesh p; return &p; }
