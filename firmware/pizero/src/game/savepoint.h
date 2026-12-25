// C-838: how far on a save is -- the game's own count of its saves, and its play time -- the companion's rule
// (server/src/game/mirror.ts, savePoint() and behind()), worded alike. A Gen 3 save is two slots of 14 sectors of 4 KiB,
// each sector with its section's id at 0xFF4 and the slot's count at 0xFFC; section 0 holds the play time.
#pragma once
#include <cstdint>
#include <cstddef>
#include <string>
#include <vector>

struct SavePoint { uint32_t count = 0, seconds = 0; bool ok = false; };

// the newest section 0, or null
inline const uint8_t *saveHead(const std::vector<uint8_t> &b) {
  const uint8_t *best = nullptr;
  uint32_t most = 0;
  for (size_t o = 0; o + 0x1000 <= b.size() && o < 28 * 0x1000; o += 0x1000) {
    const uint8_t *s = b.data() + o;
    auto u32 = [&](size_t at) { return uint32_t(s[at] | s[at + 1] << 8 | s[at + 2] << 16) | uint32_t(s[at + 3]) << 24; };
    if (u32(0xFF8) != 0x08012025 || (s[0xFF4] | s[0xFF5] << 8) != 0) continue;
    if (best && u32(0xFFC) < most) continue;
    best = s; most = u32(0xFFC);
  }
  return best;
}
inline SavePoint savePoint(const std::vector<uint8_t> &b) {
  const uint8_t *s = saveHead(b);
  if (!s) return {};
  const uint32_t count = uint32_t(s[0xFFC] | s[0xFFD] << 8 | s[0xFFE] << 16) | uint32_t(s[0xFFF]) << 24;
  return { count, uint32_t(s[0x0E] | s[0x0F] << 8) * 3600 + s[0x10] * 60u + s[0x11], true };
}
// C-837: which adventure a save is of (whose(), mirror.ts): the trainer's name, to its end, and both halves of the ID
inline std::string whose(const std::vector<uint8_t> &b) {
  const uint8_t *s = saveHead(b);
  if (!s) return "";
  std::string w;
  for (int i = 0; i < 7 && s[i] != 0xFF; i++) w += char(s[i]);
  return w + "/" + std::string((const char *)s + 0x0A, 4);
}
inline bool alike(const std::vector<uint8_t> &a, const std::vector<uint8_t> &b) { const std::string w = whose(a); return !w.empty() && w == whose(b); }
inline bool behind(const SavePoint &a, const SavePoint &b) { return a.ok && b.ok && (a.count < b.count || a.seconds < b.seconds); }
