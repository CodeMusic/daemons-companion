#pragma once
// C-671: LETTERS -- the keys a board with none is given (the GamePi20's and the Game HAT's pad, the DAEMICOM's touch
// screen): a panel at the foot of the screen that types, so what the pages ask to be typed can be given on the board
// itself -- LINK's code, NETWORK's passphrase, ACCOUNT's code, the DASHBOARD's sign-in, TALK's words -- and so can the
// single letters their hints name (R, S, L...). No page knows about it: a page says only that it is taking letters
// now (Page::letters), and what the panel sends arrives in its key() as a keyboard's keys do.
//
// It comes up by itself while the page in front is typing, and stays for as long as it is. By a pad:
//   the d-pad moves, A presses the key under it, L and R change the layer,
//   X is SPACE, Y is DEL, SELECT is NEXT (TAB), START is ENTER, B is ESC (the page's own way out of typing)
// By touch: a tap on a key presses it; a hold is ESC, as everywhere.
// For ONE key (a hint's R or S): START on a pad, or a tap on the ABC tab in the top band, brings it up; the key
// pressed is sent and the panel goes. B, START again, or a tap off the keys puts it away with nothing sent.
// A board with a keyboard never sees any of this. Every word DRAFT.
#include "keys.h"

struct Page;

namespace letters {
bool here();                                   // this board types through the panel (no keyboard, and a canvas with room)
int lift(Page *page, bool inGame);             // before a page is drawn: whether the panel is up now, and its height (0: down)
bool up();                                     // as lift() last found it
bool typing();                                 // up because the page is taking letters (not for one key)
// A key as the board sent it, before board::forPage reads it as a page's key: true when the panel took it
bool takes(const KeyEvent &raw, Page *page, bool inGame);
// A touch at (x, y), each from 0 to 1 across the screen as held: true when the panel (or its tab) took it
bool tap(double x, double y, Page *page, bool inGame);
void draw();                                   // over the page just drawn: the panel, or its tab in the band
}
