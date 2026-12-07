#pragma once
// C-705, C-736: the words a board hands its own voice, never the words it shows -- DAEMON respelled the way it is said,
// DAY-mon. server/src/machine/say.ts's sayable(), for the boards: a word that ends in daemon or daemons, its front kept
// (eudaemon), in capitals come out with one; daemonic left alone; respelled twice it is unchanged.
#include <string>

inline std::string sayable(const std::string &text) {
  auto low = [](char c) { return c >= 'A' && c <= 'Z' ? (char)(c + 32) : c; };
  auto inWord = [&](char c) { c = low(c); return (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_'; };
  std::string out;
  for (size_t i = 0; i < text.size();) {
    if (!inWord(text[i])) { out += text[i++]; continue; }
    size_t end = i;
    while (end < text.size() && inWord(text[end])) end++;
    std::string w = text.substr(i, end - i), l = w;
    for (char &c : l) c = low(c);
    const size_t s = !l.empty() && l.back() == 's' ? 1 : 0;
    if (l.size() >= 6 + s && l.compare(l.size() - 6 - s, 6, "daemon") == 0) {
      l.replace(l.size() - 6 - s, 6, "daymon");
      if (w[0] != low(w[0])) l[0] = w[0];
      w = l;
    }
    out += w;
    i = end;
  }
  return out;
}
