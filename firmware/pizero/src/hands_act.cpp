// BRAIN: basal_ganglia (repertoire, act, stop) -- C-462: this device's actions (hands.h), and what each does. The
// match and the log are hands.cpp. An action's code is ours: what was asked, or a model's answer, only names one.
#include <cstdio>
#include <ctime>
#include <string>

#include "app.h"
#include "apps.h"
#include "board.h"
#include "hal/hal.h"
#include "hands.h"
#include "levels.h"
#include "paths.h"
#include "rooms.h"

namespace hands {

const std::vector<Action> &repertoire() {
  static std::vector<Action> now;
  now.clear();
  auto add = [](std::string id, std::string about, Gate g, std::string words, bool room = false) {
    now.push_back({ std::move(id), std::move(about), g, std::move(words), room });
  };
  // GO: harmless -- a page opened, a level changed a step, a thing told (DRAFT, every word)
  add("page.threshold", "Back to THE THRESHOLD, the doors", Gate::Go, "home threshold doors front back");
  add("page.play", "The game, where it was left", Gate::Go, "play game evocation");
  add("page.care", "CARE: feed, water and teach the daemon", Gate::Go, "care feed water learn teach train hungry thirsty");
  add("page.talk", "TALK with the daemon", Gate::Go, "talk chat speak");
  add("page.sanctum", "THE SANCTUM: this board's own things", Gate::Go, "sanctum settings");
  add("page.network", "NETWORK: the Wi-Fi it is on, and joining another (that page asks)", Gate::Go, "network wifi wi-fi internet online");
  add("page.power", "POWER: restarting or turning the board off (that page asks)", Gate::Go, "power off shutdown shut reboot");
  add("page.program", "PROGRAM: this program's build, and taking a newer one (that page asks)", Gate::Go, "update upgrade newer program build version");
  add("page.mind", "THE MIND: where each part of the daemon's mind runs", Gate::Go, "mind brain");
  if (board::CAP_HEADER || board::RADIOS) add("page.caps", "CAPS: the radios, receive only", Gate::Go, "radios radio caps cap lora sdr mesh");
  if (rooms::here()) {
    add("page.rooms", "ROOMS: the board's other programs", Gate::Go, "rooms programs apps");
    add("room.open", "Open one of ROOMS, the whole screen", Gate::Go, "open run launch start", true);
  }
  add("volume.up", "The sound a tenth louder", Gate::Go, "louder volume up sound loud");
  add("volume.down", "The sound a tenth softer", Gate::Go, "softer quieter volume down quiet");
  add("screen.brighter", "The screen a tenth brighter", Gate::Go, "brighter brightness screen up bright");
  add("screen.dimmer", "The screen a tenth dimmer", Gate::Go, "dimmer darker brightness screen down dim dark");
  add("tell.cell", "How full the cell is", Gate::Go, "battery cell charge charged left");
  add("tell.time", "The time", Gate::Go, "time clock hour");
  // ASK: anything that moves, sends or ends -- a yes on this screen first
  add("daemons.again", "Start DAEMONS again (the save kept)", Gate::Ask, "restart again reload daemons");
  add("depart", "DEPART: out of DAEMONS, to the desktop or console", Gate::Ask, "depart desktop leave exit quit");
  return now;
}

bool byId(const std::string &id, Action &out) {
  for (const Action &a : repertoire()) if (a.id == id) { out = a; return true; }
  return false;
}

std::string manifestJson() {
  auto esc = [](const std::string &s) {
    std::string o;
    for (char c : s) { if (c == '"' || c == '\\') o += '\\'; o += c; }
    return o;
  };
  std::string rooms;
  for (const rooms::Room &r : rooms::list()) rooms += std::string(rooms.empty() ? "" : ",") + "\"" + esc(r.name) + "\"";
  std::string j = "{\"device\":\"" + esc(board::ID) + "\",\"actions\":[";
  bool first = true;
  for (const Action &a : repertoire()) {
    j += std::string(first ? "" : ",") + "{\"id\":\"" + esc(a.id) + "\",\"about\":\"" + esc(a.about) + "\",\"gate\":\"" + gateName(a.gate) + "\"";
    if (a.takesRoom) j += ",\"arg\":{\"room\":[" + rooms + "]}";
    j += "}";
    first = false;
  }
  return j + "]}";
}


Choice select(const std::string &asked) {
  std::vector<std::string> names;
  for (const rooms::Room &r : rooms::list()) names.push_back(r.name);
  return selectFrom(asked, repertoire(), names);
}


namespace {
int stops = 0;
std::string level(const char *what, const levels::Level &l) {
  return l.percent < 0 ? std::string(what) + ": " + (l.why.empty() ? "not known here" : l.why) : std::string(what) + " " + std::to_string(l.percent) + "%";
}
}  // namespace

void stop() { stops++; }
int epoch() { return stops; }

std::string act(const Choice &c) {   // DRAFT, every word
  if (!c.found || c.action.gate == Gate::NoGo) return "I have no hand for that";
  Action known;
  if (!byId(c.action.id, known)) return "That is not one of this device's actions";   // checked against the manifest again
  const std::string &id = known.id;
  if (id == "page.threshold") { if (atFront()) go(PageId::Threshold); else goHome(); return "The doors"; }
  if (id == "page.play") { go(PageId::Play); return "The game"; }
  if (id == "page.care") { go(PageId::Care); return "CARE"; }
  if (id == "page.talk") { go(PageId::Talk); return "TALK"; }
  if (id == "page.sanctum") { useApp(sanctumDoor()); go(PageId::Sanctum); return "THE SANCTUM"; }
  if (id == "page.network") { useApp(sanctumDoor()); go(PageId::Network); return "NETWORK"; }
  if (id == "page.power") { useApp(sanctumDoor()); go(PageId::Power); return "POWER"; }
  if (id == "page.program") { useApp(sanctumDoor()); go(PageId::Program); return "PROGRAM"; }
  if (id == "page.mind") { useApp(sanctumDoor()); go(PageId::Mind); return "THE MIND"; }
  if (id == "page.caps") { go(PageId::Caps); return "CAPS"; }
  if (id == "page.rooms") { useApp(roomsDoor()); go(PageId::Rooms); return "ROOMS"; }
  if (id == "room.open") {
    for (const rooms::Room &r : rooms::list())
      if (r.name == c.arg) { std::string why; return rooms::open(r, why) ? "Opening " + r.name + ": SUPER + ESC comes back" : "It did not open: " + why; }
    return "There is no room called " + c.arg;
  }
  if (id == "volume.up") return level("The sound", levels::changeVolume(10));
  if (id == "volume.down") return level("The sound", levels::changeVolume(-10));
  if (id == "screen.brighter") return level("The screen", levels::changeBrightness(10));
  if (id == "screen.dimmer") return level("The screen", levels::changeBrightness(-10));
  if (id == "tell.cell") {
    hal::Power p = hal::power();
    return p.percent < 0 ? "The cell: not known here" : "The cell is " + std::to_string(p.percent) + "%" + (p.charging ? ", charging" : "");
  }
  if (id == "tell.time") {
    char t[16];
    time_t now = time(nullptr);
    strftime(t, sizeof t, "%H:%M", localtime(&now));
    return std::string("It is ") + t;
  }
  if (id == "daemons.again") { leaveTo(After::Again); return "Starting DAEMONS again"; }
  if (id == "depart") { quitting = true; return "Departing"; }
  return "I have no hand for that";
}

}  // namespace hands
