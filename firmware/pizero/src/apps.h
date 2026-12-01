#pragma once
// C-509 (the user, 2026-11-24: "one program, several apps"; "code wise they should be unified with much common code"):
// one program, several apps. Each app is a launcher icon that opens this same program on its own first page
// (`--app ID`), so one install updates them all and they share one pairing, one save and one hub. Inside an app, a
// page's BACK returns to the app's own first page, and BACK there leaves the app (back to the launcher). DAEMONS is the
// whole program as it was, with every page on HOME's row.
#include <string>
#include <vector>
#include "app.h"

struct AppDef {
  const char *id;      // --app ID, and the launcher entry's file name
  const char *name;    // what the launcher shows (DRAFT)
  PageId home;         // the page it opens on
  const char *about;   // one line, for --apps and the launcher's comment (DRAFT)
  bool zeroOnly;       // only where its hardware is (the Cardputer Zero's cap header, its Kit)
};

const std::vector<AppDef> &apps();
const AppDef *appNamed(const std::string &id);   // null when there is none by that id
const AppDef &app();                             // the app this run is (DAEMONS unless --app said otherwise)
void useApp(const AppDef &a);
void goHome();                                   // the app's first page; from there, out of the app

// C-628 (the user, 2026-11-30: "you're riding right into the DAEMONS world ... a lot of features ... there should be
// ways to access it in the unified manner"): THE THRESHOLD, the front of a board that starts in DAEMONS and has no
// launcher of its own (board::THRESHOLD). Every app is a door on it, with two more that are not launcher entries --
// the game itself, and THE SANCTUM, the board's own things (its network, its hub, its program, its power) -- so no
// console is needed to reach any of them. With the front, out of an app is back to the front, and DEPART there is the
// way out of the program.
bool atFront();                                  // this run has the front
void useFront(bool on);
void leaveApp();                                 // out of the app: to the front where there is one, else out of the program
const AppDef &gameDoor(bool made);               // EVOCATION: the game (made: one is kept here; else the page that makes it)
const AppDef &sanctumDoor();                     // THE SANCTUM
const AppDef &roomsDoor();                       // C-649: ROOMS, where rooms::here()
const AppDef &litanyDoor();                      // C-566, C-707: THE LITANY, the terminal, where the board has letters

// What follows once the program has stopped and kept everything (main.cpp): nothing, DAEMONS started again (an update
// taken runs from then), the board restarted, or the board turned off. bySudo: the board lets this user do that only
// through sudo (pages/power.cpp finds out which before it offers either).
enum class After { Nothing, Again, Restart, Off, Launcher };   // C-707: Launcher -- out to the board's own (DEPART)
void leaveTo(After a, bool bySudo = false);
After leavingTo();
bool leavingBySudo();
