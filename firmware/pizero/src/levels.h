#pragma once
// C-650: THE SANCTUM's SOUND and THE SCREEN -- the board's volume (PipeWire's wpctl, else ALSA's amixer) and its
// screen's brightness (the first /sys/class/backlight). Asked and set from a page's own thread: they run programs.
#include <string>

namespace levels {

struct Level { int percent = -1; bool muted = false; std::string why; };   // -1 with why: not known here

Level volume();
Level changeVolume(int byPercent);       // up or down by that much, then as it now stands
Level brightness();
Level changeBrightness(int byPercent);   // never below a twentieth, so the screen is never put out by this

// Read from what the tools print (for the checks)
Level fromWpctl(const std::string &out);      // "Volume: 0.45" or "Volume: 0.45 [MUTED]"
Level fromAmixer(const std::string &out);     // "... [45%] [on]"

}  // namespace levels
