// C-628: THE THRESHOLD -- the front of a board that starts in DAEMONS (apps.h): one screen of doors. The game, every
// app the program is (the companion's HOME, ENGINE ROOM, DASHBOARD, ACCOUNT, TALK, and CAPS and the KIT where the
// board has them), THE SANCTUM (the board's own network, hub, program and power) and DEPART, the way out to the
// board's console -- only where the board has letters to use a console with: on a pad or a touch screen it would
// leave a player at a prompt with no keys, and POWER (THE SANCTUM) is how such a board is turned off or started
// again. The arrows (or F X Z C) choose, ENTER opens; from inside a door, the way back comes here. On a
// tall canvas the daemon carried is under the doors, where PLAY and the pages of words have it. The names are
// C-564's; every word a player reads here is DRAFT.
#include <algorithm>
#include <string>
#include <vector>

#include "app.h"
#include "apps.h"
#include "rooms.h"
#include "front.h"
#include "board.h"
#include "canvas.h"
#include "game/rom.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "pages/parts.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;   // rgb(c8,c8,d0) and rgb(80,84,90)

struct Threshold : Page {
  struct Door { std::string name, about; const AppDef *app; };   // app null: DEPART
  std::vector<Door> doors;
  int sel = 0;
  bool sure = false;   // DEPART asked once: ENTER again goes
  std::string lastSeen;

  static int across() { return lay::tall() ? std::max(2, hal::W / 160) : std::max(2, hal::W / 80); }

