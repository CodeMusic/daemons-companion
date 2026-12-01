// BRAIN: basal_ganglia (select) -- C-462: HANDS's match and its log (hands.h). The repertoire, the manifest and what
// each action does are hands_act.cpp, which knows the board; this half knows none, so it is checked on its own.
#include "hands.h"

#include <cctype>
#include <cstdio>
#include <ctime>
#include <set>
#include <sstream>

#include "paths.h"

namespace hands {

const char *gateName(Gate g) { return g == Gate::Go ? "go" : g == Gate::Ask ? "ask" : "no-go"; }

namespace {
std::vector<std::string> wordsOf(const std::string &s) {
  static const std::set<std::string> idle = { "the", "a", "an", "to", "please", "my", "me", "i", "want", "can", "you", "it", "of", "on", "and" };
  std::vector<std::string> out;
  std::string w;
  auto flush = [&] { if (!w.empty() && !idle.count(w)) out.push_back(w); w.clear(); };
  for (char c : s) {
    if (isalnum((unsigned char)c) || c == '-') w += (char)tolower((unsigned char)c);
    else flush();
  }
  flush();
  return out;
}
}  // namespace

Choice selectFrom(const std::string &asked, const std::vector<Action> &actions, const std::vector<std::string> &rooms) {
  const std::vector<std::string> said = wordsOf(asked);
  const std::set<std::string> heard(said.begin(), said.end());
  Choice best;
  for (const Action &a : actions) {
    int score = 0;
    for (const std::string &w : wordsOf(a.words)) score += heard.count(w);
    std::string arg;
    if (a.takesRoom) {   // a room by its own words, which counts for more than the verb
      int roomBest = 0;
      for (const std::string &r : rooms) {
        int m = 0;
        for (const std::string &w : wordsOf(r)) m += heard.count(w);
        if (m > roomBest) { roomBest = m; arg = r; }
      }
      if (!roomBest) continue;   // no room named: not this action
      score += 2 * roomBest;
    }
    if (score > best.score) { best.found = true; best.action = a; best.arg = arg; best.score = score; }
  }
  return best;
}

void log(const std::string &asked, const Choice &c, const std::string &outcome) {
  FILE *f = fopen(inData("hands.log").c_str(), "a");
  if (!f) return;
  char when[32];
  time_t t = time(nullptr);
  strftime(when, sizeof when, "%Y-%m-%dT%H:%M:%S", localtime(&t));
  auto flat = [](std::string s) { for (char &ch : s) if (ch == '\t' || ch == '\n') ch = ' '; return s; };
  fprintf(f, "%s\t%s\t%s\t%s\t%s\t%s\n", when, flat(asked).c_str(), c.found ? c.action.id.c_str() : "-",
          c.found ? gateName(c.action.gate) : "no-go", flat(c.arg).c_str(), flat(outcome).c_str());
  fclose(f);
}

}  // namespace hands
