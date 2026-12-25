// C-381: HOME -- the daemon carried, in its den, with how it is and the ONE next step, as the hub tells every board;
// and along the bottom the way to everything else. Left and right (Z C, or the arrows) choose; ENTER goes. Every word
// a player reads here is DRAFT.
#include <vector>

#include "board.h"
#include "app.h"
#include "apps.h"
#include "canvas.h"
#include "caps/cap.h"
#include "game/places.h"
#include "game/rom.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "hub/mirror.h"
#include "kit/kit.h"
#include "pages/parts.h"
#include "paths.h"

#include <algorithm>
#include <future>

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;   // rgb(c8,c8,d0) and rgb(80,84,90)

struct Home : Page {
  Choices choices;
  Game game;
  bool hasGame = false;
  // C-397: what the last SYNC brought, shown one at a time as the app's RECEIVED shows it (C-261)
  std::vector<mirror::Arrival> received;
  std::string receivedBy, carriedHere;
  std::string lastSeen;
  // C-380: a SYNC asked here, the game paused; C-215: the hub refused this game's save -- keep it there as its own?
  std::future<mirror::Synced> syncing;
  std::future<mirror::Out> keepingIt;
  std::string told;                     // what the last of those did, in words
  bool offer = false;
  // C-837: which game the one save there was is of, asked once; C-838: which of two saves to go on from
  std::future<mirror::Standing> standing;
  std::future<mirror::In> choosing;
  bool looked = false, which = false, whichOff = false, twoOff = false;
  mirror::Two two;
  mirror::Standing::Of of = mirror::Standing::Both;   // whose save the question is about
  bool pair = false;
  int row = 0;
  static constexpr const char *GAMES4[4] = { "content", "content-testing", "context", "context-testing" };
  static bool follows() { const Placed p = placed(); return !p.ok() || p.follow == playingKey(); }
  template <class T> static bool working(const std::future<T> &f) { return f.valid() && f.wait_for(std::chrono::seconds(0)) != std::future_status::ready; }
  bool at() const { return which || pair; }
  uint64_t outSeen = 0;

  struct Item { const char *word; PageId to; };
  std::vector<Item> items;

