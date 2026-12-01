#pragma once
// BRAIN: basal_ganglia (repertoire, select, act, stop) -- C-462: HANDS, the daemon acts on this device by named actions
// (docs/ZEROKIT.md 5, docs/BRAIN.md 5.7, docs/OS.md 5). The user's choice, 2026-11-21: each device publishes a manifest
// of named actions; a harmless one goes at once, one that spends, sends, deletes or moves anything only after a yes on
// this device's own screen; nothing outside the manifest, and no shell; every call, done or refused, is logged.
//
// What chooses the action is not here: the hub's mind is handed the manifest as tools (`daemons-zero --hands`), and its
// answer names one by id. Until it does, `select` is the low road's crudest form: the words of what was asked, matched
// against each action's own words. Either way the device checks the id and its class here before anything happens --
// nothing a model wrote reaches a driver. Every word a person reads is DRAFT.
#include <string>
#include <vector>

namespace hands {

enum class Gate { Go, Ask, NoGo };   // the direct pathway, a yes first, the indirect (BRAIN.md 5.7)

struct Action {
  std::string id;       // "volume.up", "room.open"
  std::string about;    // one line, for the manifest and the screen
  Gate gate = Gate::NoGo;
  std::string words;    // the words it answers to, space-separated (the low road's match)
  bool takesRoom = false;   // its argument is one of ROOMS's names
};

struct Choice {
  bool found = false;               // false: no hand for it (no-go)
  Action action{};                  // a copy: the repertoire is made afresh each time it is asked for
  std::string arg;                  // a room's name, where it takes one
  int score = 0;
};

const std::vector<Action> &repertoire();                       // this device's actions, as they stand now
bool byId(const std::string &id, Action &out);
std::string manifestJson();                                    // for the hub's mind: id, about, gate, argument
Choice select(const std::string &asked);                       // the words matched; no action when nothing matches
Choice selectFrom(const std::string &asked, const std::vector<Action> &actions, const std::vector<std::string> &rooms);
std::string act(const Choice &c);                              // runs it; what happened, in words
void stop();                                                   // the hyperdirect pathway: nothing waiting runs
int epoch();                                                   // moves on at every stop: an ask made before it is dropped
void log(const std::string &asked, const Choice &c, const std::string &outcome);   // every call, kept on the device
const char *gateName(Gate g);

}  // namespace hands
