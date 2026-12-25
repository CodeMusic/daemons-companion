// C-838: how far on a save is -- the game's own count of its saves, and its play time -- the companion's rule
// (server/src/game/mirror.ts, savePoint() and behind()), worded alike. A Gen 3 save is two slots of 14 sectors of 4 KiB,
// each sector with its section's id at 0xFF4 and the slot's count at 0xFFC; section 0 holds the play time.
#pragma once
#include <cstdint>
#include <cstddef>
#include <vector>

struct SavePoint { uint32_t count = 0, seconds = 0; bool ok = false; };

inline SavePoint savePoint(const std::vector<uint8_t> &b) {
  SavePoint best;
  for (size_t o = 0; o + 0x1000 <= b.size() && o < 28 * 0x1000; o += 0x1000) {
    const uint8_t *s = b.data() + o;
    auto u32 = [&](size_t at) { return uint32_t(s[at] | s[at + 1] << 8 | s[at + 2] << 16) | uint32_t(s[at + 3]) << 24; };
    if (u32(0xFF8) != 0x08012025 || (s[0xFF4] | s[0xFF5] << 8) != 0) continue;
    const uint32_t count = u32(0xFFC);
    if (best.ok && count < best.count) continue;
    best = { count, uint32_t(s[0x0E] | s[0x0F] << 8) * 3600 + s[0x10] * 60u + s[0x11], true };
  }
  return best;
}
inline bool behind(const SavePoint &a, const SavePoint &b) { return a.ok && b.ok && (a.count < b.count || a.seconds < b.seconds); }
