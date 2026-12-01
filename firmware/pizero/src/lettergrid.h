#pragma once
// C-671: LETTERS, the part that only counts -- which key is where on the panel a board with no letters is given
// (letters.h), which key a point lands on, and the key event each one sends. No canvas and no hardware here, so a
// computer checks it (test/tests.cpp): above all that every character a passphrase may hold can be reached.
//
// The panel is thirteen keys across and three rows: two rows of characters, on one of four layers (abc, ABC, the
// digits and the marks an address or a code needs, and every other mark), and a row of six wider keys -- the two
// that change the layer, SPACE, DEL, NEXT (TAB) and ENTER.
#include <algorithm>
#include "keys.h"

namespace lettergrid {
constexpr int COLS = 13, ROWS = 3, LAYERS = 4;
enum class Cmd { None, Shift, Marks, Space, Del, Next, Enter };

// a character row of a layer: thirteen characters, a space where there is no key
inline const char *chars(int layer, int row) {
  static const char *const all[LAYERS][2] = {
    { "abcdefghijklm", "nopqrstuvwxyz" },
    { "ABCDEFGHIJKLM", "NOPQRSTUVWXYZ" },
    { "1234567890.:/", "-_@!?,'\"#$%&+" },
    { "()[]{}<>*=;~\\", "^|`          " },
  };
  return all[layer][row];
}

// the last row: where each command starts, how many columns it takes, and what it does
struct Wide { Cmd cmd; int col, span; };
inline const Wide *wides() {
  static const Wide w[6] = { { Cmd::Shift, 0, 2 }, { Cmd::Marks, 2, 2 }, { Cmd::Space, 4, 3 },
                             { Cmd::Del, 7, 2 }, { Cmd::Next, 9, 2 }, { Cmd::Enter, 11, 2 } };
  return w;
}
inline const Wide &wideAt(int col) {
  const Wide *w = wides();
  for (int i = 5; i > 0; i--) if (col >= w[i].col) return w[i];
  return w[0];
}
// what a layer key shows is where it leads
inline const char *label(Cmd c, int layer) {
  switch (c) {
    case Cmd::Shift: return layer == 0 ? "ABC" : "abc";
    case Cmd::Marks: return layer == 2 ? "#+=" : "123";
    case Cmd::Space: return "SPACE";
    case Cmd::Del: return "DEL";
    case Cmd::Next: return "NEXT";
    case Cmd::Enter: return "ENTER";
    default: return "";
  }
}
inline int layerAfter(Cmd c, int layer) {
  if (c == Cmd::Shift) return layer == 0 ? 1 : 0;
  if (c == Cmd::Marks) return layer == 2 ? 3 : 2;
  return layer;
}

// The character a cell of the first two rows types; 0 where there is no key
inline char charAt(int layer, int row, int col) {
  if (layer < 0 || layer >= LAYERS || row < 0 || row > 1 || col < 0 || col >= COLS) return 0;
  const char c = chars(layer, row)[col];
  return c == ' ' ? 0 : c;
}

// The key event a character sends, as a keyboard would send it: the letter's or digit's own key, a mark as Key::Mark
inline KeyEvent typed(char c) {
  KeyEvent e;
  e.down = true;
  e.ch = c;
  if (c >= 'a' && c <= 'z') e.key = (Key)((int)Key::A + (c - 'a'));
  else if (c >= 'A' && c <= 'Z') e.key = (Key)((int)Key::A + (c - 'A'));
  else if (c >= '0' && c <= '9') e.key = (Key)((int)Key::N0 + (c - '0'));
  else if (c == ' ') e.key = Key::Space;
  else e.key = Key::Mark;
  return e;
}
inline KeyEvent sent(Cmd c) {
  KeyEvent e;
  e.down = true;
  switch (c) {
    case Cmd::Space: e.key = Key::Space; e.ch = ' '; break;
    case Cmd::Del: e.key = Key::Backspace; break;
    case Cmd::Next: e.key = Key::Tab; break;
    case Cmd::Enter: e.key = Key::Enter; break;
    default: break;
  }
  return e;
}

// Where the panel lies on a canvas: it takes what the canvas has over the first one's 170 rows, so a page drawn for
// that canvas still fits above it. 0 high where there is no room (the boards with keyboards have the short canvases).
struct Geo {
  int x0 = 0, y0 = 0, cw = 0, rh = 0, h = 0;   // the first key's left edge, the panel's top, a key's width and height
  bool any() const { return h > 0; }
};
inline Geo geo(int W, int H) {
  Geo g;
  const int room = H - 170;
  if (room < 58) return g;
  g.rh = std::min(36, (room - 4) / ROWS);
  g.h = g.rh * ROWS + 4;
  g.cw = (W - 6) / COLS;
  g.x0 = (W - g.cw * COLS) / 2;
  g.y0 = H - g.h;
  return g;
}
// The row and column a point of the canvas lands on; false outside the keys
inline bool hit(const Geo &g, int x, int y, int &row, int &col) {
  if (!g.any() || x < g.x0 || y < g.y0 + 2) return false;
  const int c = (x - g.x0) / g.cw, r = (y - g.y0 - 2) / g.rh;
  if (c >= COLS || r >= ROWS) return false;
  row = r; col = c;
  return true;
}

// The place a press of an arrow moves to: across wraps, up and down wrap, and the last row moves a whole key at a time
inline void move(Dir d, int &row, int &col) {
  if (d == Dir::Up) row = (row + ROWS - 1) % ROWS;
  else if (d == Dir::Down) row = (row + 1) % ROWS;
  else if (row < 2) col = (col + (d == Dir::Right ? 1 : COLS - 1)) % COLS;
  else {
    const Wide *w = wides();
    int i = 0;
    for (int k = 0; k < 6; k++) if (col >= w[k].col) i = k;
    i = (i + (d == Dir::Right ? 1 : 5)) % 6;
    col = w[i].col;
  }
}
}  // namespace lettergrid