  void build() {
    std::string was = choices.items.empty() ? "" : choices.chosen();
    items.clear();
    if (hasGame) items.push_back({ "PLAY", PageId::Play });
    items.push_back({ "CARE", PageId::Care });
    items.push_back({ "STEP", PageId::Step });
    items.push_back({ "PARTY", PageId::Party });
    items.push_back({ "TALK", PageId::Talk });   // C-461   // DRAFT
    items.push_back({ "SAY", PageId::Say });
    items.push_back({ "STORYBOOK", PageId::Story });   // C-633   // DRAFT
    items.push_back({ hasGame ? "GAMES" : "MAKE THE GAME", PageId::Make });   // C-395
    // C-380: a SYNC (C-837: of the game the companion follows, and no other)
    if (hub::paired() && mirror::mode() == mirror::Mode::Send && hasGame && follows()) items.push_back({ "SYNC", PageId::Home });
    if (!hub::paired()) items.push_back({ "LINK", PageId::Pair });   // C-380
    if ((ZERO_DEVICE && (board::CAP_HEADER || board::RADIOS)) || caps::found().kind != caps::Kind::None) items.push_back({ "CAPS", PageId::Caps });   // C-444   // DRAFT
    if (kit::configured()) items.push_back({ "KIT", PageId::Kit });   // C-453   // DRAFT
    items.push_back({ "LEAVE", PageId::Home });
    choices.items.clear();
    for (auto &i : items) choices.items.push_back(i.word);
    choices.sel = 0;
    for (size_t i = 0; i < choices.items.size(); i++) if (choices.items[i] == was) choices.sel = (int)i;
  }
  void enter() override {
    hasGame = heldGame(game);
    build();
    offer = mirror::mode() == mirror::Mode::Send && mirror::offered();
    looked = false;
    if (!follows()) savedSinceSync = false;   // C-837: only the followed game is SYNCed
    // C-397: back from a game that saved, the SYNC the app makes after each save (C-261) -- here, with the game paused,
    // so what it writes is safely the game's next start
    if (savedSinceSync && hasGame && hub::paired() && mirror::mode() == mirror::Mode::Send && !busy(syncing)) {
      savedSinceSync = false;
      startSync();
    }
  }
  void startSync() {
    keepSave();   // the game's save as it stands, the game paused here
    Bytes mine;
    readFile(savePath(), mine);
    told = "SYNCING...";   // DRAFT
    syncing = std::async(std::launch::async, [mine] { return mirror::syncNow(mine); });
  }
  static bool busy(const std::future<mirror::Synced> &f) { return f.valid() && f.wait_for(std::chrono::seconds(0)) != std::future_status::ready; }
  static bool busy(const std::future<mirror::Out> &f) { return f.valid() && f.wait_for(std::chrono::seconds(0)) != std::future_status::ready; }
  void key(const KeyEvent &e) override {
    if (!e.down || busy(syncing) || busy(keepingIt) || working(choosing) || (which && working(standing))) return;
    if (!received.empty()) {   // C-397: RECEIVED, one at a time; ENTER or ESC puts it away
      if (e.key == Key::Enter || e.key == Key::Esc) { received.erase(received.begin()); lastSeen.clear(); }
      return;
    }
    if (at()) {   // C-837's question, then C-838's
      const int rows = which ? 4 : 2;
      Dir d = dirOf(e.key);
      if (d == Dir::Up) row = (row + rows - 1) % rows;
      else if (d == Dir::Down) row = (row + 1) % rows;
      else if (e.key == Key::Esc) { (which ? whichOff : twoOff) = true; which = pair = false; }
      else if (e.key == Key::Enter) {
        told = "...";
        if (which) {
          const std::string game = GAMES4[row];
          const auto whoseSave = of;
          standing = std::async(std::launch::async, [game, whoseSave] { return mirror::place(game, whoseSave); });
        } else {
          keepSave();
          Bytes mine;
          readFile(savePath(), mine);
          const bool theirs = row == 1;
          choosing = std::async(std::launch::async, [mine, theirs] {
            if (theirs) return mirror::takeTheirs(mine);
            mirror::In in;
            in.why = mirror::sendMine(mine).why;
            return in;
          });
        }
      }
      lastSeen.clear();
      return;
    }
    if (offer) {   // C-215's question, until it is answered
      if (e.key == Key::Enter) {
        offer = false;
        mirror::keepHere(true);
        Bytes mine;
        readFile(savePath(), mine);
        told = "...";
        keepingIt = std::async(std::launch::async, [mine] { return mirror::keepThere(mine); });
      } else if (e.key == Key::Esc) { offer = false; mirror::notNow(); told = "Kept on this device only."; }   // DRAFT
      return;
    }
    if (choices.key(e.key)) return;
    if (e.key == Key::Esc && atFront()) { leaveApp(); return; }   // C-628: back to THE THRESHOLD
    if (e.key == Key::Enter) {
      const Item &it = items[choices.sel];
      std::string w = it.word;
      if (w == "LEAVE") leaveApp();   // out of the program, or (C-628) back to the front it was opened from
      else if (w == "SYNC") { savedSinceSync = false; startSync(); }
      else go(it.to);
    }
  }
  void look() {
    if (looked || standing.valid() || syncing.valid() || !hasGame) return;
    looked = true;
    keepSave();
    Bytes mine;
    readFile(savePath(), mine);
    if (std::all_of(mine.begin(), mine.end(), [](uint8_t b) { return b == 0xFF; })) mine.clear();
    const std::string game = playingKey();
    standing = std::async(std::launch::async, [game, mine] { return mirror::standing(game, mine); });
  }
  void tick() override {
    if (headless && standing.valid()) standing.wait();     // a scripted run counts passes, not time (as PLAY waits)
    if (standing.valid() && !working(standing)) {
      mirror::Standing s = standing.get();
      if (s.what == mirror::Standing::Settle) {
        const bool first = !placed().ok();
        keepSave();                            // into the one save, before it is copied to its place
        if (settlePlace(s.placed, s.follow)) { if (first) emu.unload(); which = false; }   // PLAY loads the game's own save
        else s.why = "The save could not be kept in its place. Nothing changed.";   // DRAFT
        build();
      } else if (s.what == mirror::Standing::Ask && !whichOff) {
        which = true;
        of = s.of;
        row = 0;
        for (int i = 0; i < 4; i++) if (playingKey() == GAMES4[i]) row = i;
      }
      if (s.again) { which = false; looked = false; }   // the hub's has its place: this device's is looked at next
      if (which || !s.why.empty() || told == "...") told = s.why;
      lastSeen.clear();
    }
    look();
    if (headless && choosing.valid()) choosing.wait();
    if (choosing.valid() && !working(choosing)) {
      mirror::In in = choosing.get();
      if (in.took) { writeFileAtomic(savePath(), in.save); if (emu.loaded()) emu.restore(in.save); }
      told = in.why;
      pair = false;
      lastSeen.clear();
    }
    if (!pair && !which && !twoOff && !choosing.valid() && mirror::twoSaves(two)) { pair = true; row = 0; told.clear(); lastSeen.clear(); }
    if (headless && syncing.valid()) syncing.wait();
    if (syncing.valid() && !busy(syncing)) {
      mirror::Synced s = syncing.get();
      if (s.took) {
        writeFileAtomic(savePath(), s.save);
        if (emu.loaded()) emu.restore(s.save);   // the game starts again from what the SYNC wrote (CONTINUE)
      }
      told = s.why;
      if (s.ok && s.arrived) told += " (" + std::to_string(s.arrived) + " arrived)";   // DRAFT
      if (!s.refused.empty()) told = s.refused.front();   // the hub's own words: who stays, and why
      for (auto &a : s.arrivals) received.push_back(a);
      if (!s.arrivals.empty()) { receivedBy = s.player; carriedHere = s.carried; }
      hub::refresh();
      lastSeen.clear();
    }
    if (keepingIt.valid() && !busy(keepingIt)) { mirror::Out o = keepingIt.get(); told = o.kept ? "Kept on the hub as a save of its own." : o.why; lastSeen.clear(); }   // DRAFT
    uint64_t serial;
    mirror::Out o = mirror::lastOut(serial);
    if (serial != outSeen) {
      outSeen = serial;
      if (mirror::mode() == mirror::Mode::Send && mirror::offered()) { offer = true; lastSeen.clear(); }
    }
  }
  bool changed() override {   // the hub's answer came in, or a picture
    HubView v = hub::view();
    std::string seen = v.reached ? v.date + v.stepText + v.name + std::to_string(v.level) + v.word + std::to_string(v.fedToday) +
                                   std::to_string(v.wateredToday) + v.tired + (hub::art(v.artKey) ? "a" : "")
                                 : v.error + (v.asked ? "1" : "0");
    if (seen == lastSeen) return false;
    lastSeen = seen;
    return true;
  }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    drawBand("DAEMONS", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    if (!v.reached) {
      int y = 22;
      if (lay::tall()) {   // C-593: the den all the same, empty until a hub says who lives in it
        const Split s = split(104);
        drawDen(v, s.px, s.py, s.pw, s.ph);
        y = s.ty + 2;
      }
      canvas.setTextColor(SOFT);
      canvas.setCursor(6, y);
      canvas.print(hub::address().empty() ? "NOT LINKED TO A HUB" : !v.asked ? "ASKING THE HUB" : "THE HUB IS NOT ANSWERING");
      canvas.setTextColor(DIM);
      wrap(v.error, 6, y + 12, lay::cols(), 2, 10);
    } else {
      // the den, and the daemon in it: on the left with the words beside it, or (C-593) across the top of a tall
      // canvas with the words below, the care's pips beside the name's lines there so the step has the rows
      const Split s = split(104);
      const bool tall = lay::tall();
      drawDen(v, s.px, s.py, s.pw, s.ph);
      const int x = s.tx, y = s.ty;
      if (v.carrying) {
        canvas.setTextSize(2);
        canvas.setTextColor(TFT_WHITE);
        canvas.setCursor(x, y);
        canvas.print(upper(v.nickname.empty() ? v.name : v.nickname).substr(0, (hal::W - x - 6) / 12).c_str());
        canvas.setTextSize(1);
        canvas.setTextColor(SOFT);
        canvas.setCursor(x, y + 20);
        canvas.printf("LV %d  %s", v.level, upper(v.types).c_str());
        canvas.setTextColor(day);
        canvas.setCursor(x, y + 32);
        canvas.print(upper(v.tired == "asleep" ? "asleep" : v.word).c_str());
        const int cx = tall ? hal::W / 2 + 30 : x, cy = tall ? y + 20 : y + 46;
        canvas.setTextColor(DIM);
        canvas.setCursor(cx, cy);
        canvas.print("FED");
        drawPips(cx + 42, cy, v.fedToday, v.fedDue, day, DIM);
        canvas.setCursor(cx, cy + 12);
        canvas.print("WATER");
        drawPips(cx + 42, cy + 12, v.wateredToday, v.wateredDue, day, DIM);
      } else {
        canvas.setTextColor(SOFT);
        canvas.setCursor(x, y + 2);
        canvas.print("NO DAEMON CARRIED HERE");
        canvas.setTextColor(DIM);
        wrap("Send one from the game, then SYNC.", x, y + 16, s.cols, 2, 10);
      }
      if (!v.stepText.empty()) {
        const int ny = tall ? y + 52 : y + 74;
        canvas.setTextColor(day);
        canvas.setCursor(x, ny);
        canvas.print("NEXT");
        canvas.setTextColor(TFT_WHITE);
        wrap(v.stepText, x, ny + 12, s.cols, (lay::foot(128) - (ny + 12)) / 10 + (tall ? 0 : 1), 10);   // three rows on the first canvas
      }
      canvas.setTextColor(DIM);
      canvas.setCursor(6, lay::foot(128));
      canvas.print(upper(v.day + "  " + v.season).c_str());
    }
    if (hasGame) {
      canvas.setTextColor(DIM);
      std::string g = game.edition + " " + game.release + (game.testing ? " TESTING" : "");
      canvas.setCursor(hal::W - 6 - 6 * (int)g.size(), lay::foot(128));
      canvas.print(g.c_str());
    }
    choices.draw(lay::foot(146), day);
    if (!told.empty()) {
      canvas.fillRect(0, lay::foot(126), hal::W, 12, rgb(0x18, 0x1c, 0x24));
      canvas.setTextColor(SOFT);
      canvas.setCursor(6, lay::foot(128));
      canvas.print(upper(told).substr(0, lay::cols()).c_str());
    }
    if (!received.empty()) {   // C-397: RECEIVED, as the app's card (app/shared/ui/received.tsx): who, what, where it is, from whom
      const mirror::Arrival &a = received.front();
      const uint16_t paper = rgb(0xfb, 0xfa, 0xf6), ink = rgb(0x1d, 0x20, 0x29), rule = rgb(0x2b, 0x2f, 0x3a);
      const int oy = lay::more() / 2;   // C-593: the card in the middle of a higher canvas
      canvas.fillRoundRect(40, oy + 18, hal::W - 80, 140, 6, rule);
      canvas.fillRoundRect(43, oy + 21, hal::W - 86, 134, 5, day);
      canvas.fillRoundRect(46, oy + 24, hal::W - 92, 128, 4, paper);
      canvas.setTextColor(ink);
      canvas.setTextSize(1);
      std::string who = upper(receivedBy.empty() ? "YOU" : receivedBy) + " RECEIVED";   // DRAFT
      canvas.setCursor((hal::W - 6 * (int)who.size()) / 2, oy + 30);
      canvas.print(who.c_str());
      // the daemon itself when it is the one this device now carries, its picture come with the state
      const bool here = a.kind == "sent" && !carriedHere.empty() && a.nickname == carriedHere;
      std::shared_ptr<const Sprite> art = here && v.reached && v.carrying ? hub::art(v.artKey) : nullptr;
      std::string what = a.kind == "item" ? std::to_string(a.count ? a.count : 1) + " " + a.nickname : a.nickname;
      std::string where = a.kind == "sent" ? (here ? "IN THIS DEVICE NOW" : "WITH YOUR COMPANION NOW")   // DRAFT
                        : a.where == "party" ? "IN YOUR PARTY" : "IN YOUR PC";                          // DRAFT
      std::string from = "FROM " + upper(a.kind == "sent" ? (receivedBy.empty() ? "you" : receivedBy) : a.from.empty() ? "your companion" : a.from);   // DRAFT
      what = upper(what);
      if (art) {   // the picture on the left, the words beside it
        const int scale = art->h <= 40 ? 2 : 1, ax = 52 + (80 - art->w * scale) / 2, ay = oy + 42 + (88 - art->h * scale) / 2;
        drawSprite(*art, ax, ay, scale);
        const int tx = 140, cols = (hal::W - 50 - tx) / 6;
        canvas.setTextSize(what.size() * 12 <= (size_t)(hal::W - 50 - tx) ? 2 : 1);
        canvas.setCursor(tx, oy + 58);
        canvas.print(what.substr(0, canvas.getTextSizeX() > 1 ? cols / 2 : cols).c_str());
        canvas.setTextSize(1);
        canvas.setTextColor(rule);
        wrap(where, tx, oy + 82, cols, 2, 10);
        wrap(from, tx, oy + 104, cols, 2, 10);
      } else {
        canvas.setTextSize(2);
        what = what.substr(0, 17);
        canvas.setCursor((hal::W - 12 * (int)what.size()) / 2, oy + 62);
        canvas.print(what.c_str());
        canvas.setTextSize(1);
        canvas.setTextColor(rule);
        canvas.setCursor((hal::W - 6 * (int)where.size()) / 2, oy + 88);
        canvas.print(where.c_str());
        canvas.setCursor((hal::W - 6 * (int)from.size()) / 2, oy + 100);
        canvas.print(from.c_str());
      }
      canvas.setTextColor(day);
      std::string more = received.size() > 1 ? hint("ENTER: NEXT") : hint("ENTER");   // DRAFT
      canvas.setCursor((hal::W - 6 * (int)more.size()) / 2, oy + 140);
      canvas.print(more.c_str());
      return;
    }
    if (at()) {   // C-837, C-838: every word DRAFT
      const int oy = lay::more() / 2, rows = which ? 4 : 2, top = which ? 62 : 74;
      canvas.fillRoundRect(10, oy + 18, hal::W - 20, 132, 4, rgb(0x10, 0x12, 0x18));
      canvas.drawRoundRect(10, oy + 18, hal::W - 20, 132, 4, day);
      canvas.setTextColor(TFT_WHITE);
      wrap(which && of == mirror::Standing::Hub ? "The hub's save is not the same as this device's. Which game is the HUB'S save from?"
           : which && of == mirror::Standing::Device ? "This device's save is not the same as the hub's. Which game is THIS DEVICE'S save from?"
           : which ? "Each game keeps its own save now. Which game is your save from? The others start new."
           : two.apart ? "This device and the hub each have a different adventure in this game. Which should it hold? The other is kept."
                 : "This device and the hub have different saves of this game. Which do you go on from? The other is kept.",
           18, oy + 25, (hal::W - 36) / 6, which ? 3 : 4, 11);
      auto played = [](const SavePoint &p) {
        char b[24];
        snprintf(b, sizeof b, "%u:%02u PLAYED", (unsigned)(p.seconds / 3600), (unsigned)(p.seconds / 60 % 60));
        return std::string(b);
      };
      for (int i = 0; i < rows; i++) {
        const std::string line = which ? titleOf(GAMES4[i]) : i == 0 ? "THIS DEVICE'S  " + played(two.mine) : "THE HUB'S  " + played(two.theirs);
        canvas.setTextColor(i == row ? TFT_WHITE : SOFT);
        canvas.setCursor(24, oy + top + i * 15);
        canvas.print(((i == row ? "> " : "  ") + line).c_str());
      }
      canvas.setTextColor(day);
      canvas.setCursor(18, oy + 134);
      canvas.print(told.empty() ? hint("ENTER: THIS ONE    ESC: NOT NOW") : upper(told).substr(0, (hal::W - 36) / 6).c_str());
      return;
    }
    if (offer) {   // C-215, the app's question
      const int oy = lay::more() / 2;   // C-593: in the middle of a higher canvas
      canvas.fillRoundRect(16, oy + 30, hal::W - 32, 96, 4, rgb(0x10, 0x12, 0x18));
      canvas.drawRoundRect(16, oy + 30, hal::W - 32, 96, 4, day);
      canvas.setTextColor(TFT_WHITE);
      wrap("This game isn't the one the companion follows, so it isn't mirrored. Keep it on the companion as a save of "
           "its own?", 24, oy + 38, (hal::W - 44) / 6, 5, 11);   // DRAFT, the app's words
      canvas.setTextColor(day);
      canvas.setCursor(24, oy + 110);
      canvas.print(hint("ENTER: KEEP IT THERE    ESC: NOT NOW"));   // DRAFT
    }
  }
};
}  // namespace

Page *homePage() { static Home p; return &p; }
