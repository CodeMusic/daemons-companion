// C-671: LETTERS (letters.h): where the panel stands, what a pad's button or a tap does to it, and its drawing.
// Which key is where is lettergrid.h's. Every word DRAFT.
#include "letters.h"

#include <cmath>
#include <cstring>

#include "app.h"
#include "board.h"
#include "canvas.h"
#include "hal/hal.h"
#include "lettergrid.h"

namespace letters {
namespace {
using lettergrid::Cmd;
int layer = 0, row = 0, col = 0;
bool oneKey = false;      // brought up by hand, for a single key
bool isUp = false, isTyping = false, wasGame = false;
bool tapTaken = false;    // the touch that is down now was the panel's: its lift is too

lettergrid::Geo geo() { return lettergrid::geo(hal::W, hal::H); }

// A key sent to the page in front, down and then up, as a keyboard's would arrive. The page may change on the way
// down (ENTER often leaves), so each half goes to whichever page is in front then.
void send(KeyEvent e) {
  pageFor(current())->key(e);
  e.down = false;
  e.ch = 0;
  pageFor(current())->key(e);
}

// the key under (row, col) pressed
void press() {
  if (row < 2) {
    const char c = lettergrid::charAt(layer, row, col);
    if (!c) return;
    const bool once = oneKey;
    oneKey = false;   // before it is sent: the page it reaches may be another's by then
    send(lettergrid::typed(c));
    if (!once && layer == 1) layer = 0;   // one capital, then small letters again, as a phone's keys do
    return;
  }
  const Cmd c = lettergrid::wideAt(col).cmd;
  if (c == Cmd::Shift || c == Cmd::Marks) { layer = lettergrid::layerAfter(c, layer); return; }
  oneKey = false;
  send(lettergrid::sent(c));
}

// the tab in the band that brings the panel up for one key: across the middle of the top of the screen, and
// generous, since a finger is wider than the band is tall
bool onTab(double x, double y) { return std::fabs(x - 0.5) <= 0.16 && y <= 0.14; }
}  // namespace

bool here() { return !board::KEYBOARD && geo().any(); }

int lift(Page *page, bool inGame) {
  wasGame = inGame;
  isTyping = here() && !inGame && page->letters();
  if (inGame || !here()) oneKey = false;
  isUp = isTyping || oneKey;
  return isUp ? geo().h : 0;
}
bool up() { return isUp; }
bool typing() { return isTyping; }

bool tap(double x, double y, Page *page, bool inGame) {
  if (!here() || inGame) return false;
  const bool typingNow = page->letters();
  if (!typingNow && !oneKey) {
    if (!onTab(x, y)) return false;
    oneKey = true; layer = row = col = 0;
    return true;
  }
  int r, c;
  if (!lettergrid::hit(geo(), (int)(x * hal::W), (int)(y * hal::H), r, c)) {
    oneKey = false;   // off the keys: one key's panel is put away; a typing page's stays, and nothing is sent
    return true;
  }
  row = r; col = c;
  press();
  return true;
}

bool takes(const KeyEvent &raw, Page *page, bool inGame) {
  if (!here() || inGame) return false;
  double tx, ty;
  if (raw.key == Key::Enter && hal::touched(tx, ty)) {
    if (raw.down) { tapTaken = tap(tx, ty, page, inGame); return tapTaken; }
    const bool mine = tapTaken;
    tapTaken = false;
    return mine;
  }
  const bool typingNow = page->letters();
  if (!typingNow && !oneKey) {
    if (raw.key != Key::PadStart) return false;
    if (raw.down) { oneKey = true; layer = row = col = 0; }
    return true;
  }
  const bool d = raw.down;
  switch (raw.key) {
    case Key::Up: if (d) lettergrid::move(Dir::Up, row, col); return true;
    case Key::Down: if (d) lettergrid::move(Dir::Down, row, col); return true;
    case Key::Left: if (d) lettergrid::move(Dir::Left, row, col); return true;
    case Key::Right: if (d) lettergrid::move(Dir::Right, row, col); return true;
    case Key::PadL: if (d) layer = (layer + lettergrid::LAYERS - 1) % lettergrid::LAYERS; return true;
    case Key::PadR: if (d) layer = (layer + 1) % lettergrid::LAYERS; return true;
    case Key::PadA: if (d) press(); return true;
    case Key::PadX: if (d) { oneKey = false; send(lettergrid::sent(Cmd::Space)); } return true;
    case Key::PadY: if (d && typingNow) send(lettergrid::sent(Cmd::Del)); return true;
    case Key::PadStart:
      if (!d) return true;
      if (typingNow) send(lettergrid::sent(Cmd::Enter)); else oneKey = false;
      return true;
    case Key::PadB: case Key::Esc:
      if (typingNow) return false;   // the page's own ESC: out of its typing
      if (d) oneKey = false;
      return true;
    default: return false;           // SELECT is the page's TAB, as it always is
  }
}

void draw() {
  if (!here() || wasGame) return;
  const uint16_t bg = rgb(0x10, 0x12, 0x18), edge = rgb(0x40, 0x44, 0x50), soft = rgb(0xc8, 0xc8, 0xd0), on = rgb(0x5b, 0x6b, 0x8c);
  canvas.setFont(&fonts::Font0);
  if (!isUp || oneKey) {   // the tab, in the band: how the panel is brought up for one key, and while it is, what it is for
    const char *word = oneKey ? (board::TOUCH ? "ONE KEY" : "ONE KEY (B: NONE)") : board::TOUCH ? "ABC" : "START: ABC";
    const int w = (int)strlen(word) * 6 + 8, x = (hal::W - w) / 2;
    canvas.fillRoundRect(x, 1, w, 12, 3, bg);
    canvas.setTextSize(1);
    canvas.setTextColor(oneKey ? TFT_WHITE : soft);
    canvas.setCursor(x + 4, 3);
    canvas.print(word);
    if (!isUp) return;
  }
  const lettergrid::Geo g = geo();
  const int size = g.rh >= 30 ? 2 : 1;
  canvas.fillRect(0, g.y0, hal::W, g.h, bg);
  canvas.drawFastHLine(0, g.y0, hal::W, edge);
  canvas.setTextSize(size);
  auto key = [&](int x, int y, int w, const char *word, bool chosen) {
    if (chosen) canvas.fillRoundRect(x + 1, y + 1, w - 2, g.rh - 2, 3, on);
    else canvas.drawRoundRect(x + 1, y + 1, w - 2, g.rh - 2, 3, edge);
    const int n = (int)strlen(word), s = n * 6 * size + 2 > w ? 1 : size;   // a word too wide for its key is drawn small
    canvas.setTextSize(s);
    canvas.setTextColor(chosen ? TFT_WHITE : soft);
    canvas.setCursor(x + (w - n * 6 * s) / 2 + (s > 1 ? 1 : 0), y + (g.rh - 8 * s) / 2 + 1);
    canvas.print(word);
    canvas.setTextSize(size);
  };
  for (int r = 0; r < 2; r++)
    for (int c = 0; c < lettergrid::COLS; c++) {
      const char ch = lettergrid::charAt(layer, r, c);
      if (!ch) continue;
      const char word[2] = { ch, 0 };
      key(g.x0 + c * g.cw, g.y0 + 2 + r * g.rh, g.cw, word, r == row && c == col);
    }
  const lettergrid::Wide *w = lettergrid::wides();
  for (int i = 0; i < 6; i++)
    key(g.x0 + w[i].col * g.cw, g.y0 + 2 + 2 * g.rh, w[i].span * g.cw, lettergrid::label(w[i].cmd, layer),
        row == 2 && &lettergrid::wideAt(col) == &w[i]);
  canvas.setTextSize(1);
}
}  // namespace letters
