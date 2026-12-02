// The screens (C-67: from main.cpp). Drawn whole into the sprite, then pushed.
#include <WiFi.h>
#include "app.h"
#include "lora.h"
#include "talk.h"
#include "radios.h"
#include "link.h"
#include "sound.h"
#include "song.h"            // C-479
#include "leds.h"
#include "glass.h"
#include "expression.h"
#include "motion.h"

// C-74: the footers name the dial and the top button; on a board with two buttons and no dial (the StickS3) they name
// its buttons instead -- the side one turns (a tap) and goes back (held), the front one presses.
static String hint(String s) {
  if (isWatch()) {                            // C-161, C-173: swipes and taps, the crown back (DRAFT)
    s.replace("top button: back", "crown: back"); s.replace("top: back", "crown: back"); s.replace("top button: stop", "crown: stop");
    s.replace("top button: undo", "hold: undo"); s.replace("top: delete", "hold: delete");
    s.replace("top button: give up", "crown: give up"); s.replace("top button: leave", "crown: leave");   // C-326: the routines' own (DRAFT)
    s.replace("top button: done", "crown: done"); s.replace("any key: read", "tap: read");
    s.replace("hold the dial: talk again", "hold it on the face: talk again");   // C-326: a hold goes back here; the face is where it listens
    s.replace("Hold the dial to talk", "Hold the daemon on the face to talk");
    s.replace("hold the dial", "hold the daemon"); s.replace("turn:", "swipe:"); s.replace("press:", "tap:");
    return s;
  }
  if (board.kind == BoardKind::TDisplayPro || isPaper()) {   // C-691: the T5 E-Paper too (BOOT is its one button); C-105: the touch screen first -- its three buttons do the same (DRAFT)
    s.replace("top button: back", "hold: back"); s.replace("top button: stop", "touch: stop");
    s.replace("top button: undo", "hold: undo"); s.replace("top: delete", "hold: delete");
    s.replace("hold the dial", isPaper() ? "hold BOOT" : "hold the lower right button"); s.replace("turn:", "swipe:"); s.replace("press:", "tap:");
    return s;
  }
  if (board.threeKeys()) {                    // C-75: the M5GO and Fire -- A and C turn, B presses, held A goes back
    s.replace("top button: back", "hold A: back"); s.replace("top button: stop", "A: stop");
    s.replace("top button: undo", "hold A: undo"); s.replace("top: delete", "hold A: delete");
    s.replace("hold the dial", "hold B"); s.replace("turn:", "A/C:"); s.replace("press:", "B:");
    return s;
  }
  if (board.kind == BoardKind::Cardputer || board.kind == BoardKind::CardputerAdv) {   // C-136: keys only, no ball (DRAFT)
    s.replace("top button: back", "del: back"); s.replace("top button: stop", "del: stop");
    s.replace("top button: undo", "del: undo"); s.replace("top: delete", "del: delete");
    s.replace("turn:", "; .:"); s.replace("press:", "enter:"); s.replace("hold the dial", "hold G0");
    return s;
  }
  if (board.keyboard) {                      // C-104: the T-Deck -- the ball rolls and clicks; Enter and Backspace too
    s.replace("top button: back", "backspace: back"); s.replace("top button: stop", "backspace: stop");
    s.replace("top button: undo", "backspace: undo"); s.replace("top: delete", "backspace: delete");
    s.replace("turn:", "roll:"); s.replace("press:", "click:"); s.replace("hold the dial", "hold the ball");
    return s;
  }
  // C-160 (the user, 2026-10-18: "the regular t-embed that top button is reset or power, so on that device we do not have a
  // back... hold front button to go back, tap front button to select"): the plain T-Embed and the SI4732 have the dial
  // alone -- held half a second it goes back (input.cpp, readKeyAlone), and their screens say so
  if (!board.hasSideKey() && board.encA >= 0 && !board.touch && !board.keyboard) {
    s.replace("top button: back", "hold: back"); s.replace("top button: stop", "hold: stop");
    s.replace("top button: undo", "hold: undo"); s.replace("top: delete", "hold: delete");
    return s;
  }
  if (!board.noDial()) return s;
  s.replace("top button: back", "hold side: back"); s.replace("top button: stop", "side: stop");
  s.replace("top button: undo", "hold side: undo"); s.replace("top: delete", "hold side: delete");
  s.replace("hold the dial", "hold front"); s.replace("turn:", "side:"); s.replace("press:", "front:");
  return s;
}

// C-325 (the user, 2026-11-11: "maybe the options are Care --> leads to the 2x2 care options, Index --> leads to its
// index entry, and maybe the other options are ones which relate to some of the newer features like the social
// features"): on the watch the daemon's screen is tiles -- CARE (the care grid), INDEX (its entry), TALK, its DREAM;
// the social ones (C-327 TOGETHER and TRADE, C-328 BATTLE, C-329 a dialogue) join as they are built
const int DAEMON_TILES = 8;   // C-328 BATTLE   // C-327: TOGETHER (APART while in a space) and SWAP; C-329 IN DIALOGUE
static const char *CARE_ITEMS[] = { "DRINK", "FEED", "TRAIN", "SLEEP", "ITS INDEX ENTRY", "CHOOSE A MEAL", "CHOOSE A DRINK" };   // C-635: the last two   // C-114: SLEEP; C-117: DRINK first, as the buttons (input.cpp CARE_ORDER), DRAFT
// ("\x01" "abc...", two literals: "\x01abcdef" in one is a single hex escape that eats a-f -- seen with SHOT)
const char WHEEL[] = "\x01" "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !@#$%^&*()-_=+.,?/:;'\"<>[]{}|\\~`";
const int WHEEL_N = sizeof(WHEEL) - 1;
Page page = TODAY;
Screen screen = HOME;
int careAt = 0, remoteAt = 0, typeAt = 0, routineAt = 0, partyAt = 0, moveAt = 0;
uint32_t hopUntil = 0;
bool pickRemoteNext = false, joinNext = false;
String nets[12]; int netRssi[12], netCount = 0, netAt = 0, wheelAt = 1; String typed;
String runResult;
String flash; uint32_t flashUntil = 0;

