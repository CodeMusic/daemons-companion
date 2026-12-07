#pragma once
// C-784: a controller's d-pad that reports as a hat (evdev's ABS_HAT0X and Y, each -1, 0 or 1: an Xbox pad and many
// others) read as the four arrows. Pure, so it is checked on a computer (test/tests.cpp); hal/device.cpp feeds it.
#include <deque>
#include "keys.h"

class Hat {
 public:
  void axis(bool y, int v) {
    int &was = y ? y_ : x_;
    v = v < 0 ? -1 : v > 0 ? 1 : 0;
    if (v == was) return;
    if (was) put(y, was, false);
    if (v) put(y, v, true);
    was = v;
  }
  void letGo() { axis(false, 0); axis(true, 0); }   // the controller left
  bool next(KeyEvent &e) {
    if (out_.empty()) return false;
    e = out_.front();
    out_.pop_front();
    return true;
  }

 private:
  void put(bool y, int v, bool down) { out_.push_back({y ? (v < 0 ? Key::Up : Key::Down) : (v < 0 ? Key::Left : Key::Right), down, 0}); }
  int x_ = 0, y_ = 0;
  std::deque<KeyEvent> out_;
};
