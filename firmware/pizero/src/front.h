#pragma once
// C-707 (the user, 2026-12-01: "the cardputer should boot into the launcher (but u can exit if needed) ... if u open an
// app from the launcher, when u exit you return to the launcher (unless u changed the setting) ... both a boot into
// setting, and exit app return to where setting"): THE THRESHOLD as the whole front of a board that has a launcher of
// its own (the Cardputer Zero's APPLaunch). Two settings, kept in ~/.config/daemons/front.conf and changed in THE
// SANCTUM: BOOT INTO (THE THRESHOLD, or the board's launcher) and AFTER AN APP (back to THE THRESHOLD, or out to the
// launcher). At boot each of the two services asks this program which of them is wanted (--front-wants, its
// ExecCondition), so the setting decides without either service being enabled or disabled. DEPART leaves a mark for
// this boot only, so the launcher may start until the board starts again. Every word DRAFT.
#include <string>

namespace front {

struct Settings {
  bool bootThreshold = true;    // BOOT INTO: THE THRESHOLD (else the launcher)
  bool afterThreshold = true;   // AFTER AN APP: back to THE THRESHOLD (else out to the launcher)
};
Settings read();
bool write(const Settings &s);
Settings parse(const std::string &text);   // "boot = threshold|launcher", "after = threshold|launcher" (for the check)
std::string text(const Settings &s);

const char *launcher();        // the board's own launcher, by name ("APPLAUNCH"), or null where there is none
bool asService();              // this run is the front's own service (daemons-front.service), not a launcher's icon

// --front-wants threshold|launcher: 0 when that one should start now, 1 when not (a systemd ExecCondition)
int wants(const std::string &which);
// DEPART: marked for this boot, then the launcher started (its service stops this one); false when it would not start
bool depart(std::string &why);

}  // namespace front
