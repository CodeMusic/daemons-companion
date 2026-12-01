// C-649: ROOMS -- see rooms.h.
#include "rooms.h"

#include <sys/wait.h>
#include <unistd.h>

#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <sstream>

#include "paths.h"

namespace rooms {

std::vector<Room> parse(const std::string &text) {
  std::vector<Room> out;
  std::istringstream lines(text);
  std::string line;
  auto trim = [](std::string s) {
    while (!s.empty() && isspace((unsigned char)s.back())) s.pop_back();
    while (!s.empty() && isspace((unsigned char)s[0])) s.erase(0, 1);
    return s;
  };
  while (std::getline(lines, line)) {
    line = trim(line);
    if (line.empty() || line[0] == '#') continue;
    const size_t eq = line.find('=');
    if (eq == std::string::npos) continue;
    Room r{ trim(line.substr(0, eq)), trim(line.substr(eq + 1)) };
    if (!r.name.empty() && !r.command.empty()) out.push_back(r);
  }
  return out;
}

std::vector<Room> list() {
  std::string t;
  if (!readText(inConfig("rooms.conf"), t)) return {};
  return parse(t);
}

bool here() {
  const char *w = getenv("WAYLAND_DISPLAY");
  return w && *w && !list().empty();
}

bool open(const Room &r, std::string &why) {
  // twice forked, so the room is the init's child and never ours to wait for; its own session, so a room that ends
  // (or DAEMONS that ends) takes nothing with it. The command is the user's own line from their own file.
  const pid_t child = fork();
  if (child < 0) { why = strerror(errno); return false; }
  if (child == 0) {
    setsid();
    if (fork() == 0) {
      execl("/bin/sh", "sh", "-c", r.command.c_str(), (char *)nullptr);
      _exit(127);
    }
    _exit(0);
  }
  int status = 0;
  waitpid(child, &status, 0);
  return true;
}

}  // namespace rooms
