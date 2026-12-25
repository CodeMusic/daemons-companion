// C-837: where each of the four games' saves is kept, once the player has said which game the one save there was is of
// (app/game/slots.ts, worded alike). Files only; the hub's half is hub/mirror.h.
//   <data>/slots/<key>.sav           each game's save   (<data>/saves/, C-395's own from a morning, is left as it is)
//   <data>/mirror-<key>.json         the copy it last agreed with the hub on
//   <data>/placed                    the answer: "<the game the one save was of> <the game the companion follows>"
//   <data>/daemons.sav, mirror.json  the one save before that; left where they are
#pragma once
#include <string>

struct Placed { std::string placed, follow; bool ok() const { return !placed.empty(); } };
bool gameKey(const std::string &key);                  // one of the four
bool testingKey(const std::string &key);
std::string releaseOf(const std::string &key);         // "context-testing" -> "context"
std::string titleOf(const std::string &key);           // "CONTEXT TESTING"
Placed placed();
std::string savePathOf(const std::string &key);        // that game's save; the one save until it is placed
std::string agreedPathOf(const std::string &key);
// The answer kept: the one save copied to its place, whole, and the answer written last -- stopped before that, nothing
// is placed and it is all done again. Answered already, only the game followed can change.
bool settlePlace(const std::string &game, const std::string &follow);
