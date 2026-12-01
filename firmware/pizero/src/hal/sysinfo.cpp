// C-649: what every Linux device answers the same way whichever screen it draws on -- the framebuffer (hal/device.cpp)
// or SDL under a compositor (hal/window.cpp, the uConsole's GRIMOIRE): its cell, its side and its name. Moved here
// unchanged from hal/device.cpp.
#include <dirent.h>

#include <cstdlib>
#include <string>

#include "board.h"
#include "hal/hal.h"
#include "paths.h"

namespace hal {
// The cell: the first power_supply that is a battery (the BQ27220's, by M5Stack's own docs)
Power power() {
  Power p;
  DIR *d = opendir("/sys/class/power_supply");
  if (!d) return p;
  while (dirent *e = readdir(d)) {
    if (e->d_name[0] == '.') continue;
    std::string base = std::string("/sys/class/power_supply/") + e->d_name + "/", type, cap, status;
    if (!readText(base + "type", type) || type.rfind("Battery", 0) != 0) continue;
    if (readText(base + "capacity", cap)) p.percent = atoi(cap.c_str());
    if (readText(base + "status", status)) p.charging = status.rfind("Charging", 0) == 0 || status.rfind("Full", 0) == 0;
    break;
  }
  closedir(d);
  return p;
}
const char *side() { return "device"; }

// As the boards name themselves (board, then the last three bytes of the MAC): here the Wi-Fi's MAC
std::string deviceId() {
  std::string mac;
  if (readText("/sys/class/net/wlan0/address", mac) && mac.size() >= 17) {
    std::string tail;
    for (char c : mac.substr(9, 8)) if (c != ':') tail += c;
    return std::string(board::ID) + "-" + tail;
  }
  return board::ID;
}
}  // namespace hal
