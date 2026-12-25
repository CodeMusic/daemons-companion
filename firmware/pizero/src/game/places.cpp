#include "game/places.h"

#include <cstdio>
#include <sstream>

#include "paths.h"

static const char *const KEYS[] = { "content", "content-testing", "context", "context-testing" };
bool gameKey(const std::string &key) { for (auto k : KEYS) if (key == k) return true; return false; }
bool testingKey(const std::string &key) { return key.find("-testing") != std::string::npos; }
std::string releaseOf(const std::string &key) { return key.substr(0, key.find("-testing")); }
std::string titleOf(const std::string &key) {
  return std::string(releaseOf(key) == "context" ? "CONTEXT" : "CONTENT") + (testingKey(key) ? " TESTING" : "");
}
Placed placed() {
  std::string t;
  Placed p;
  if (!readText(inData("placed"), t)) return p;
  std::istringstream in(t);
  in >> p.placed >> p.follow;
  return gameKey(p.placed) && gameKey(p.follow) && !testingKey(p.follow) ? p : Placed{};
}
static std::string slot(const std::string &key) { return dataSub("slots") + "/" + key + ".sav"; }
std::string savePathOf(const std::string &key) { return gameKey(key) && placed().ok() ? slot(key) : inData("daemons.sav"); }
std::string agreedPathOf(const std::string &key) { return inData(gameKey(key) && placed().ok() ? "mirror-" + key + ".json" : "mirror.json"); }

bool settlePlace(const std::string &game, const std::string &follow) {
  if (!gameKey(game) || !gameKey(follow) || testingKey(follow)) return false;
  if (!placed().ok()) {
    // what is in slots/ before the answer is only a copy an earlier try was stopped after: never a save played on
    for (auto k : KEYS) { remove(slot(k).c_str()); remove(inData(std::string("mirror-") + k + ".json").c_str()); }
    Bytes save;
    std::string last;
    if (exists(inData("daemons.sav")) && (!readFile(inData("daemons.sav"), save) || !writeFileAtomic(slot(game), save))) return false;
    if (readText(inData("mirror.json"), last)) writeTextAtomic(inData("mirror-" + game + ".json"), last);
  }
  return writeTextAtomic(inData("placed"), game + " " + follow + "\n");
}