// ---- colours: the day's colour, and words that can be read on it ------------------------------------------------
uint16_t hex565(const String &h) {
  long v = strtol(h.c_str() + 1, nullptr, 16);
  return tft.color565((v >> 16) & 255, (v >> 8) & 255, v & 255);
}
// the user, 2026-10-18 ("the dark text on the black is hard to read, like it is hard to see bet"): the day's colour as
// TEXT on the dark ground, lifted toward white when it is dark itself -- a Sunday's deep red, a Friday's indigo
uint16_t readable(uint16_t c) {
  int r = ((c >> 11) & 31) * 255 / 31, g = ((c >> 5) & 63) * 255 / 63, b = (c & 31) * 255 / 31;
  float lum = (0.2126f * r + 0.7152f * g + 0.0722f * b) / 255.0f;
  if (lum >= 0.45f) return c;
  float t = min(0.75f, (0.45f - lum) / 0.45f + 0.3f);     // the darker, the more white mixed in
  return tft.color565(r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t);
}
bool lightColour(const String &h) {           // as the app decides (App.tsx onColour)
  long v = strtol(h.c_str() + 1, nullptr, 16);
  auto lin = [](double c) { c /= 255.0; return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin((v >> 16) & 255) + 0.7152 * lin((v >> 8) & 255) + 0.0722 * lin(v & 255) > 0.3;
}

// C-113: mirrored, it faces right (the game's face left). C-119: in its expression -- shaded, its eyes as it feels
void drawArt(int x, int y, int scale, bool mirrored = false) { drawSprite(x, y, scale, mirrored); }

// C-118 (the user, 2026-10-12: "for hurrying people there should be a more intuitive approach"): the M5GO and the Fire
// have their three buttons under the screen, so what each does is written right above it, large. By day DRINK, FEED,
// TRAIN; at bedtime (it is drowsy, not yet put to bed) the right one becomes SLEEP, lit; asleep, one bar: any button
// wakes it.
bool keysUnder() { return board.kind == BoardKind::M5Core && st.carrying; }
// what each of the three does at home, as it is now -- asleep, any of them wakes it. C-149: at home CARE, ROUTINES and
// INDEX; in CARE the three cares; in the INDEX entry READ, MORE and HOME
static const char *keyWord(int k) {
  bool bed = bedKeys();
  if (screen == CARE_KEYS) return k == 0 ? "DRINK" : k == 1 ? "FEED" : bed ? "SLEEP" : "TRAIN";   // DRAFT
  if (screen == INDEX_ENTRY) return k == 0 ? (talkCan() ? "READ" : "-") : k == 1 ? "MORE" : "HOME";   // DRAFT
  if (st.daemon.tired == "asleep") return "WAKE";                               // DRAFT
  return k == 0 ? "CARE" : k == 1 ? "ROUTINES" : "INDEX";                       // DRAFT
}
// C-121: a button held is drawn pressed -- filled white, its word dark -- the moment it goes down, before it does anything
static void keyLabels(uint16_t day, uint16_t ink) {
  bool sleeping = st.daemon.tired == "asleep" && screen == HOME, bed = bedKeys();
  canvas.setTextFont(2); canvas.setTextDatum(MC_DATUM);
  if (sleeping) {
    canvas.fillRoundRect(4, H - 24, W - 8, 22, 5, keysHeld ? PAPER : day);
    canvas.setTextColor(keysHeld ? INK : ink); canvas.drawString(keyWord(0), W / 2, H - 13);
    return;
  }
  int bw = W / 3;
  for (int k = 0; k < 3; k++) {
    bool held = keysHeld & (1 << k), lit = bed && (screen == CARE_KEYS ? k == 2 : screen == HOME && k == 0);   // bedtime: CARE, then SLEEP
    int bx = k * bw + 4;
    if (held || lit) canvas.fillRoundRect(bx, H - 24, bw - 8, 22, 5, held ? PAPER : day);
    else canvas.drawRoundRect(bx, H - 24, bw - 8, 22, 5, QUIET);
    canvas.setTextColor(held ? INK : lit ? ink : PAPER);   // the day's ink is white on a dark day: never on white
    canvas.drawString(keyWord(k), bx + (bw - 8) / 2, H - 13);
  }
}

// ---- drawing --------------------------------------------------------------------------------------------------------
int wrap(const String &text, int x, int y, int w, int font, int lineH, int maxLines, uint16_t colour, int skip) {
  canvas.setTextFont(font); canvas.setTextColor(colour); canvas.setTextDatum(TL_DATUM);
  String line, word; int lines = 0;
  auto flush = [&]() { if (lines >= skip && lines - skip < maxLines) canvas.drawString(line, x, y + (lines - skip) * lineH); lines++; line = ""; };
  for (unsigned i = 0; i <= text.length(); i++) {
    char c = i < text.length() ? text[i] : ' ';
    if (c == '\n') {                         // a line of its own: finish the word and the line
      if (word.length()) { line = line.length() ? line + " " + word : word; word = ""; }
      flush();
      continue;
    }
    if (c != ' ') { word += c; continue; }
    if (!word.length()) continue;
    String tryLine = line.length() ? line + " " + word : word;
    if (canvas.textWidth(tryLine) > w && line.length()) { flush(); line = word; } else line = tryLine;
    word = "";
  }
  if (line.length()) flush();
  return lines;
}

String upper(String s) { s.toUpperCase(); return s; }

// C-102: the footer. On the Dial's round screen it is centred, and its parts are dropped from the end until it fits
// the circle's width down there; a single button says hold, not "top button".
static void footer(String s) {
  canvas.setTextFont(1); canvas.setTextDatum(board.round ? BC_DATUM : BL_DATUM);
  if (board.round) {
    s.replace("top button: back", "hold: back"); s.replace("top button: stop", "hold: stop"); s.replace("hold the dial", "hold");
    s.replace("running...    ", "");                         // the circle is narrow down there: what to do, not that it runs
    while (canvas.textWidth(s) > 130 && s.lastIndexOf("    ") > 0) s = s.substring(0, s.lastIndexOf("    "));
    canvas.drawString(s, W / 2, H - 2);
  } else {
    // a narrow screen (the StickS3's 240): its gaps squeezed before it runs off the edge (the bench, 2026-10-17)
    while (canvas.textWidth(s) > W - 14 && s.indexOf("    ") >= 0) s.replace("    ", "  ");
    if (canvas.textWidth(s) > W - 14) { s.replace("hold side: ", "hold: "); s.replace("top button: ", "top: "); }
    canvas.drawString(s, 10, H - 4);
  }
  canvas.setTextDatum(TL_DATUM);
}

const char *linkName() {
  if (millis() - usbSeen < USB_FRESH_MS && usbSeen) return "USB";
  if (phoneSeen && linkPhoneHere()) return "PHONE";   // C-55, C-57
  if (!wifiSet()) return "NO LINK";
  if (WiFi.status() == WL_CONNECTED && viaRelay()) return "AWAY";   // C-82: on its own Wi-Fi, through the relay
  return WiFi.status() == WL_CONNECTED ? "WIFI" : "WIFI...";
}

// The ROUTINES screens: a list with the day's colour behind the chosen row (TYPES, LIST), or what a routine found
// (RUN). Turn to choose, press to open or run, the top button to go back.
// How many list rows a screen holds clear of its footer: five, or three on the StickS3's 135 (the bench, 2026-10-17:
// its fourth and fifth ran into the footer)
// C-161 (the user, 2026-10-18): on the watch a row is a finger's height, about four to the screen, and a tap on one
// opens it -- each row drawn is kept, how far it lies from the chosen one, for watch.cpp's touch to find
int rowH() { return isWatch() ? 42 : 19; }   // C-173: the Ultra draws the S3's screens, larger (board.zoom)
// C-172: a grid's tiles too -- each kept as a rectangle, and the grid's whole area, so a tap between tiles is nothing
static int tapN = 0; static int16_t tapX[12], tapY[12], tapW[12], tapH[12], tapOff[12];
static int16_t areaX = 0, areaY = 0, areaW = 0, areaH = 0;
void tapRect(int x, int y, int w, int h, int off) {
  if (tapN < 12) { tapX[tapN] = x; tapY[tapN] = y; tapW[tapN] = w; tapH[tapN] = h; tapOff[tapN] = off; tapN++; }
}
void tapArea(int x, int y, int w, int h) { areaX = x; areaY = y; areaW = w; areaH = h; }
bool tapAt(int x, int y, int &off, bool area) {
  if (area) return areaW && x >= areaX && x < areaX + areaW && y >= areaY && y < areaY + areaH;
  for (int k = 0; k < tapN; k++)
    if (x >= tapX[k] && x < tapX[k] + tapW[k] && y >= tapY[k] && y < tapY[k] + tapH[k]) { off = tapOff[k]; return true; }
  return false;
}
bool gridLists() { return isWatch(); }   // C-172: the watch's lists are 2x2 grids, tapped
int listRowsFit() { return max(2, min(5, (H - 52 - 16) / rowH())); }
void listRow(int i, int at, const String &text, uint16_t day, uint16_t ink, int width = W - 12) {
  int y = 52 + i * rowH();
  if (i == at) canvas.fillRect(6, y - 2, width, rowH() - 1, day);
  canvas.setTextFont(2); canvas.setTextDatum(TL_DATUM);
  canvas.setTextColor(i == at ? ink : PAPER);
  canvas.drawString(text, 12, y + (rowH() - 19) / 2);
  tapRect(6, y - 2, width, rowH(), i - at);
}

String (*runPanel)(uint16_t day, uint16_t ink) = nullptr;
static String panelHint;

void drawRoutines(uint16_t day) {
  uint16_t ink = lightColour(st.menu) ? INK : PAPER;
  const RoutineType &t = types[typeAt];
  canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
  if (screen == PARTY) {                     // C-68: GAME ROUTINES -- the party, five rows at a time
    canvas.drawString("WHOSE ROUTINE?", 10, 32);                                  // DRAFT
    int rows = partyRows(), cur = partyRowOf(partyAt), fit = listRowsFit(), from = max(0, cur - (fit - 1));   // the RADIOS first on a party-first board
    if (!st.partyN) wrap("The party is empty, or the save is not read yet.", 12, partyFirst() ? 80 : 58, W - 24, 2, 18, 3, QUIET);
    for (int r = from; r < rows && r < from + fit; r++) {
      int i = partyAtRow(r);
      if (i < st.partyN) {
        const Member &m = st.party[i];
        listRow(r - from, cur - from, m.name + "  Lv" + m.level + "  " + m.types, day, ink);
      } else listRow(r - from, cur - from, "CASINO AND ROUTINES", day, ink);   // C-149: the CASINO is behind it too; DRAFT
    }
  } else if (screen == MOVES) {
    const Member &m = st.party[partyAt];
    canvas.drawString(m.name + "'S ROUTINES", 10, 32);                            // DRAFT
    for (int i = 0; i < m.n; i++) {
      listRow(i, moveAt, m.routine[i], day, ink, W - 12);
      uint32_t c = m.colour[i];                                                   // its streak's colour, and its type
      canvas.fillRoundRect(W - 112, 52 + i * 19, 10, 14, 2, canvas.color565(c >> 16, (c >> 8) & 255, c & 255));
      canvas.setTextColor(i == moveAt ? ink : QUIET); canvas.drawString(m.type[i], W - 96, 52 + i * 19);
    }
  } else if (screen == TYPES && gridLists()) {   // C-172: the types as tiles, four to a page
    static String words[32]; const int n = min(typeCount, 32);   // the manual session, 2026-11-11: eleven types on the watches (twelve in the hour) overran ten
    for (int i = 0; i < n; i++) words[i] = types[i].name;
    drawTiles(n, typeAt, words, "ROUTINES", [](int i, int cx, int cy) { typeIcon(types[i].name, cx, cy); }, day, ink);
  } else if (screen == LIST && gridLists() && t.count > 0) {   // C-172: a type's routines as tiles, its icon on each
    String words[10]; for (int i = 0; i < t.count && i < 10; i++) words[i] = t.routines[i].name;
    drawTiles(min(t.count, 10), routineAt, words, t.name, [](int, int cx, int cy) { typeIcon(types[typeAt].name, cx, cy); }, day, ink);
  } else if (screen == LAUNCH) {             // C-172: the pages, as tiles
    String words[LAUNCH_N]; for (int i = 0; i < LAUNCH_N; i++) words[i] = launchWord(i);
    drawTiles(LAUNCH_N, launchAt, words, "", [](int i, int cx, int cy) { pageIcon(i, cx, cy); }, day, ink);
  } else if (screen == TYPES) {
    canvas.drawString("ROUTINE TYPE", 10, 32);
    int fit = listRowsFit(), from = max(0, typeAt - (fit - 1));   // the CC1101 has six types: as many rows as fit
    for (int i = from; i < typeCount && i < from + fit; i++)
      listRow(i - from, typeAt - from, String(types[i].name) + "  (" + types[i].radio + ")", day, ink);
  } else if (screen == LIST) {
    canvas.drawString(String(t.name) + "  (" + t.radio + ")", 10, 32);
    if (t.count == 0) {
      wrap("No routines yet.", 12, 58, W - 24, 4, 27, 1, PAPER);
      wrap("They arrive as each radio is wired and tried on the board.", 12, 92, W - 24, 2, 18, 3, QUIET);
    } else {
      int fit = listRowsFit(), from = max(0, routineAt - (fit - 1));   // rows clear of the footer; the list scrolls past them
      for (int i = from; i < t.count && i < from + fit; i++) listRow(i - from, routineAt - from, t.routines[i].name, day, ink);
    }
  } else if (screen == PICK_REMOTE) {
    canvas.drawString("WHICH REMOTE " + upper(daemonName()) + " USES", 10, 32);
    int n = flareCount(), a = flareActive();
    int fit = listRowsFit(), from = max(0, remoteAt - (fit - 1));   // C-161: up to six remotes, as many rows as fit
    for (int i = from; i < n && i < from + fit; i++) listRow(i - from, remoteAt - from, (i == a ? "* " : "  ") + flareName(i), day, ink);
  } else if (screen == PICK_NET) {
    canvas.drawString("WHICH NETWORK SHOULD " + upper(daemonName()) + " LEARN?", 10, 32);
    int fit = listRowsFit(), from = max(0, netAt - (fit - 1));   // rows clear of the footer
    for (int i = from; i < netCount && i < from + fit; i++)
      listRow(i - from, netAt - from, nets[i] + "  " + String(netRssi[i]) + " dBm", day, ink);
  } else if (screen == COMPOSE) {             // C-123: a message to everyone nearby, typed on the keyboard
    canvas.drawString(W >= 300 ? "A WORD TO EVERY DAEMON" : "TO EVERY DAEMON", 10, 32);   // C-134: every way, DRAFT
    wrap(composing + "_", 10, 56, W - 20, 2, 18, 5, PAPER);
    canvas.setTextColor(QUIET); canvas.setTextDatum(TL_DATUM);
    canvas.drawString(String(80 - (int)composing.length()) + " letters left   from " + daemonName(), 10, H - 34);   // DRAFT
  } else if (screen == TYPE_PASS) {
    canvas.drawString("TEACH " + upper(daemonName()) + "  " + nets[netAt], 10, 32);
    canvas.setTextColor(QUIET); canvas.drawString("PASSWORD", 10, 52);
    String shown = typed.length() > 34 ? "..." + typed.substring(typed.length() - 31) : typed;
    canvas.setTextColor(PAPER); canvas.drawString(shown + "_", 10, 68);
    for (int k = -4; k <= 4; k++) {           // the wheel: the letter chosen in the middle, its neighbours either side
      int at = (wheelAt + k + WHEEL_N) % WHEEL_N;
      String ch = at == 0 ? "OK" : String(WHEEL[at]) == " " ? "SPC" : String(WHEEL[at]);
      int x = W / 2 + k * 32;
      if (k == 0) {
        canvas.fillRoundRect(x - 22, 98, 44, 36, 4, day);
        canvas.setTextFont(4); canvas.setTextColor(ink); canvas.setTextDatum(MC_DATUM); canvas.drawString(ch, x, 117);
      } else {
        canvas.setTextFont(2); canvas.setTextColor(QUIET); canvas.setTextDatum(MC_DATUM); canvas.drawString(ch, x, 117);
      }
    }
    canvas.setTextDatum(TL_DATUM);
  } else if (runPanel && routineRunning) {   // C-101: a routine that draws its own screen (the radio's)
    panelHint = runPanel(day, ink);
  } else {   // RUN
    canvas.drawString(String(t.name) + " / " + t.routines[routineAt].name, 10, 32);
    wrap(runResult, 12, 54, W - 24, 2, 17, 6, PAPER);
  }
  canvas.setTextFont(1); canvas.setTextColor(QUIET); canvas.setTextDatum(BL_DATUM);
  if (runPanel && routineRunning && screen == RUN && panelHint.length()) { footer(hint(panelHint)); return; }
  footer(hint(screen == RUN && routineRunning ? (board.touch ? "running...    touch: stop" : board.hasSideKey() ? "running...    top button: stop"
                                                                       : "running...    hold the dial: stop")   // DRAFT
                    : screen == RUN ? "press: run again    top button: back"
                    : screen == MOVES ? "turn: choose    press: use it    top button: back"   // DRAFT
                    : screen == TYPE_PASS ? "turn: letter  press: add (OK: join)  top: delete"
                    : screen == COMPOSE ? "enter: send    backspace: delete (empty: leave)"   // DRAFT
                    : "turn: choose    press: open    top button: back"));
}

// C-105: a screen wide enough for two columns -- the T-Display-S3 Pro's 480x222. The narrow pages are drawn for 320.
bool wide() { return W >= 400 && W > H && !board.round; }   // landscape only: the Ultra is 410 wide but taller still
bool faceHasDaemon(); static int faceDaemonY();   // C-162: below
void talkSpot(int &x, int &y) {
  if (wide()) { x = W - 46; y = H - 40; }
  else if (faceHasDaemon()) { x = W / 2; y = faceDaemonY(); }   // C-162: the daemon itself, held
  else { x = W / 2; y = H - 34; }
}

// C-105: the face, wide -- the time large on the left, under it the date and the battery; on the right, beyond a line
// in the day's colour, the day's theme, its virtue over its shadow, its chakra and note, and the daemon carried, small.
// C-166 (the user, 2026-10-18: "watch should have a setting on the site for 12 or 24h mode"): the time as the device's
// own setting asks -- 13:05, or 1:05 with its PM said apart (the seven-segment font has no letters)
static bool clockTime(char *hm, size_t n, const char **ampm) {
  struct tm t; *ampm = "";
  if (!watchLocalTime(t)) { snprintf(hm, n, "--:--"); return false; }
  if (cfg.hours == 12) { int h = t.tm_hour % 12; snprintf(hm, n, "%d:%02d", h ? h : 12, t.tm_min); *ampm = t.tm_hour < 12 ? "AM" : "PM"; }
  else snprintf(hm, n, "%02d:%02d", t.tm_hour, t.tm_min);
  return true;
}
// the time centred at (x, y) in the font set, its AM or PM small beside it
static void timeAt(const char *hm, const char *ampm, int x, int y, uint16_t colour) {
  int w = canvas.textWidth(hm), font = canvas.getTextFont() == 7 ? 2 : 1;
  edgedString(hm, x - (*ampm ? 8 : 0), y, colour);
  if (!*ampm) return;
  canvas.setTextFont(font); canvas.setTextDatum(ML_DATUM);
  edgedString(ampm, x - 8 + w / 2 + 4, y + (font == 2 ? 10 : 4), colour);
  canvas.setTextDatum(MC_DATUM);
}

static void drawFaceWide(uint16_t day, uint16_t ink) {
  const int split = 262;
  canvas.drawFastVLine(split, 40, H - 70, day);
  struct tm t; char hm[6]; const char *ampm; bool timed = clockTime(hm, sizeof hm, &ampm) && watchLocalTime(t);
  canvas.setTextDatum(TL_DATUM);
  canvas.setTextFont(7); canvas.setTextSize(1.5f); canvas.setTextColor(PAPER);
  canvas.drawString(hm, 18, 44);
  int ampmX = 18 + canvas.textWidth(hm) + 6;
  canvas.setTextSize(1);
  if (*ampm) { canvas.setTextFont(2); canvas.drawString(ampm, ampmX, 44 + 56); }   // C-166
  canvas.setTextFont(2); canvas.setTextColor(QUIET);
  if (timed) {
    static const char *DOW[] = { "SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY" };
    static const char *MON[] = { "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC" };
    canvas.drawString(String(DOW[t.tm_wday]) + "  " + t.tm_mday + " " + MON[t.tm_mon], 20, 130);
  }
  canvas.setTextFont(1);
  String under;
  long steps = watchSteps();
  if (steps >= 0) under = stepsWords(steps);
  if (bat.present) under += (under.length() ? "    " : "") + String(bat.percent) + "%" + (bat.charging ? " +" : "");
  canvas.drawString(under, 20, 154);
  int x = split + 18, w = W - x - 10;
  canvas.setTextColor(readable(day));
  wrap(upper(st.theme.length() ? st.theme : st.day), x, 40, w, 4, 26, 2, day);
  wrap(upper(dayLine()), x, 96, w, 2, 16, 2, PAPER);
  canvas.setTextFont(2); canvas.setTextColor(QUIET); canvas.setTextDatum(TL_DATUM);
  canvas.drawString(upper(st.chakra) + (st.note.length() ? "  -  " + st.note : ""), x, 132);
  if (st.carrying) {                                           // the daemon you carry, small, in the corner
    drawArt(x, H - 70, 1);
    canvas.setTextFont(2); canvas.setTextColor(PAPER);
    canvas.drawString(st.daemon.nickname, x + 72, H - 56);
    if (st.daemon.word.length()) { canvas.setTextFont(1); canvas.setTextColor(readable(day)); canvas.drawString(st.daemon.word, x + 72, H - 36); }
  }
  if (talkCan()) {
    int cx, cy; talkSpot(cx, cy); bool talking = watchTalking();
    if (talking) canvas.fillCircle(cx, cy, 26, day); else canvas.drawCircle(cx, cy, 26, day);
    canvas.setTextDatum(MC_DATUM); canvas.setTextFont(2); canvas.setTextColor(talking ? ink : day);
    canvas.drawString(talking ? "..." : "TALK", cx, cy);       // DRAFT
  }
  canvas.setTextDatum(TL_DATUM);
}

// C-71: the watch's face -- the time, the day's theme, its virtue over its shadow, its chakra and note, today's steps,
// and TALK, held to talk (C-66). The day's colour rings the face.
// C-162 (the user, 2026-10-18: "most will have the daemon in the middle -- maybe some are standard clocks and some
// digital"): the round face is the device's own setting -- DAEMON (the daemon in the middle, the time above it; the
// default), CLOCK (hands over the daemon) or VIRTUE (the day's words, as the watch first had). Held, the daemon talks.
bool faceHasDaemon() { return !wide() && cfg.face != "virtue" && st.carrying; }
int talkReach() { return faceHasDaemon() ? 56 : 30; }
static int faceDaemonY() { return cfg.face == "clock" ? 120 : 130; }   // the middle of the daemon, for TALK

// the daemon on a face, alive as at home (C-42, C-113, C-119): it breathes, now and then hops, and walks a little from
// side to side, facing the way it goes -- in its expression, its eyes and its mark; no den, a shadow under it
static void faceDaemon(int cx, int floorY, int sc, int room, int markTop);
// C-327: in a household space, this device's daemon on its own side and the other's facing it, a care's PROVISION
// between them -- on every face that stands the daemon on its hill
static void faceBoth(int cx, int floorY, int sc, int room, int markTop) {
  if (!st.together.on) { faceDaemon(cx, floorY, sc, room, markTop); servedDraw(cx, floorY, max(2, sc + 1)); return; }
  const int s1 = max(1, sc - 1), off = 32 * s1 + 20;
  const bool mineLeft = st.together.side != "right";
  faceDaemon(cx + (mineLeft ? -off : off), floorY, s1, 12, markTop);
  const int ox = cx + (mineLeft ? off : -off) - 32 * s1, oy = floorY - 64 * s1 + 4 * s1;
  canvas.fillEllipse(ox + 32 * s1, floorY + 2, 16 * s1, max(2, s1 * 2), 0x0841);
  if (!drawKeptArt(st.together.artKey, ox, oy, s1, !mineLeft)) canvas.drawCircle(ox + 32 * s1, oy + 40 * s1, 14 * s1, QUIET);   // facing the middle; a shadow until it comes
  servedDraw(cx, floorY, max(2, s1 + 1));
}
static void faceDaemon(int cx, int floorY, int sc, int room, int markTop) {   // markTop: its mark kept under the words
  uint32_t t = millis();
  bool still = expression.still;
  int bob = still ? 0 : (int)roundf(3 * expression.bob * sinf(t / 420.0f));
  int hop = still ? 0 : (t % 7000) < 260 ? -(int)(10 * sinf((t % 7000) / 260.0f * PI)) : 0;
  if (t < hopUntil) hop = -(int)(14 * fabsf(sinf((hopUntil - t) / 160.0f * PI)));   // C-13: glad of it
  float walk = still ? 0.5f : 0.5f + 0.5f * sinf(t / 5200.0f);   // C-163: 0 the left of its room, 1 the right
  bool right = !still && cosf(t / 5200.0f) > 0;                   // going right: the sprite mirrored
  bool nRight; float nPhase; bool noticing = intuitionNoticing(nRight, nPhase);   // C-203: it stops and turns toward it
  static float heldWalk = 0.5f; static bool held = false;
  if (noticing) { if (!held) { heldWalk = walk; held = true; } walk = heldWalk; right = nRight; hop = 0; } else held = false;
  int side = 64 * sc, ax = cx - side / 2 + (int)(room * (walk - 0.5f)) + (expression.shake ? ((t / 70) % 2 ? sc : -sc) : 0);
  int ay = floorY - side + 4 * sc + bob + hop;
  drawGlow(ax + side / 2, ay + side / 2, side * 5 / 8, hex565(st.menu));                  // C-207: the week's glow, behind it
  const bool witching = shimmerNow();                             // C-236: in the hour it casts no shadow, and shimmers (C-240: all Halloween)
  if (!witching) canvas.fillEllipse(ax + side / 2, floorY + 2, side / 4, max(2, sc * 2), 0x0841);   // its shadow, darker than the ground
  else witchPie(ax + side / 2, ay + side / 2, side * 38 / 100, side * 42 / 100);   // C-237: the hour, counting down (only in the hour)
  if (costumeNow()) indexArtDraw(ax, ay, sc); else drawArt(ax, ay, sc, right);     // C-240: in its costume
  drawMark(ax, ay, sc, right, markTop);
  trainSongDraw(ax + side / 2, ay + side / 2, side);              // C-479: TRAIN's notes rising, the error flying back
  if (witching) witchShimmer(ax + side / 2, ay + side / 2, side);
  else creatorRim(ax + side / 2, ay + side / 2, side);                                   // C-295: THE CREATOR'S HOUR, a gold rim
  drawThriveMarks(ax, ay, side);                                                          // C-207: its stars and its moon
  if (noticing) intuitionRipple(ax + side / 2, ay + side / 2, side, nPhase);   // C-203: the purple ripple, rising
}

// the daemon's ring while TALK listens
static void faceListening(uint16_t day) {
  if (!watchTalking()) return;
  int cy = faceDaemonY();
  for (int k = 0; k < 3; k++) canvas.drawCircle(W / 2, cy, 66 + k, day);
}

// a line of the day's words, as large as the circle leaves room for at that height, edged over the sky
static void faceLine(const String &text, int y, uint16_t colour) {
  int r = min(W, H) / 2 - 6, dy = abs(y - H / 2), room = 2 * (int)sqrtf(max(0, r * r - dy * dy));
  canvas.setTextFont(2);
  if (canvas.textWidth(text) > room) canvas.setTextFont(1);
  edgedString(text, W / 2, y, colour);
}

// the bottom line: the chakra and note -- or the battery, when it runs low off the cable
static String faceFoot() {
  if (bat.present && !bat.usb && bat.percent <= 20) return "BATTERY " + String(bat.percent) + "%";   // DRAFT
  return upper(st.chakra) + (st.note.length() ? "  -  " + st.note : "");
}

// the battery, small: an outline filled to its charge and the percent -- red when low off the cable, + while charging
// (the user, 2026-10-18: "we should also have the watch show its battery level")
static void faceBattery(int cx, int cy) {
  if (!bat.present) return;
  bool low = !bat.usb && bat.percent <= 15;
  uint16_t c = low ? 0xF800 : faceSkyOn() ? 0xCE59 : QUIET;
  String t = String(bat.percent) + "%" + (bat.charging ? "+" : "");
  canvas.setTextFont(1);
  int w = canvas.textWidth(t), x = cx - (16 + w) / 2;
  canvas.drawRect(x, cy - 3, 11, 7, c); canvas.fillRect(x + 11, cy - 1, 2, 3, c);
  canvas.fillRect(x + 2, cy - 1, max(0, min(7, (int)roundf(7 * bat.percent / 100.0f))), 3, c);
  canvas.setTextDatum(ML_DATUM);
  edgedString(t, x + 16, cy, c);
  canvas.setTextDatum(MC_DATUM);
}

static void faceRing(uint16_t day) {
  int r = min(W, H) / 2;
  canvas.fillRect(0, 0, W, 26, INK);                         // the face draws its own top
  for (int k = 2; k <= 4; k++) canvas.drawCircle(W / 2, H / 2, r - k, day);
}

// C-163: the sky first, the daemon on its hill, the weather in front of it, the words over all of it
static void drawFaceDaemon(uint16_t day) {
  canvas.fillRect(0, 0, W, 26, INK);
  faceSky(186);
  faceRing(day);
  char hm[6]; const char *ampm; clockTime(hm, sizeof hm, &ampm);
  canvas.setTextDatum(MC_DATUM);
  if (st.carrying) { faceBoth(W / 2, 188, 2, 56, 72); faceListening(day); }
  faceWeather();
  const bool hour = witchingNow();                            // C-237: in the hour, the date and the minutes left, no time
  canvas.setTextFont(2); edgedString(hour ? witchDate() : upper(st.theme.length() ? st.theme : st.day), W / 2, 34, hour ? emeraldInk() : readable(day));
  if (st.carrying && hour) { canvas.setTextFont(4); edgedString(String(witchMinutesLeft()) + " min left", W / 2, 57, emeraldInk()); }   // DRAFT
  else if (st.carrying) { canvas.setTextFont(4); timeAt(hm, ampm, W / 2, 57, PAPER); }
  else {
    canvas.setTextFont(7); timeAt(hm, ampm, W / 2, 96, PAPER);
    canvas.setTextFont(1); edgedString("NO DAEMON HERE", W / 2, 146, QUIET);   // DRAFT
  }
  faceLine(upper(dayLine()), 207, PAPER);
  canvas.setTextFont(1);
  edgedString(faceFoot(), W / 2, 225, bat.present && !bat.usb && bat.percent <= 20 ? 0xF800 : faceSkyOn() ? 0xCE59 : QUIET);
  faceBattery(W / 2, 16);                                    // at the top of the circle, over the day's theme
  canvas.setTextDatum(TL_DATUM);
}

static void drawFaceClock(uint16_t day) {
  canvas.fillRect(0, 0, W, 26, INK);
  faceSky(186);
  faceRing(day);
  int cx = W / 2, cy = H / 2;
  uint16_t tick = faceSkyOn() ? readable(day) : day;
  for (int i = 0; i < 12; i++) {                             // the hours, longer at twelve, three, six and nine
    float a = i * PI / 6;
    int in = i % 3 ? 104 : 96;
    canvas.drawWideLine(cx + in * sinf(a), cy - in * cosf(a), cx + 112 * sinf(a), cy - 112 * cosf(a), i % 3 ? 1.0f : 2.0f, tick);   // r: half the width
  }
  if (st.carrying) { faceBoth(cx, 176, 2, 48, 60); faceListening(day); }
  faceWeather();
  canvas.setTextDatum(MC_DATUM); canvas.setTextFont(1);
  const bool hour = witchingNow();                            // C-237: in the hour no hands -- the date, the minutes left
  edgedString(hour ? witchDate() : upper(st.theme.length() ? st.theme : st.day), cx, 50, hour ? emeraldInk() : readable(day));
  if (hour) { canvas.setTextFont(2); edgedString(String(witchMinutesLeft()) + " min left", cx, 34, emeraldInk()); canvas.setTextFont(1); }   // above the date, clear of the shimmer
  edgedString(upper(dayLine()), cx, 196, PAPER);
  faceBattery(cx, 208);                                      // between the day's words and the six
  struct tm t;
  if (!hour && !halloweenNow() && watchLocalTime(t)) {      // the hands over the daemon, each edged in INK (C-240: none on Halloween)
    float m = (t.tm_min + t.tm_sec / 60.0f) * PI / 30, h = ((t.tm_hour % 12) + t.tm_min / 60.0f) * PI / 6;
    canvas.drawWideLine(cx, cy, cx + 54 * sinf(h), cy - 54 * cosf(h), 4.0f, INK);
    canvas.drawWideLine(cx, cy, cx + 54 * sinf(h), cy - 54 * cosf(h), 2.5f, PAPER);
    canvas.drawWideLine(cx, cy, cx + 86 * sinf(m), cy - 86 * cosf(m), 3.0f, INK);
    canvas.drawWideLine(cx, cy, cx + 86 * sinf(m), cy - 86 * cosf(m), 1.5f, PAPER);
    canvas.fillCircle(cx, cy, 5, day); canvas.drawCircle(cx, cy, 5, INK);
  }
  canvas.setTextDatum(TL_DATUM);
}

// ---- C-206 (the user, 2026-10-28: "support for additional watch faces"): three more, drafted for the user to choose ------
//   TOGETHER  three rings round the edge -- the steps toward ten thousand, the cares (six a day: fed and watered three
//             times), what was done -- the daemon in the middle, the time over it
//   ORBIT     the daemon in the middle, the hour a bead of the day's colour going round it, the minutes filling the edge
//   SUSPEND   for the night (the AMOLED's black costs nothing): the time dim and large, the moon, last night's line
void activityCounts(int &cares, int &done, int &routines);   // activity.cpp
static void ringArc(int cx, int cy, int r, int w, float f, uint16_t c) {
  canvas.drawArc(cx, cy, r, r - w, 0, 360, canvas.color565(40, 44, 52));              // the track
  if (f > 0) canvas.drawArc(cx, cy, r, r - w, 270, 270 + 360 * min(1.0f, f), c);       // from the top, clockwise
}
// C-414 (the user, 2026-11-18: "I do not like that the daemon is smaller ... I do not see the seasonal effects"): the
// DAEMON face as it is -- the season's sky, the daemon full size on its hill, the weather in front -- with the three rings
// thin round its edge; the numbers are left to the strip below, which already says the steps
static void drawFaceTogether(uint16_t day) {
  canvas.fillRect(0, 0, W, 26, INK);
  faceSky(186);
  int cx = W / 2, cy = H / 2, cares, done, routines; activityCounts(cares, done, routines);
  long steps = watchSteps();
  ringArc(cx, cy, 118, 5, steps > 0 ? steps / 10000.0f : 0, day);                                  // the steps, of ten thousand
  ringArc(cx, cy, 112, 5, (st.daemon.fed + st.daemon.watered) / 6.0f, canvas.color565(0x40, 0xA8, 0xF8));   // the cares, of six
  ringArc(cx, cy, 106, 5, (done + routines) / 3.0f, canvas.color565(0xF8, 0xB8, 0x40));            // what was done, of three
  char hm[6]; const char *ampm; clockTime(hm, sizeof hm, &ampm);
  canvas.setTextDatum(MC_DATUM);
  if (st.carrying) { faceBoth(cx, 188, 2, 56, 72); faceListening(day); }
  faceWeather();
  canvas.setTextFont(2); edgedString(upper(st.theme.length() ? st.theme : st.day), cx, 34, readable(day));
  if (st.carrying) { canvas.setTextFont(4); timeAt(hm, ampm, cx, 57, PAPER); }
  else { canvas.setTextFont(7); timeAt(hm, ampm, cx, 96, PAPER); }
  faceLine(upper(dayLine()), 207, PAPER);
  canvas.setTextDatum(TL_DATUM);
}
static void drawFaceOrbit(uint16_t day) {
  canvas.fillRect(0, 0, W, 26, INK);
  faceSky(186);
  int cx = W / 2, cy = H / 2;
  struct tm t; bool timed = watchLocalTime(t);
  float m = timed ? t.tm_min / 60.0f : 0;
  canvas.drawArc(cx, cy, 116, 112, 0, 360, canvas.color565(40, 44, 52));
  if (m > 0) canvas.drawArc(cx, cy, 116, 112, 270, 270 + 360 * m, day);                // the minutes, filling the edge
  if (st.carrying) faceBoth(cx, 170, 2, 24, 56);
  if (timed) {                                                                         // the hour, a bead going round
    float a = ((t.tm_hour % 12) + t.tm_min / 60.0f) * PI / 6;
    int bx = cx + 92 * sinf(a), by = cy - 92 * cosf(a);
    canvas.fillCircle(bx, by, 9, day); canvas.drawCircle(bx, by, 9, INK);
    canvas.setTextFont(1); canvas.setTextDatum(MC_DATUM); canvas.setTextColor(lightColour(st.menu) ? INK : PAPER);
    canvas.drawString(String(t.tm_hour % 12 ? t.tm_hour % 12 : 12), bx, by);
  }
  faceWeather();
  canvas.setTextDatum(MC_DATUM); canvas.setTextFont(1);
  edgedString(upper(st.theme.length() ? st.theme : st.day), cx, 196, readable(day));
  canvas.setTextDatum(TL_DATUM);
}
static void drawFaceSuspend(uint16_t day) {
  canvas.fillRect(0, 0, W, H, TFT_BLACK);
  int cx = W / 2;
  char hm[6]; const char *ampm; clockTime(hm, sizeof hm, &ampm);
  canvas.setTextDatum(MC_DATUM); canvas.setTextFont(7);
  timeAt(hm, ampm, cx, 104, canvas.color565(110, 110, 120));                            // dim: the night's
  canvas.fillCircle(cx + 70, 44, 10, canvas.color565(200, 196, 170)); canvas.fillCircle(cx + 75, 41, 9, TFT_BLACK);   // a crescent
  float h; String q; long to;
  canvas.setTextFont(2); canvas.setTextColor(canvas.color565(90, 90, 100));
  if (lastNight(h, q, to)) canvas.drawString("SUSPENDED " + String(h, 1) + " H  -  " + q, cx, 150);                  // DRAFT
  if (st.carrying) canvas.drawString(upper(st.daemon.nickname) + (st.daemon.tired == "asleep" ? " IS SUSPENDED" : " IS AWAKE"), cx, 172);   // DRAFT
  faceWeather();                                             // C-414: the season and the weather here too, on the black
  canvas.setTextDatum(TL_DATUM);
}

static void drawFace(uint16_t day, uint16_t ink) {
  if (wide()) { drawFaceWide(day, ink); return; }
  if (cfg.face == "clock") { drawFaceClock(day); return; }   // C-162
  if (cfg.face == "together") { drawFaceTogether(day); return; }   // C-206
  if (cfg.face == "orbit") { drawFaceOrbit(day); return; }
  if (cfg.face == "suspend") { drawFaceSuspend(day); return; }
  if (cfg.face != "virtue") { drawFaceDaemon(day); return; }
  canvas.fillRect(0, 0, W, 26, INK);                         // the face draws its own top
  int r = min(W, H) / 2;                                     // C-75: round on the watch, and inside the CoreS3's 320x240
  canvas.drawCircle(W / 2, H / 2, r - 2, day); canvas.drawCircle(W / 2, H / 2, r - 3, day);
  canvas.drawCircle(W / 2, H / 2, r - 4, day);
  canvas.setTextDatum(MC_DATUM);
  canvas.setTextFont(2); canvas.setTextColor(readable(day));
  canvas.drawString(upper(st.theme.length() ? st.theme : st.day), W / 2, 38);
  char hm[6]; const char *ampm; clockTime(hm, sizeof hm, &ampm);
  canvas.setTextFont(7);
  timeAt(hm, ampm, W / 2, 84, PAPER);
  canvas.setTextFont(2); canvas.setTextColor(PAPER);
  canvas.drawString(upper(dayLine()), W / 2, 124);
  canvas.setTextColor(QUIET);
  canvas.drawString(upper(st.chakra) + (st.note.length() ? "  -  " + st.note : ""), W / 2, 144);
  long steps = watchSteps();
  canvas.setTextFont(1);
  if (steps >= 0) canvas.drawString(stepsWords(steps), W / 2, 164);
  if (bat.present) canvas.drawString(String(bat.percent) + "%" + (bat.charging ? " +" : ""), W / 2, 176);
  if (!talkCan()) { canvas.setTextDatum(TL_DATUM); return; }   // C-102: the Dial has no microphone, so no TALK
  bool talking = watchTalking();                             // TALK: a button in the day's colour, full while held
  int cx = W / 2, cy = H - 34;
  if (talking) canvas.fillCircle(cx, cy, 26, day); else canvas.drawCircle(cx, cy, 26, day);
  canvas.setTextFont(2); canvas.setTextColor(talking ? ink : day);
  canvas.drawString(talking ? "..." : "TALK", cx, cy);       // DRAFT
  canvas.setTextDatum(TL_DATUM);
}

// ---- C-206 (the user, 2026-10-28, by multiple choice: "below the face"): the Ultra's strip ---------------------------
// Under the face's 240 square, the 40 rows the tall glass has left: a heads-up line -- a dream waiting first, then last
// night (told as SUSPENDED, the game's word for sleep), then what the wrist is doing and the steps -- and three buttons,
// each opening the view chosen in the app (`quick`). Every word DRAFT.
static const char *QUICK_IDS[] = { "care", "talk", "music", "hours", "casino", "routines", "dream", "index", "books" };
static const char *QUICK_NAMES[] = { "CARE", "TALK", "MUSIC", "HOURS", "CASINO", "ROUTINES", "DREAM", "INDEX", "BOOKS" };   // DRAFT
static int quickOf(int slot) {                              // the slot's view, as an index of QUICK_IDS; -1 none
  String q = cfg.quick + ",";
  for (int i = 0, from = 0, at; (at = q.indexOf(',', from)) >= 0; i++, from = at + 1)
    if (i == slot) { String id = q.substring(from, at); for (int k = 0; k < 9; k++) if (id == QUICK_IDS[k]) return k; return -1; }
  return -1;
}
static String headsUp() {
  if (dreamWaiting()) return "A DREAM IS WAITING -- tap DREAM";                                  // DRAFT
  float h; String q; long to;
  struct tm t;
  if (lastNight(h, q, to) && watchLocalTime(t) && time(nullptr) - to < 12L * 3600)
    return "SUSPENDED " + String(h, 1) + " H  -  " + q;                                          // DRAFT
  static const char *KIND[] = { "", "STILL", "WALKING", "RUNNING", "CYCLING", "RIDING" };      // DRAFT
  long steps = watchSteps();
  String k = KIND[motionKind()];
  return k + (k.length() && steps >= 0 ? "  -  " : "") + (steps >= 0 ? stepsWords(steps) : String(""));
}
static void drawStrip(uint16_t day, uint16_t ink) {
  const int top = 240;
  canvas.fillRect(0, top, W, H - top, INK);
  canvas.setTextFont(1); canvas.setTextDatum(TC_DATUM);
  canvas.setTextColor(dreamWaiting() ? readable(day) : QUIET);
  canvas.drawString(headsUp(), W / 2, top + 2);
  for (int i = 0; i < 3; i++) {
    int k = quickOf(i), x = 6 + i * (W - 12) / 3, w = (W - 12) / 3 - 6;
    if (k < 0) continue;
    bool lit = k == 6 && dreamWaiting();
    if (lit) canvas.fillRoundRect(x, top + 14, w, 24, 8, day); else canvas.drawRoundRect(x, top + 14, w, 24, 8, day);
    canvas.setTextFont(2); canvas.setTextDatum(MC_DATUM); canvas.setTextColor(lit ? ink : PAPER);
    canvas.drawString(QUICK_NAMES[k], x + w / 2, top + 26);
  }
  canvas.setTextDatum(TL_DATUM);
}
static int typeNamed(const char *n) { for (int i = 0; i < typeCount; i++) if (!strcmp(types[i].name, n)) return i; return -1; }
// a tap under the face: true when it was one of the buttons (and what it opens is open)
bool quickTap(int x, int y) {
  if (board.kind != BoardKind::TWatchUltra || screen != HOME || page != FACE_PAGE || y < 252) return false;
  int k = quickOf(constrain((x - 6) * 3 / (W - 12), 0, 2));
  if (k < 0) return true;
  haptic(1); soundSelect();
  openQuick(k);
  return true;
}
// a view by its QUICK_IDS name -- a quick button's, or C-244's "INDEX, open MUSIC"; false for a name it does not know
bool openView(const String &id) {
  for (int k = 0; k < 9; k++) if (id == QUICK_IDS[k]) { openQuick(k); return true; }
  return false;
}
void openQuick(int k) {
  int t;
  switch (k) {
    case 0: if (st.carrying) openCareGrid(); else say("No daemon here"); break;                   // DRAFT
    case 1: if (talkCan()) talkHold(5000); break;
    case 2: case 3: case 4: case 8:
      t = typeNamed(k == 2 ? "MUSIC" : k == 3 ? "HOURS" : k == 4 ? "CASINO" : "BOOKS");
      if (t < 0) break;
      typeAt = t; routineAt = 0;
      if (k == 4 || k == 8) runRoutine(); else screen = LIST;
      break;
    case 5: screen = TYPES; typeAt = 0; break;
    case 6: if (!dreamAgain()) say("No dream yet"); break;                                         // DRAFT
    case 7: if (st.carrying) { screen = INDEX_ENTRY; entryTop = 0; } else say("No daemon here"); break;
  }
  dirty = true;
}

// C-174: the steps, and on the Ultra the distance its GNSS walked beside them
String stepsWords(long steps) {
  String s = String(steps) + " STEPS";                                                      // DRAFT
  long m = gpsMetresToday();
  if (m >= 100) s += "  " + String(m / 1000.0f, 1) + " KM";                                 // DRAFT
  return s;
}

void draw() {
  if (isGlass()) { glassDraw(); return; }                  // C-262: the glasses' one screen, in place of all of these
  // C-173: on the Ultra a face keeps the 240 square it was drawn for, centred in the taller canvas (present)
  const bool faceShown = board.zoom != 1 && !isPaper() && screen == HOME && page == FACE_PAGE && !dreamShowing();
  const int fullH = H;
  if (faceShown) H = 240;
  uint16_t day = hex565(st.menu), ink = lightColour(st.menu) ? INK : PAPER;   // C-37
  tapN = 0; areaW = 0;                                      // C-161, C-172: the rows and tiles this frame draws
  canvas.fillSprite(INK);
  // the day's band
  canvas.fillRect(0, 0, W, 26, day);
  canvas.setTextFont(2); canvas.setTextColor(ink); canvas.setTextDatum(board.round ? MC_DATUM : ML_DATUM);
  if (screen == HOME) auroraSky(26, W, H);                  // C-312: a night of light -- under the band, behind the rest
  canvas.drawString(st.have ? upper(st.day) + "  " + st.note + (W >= 300 ? "  " + upper(st.season) : String(""))   // the watch: no room
                            : String(W >= 300 ? "DAEMONS COMPANION" : "DAEMONS"), board.round ? W / 2 : 8, 13);   // C-102: centred in the circle
  canvas.setTextDatum(MR_DATUM);
  if (!board.round) canvas.drawString(linkName(), W - 8, 13);
  if (bat.present && !board.round) {                                          // C-63: a small battery, filled to its charge
    int x = W - 8 - canvas.textWidth(linkName()) - 52, y = 7;
    uint16_t fill = bat.percent <= 15 && !bat.usb ? 0xF800 : ink;      // red when low and not plugged in
    canvas.drawRect(x, y, 20, 12, ink); canvas.fillRect(x + 20, y + 3, 2, 6, ink);
    canvas.fillRect(x + 2, y + 2, max(1, 16 * bat.percent / 100), 8, fill);
    if (bat.charging) { canvas.drawLine(x + 11, y + 1, x + 7, y + 6, day); canvas.drawLine(x + 7, y + 6, x + 12, y + 6, day);
                        canvas.drawLine(x + 12, y + 6, x + 8, y + 11, day); }       // a bolt, in the day's colour
    canvas.setTextDatum(ML_DATUM); canvas.setTextFont(1);
    canvas.drawString(String(bat.percent) + "%", x + 24, 13);
    canvas.setTextFont(2);
  }

  if (screen == CARE && gridLists()) {                       // C-325: the daemon's own screen, as tiles
    static String WORDS[DAEMON_TILES] = { "CARE", "INDEX", "TALK", "DREAM", "TOGETHER", "SWAP", "DIALOGUE", "BATTLE" };   // DRAFT
    WORDS[4] = st.together.on ? "APART" : "TOGETHER";                                                 // DRAFT
    drawTiles(DAEMON_TILES, careAt, WORDS, upper(st.daemon.nickname).c_str(), [](int i, int cx, int cy) {
      if (i == 4) {                                            // two side by side, or (APART) drawn apart
        int g = st.together.on ? 9 : 3;
        canvas.drawCircle(cx - 6 - g, cy, 9, PAPER); canvas.drawCircle(cx + 6 + g, cy, 9, PAPER);
        return;
      }
      if (i == 7) {                                            // C-328: two crossed
        canvas.drawLine(cx - 14, cy + 14, cx + 14, cy - 14, PAPER); canvas.drawLine(cx - 14, cy - 14, cx + 14, cy + 14, PAPER);
        canvas.fillCircle(cx, cy, 3, canvas.color565(232, 200, 64));
        return;
      }
      if (i == 6) {                                            // C-329: two bubbles, red and blue
        canvas.fillRoundRect(cx - 20, cy - 12, 22, 14, 4, canvas.color565(200, 52, 52));
        canvas.fillRoundRect(cx - 2, cy + 2, 22, 14, 4, canvas.color565(72, 104, 232));
        return;
      }
      if (i == 5) {                                            // two arrows, crossing
        canvas.drawLine(cx - 14, cy - 6, cx + 14, cy - 6, PAPER); canvas.fillTriangle(cx + 14, cy - 10, cx + 14, cy - 2, cx + 19, cy - 6, PAPER);
        canvas.drawLine(cx - 14, cy + 6, cx + 14, cy + 6, PAPER); canvas.fillTriangle(cx - 14, cy + 2, cx - 14, cy + 10, cx - 19, cy + 6, PAPER);
        return;
      }
      if (i == 0) { drawArt(cx - 32, cy - 36, 1, false); return; }
      if (i == 1) { bookIcon(3, 0, cx, cy); return; }
      if (i == 2) {                                            // a speech bubble
        canvas.drawRoundRect(cx - 16, cy - 12, 32, 20, 6, PAPER); canvas.fillTriangle(cx - 8, cy + 8, cx - 2, cy + 8, cx - 10, cy + 15, PAPER);
        return;
      }
      canvas.fillCircle(cx, cy, 13, canvas.color565(200, 196, 170)); canvas.fillCircle(cx + 6, cy - 4, 12, INK);   // a crescent
    }, day, ink);
  } else if (screen == CARE) {                                      // C-13
    canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    canvas.drawString("CARE FOR " + st.daemon.nickname, 10, 32);
    int fit = listRowsFit(), from = max(0, careAt - (fit - 1));   // C-161: as many as fit (four on the watch), scrolled
    for (int i = from; i < 7 && i < from + fit; i++) listRow(i - from, careAt - from, CARE_ITEMS[i], day, ink, W - 90);   // clear of its sprite
    drawArt(W - 70, 34, 1);
    canvas.setTextFont(1); canvas.setTextColor(QUIET); canvas.setTextDatum(BL_DATUM);
    footer(hint("turn: choose    press: do it    top button: back"));
  } else if (screen == MEALS) {                                // C-635: the day's three, DESSERT after a meal's (meals.cpp)
    canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    canvas.drawString(mealsTitle(), 10, 32);
    int n = mealsCount(), fit = max(1, listRowsFit() - 1), from = max(0, mealAt - (fit - 1));
    for (int i = from; i < n && i < from + fit; i++) listRow(i - from, mealAt - from, mealsRow(i), day, ink, W - 12);
    canvas.setTextFont(1); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    String said = mealsSaid(); int cut = said.indexOf("; ");     // its gift, and its price under it when they do not fit
    if (canvas.textWidth(said) > W - 20 && cut > 0) { canvas.drawString(said.substring(0, cut), 10, H - 40); canvas.drawString(said.substring(cut + 2), 10, H - 30); }
    else canvas.drawString(said, 10, H - 30);
    canvas.setTextColor(QUIET); canvas.setTextDatum(BL_DATUM);
    footer(hint(n ? "turn: choose    press: give it    top button: back" : "top button: back"));   // DRAFT
  } else if (screen == CARE_GRID) {                           // C-163: the watch's CARE, four tiles
    drawCareGrid(day, ink);
  } else if (screen == CARE_KEYS) {                           // C-149: CARE from home -- a button each, then home
    canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    canvas.drawString("CARE FOR " + st.daemon.nickname, 10, 32);                   // DRAFT
    bool under = board.kind == BoardKind::M5Core;
    int sc = H >= 200 ? 2 : 1, side = 64 * sc;
    drawArt(W / 2 - side / 2, under ? 46 : 40, sc);
    canvas.setTextColor(QUIET); canvas.setTextDatum(TC_DATUM);
    canvas.drawString("fed " + String(st.daemon.fed) + "/3  water " + String(st.daemon.watered) + "/3" + (under ? "    hold B: the menu" : ""), W / 2, under ? H - 46 : H - 34);   // DRAFT; the user, 2026-12-01
    canvas.setTextDatum(TL_DATUM);
    if (under) keyLabels(day, ink);
    else { canvas.setTextFont(1); canvas.setTextColor(QUIET); canvas.setTextDatum(BL_DATUM);
           footer(bedKeys() ? "A drink  B feed  C sleep    hold B: menu" : "A drink  B feed  C train    hold B: menu"); }   // DRAFT; the user, 2026-12-01
  } else if (screen == INDEX_ENTRY) {                         // C-36: its INDEX entry, in the edition's voice
    canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    canvas.drawString("INDEX  " + st.daemon.name, 10, 32);
    canvas.setTextColor(QUIET);
    canvas.drawString(upper(st.daemon.category) + "  " + st.daemon.types, 10, 50);
    drawArt(W - 68, 30, 1);
    // C-99: the whole entry -- the room under the sprite, scrolled by the dial (a swipe on a touch screen)
    // C-149: and OPUS's margin after it, in the day's colour, where the save holds OPUS; on the M5GO and the Fire, from
    // home, the three buttons' words under it
    bool under = quickScreen() && board.kind == BoardKind::M5Core;
    int fit = (H - (under ? 44 : 16) - 72) / 16;
    int lines = wrap(st.daemon.entry, 10, 72, W - 112, 2, 16, fit, PAPER, entryTop);   // clear of the sprite (SHOT, 2026-10-04)
    if (st.daemon.margin.length()) {
      int from = lines + 1, row = max(0, from - entryTop);
      lines = from + wrap("OPUS: " + st.daemon.margin, 10, 72 + row * 16, W - 112, 2, 16, max(0, fit - row), day, max(0, entryTop - from));   // DRAFT
    }
    entryLines = lines;
    if (entryTop > max(0, entryLines - fit)) { entryTop = max(0, entryLines - fit); dirty = true; }
    String more = entryLines > fit ? String(entryTop + fit < entryLines ? "turn: more    " : "turn: back up    ") : String("");   // DRAFT
    canvas.setTextFont(1); canvas.setTextColor(QUIET); canvas.setTextDatum(BL_DATUM);
    if (under) keyLabels(day, ink);
    else if (quickScreen()) footer(String(talkCan() ? "A: read aloud    " : "") + "B: more    C: home");   // C-149, DRAFT
    else footer(hint(more + (talkCan() ? "press: read aloud    " : "") + "top button: back"));   // C-65, DRAFT
  } else if (screen == TALK) {                               // C-66: what was heard, and the daemon's answer
    canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    canvas.drawString(upper(st.carrying ? st.daemon.nickname : String("your daemon")), 10, 32);
    int y = 52;
    if (talkHeard.length()) y += min(2, wrap("\"" + talkHeard + "\"", 10, y, W - 20, 2, 16, 2, QUIET)) * 16 + 4;
    const bool showIt = st.carrying && H >= 260;             // C-213: on the Ultra's tall glass, the daemon saying it
    if (showIt && talkListening) {                            // listening: large, lifted, its ears up -- arcs either side
      int cx = W / 2, top = 70;
      drawArt(cx - 64, top - 4, 2);
      for (int k = 0; k < 3; k++) {
        canvas.drawArc(cx - 70, top + 40, 14 + 8 * k, 12 + 8 * k, 140, 220, readable(day));
        canvas.drawArc(cx + 70, top + 40, 14 + 8 * k, 12 + 8 * k, 320, 40, readable(day));
      }
    } else {
      if (talkAnswer.length()) wrap(talkAnswer, 10, y, W - 20, 2, 16, (H - (showIt ? 96 : 20) - y) / 16, PAPER);
      if (showIt) drawArt(W / 2 - 32, H - 92, 1);
    }
    canvas.setTextFont(1); canvas.setTextColor(QUIET); canvas.setTextDatum(BL_DATUM);
    footer(talkStatus.length() ? talkStatus : hint("hold the dial: talk again    top button: back"));
  } else if (screen != HOME) {
    drawRoutines(day);
  } else if (page == FACE_PAGE) {
    drawFace(day, ink);
    if (cfg.power.low) {                     // C-243: shown on the face -- a small LOW at the top, in the day's colour
      canvas.setTextFont(1); canvas.setTextDatum(TC_DATUM); canvas.setTextColor(readable(day));
      canvas.drawString("LOW POWER", W / 2, 4);                                                // DRAFT
    }
  } else if (page == ROUTINES_PAGE) {
    canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    canvas.drawString("ROUTINES", 10, 34);
    wrap(partyFirst() ? String("The CASINO and the board's routines first -- WHISPER, UPLINK -- then your party's. Press to open.")   // DRAFT
         : !st.carrying ? String(board.nfc ? "No daemon here. TOUCHSTONE can take one off a card; the party's routines are here too."
                                           : "No daemon here. Your party's routines, and the board's own. Press to open.")   // C-153, DRAFT
         : st.carrying ? "The routines " + daemonName() + " can run. Press to open."
                       : "Routines are a daemon's. Send one here from the game.", 10, 58, W - 20, board.round || H < 160 || isWatch() ? 2 : 4,
         board.round || H < 160 || isWatch() ? 18 : 27, board.round ? 5 : isWatch() ? 7 : 3, PAPER);   // C-173: the watch's, whole   // C-102: the Dial, smaller so it all fits; C-148 a
                                                                           // 135-high screen too (it ran into the names)
    canvas.setTextFont(1); canvas.setTextColor(QUIET); canvas.setTextDatum(BL_DATUM);
    String names;                                            // C-67: this board's own types
    for (int i = 0; i < typeCount; i++) names += String(i ? "  " : "") + types[i].name;
    if (!board.round && !gridLists()) canvas.drawString(names, 10, H - 6);   // C-102: no room at the foot of a circle; C-173
                                                                            // the watch's page dots there, its grid after
  } else if (!st.have) {
    wrap("Looking for the companion.", 10, 40, W - 20, 4, 28, 2, PAPER);
    wrap(wifiSet() ? "Wi-Fi is set. Is the server running, with \"host\": \"0.0.0.0\"?"
                   : "Run ./linkCompanion.sh on the computer, or join a network: ROUTINES, UPLINK.",
         10, 100, W - 20, 2, 18, 3, QUIET);
  } else if (page == DAY_PAGE) {
    // C-73: the Xenith day -- its theme, its virtue over its shadow, its chakra and its note. Press: the day's note.
    canvas.setTextFont(2); canvas.setTextColor(QUIET); canvas.setTextDatum(TL_DATUM);
    canvas.drawString("TODAY IS", 10, 32);
    canvas.setTextFont(4); canvas.setTextColor(readable(day));
    canvas.drawString(upper(st.theme.length() ? st.theme : st.day), 10, 50);
    canvas.setTextFont(2); canvas.setTextColor(PAPER);
    canvas.drawString(upper(dayLine()), 10, 86);
    canvas.setTextColor(QUIET);
    canvas.drawString(upper(st.chakra) + "    THE NOTE OF " + st.note, 10, 108);
    canvas.setTextFont(1); canvas.setTextColor(PAPER);
    canvas.drawString(activityToday(W - 20), 10, 132);                 // C-183: the day's tallies
    if (st.carrying) {                                           // and where the daemon stands in its level
      canvas.setTextColor(QUIET); canvas.drawString(upper(st.daemon.nickname) + "  Lv" + String(max(st.daemon.level, st.daemon.grownTo)) + "  EXP", 10, 150);
      canvas.drawRect(10, 162, W - 20, 6, QUIET);
      canvas.fillRect(11, 163, (int)((W - 22) * expFill()), 4, canvas.color565(0x40, 0xA8, 0xF8));
    }
    canvas.setTextFont(1); canvas.setTextDatum(BL_DATUM);
    if (board.round) { canvas.setTextDatum(BC_DATUM); canvas.drawString(COMPANION_BUILD, W / 2, H - 14); footer(hint("press: the day's note")); }   // C-102
    else {
    canvas.drawString(hint("press: the day's note"), 10, H - 6);
    bool fits = canvas.textWidth(hint("press: the day's note")) + canvas.textWidth(COMPANION_BUILD) + 26 <= W;
    canvas.setTextDatum(BR_DATUM);                             // C-91: which build this is, quietly
    canvas.drawString(COMPANION_BUILD, W - 8, fits ? H - 6 : H - 18);   // a line up where both will not fit (the watch)
    }
    canvas.setTextDatum(BL_DATUM);
  } else if (page == SOUND_PAGE) {           // C-159 (the user, 2026-10-18): the board's sound, on or off on the board itself
    canvas.setTextFont(2); canvas.setTextColor(QUIET); canvas.setTextDatum(TL_DATUM);
    // C-161 (the user, 2026-10-18: "finally settings -- mostly those settings will be changed on the app/tab5/site not
    // the device -- that said toggling sound on devices is a good idea"): SETTINGS, the last page -- the sound here
    canvas.drawString("SETTINGS", 10, 32);                                         // DRAFT
    canvas.setTextFont(4); canvas.setTextColor(cfg.sound ? readable(day) : QUIET);
    canvas.drawString(cfg.sound ? "SOUND ON" : "SOUND OFF", 10, 52);               // DRAFT
    canvas.setTextFont(2); canvas.setTextColor(PAPER);
    wrap(String(cfg.sound ? "Volume " + String(cfg.volume) + "%. " : String("Silent: no tunes, no ticks. ")) +
         (cfg.wakeEvery ? "The jingle plays on every wake." : "The jingle plays when it starts.") +
         " The rest is set on the site, the app or the Tab5.", 10, 88, W - 20, 2, 18, 4, PAPER);   // DRAFT
    canvas.setTextFont(1); canvas.setTextDatum(BL_DATUM); canvas.setTextColor(QUIET);
    footer(hint(cfg.sound ? "press: turn it off" : "press: turn it on"));          // DRAFT
  } else if (page == TALK_PAGE) {            // C-211 (the user, 2026-10-28): who answers first, a dot for each: answering or not
    canvas.setTextFont(2); canvas.setTextColor(QUIET); canvas.setTextDatum(TL_DATUM);
    canvas.drawString("WHO ANSWERS FIRST", 10, 32);                                // DRAFT
    if (!st.talk.have) wrap("Not known yet. The companion has not said.", 10, 56, W - 20, 2, 18, 3, PAPER);   // DRAFT
    else {
      const char *name[2] = { "MODULE", "N8N" }, *what[2] = { "the hub's own", "your voice" };   // DRAFT
      bool ok[2] = { st.talk.module, st.talk.n8n }, first[2] = { st.talk.first == "module", st.talk.first != "module" };
      for (int i = 0; i < 2; i++) {
        int y = 58 + i * 46;
        canvas.fillCircle(18, y + 12, 6, ok[i] ? 0x07E0 : 0xF800);                  // green answering, red not
        canvas.setTextFont(4); canvas.setTextColor(first[i] ? readable(day) : QUIET);
        canvas.drawString(name[i], 34, y);
        int x = 34 + canvas.textWidth(name[i]) + 8;
        canvas.setTextFont(1); canvas.setTextColor(QUIET);
        canvas.drawString(first[i] ? "first" : what[i], x, y + 10);
      }
      wrap("The other answers if the first is slow.", 10, 154, W - 20, 2, 18, 2, PAPER);   // DRAFT
    }
    canvas.setTextFont(1); canvas.setTextDatum(BL_DATUM); canvas.setTextColor(QUIET);
    footer(hint(!st.talk.have ? "" : st.talk.first == "module" ? "press: n8n first" : "press: module first"));   // DRAFT
  } else if (page == POWER_PAGE) {           // C-243 (the user, 2026-10-29): low power, on the watch itself
    canvas.setTextFont(2); canvas.setTextColor(QUIET); canvas.setTextDatum(TL_DATUM);
    canvas.drawString(bat.present && bat.percent >= 0 ? "BATTERY  " + String(bat.percent) + "%" + (bat.usb ? "  CHARGING" : "") : String("BATTERY"), 10, 32);   // DRAFT
    canvas.setTextFont(4); canvas.setTextColor(cfg.power.low ? readable(day) : PAPER);
    canvas.drawString(cfg.power.low ? "LOW POWER ON" : "LOW POWER OFF", 10, 52);              // DRAFT
    canvas.setTextFont(2);
    wrap(cfg.power.low ? String("GPS and LoRa asleep, no meeting, the companion asked every five minutes, the screen dimmer and "
                                "quicker to sleep. The charger turns it off.")
                       : String("GPS ") + (!powerGps() ? "off" : powerGpsPolls() ? "always" : "when it moves") + ", LoRa " +
                         (cfg.power.lora ? "on" : "off") + ", the companion asked every " + String(cfg.power.poll) + " s. "
                         "The rest is set in the app: PLACES, the watch, BATTERY.", 10, 88, W - 20, 2, 18, 6, PAPER);   // DRAFT
    canvas.setTextFont(1); canvas.setTextDatum(BL_DATUM); canvas.setTextColor(QUIET);
    footer(hint(cfg.power.low ? "press: turn it off" : "press: turn it on"));                 // DRAFT
  } else if (page == OFF_PAGE) {             // the user, 2026-10-15: "there is no way to turn it off"
    canvas.setTextFont(4); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    canvas.drawString("SWITCH OFF", 10, 40);                                       // DRAFT
    wrap(String("Press to switch it off. ") + startAgain(), 10, 76, W - 20, 2, 18, 4, PAPER);   // DRAFT
    if (board.threeKeys()) wrap("Or hold C for five seconds, anywhere.", 10, 76 + 3 * 18, W - 20, 2, 18, 2, QUIET);   // DRAFT
    canvas.setTextFont(1); canvas.setTextDatum(BL_DATUM); canvas.setTextColor(QUIET);
    canvas.drawString(hint("press: switch off"), 10, H - 6);
  } else if (page == TODAY) {
    canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    // C-49: the step, and -- subtly -- the milestone it belongs to
    canvas.drawString(st.milestone.length() ? upper(st.milestone) + "  " + String(st.msAt) + "/" + String(st.msOf) : "THE ONE THING", 10, 34);
    int tw = wide() ? W - 200 : W - 20, tl = wide() ? 4 : 3;   // C-105: wide, the step keeps the left and the right is the daemon's
    if (st.step >= 0) {
      int n = wrap(st.stepText, 10, 54, tw, 4, 27, tl, PAPER);
      wrap(st.goal, 10, 58 + min(n, tl) * 27, tw, 2, 16, 1, QUIET);
    } else {
      wrap(lastDone >= 0 ? "All done. Set a new goal in the app." : "Nothing to do yet. Set a goal in the app.", 10, 54, tw, 4, 27, tl, PAPER);
    }
    if (wide()) {
      int x = W - 176;
      canvas.drawFastVLine(x - 12, 40, H - 76, day);
      if (st.carrying) {
        drawArt(x + 16, 34, 2);
        canvas.setTextDatum(TC_DATUM); canvas.setTextFont(2); canvas.setTextColor(PAPER);
        canvas.drawString(st.daemon.nickname, x + 80, 166);
        if (st.daemon.word.length()) { canvas.setTextFont(1); canvas.setTextColor(readable(day)); canvas.drawString(st.daemon.word, x + 80, 184); }
      } else {
        canvas.setTextDatum(TL_DATUM); canvas.setTextFont(2); canvas.setTextColor(QUIET);
        canvas.drawString("TODAY IS", x, 40);
        wrap(upper(st.theme.length() ? st.theme : st.day), x, 58, 166, 4, 26, 2, day);
        wrap(upper(dayLine()), x, 114, 166, 2, 16, 2, PAPER);
      }
    }
    canvas.setTextFont(1); canvas.setTextColor(QUIET); canvas.setTextDatum(BL_DATUM);
    if (undoable()) { String u = hint("done: " + lastDoneText.substring(0, 30) + "   top button: undo"); if (board.round) footer("hold: undo"); else canvas.drawString(u, 10, H - 6); }
    else {                                       // C-73: wherever the virtue shows, its chakra shows too
      String day = dayLine() + (st.chakra.length() ? "  -  " + st.chakra : String(""));
      if (board.round) footer(st.step >= 0 ? hint("press: done") : day);   // C-102, DRAFT
      else canvas.drawString(st.step >= 0 ? hint("press: done") + "    " + day : day, 10, H - 6);   // C-105: in each board's own words
    }
  } else {
    canvas.setTextFont(2); canvas.setTextColor(readable(day)); canvas.setTextDatum(TL_DATUM);
    if (st.carrying) {
      // C-42: the board's home -- the daemon, large, and alive: it bobs as it breathes, and now and then hops.
      // C-113: and it lives in its den (den.cpp), walking it from side to side and facing the way it goes; asleep, it
      // stays where it is with a z. The den is the space left of the words (the whole circle on the Dial).
      // C-119: how it moves is its expression's pose -- still when it sleeps, a slower breath when low, a shake when cross
      uint32_t t = millis();
      bool still = expression.still;
      int bob = still ? 0 : (int)roundf(3 * expression.bob * sinf(t / 420.0f));
      float walk = still ? 0.5f : 0.5f + 0.5f * sinf(t / 5200.0f);        // 0 the left of the den, 1 the right
      bool right = !still && cosf(t / 5200.0f) > 0;                       // going right: the sprite mirrored
      int hop = still ? 0 : (t % 7000) < 260 ? -(int)(10 * sinf((t % 7000) / 260.0f * PI)) : 0;
      if (t < hopUntil) hop = -(int)(14 * fabsf(sinf((hopUntil - t) / 160.0f * PI)));   // C-13: glad of it
      // the den at x, y, w, h; the sprite (64 * sc) stands on its floor and walks the room the den leaves it
      auto inDen = [&](int x, int y, int w, int h, int sc, int floorY) {
        drawDen(x, y, w, h, floorY);
        int side = 64 * sc, room = max(0, w - side);
        int ax = x + (int)(room * walk) + (expression.shake ? ((t / 70) % 2 ? sc : -sc) : 0), ay = floorY - side + 4 * sc + bob + hop;
        canvas.setClipRect(x, y, w, h);
        const bool witching = shimmerNow();                         // C-236; C-240: all Halloween
        if (!witching) canvas.fillEllipse(ax + side / 2, floorY + 2, side / 4, max(2, sc * 2), INK);   // its shadow
        else witchPie(ax + side / 2, ay + side / 2, side * 38 / 100, side * 42 / 100);   // C-237
        if (costumeNow()) indexArtDraw(ax, ay, sc); else drawArt(ax, ay, sc, right);     // C-240
        if (witching) witchShimmer(ax + side / 2, ay + side / 2, side);
        else creatorRim(ax + side / 2, ay + side / 2, side);                     // C-295
        drawMark(ax, ay, sc, right, y);                        // C-119: zz, a heart, a drop ... above its head, inside the den
        canvas.clearClipRect();
        trainSongDraw(ax + side / 2, ay + side / 2, side);       // C-479: over the den, not clipped to it
      };
      if (board.round) {                                       // C-102: the Dial -- large in the middle of the circle
        inDen(0, 26, W, H - 26, 2, 156);
        canvas.setTextDatum(MC_DATUM); canvas.setTextFont(2); canvas.setTextColor(PAPER);
        canvas.drawString(st.daemon.nickname + "  L" + String(st.daemon.level), W / 2, 164);
        canvas.setTextFont(1); canvas.setTextColor(st.daemon.word.length() ? day : QUIET);
        canvas.drawString(st.daemon.word.length() ? st.daemon.word : "fed " + String(st.daemon.fed) + "/3  water " + String(st.daemon.watered) + "/3", W / 2, 180);
        canvas.setTextColor(QUIET); footer("press: care for it");   // DRAFT
      } else {
      int x = H < 160 ? 104 : 168;                             // the StickS3: a narrower den, so its words have room
      if (wide()) {                                            // C-105: three times its size, kept off the top band
        inDen(6, 30, 226, H - 44, 3, H - 22);
        x = 240;
      } else if (H < 160)                                      // the M5StickS3: the den is short, the daemon as the game draws it
        inDen(4, 28, x - 10, H - 44, 1, H - 22);
      else if (keysUnder())                                    // C-118: the M5GO and Fire -- room left for the buttons' words
        inDen(6, 30, x - 12, H - 60, 2, H - 38);
      else
        inDen(6, 30, x - 12, H - 46, 2, H - 24);               // C-36: as the game draws it, twice its size
      canvas.setTextDatum(TL_DATUM);
      canvas.setTextFont(4); if (canvas.textWidth(st.daemon.nickname) > W - x - 4) canvas.setTextFont(2);   // large only if it fits
      canvas.setTextColor(PAPER);
      canvas.drawString(st.daemon.nickname, x, 40);
      canvas.setTextFont(2); canvas.setTextColor(QUIET);
      // its species beside its level -- unless its nickname already is the species
      String lv = "L" + String(st.daemon.level) + (st.daemon.grownTo > st.daemon.level ? " > " + String(st.daemon.grownTo) : "");   // C-45
      canvas.drawString((st.daemon.nickname == st.daemon.name ? String("") : st.daemon.name + "  ") + lv, x, 72);
      // C-13: how it is, and its day -- never more than this, and never a nag
      if (st.daemon.tired == "asleep") {                       // C-118: asleep, said large -- not the small word
        canvas.setTextFont(4); canvas.setTextColor(readable(day)); canvas.drawString("ASLEEP", x, 88); canvas.setTextFont(2); canvas.setTextColor(QUIET);   // DRAFT
      } else if (st.daemon.word.length()) { canvas.setTextColor(readable(day)); canvas.drawString(st.daemon.word, x, 90); canvas.setTextColor(QUIET); }
      canvas.drawString("fed " + String(st.daemon.fed) + "/3  water " + String(st.daemon.watered) + "/3", x, 108);
      int cf = wide() ? 2 : 1, ch = wide() ? 16 : 11, cn = wide() ? 4 : 2;   // C-105: wide, the cue in a readable size
      if (H < 160) {}                                          // the StickS3: no room under its day for a cue
      else if (witchingNow()) wrap(String(witchMinutesLeft()) + " min left  " + witchDate(), x, 128, W - x - 6, cf, ch, cn, emeraldInk());   // C-237, DRAFT
      else if (st.daemon.cue.length()) wrap(st.daemon.cue, x, 128, W - x - 6, cf, ch, cn, QUIET);
      else if (st.daemon.holding.length()) wrap("holding " + st.daemon.holding, x, 128, W - x - 6, cf, ch, cn, QUIET);
      canvas.setTextFont(1); canvas.setTextDatum(BL_DATUM); canvas.setTextColor(QUIET);
      if (keysUnder() && !menuOpen) {                         // C-118: each button's word right above it
        canvas.drawString("A+C: menu", x, H - 28);              // DRAFT
        keyLabels(day, ink);
      } else if (board.threeKeys() && !menuOpen) {            // C-117: the T-Display-S3 Pro's buttons are on its side
        bool sleeping = st.daemon.tired == "asleep";
        canvas.drawString(sleeping ? "any button: wake" : "A care  B routines  C index", x, H - 14);   // C-149, DRAFT
        canvas.drawString("A+C: menu", x, H - 4);
        if (keysHeld) {                                       // C-121: the held button's word, lit, above its footer
          const char *w = keyWord(keysHeld & 1 ? 0 : keysHeld & 2 ? 1 : 2);
          canvas.setTextFont(2); canvas.setTextDatum(ML_DATUM);
          int bw = canvas.textWidth(w) + 16;
          canvas.fillRoundRect(x - 2, H - 48, bw, 22, 5, PAPER);
          canvas.setTextColor(INK); canvas.drawString(w, x + 6, H - 37);
        }
      } else canvas.drawString(hint(board.keyboard && board.loraChip != LoraChip::None ? "type: a message nearby" : "press: care for it"), x, H - 4);   // C-123, DRAFT
      }
    } else {
      canvas.drawString("A DAEMON TO HOST", 10, 34);
      wrap("None yet. In the game, choose SEND in a daemon's menu, then SYNC in the app.", 10, 58, W - 20, 2, 18, 4, PAPER);
    }
  }
  String mFrom, mText;                         // C-123: a message heard, until it is read
  if (loraMessage(mFrom, mText)) {
    int bx = 8, by = H / 2 - 44, bw = W - 16, bh = 92;
    canvas.fillRoundRect(bx, by, bw, bh, 6, day);
    canvas.setTextFont(2); canvas.setTextDatum(TL_DATUM); canvas.setTextColor(ink);
    canvas.drawString("FROM " + upper(mFrom) + ", NEARBY", bx + 8, by + 6);      // DRAFT
    wrap(mText, bx + 8, by + 26, bw - 16, 2, 16, 3, ink);
    canvas.setTextFont(1); canvas.setTextDatum(BR_DATUM); canvas.setTextColor(ink);
    canvas.drawString(hint("any key: read"), bx + bw - 8, by + bh - 4);                 // DRAFT
  }
  if (millis() < flashUntil) {               // a word that something happened
    canvas.setTextFont(4);                     // the box fits the word (seen with SHOT 2026-10-07: it overflowed)
    if (canvas.textWidth(flash) > W - 40) canvas.setTextFont(2);
    if (canvas.textWidth(flash) > W - 40) {    // C-154: a broadcast's longer words, on two or three lines
      int bw = W - 16, bh = 64;
      canvas.fillRoundRect(8, H / 2 - bh / 2, bw, bh, 6, day);
      wrap(flash, 18, H / 2 - bh / 2 + 8, bw - 20, 2, 16, 3, ink);
    } else {
      int bw = min(W - 16, max(140, (int)canvas.textWidth(flash) + 32));
      canvas.fillRoundRect(W / 2 - bw / 2, H / 2 - 22, bw, 44, 6, day);
      canvas.setTextColor(ink); canvas.setTextDatum(MC_DATUM);
      canvas.drawString(flash, W / 2, H / 2);
    }
    canvas.setTextDatum(TL_DATUM);
  }
  drawActivity(day, ink);                                     // C-183: what was just done, over everything but a word
  drawDream(day);                                             // C-200: the night's dream, over all of it
  if (!dreamShowing()) drawRead(day);                         // C-203: a read, after the daemon has noticed
  drawUnder();                                                // C-204: what it meant, under what it said
  if (gridLists() && screen == HOME && page != FACE_PAGE && !activityShowing()) {   // C-172: where a swipe goes, never on the face
    int at = launchIndex(page);
    if (at >= 0) pageDots(at, LAUNCH_N);
  }
  H = fullH;
  const bool strip = faceShown && board.kind == BoardKind::TWatchUltra;
  if (strip) drawStrip(day, ink);                              // C-206: the face at the top, the strip under it
  present(strip ? 0 : faceShown ? 240 : 0);   // C-102: the Dial's square, inside its circle; C-173 the Ultra's, larger
  dirty = false;
}

void say(const String &word, uint32_t ms) { flash = word; flashUntil = millis() + ms; dirty = true; }

// C-50: what the server says the tick finished -- a step, a milestone, the whole goal -- heard and seen
void celebrate(const String &what) {
  int kind = what == "goal" ? 2 : what == "milestone" ? 1 : what == "step" ? 0 : -1;
  if (kind < 0) return;
  say(kind == 2 ? "Done! All of it." : kind == 1 ? "Milestone!" : "Done.");
  draw();
  soundAccomplish(kind, st.daemon.species, dayIndex());
}

// While a routine runs the loop does not, so nothing reads the cable: a SHOT asked for then is answered here, so a
// routine's live screen can be checked too. Any other line waiting is let go (the bridge sends its state again).
bool routineRunning = false;
int cableKey = 0;

void progress(const String &text) {
  runResult = isWatch() ? hint(text) : text;                 // C-326: a routine's words name the watch's own controls lastInput = millis();                   // a routine at work is the board in use: no sleeping after it
  draw();
  static String in;
  while (Serial.available()) {
    char c = Serial.read();
    if (c != '\n') { if (in.length() < 64) in += c; continue; }
    in.trim();
    if (in == "SHOT") shot();
    else if (in == "KEY PRESS") cableKey = 1;      // C-101: a routine that runs the dial itself, checked from the computer
    else if (in == "KEY PRESS2") cableKey = 2;
    else if (in == "KEY BACK") cableKey = -1;
    else if (in.startsWith("KEY TYPE ") && in.length() > 9) keyboardIn(in[9]);   // T-426: a key, as if typed (one a line)
    else if (in == "KEY ENTER") keyboardIn(13);
    else if (in == "KEY BKSP") keyboardIn(8);
    in = "";
  }
}
