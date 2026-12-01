// C-649: ROOMS -- the board's other programs (rooms.h), a door on THE THRESHOLD where there is a compositor to open
// them in. Up and down choose, ENTER opens one full screen, ESC goes back to the front. A room keeps running when you
// come back (SUPER + ESC, the compositor's). Every word DRAFT.
#include <signal.h>
#include <sys/wait.h>

#include <chrono>
#include <string>
#include <thread>
#include <vector>

#include "app.h"
#include "apps.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "pages/parts.h"
#include "rooms.h"
#include "front.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;

// C-707: a room that waits (a board with no compositor): the screen and the keys are the room's until it closes. Its
// keys reach it as they reach this program; ESC held five seconds asks it to close (SIGINT, then SIGKILL three seconds
// on, as APPLaunch's long press does). Nothing is drawn meanwhile. Then the keys it was given are let go of here.
bool runHere(const rooms::Room &r, std::string &why) {
  const int pid = rooms::start(r, why);
  if (pid < 0) return false;
  using clock = std::chrono::steady_clock;
  clock::time_point escSince{}, asked{};
  bool escDown = false;
  for (;;) {
    int status = 0;
    if (waitpid(pid, &status, WNOHANG) == pid) break;
    KeyEvent e;
    while (hal::poll(e))
      if (e.key == Key::Esc) { if (e.down && !escDown) escSince = clock::now(); escDown = e.down; }
    const auto t = clock::now();
    if (escDown && asked == clock::time_point{} && t - escSince > std::chrono::seconds(5)) { kill(pid, SIGINT); asked = t; }
    if (asked != clock::time_point{} && t - asked > std::chrono::seconds(3)) kill(pid, SIGKILL);
    std::this_thread::sleep_for(std::chrono::milliseconds(40));
  }
  KeyEvent e;
  while (hal::poll(e)) {}   // whatever was typed in the room is not this program's
  return true;
}
// after a room: back to THE THRESHOLD, or (AFTER AN APP, THE SANCTUM) out to the board's own launcher
void afterRoom() { leaveApp(); }   // leaveApp reads AFTER AN APP

struct Rooms : Page {
  std::vector<rooms::Room> list;
  int sel = 0;
  std::string told;
  bool drawn = false;

  void enter() override {
    list = rooms::list();
    if (sel >= (int)list.size()) sel = 0;
    told.clear();
    drawn = false;
  }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    drawn = false;
    if (e.key == Key::Esc) { goHome(); return; }
    const int n = (int)list.size();
    if (!n) return;
    const Dir d = dirOf(e.key);
    if (d == Dir::Up) sel = (sel + n - 1) % n;
    else if (d == Dir::Down || e.key == Key::Tab) sel = (sel + 1) % n;
    else if (e.key == Key::Enter) {
      std::string why;
      if (list[sel].waits) {   // C-707: the room has the screen until it closes, then the front again
        if (runHere(list[sel], why)) { afterRoom(); return; }
        told = "IT DID NOT OPEN: " + upper(why);                                                                 // DRAFT
        return;
      }
      told = rooms::open(list[sel], why) ? "OPENING " + upper(list[sel].name) + ": SUPER + ESC COMES BACK HERE"   // DRAFT
                                         : "IT DID NOT OPEN: " + upper(why);                                       // DRAFT
    }
  }
  bool changed() override { if (drawn) return false; drawn = true; return true; }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    denUnder(v, day);
    drawBand("ROOMS", day);                                                                   // DRAFT
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    canvas.setTextColor(DIM);
    canvas.setCursor(6, 20);
    canvas.print(list.empty() || !list[0].waits ? "THE BOARD'S OTHER PROGRAMS, EACH THE WHOLE SCREEN"                  // DRAFT
                                                : "ITS OWN PROGRAMS: BACK HERE WHEN ONE CLOSES");                            // DRAFT, C-707
    if (list.empty()) {
      canvas.setTextColor(SOFT);
      canvas.setCursor(6, 40);
      canvas.print("NO ROOMS YET: ONE A LINE IN ROOMS.CONF, NAME = COMMAND");             // DRAFT
    }
    const int rows = std::max(1, (lay::foot(156) - 34 - 8) / 20);
    const int first = sel >= rows ? sel - rows + 1 : 0;
    for (int i = first; i < (int)list.size() && i < first + rows; i++) {
      const int y = 34 + (i - first) * 20;
      if (i == sel) canvas.fillRoundRect(6, y, hal::W - 12, 17, 3, day);
      else canvas.drawRoundRect(6, y, hal::W - 12, 17, 3, rgb(0x50, 0x54, 0x60));
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(12, y + 5);
      canvas.print(upper(list[i].name).substr(0, lay::cols() - 4).c_str());
    }
    canvas.setTextColor(told.empty() ? DIM : SOFT);
    canvas.setCursor(6, lay::foot(156));
    const bool waits = !list.empty() && list[sel].waits;
    canvas.print(!told.empty() ? told.substr(0, lay::cols()).c_str()
                 : waits ? hint("ENTER: OPEN   IN IT, ESC HELD 5S CLOSES IT")                                     // DRAFT, C-707
                         : hint("F X: CHOOSE   ENTER: OPEN   ESC: BACK"));                                         // DRAFT
  }
};
}  // namespace

Page *roomsPage() { static Rooms p; return &p; }
