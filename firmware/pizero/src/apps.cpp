// C-509: the apps one program is (apps.h). Adding one is a row here, its page, and nothing else: tools/make_deb.sh makes
// a launcher entry for every row (`daemons-zero --apps --desktop`).
#include "apps.h"
#include "front.h"

namespace {
const std::vector<AppDef> kApps = {
  { "daemons", "DAEMONS", PageId::Home, "The game and the companion: your daemon, its care and its steps", false },
  { "engine", "ENGINE ROOM", PageId::Engine, "The hub's own room: its jobs, its site, its devices and its saves", false },
  { "dashboard", "DASHBOARD", PageId::Dashboard, "EUDAIMONIA: what waits on you, the lanes at work, and your answers", false },
  { "account", "ACCOUNT", PageId::Account, "The profile this device plays as, on THE COMMONS", false },
  { "caps", "CAPS", PageId::Caps, "The cap on the header: which it is, and what it can do", true },
  { "talk", "TALK", PageId::Talk, "Talk with the daemon you carry", false },
  { "kit", "KIT", PageId::Kit, "The LLM630 Kit on the back: awake or resting, its cell and its models", true },
};
const AppDef *running = &kApps[0];
// C-628: two doors of THE THRESHOLD that are no launcher's entry (so not in the list above)   // DRAFT, C-564's names
AppDef game = { "game", "EVOCATION", PageId::Play, "The game", false };
// C-649: the board's other programs, full screen (rooms.h); a door only where there is a compositor to open them in
const AppDef roomsDef = { "rooms", "ROOMS", PageId::Rooms, "The board's other programs, each the whole screen: SUPER + ESC comes back", false };   // DRAFT
const AppDef litanyDef = { "litany", "THE LITANY", PageId::Litany, "The terminal: each line an INCANTATION, the shell kept while you are away", false };   // DRAFT, C-566
const AppDef sanctum = { "sanctum", "THE SANCTUM", PageId::Sanctum, "This board's own: its network, its hub, its program and its power", false };
bool hasFront = false;
After after = After::Nothing;
bool afterBySudo = false;
}  // namespace

const std::vector<AppDef> &apps() { return kApps; }
const AppDef *appNamed(const std::string &id) {
  for (auto &a : kApps)
    if (id == a.id) return &a;
  return nullptr;
}
const AppDef &app() { return *running; }
void useApp(const AppDef &a) { running = &a; }
void goHome() {
  if (running == &game && current() == PageId::Play) { leaveApp(); return; }   // C-628: out of the game is out of its door, whichever page opened it
  if (running->home == PageId::Home || current() != running->home) { go(running->home); return; }
  leaveApp();   // BACK on the app's own first page: out of the app, as APPLaunch's long press does (the save kept)
}

// C-628
bool atFront() { return hasFront; }
void useFront(bool on) { hasFront = on; }
void leaveApp() {
  if (!hasFront) { quitting = true; return; }
  // C-707: AFTER AN APP (THE SANCTUM) may say out to the board's own launcher, where this run is the front's service
  if (front::launcher() && front::asService() && !front::read().afterThreshold) { leaveTo(After::Launcher); return; }
  running = &kApps[0];
  go(PageId::Threshold);
}
const AppDef &gameDoor(bool made) { game.home = made ? PageId::Play : PageId::Make; return game; }
const AppDef &sanctumDoor() { return sanctum; }
const AppDef &roomsDoor() { return roomsDef; }
const AppDef &litanyDoor() { return litanyDef; }
void leaveTo(After a, bool bySudo) { after = a; afterBySudo = bySudo; quitting = true; }
After leavingTo() { return after; }
bool leavingBySudo() { return afterBySudo; }
