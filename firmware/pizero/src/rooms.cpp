// C-649: ROOMS -- see rooms.h.
#include "rooms.h"

#include <sys/wait.h>
#include <unistd.h>

#include <dirent.h>

#include <algorithm>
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

namespace {
const char *const APPS = "/usr/share/APPLaunch/applications", *const APPS_HOME = "/usr/share/APPLaunch";
bool compositor() { const char *w = getenv("WAYLAND_DISPLAY"); return w && *w; }
}  // namespace

bool parseDesktop(const std::string &text, const std::string &file, Room &out) {
  if (file.size() < 9 || file.compare(file.size() - 8, 8, ".desktop") || file.rfind("daemons", 0) == 0) return false;   // ours are doors already
  std::istringstream lines(text);
  std::string line, name, exec;
  bool terminal = false, app = true;
  while (std::getline(lines, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line.rfind("Name=", 0) == 0 && name.empty()) name = line.substr(5);
    else if (line.rfind("Exec=", 0) == 0) exec = line.substr(5);
    else if (line == "Terminal=true") terminal = true;
    else if (line.rfind("Type=", 0) == 0) app = line == "Type=Application";
  }
  if (name.empty() || exec.empty() || terminal || !app) return false;
  out = Room{ name, exec, true, APPS_HOME };
  return true;
}

std::vector<Room> list() {
  std::string t;
  std::vector<Room> out;
  if (readText(inConfig("rooms.conf"), t)) out = parse(t);
  if (compositor()) return out;
  for (Room &r : out) r.waits = true;   // no compositor: the user's own lines wait too
  if (DIR *d = opendir(APPS)) {
    std::vector<Room> found;
    while (dirent *e = readdir(d)) {
      Room r;
      std::string text;
      if (readText(std::string(APPS) + "/" + e->d_name, text) && parseDesktop(text, e->d_name, r)) found.push_back(r);
    }
    closedir(d);
    std::sort(found.begin(), found.end(), [](const Room &a, const Room &b) { return a.name < b.name; });
    out.insert(out.end(), found.begin(), found.end());
  }
  return out;
}

bool here() { return !list().empty(); }

int start(const Room &r, std::string &why) {
  // Exec is a path and its arguments, never a shell line (APPLaunch's own rule); the user's rooms.conf lines are theirs
  std::vector<std::string> words;
  std::istringstream in(r.command);
  for (std::string w; in >> w;) if (w.size() < 2 || w[0] != '%') words.push_back(w);   // a desktop entry's %f and the like
  if (words.empty()) { why = "nothing to run"; return -1; }
  const bool shell = r.command.find_first_of("|;&<>$`'\"") != std::string::npos;
  const pid_t child = fork();
  if (child < 0) { why = strerror(errno); return -1; }
  if (child == 0) {
    if (!r.dir.empty() && chdir(r.dir.c_str()) != 0) _exit(126);
    if (shell) execl("/bin/sh", "sh", "-c", r.command.c_str(), (char *)nullptr);
    std::vector<char *> argv;
    for (auto &w : words) argv.push_back(w.data());
    argv.push_back(nullptr);
    execvp(argv[0], argv.data());
    _exit(127);
  }
  return child;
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
