// C-707: THE THRESHOLD as the front of a board with a launcher of its own -- see front.h.
#include "front.h"

#include <cstdlib>
#include <sstream>

#include "paths.h"
#include "sys.h"

namespace front {
namespace {
const char *const LAUNCHER_UNIT = "/usr/lib/systemd/user/APPLaunch.service";   // M5Stack's, on the Cardputer Zero
std::string trim(std::string s) {
  while (!s.empty() && isspace((unsigned char)s.back())) s.pop_back();
  while (!s.empty() && isspace((unsigned char)s[0])) s.erase(0, 1);
  return s;
}
std::string departMark() {   // in the user's runtime folder: gone when the board starts again
  const char *r = getenv("XDG_RUNTIME_DIR");
  return std::string(r && *r ? r : "/tmp") + "/daemons-departed";
}
}  // namespace

Settings parse(const std::string &t) {
  Settings s;
  std::istringstream lines(t);
  std::string line;
  while (std::getline(lines, line)) {
    const size_t eq = line.find('=');
    if (line.empty() || line[0] == '#' || eq == std::string::npos) continue;
    const std::string k = trim(line.substr(0, eq)), v = trim(line.substr(eq + 1));
    if (k == "boot") s.bootThreshold = v != "launcher";
    else if (k == "after") s.afterThreshold = v != "launcher";
  }
  return s;
}
std::string text(const Settings &s) {
  return std::string("# C-707: THE SANCTUM writes this. threshold or launcher\n") +
         "boot = " + (s.bootThreshold ? "threshold" : "launcher") + "\n" +
         "after = " + (s.afterThreshold ? "threshold" : "launcher") + "\n";
}
Settings read() {
  std::string t;
  return readText(inConfig("front.conf"), t) ? parse(t) : Settings{};
}
bool write(const Settings &s) { return writeTextAtomic(inConfig("front.conf"), text(s)); }

const char *launcher() { return exists(LAUNCHER_UNIT) || getenv("ZERO_LAUNCHER") ? "APPLAUNCH" : nullptr; }   // ZERO_LAUNCHER: pictures on a computer
bool asService() { const char *f = getenv("DAEMONS_FRONT"); return f && std::string(f) == "service"; }

int wants(const std::string &which) {
  const bool departed = exists(departMark());
  const bool threshold = read().bootThreshold && !departed;
  if (which == "threshold") return threshold ? 0 : 1;
  if (which == "launcher") return threshold ? 1 : 0;
  return 1;
}

bool depart(std::string &why) {
  writeTextAtomic(departMark(), "departed\n");
  const sys::Ran r = sys::run({ "systemctl", "--user", "start", "--no-block", "APPLaunch.service" }, 10);
  if (r.code == 0) return true;
  why = r.timedOut ? "the launcher did not answer" : sys::firstLine(r.out);   // DRAFT
  return false;
}

}  // namespace front
