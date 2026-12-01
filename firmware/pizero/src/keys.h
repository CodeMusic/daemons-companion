#pragma once
// C-378: the keys by name (the Cardputer Zero's keyboard, and since C-457 a pad's buttons), from either side (SDL on a computer, evdev on the device), and C-379's map
// from them to the GBA's ten. The device has no arrow keys: F Z X C are its arrows (printed on them; M5Stack's own apps
// take them plain), and a computer's arrow keys stand in for them too.
#include <cstdint>
#include <string>

enum class Key : uint8_t {
  None,
  A, B, C, D, E, F, G, H, I, J, K, L, M, N, O, P, Q, R, S, T, U, V, W, X, Y, Z,
  N0, N1, N2, N3, N4, N5, N6, N7, N8, N9,
  Enter, Esc, Tab, Space, Backspace, Shift, Fn, Sym, Ctrl, Alt,
  Up, Down, Left, Right,
  PadA, PadB, PadX, PadY, PadL, PadR, PadStart, PadSelect,   // C-457: a pad's buttons (the GamePi20), as board.h reads them
  Mark,   // C-593: a mark a keyboard types by itself (. , : / - ' ...): which one is in KeyEvent::ch
  Summon, // C-462: the SUMMON key (the uConsole's Super key, the user's choice): HANDS, from any page
  Count
};
struct KeyEvent { Key key = Key::None; bool down = false; char ch = 0; };   // ch: what it types (Shift applied), or 0

const char *keyName(Key k);
Key keyByName(const std::string &name);
char keyChar(Key k, bool shift);

// A direction for moving through a page: the arrows, or F X Z C as the device prints them (0 when neither)
enum class Dir { None, Up, Down, Left, Right };
Dir dirOf(Key k);

// The GBA's keys in mGBA's bit order
enum GbaKey { GBA_A, GBA_B, GBA_SELECT, GBA_START, GBA_RIGHT, GBA_LEFT, GBA_UP, GBA_DOWN, GBA_R, GBA_L, GBA_KEYS };
const char *gbaKeyName(int k);
void gameKeysLoad();                        // ~/.config/daemons/keys.conf ("A = L"), else the defaults (docs/CARDPUTERZERO.md)
uint32_t gameKeysHeld(const bool *held);    // held[] by Key; the GBA bits pressed
std::string gameKeysSay(int gbaKey);        // "L" or "F / UP", for the strips and the help
