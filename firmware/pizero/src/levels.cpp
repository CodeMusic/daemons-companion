// C-650: SOUND and THE SCREEN -- see levels.h.
#include "levels.h"

#include <dirent.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>

#include "paths.h"
#include "sys.h"

namespace levels {

Level fromWpctl(const std::string &out) {
  Level l;
  const size_t at = out.find("Volume:");
  if (at == std::string::npos) { l.why = "no volume read"; return l; }
  l.percent = (int)std::lround(atof(out.c_str() + at + 7) * 100);
  l.muted = out.find("[MUTED]") != std::string::npos;
  return l;
}

Level fromAmixer(const std::string &out) {
  Level l;
  const size_t open = out.find('['), pct = out.find("%]");
  if (open == std::string::npos || pct == std::string::npos || pct < open) { l.why = "no volume read"; return l; }
  l.percent = atoi(out.c_str() + open + 1);
  l.muted = out.find("[off]") != std::string::npos;
  return l;
}

Level volume() {
  if (sys::has("wpctl")) {
    sys::Ran r = sys::run({ "wpctl", "get-volume", "@DEFAULT_AUDIO_SINK@" }, 3);
    if (r.code == 0) return fromWpctl(r.out);
  }
  if (sys::has("amixer")) {
    sys::Ran r = sys::run({ "amixer", "sget", "Master" }, 3);
    if (r.code != 0) r = sys::run({ "amixer", "sget", "PCM" }, 3);
    if (r.code == 0) return fromAmixer(r.out);
  }
  Level l;
  l.why = "no mixer here";   // DRAFT
  return l;
}

Level changeVolume(int by) {
  const std::string step = std::to_string(std::abs(by)) + "%" + (by >= 0 ? "+" : "-");
  if (sys::has("wpctl")) {
    sys::Ran r = sys::run({ "wpctl", "set-volume", "-l", "1.0", "@DEFAULT_AUDIO_SINK@", step }, 3);   // never past full
    if (r.code == 0) return volume();
  }
  if (sys::has("amixer")) {
    sys::Ran r = sys::run({ "amixer", "-q", "sset", "Master", step }, 3);
    if (r.code != 0) sys::run({ "amixer", "-q", "sset", "PCM", step }, 3);
  }
  return volume();
}

namespace {
std::string firstBacklight() {
  DIR *d = opendir("/sys/class/backlight");
  if (!d) return "";
  std::string found;
  while (dirent *e = readdir(d))
    if (e->d_name[0] != '.') { found = std::string("/sys/class/backlight/") + e->d_name + "/"; break; }
  closedir(d);
  return found;
}
}  // namespace

Level brightness() {
  Level l;
  const std::string at = firstBacklight();
  std::string now, max;
  if (at.empty() || !readText(at + "brightness", now) || !readText(at + "max_brightness", max) || atoi(max.c_str()) <= 0) {
    l.why = "no backlight here";   // DRAFT
    return l;
  }
  l.percent = (int)std::lround(100.0 * atoi(now.c_str()) / atoi(max.c_str()));
  return l;
}

Level changeBrightness(int by) {
  const std::string at = firstBacklight();
  std::string max;
  Level l = brightness();
  if (l.percent < 0 || !readText(at + "max_brightness", max)) return l;
  const int top = atoi(max.c_str());
  const int want = std::clamp(l.percent + by, 5, 100);
  const int raw = std::max(1, (int)std::lround(top * want / 100.0));
  // sysfs is written in place (a rename cannot replace it); the board's setup lets the video group write it
  FILE *f = fopen((at + "brightness").c_str(), "w");
  if (!f) { l.why = "the board's setup has not let DAEMONS set it"; return l; }   // DRAFT
  fprintf(f, "%d\n", raw);
  fclose(f);
  return brightness();
}

}  // namespace levels
