#pragma once
// C-380: one save with the hub, as the app keeps it (app/screens/game/Game.tsx, docs/ONEAPP.md). Paired as a phone,
// the device's save is the real one and the hub keeps a mirror of it:
//   pull  -- before the game starts, or comes back from HOME: the hub's copy, and C-365's rule (server/src/game/
//            mirror.ts mirrorChoice) says whether it is taken. "take" while this device's save has not moved since the
//            two agreed; "keep" when only this device moved (C-384: it goes out); both moved, the truth decides --
//            "replace" (the companion's, the default: this device's own is set aside in the hub's trail first, C-364)
//            or "keep" (this device's goes out at its next save)
//   push  -- after every save the game writes: sent with `base`, the copy both last held, so a late write never undoes
//            a SYNC; the hub refuses another game's save, or a copy it has moved on from (409)
// `agreed` is kept in <data>/mirror.json. On a computer the mirror is read only by default: the window takes the hub's
// copy to play on, and never writes the hub's save (--mirror send if it should).
#include <string>
#include <vector>
#include "game/hash.h"
#include "game/savepoint.h"

namespace mirror {
enum class Mode { Off, Read, Send };
Mode mode();
void setMode(Mode m);
const char *modeName(Mode m);
Mode modeByName(const std::string &name, Mode otherwise);

std::string agreed();            // of the game playing (C-837: each has its own)


struct In {
  std::string choice;     // "same", "take", "replace", "keep", or "" when nothing came (no mirror yet, away, not paired)
  std::string why;        // what happened, in words (DRAFT)
  bool took = false;      // `save` is the hub's, to be played
  Bytes save;
};
In pull(const Bytes &mine);

struct Out { bool sent = false, otherGame = false, kept = false; std::string why; };   // kept: C-215, as a save of its own
Out push(const Bytes &save);

// C-215: a save of another game than the one the hub follows (a new game begun here, a testing build's) is refused as
// the mirror; told once, the device keeps it on the hub as a save of its own instead, each time it saves
bool keeping();
void keepHere(bool on);                 // <data>/kept.json
bool offered();                         // refused as another game, and not yet answered: HOME asks (<data>/offer.json)
void notNow();                          // the question put away until the next refusal
Out keepThere(const Bytes &save);       // POST /api/saves/keep {b64, label}

// C-380: a SYNC asked on the device, the game paused: this device's save to the hub first, the hub's SYNC, and what it
// wrote taken back (the game then starts again from it)
// C-397: and what it brought, as the app's RECEIVED shows it (C-261): a daemon the game SENT, or what a trade or a gift
// brought; a daemon SENT goes into this device when it carries none (C-80), and `carried` names it
struct Arrival { std::string kind, nickname, where, from; int species = 0, slot = -1, count = 0; };
struct Synced {
  bool ok = false, took = false;
  Bytes save;
  std::string why, player, carried;
  std::vector<Arrival> arrivals;
  std::vector<std::string> refused;   // what the SYNC would not do, in its own words (one daemon always stays home)
  size_t arrived = 0, received = 0, returned = 0;
};
Synced syncNow(const Bytes &mine);

// C-838: this device's save and the hub's have both moved, and one is further on: HOME asks which to go on from
struct Two { std::string game; SavePoint mine, theirs; bool apart = false; };   // apart (C-837): two adventures, not one behind the other
bool twoSaves(Two &two);                // of the game playing, not yet answered
void clearTwo();
Out sendMine(const Bytes &mine);        // this device's: the hub takes it, its own stays in its trail
In takeTheirs(const Bytes &mine);       // the hub's: this device's own goes into the trail first

// C-837: where this device stands with the hub's four saves. Asks the hub; changes nothing on this device.
struct Standing {
  enum What { Nothing, Settle, Ask } what = Nothing;   // Settle: settlePlace(placed, follow) now; Ask: the player says which
  std::string placed, follow, why;
  // whose save the player is asked about: the one save both hold, or, where the two are different adventures, the hub's or
  // this device's by itself (app/game/save.ts, worded alike). `again`: answered for the hub's; look once more for this one's
  enum Of { Both, Hub, Device } of = Both;
  bool again = false;
};
Standing standing(const std::string &playing, const Bytes &mine);
Standing place(const std::string &game, Standing::Of of = Standing::Both);               // the player's answer, given to the hub; another device's stands if first

// push on a thread of its own: each game's newest save waiting is sent, one at a time; `lastOut` says how the last one went
void pushLater(const Bytes &save);
bool pushing();
Out lastOut(uint64_t &serial);   // serial goes up with each outcome
void finish(int waitMs);         // the save still on its way gets this long (APPLaunch kills three seconds after SIGINT)
}
