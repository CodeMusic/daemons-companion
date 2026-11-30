#pragma once
// C-628: another program run from this one, for the board's own things (its network, its power) -- never through a
// shell, so a network's name or a passphrase typed on the keys is one argument however it is spelled -- with a time
// limit, and what it printed. Called from a page's own thread (std::async): it waits.
#include <string>
#include <vector>

namespace sys {
struct Ran {
  int code = -1;          // its exit status; 127 when there is no such program; -1 when it was stopped or never started
  bool timedOut = false;  // stopped here, at the limit
  std::string out;        // what it printed, its errors with it (the first 64 KB)
};
Ran run(const std::vector<std::string> &argv, int seconds);
bool has(const std::string &program);              // on PATH (or at that path), and may be run
std::string firstLine(const std::string &out);     // the first line with anything on it, its ends trimmed
}