  void build() {
    const std::string was = doors.empty() ? "" : doors[sel].name;
    doors.clear();
    Game g;
    const bool made = heldGame(g);
    const AppDef &game = gameDoor(made);
    doors.push_back({ game.name, made ? g.edition + " " + g.release + (g.testing ? " TESTING" : "") + ": the game, where you left it"
                                      : "Make the game from your own ROM, then play it here", &game });
    for (auto &a : apps()) {   // each app this board's launcher would have an entry for (main.cpp, --apps)
      if (a.zeroOnly && std::string(board::ID) != "cardputer-zero" && !(a.home == PageId::Caps && board::RADIOS)) continue;
      doors.push_back({ a.name, a.about, &a });
    }
    if (rooms::here()) doors.push_back({ roomsDoor().name, roomsDoor().about, &roomsDoor() });   // C-649
    if (board::KEYBOARD) doors.push_back({ litanyDoor().name, litanyDoor().about, &litanyDoor() });   // C-707
    doors.push_back({ sanctumDoor().name, sanctumDoor().about, &sanctumDoor() });
    if (board::KEYBOARD) doors.push_back({ "DEPART", front::launcher() ? std::string("Out of DAEMONS, to ") + front::launcher() + ", the board's own launcher"   // DRAFT, C-707
                                                                      : "Out of DAEMONS, to this board's own desktop or console", nullptr });
    sel = 0;
    for (size_t i = 0; i < doors.size(); i++) if (doors[i].name == was) sel = (int)i;
  }
  void enter() override {
    build();
    sure = false;
    lastSeen.clear();
  }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    const int n = (int)doors.size(), cols = across();
    const Dir d = dirOf(e.key);
    if (d != Dir::None || e.key == Key::Tab) {
      sure = false;
      if (d == Dir::Left) sel = (sel + n - 1) % n;
      else if (d == Dir::Right || e.key == Key::Tab) sel = (sel + 1) % n;
      else if (d == Dir::Up) { if (sel - cols >= 0) sel -= cols; }
      else if (sel + cols < n) sel += cols;
      else if (sel / cols < (n - 1) / cols) sel = n - 1;   // down from over a gap in the last row: its last door
      return;
    }
    if (e.key == Key::Esc) { sure = false; return; }   // this is the front: there is nothing behind it
    if (e.key != Key::Enter) return;
    const Door &door = doors[sel];
    if (!door.app) {
      if (!sure) { sure = true; return; }
      if (front::launcher() && front::asService()) leaveTo(After::Launcher);   // C-707: out to the board's own launcher
      else quitting = true;                                                    // a launcher's icon: back to it as it ends
      return;
    }
    useApp(*door.app);
    go(door.app->home);
  }
  bool changed() override {   // the hub's answer came in, or the daemon's picture
    HubView v = hub::view();
    std::string seen = v.reached ? v.name + v.nickname + std::to_string(v.level) + v.word + v.tired + v.cue + std::to_string(v.fedToday) +
                                   std::to_string(v.wateredToday) + v.menu + (hub::art(v.artKey) ? "a" : "")
                                 : v.error + (v.asked ? "1" : "0");
    if (seen == lastSeen) return false;
    lastSeen = seen;
    return true;
  }
  // the strip under the doors of a tall canvas: the daemon carried, or the den empty and why
  void strip(const HubView &v, uint16_t day) {
    denUnder(v, day);
    if (!lay::tall() || lay::under) return;
    lay::under = 120;
    const int y0 = hal::H - lay::under, h = lay::under, dw = std::min(112, h - 12);
    drawStrip(v, y0, day);
    drawDen(v, hal::W - 6 - dw, y0 + 8, dw, h - 14);
    const int cols = (hal::W - 6 - dw - 8 - 6) / 6;
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    canvas.setTextColor(SOFT);
    canvas.setCursor(6, y0 + 9);
    canvas.print(hub::address().empty() ? "NOT LINKED TO A HUB" : !v.asked ? "ASKING THE HUB" : !v.reached ? "THE HUB IS NOT ANSWERING" : "NO DAEMON CARRIED HERE");
    canvas.setTextColor(DIM);
    wrap(hub::address().empty() ? (board::KEYBOARD ? "THE SANCTUM links this board to one." : "THE SANCTUM says how this board is linked to one.")
                                : !v.reached ? v.error : "Send one from the game, then SYNC.", 6, y0 + 24, cols, 4, 10);
  }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    strip(v, day);
    drawBand("THE THRESHOLD", day);
    canvas.setFont(&fonts::Font0);
    const int n = (int)doors.size(), cols = across(), rows = (n + cols - 1) / cols, gap = 4;
    const int top = 20, bottom = lay::foot(144);
    const int ch = std::min(100, (bottom - top) / rows), cw = (hal::W - 12 + gap) / cols;   // the doors take the room the canvas has
    int size = ch - gap >= 24 ? 2 : 1;   // every door's name the same size: twice over where the longest fits its door so
    for (auto &d : doors) if ((int)d.name.size() * 12 + 12 > cw - gap) size = 1;
    for (int i = 0; i < n; i++) {
      const int x = 6 + (i % cols) * cw, y = top + (i / cols) * ch, w = cw - gap, h = ch - gap;
      if (i == sel) canvas.fillRoundRect(x, y, w, h, 4, day);
      else canvas.drawRoundRect(x, y, w, h, 4, rgb(0x50, 0x54, 0x60));
      const std::string &name = doors[i].name;
      canvas.setTextSize(size);
      canvas.setTextColor(i == sel ? TFT_WHITE : SOFT);
      canvas.setCursor(x + (w - (int)name.size() * 6 * size) / 2, y + (h - 8 * size) / 2 + 1);
      canvas.print(name.c_str());
    }
    canvas.setTextSize(1);
    const Door &door = doors[sel];
    if (!door.app && sure) {
      canvas.setTextColor(day);
      canvas.setCursor(6, lay::foot(148));
      canvas.print(hint("ENTER AGAIN: OUT OF DAEMONS    ESC: STAY"));
    } else {
      canvas.setTextColor(SOFT);
      wrap(door.about, 6, lay::foot(148), lay::cols(), 2, 10);
    }
  }
};
}  // namespace

Page *thresholdPage() { static Threshold p; return &p; }
