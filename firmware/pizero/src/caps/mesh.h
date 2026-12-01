#pragma once
// C-446: THE MESH on the Cardputer Zero, through M5Stack's Cap LoRa-1262 -- C-72's frames, so the Zero hears and is heard
// by the user's other boards (the T-Watch, the T-Deck, the Cardputer ADV with the same cap): NEARBY (who is near, a wave
// or a word to one of them) and CALL OUT (who is there? every board that hears it beacons back). esp32/src/lora.cpp is
// the other side and the frame's reference:
//
//     'D' 'A'  kind  hops  FROM(4)  SPECIES(2)  ID(2)  TO(4)  NAME(10)  TEXT(0..80)
//
// FROM is this device's tag for the hour (the one SAY's broadcasts carry), told to the hub so it knows the tag is ours.
// It runs only while the MESH page is open: listening throughout, a beacon every two minutes while a daemon is carried,
// a frame passed on once with a hop fewer (two at most), and a CALL answered with a beacon a moment later.
//
// It transmits only where caps::mayTransmit(915) says -- the 868/915 antenna said to be on the cap -- at 915 MHz (868
// never), at 0 dBm unless asked otherwise and never above 10 dBm (the other boards' own power). docs/CAPS.md.
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace mesh {

// ---- the frame (pure: the tests read these) ----
enum Kind : uint8_t { BEACON = 1, WAVE = 2, SAY = 3, CALL = 4, ACT = 5, REPLY = 6, TABLE = 7, RELAY = 8 };
constexpr int HEAD = 26, TEXT_MAX = 80, FRAME_MAX = HEAD + TEXT_MAX, HOPS = 2;
constexpr int POWER_DEFAULT_DBM = 0, POWER_MAX_DBM = 10, POWER_MIN_DBM = -9;
constexpr double MHZ = 915.0;

struct Frame {
  uint8_t kind = BEACON, hops = HOPS;
  uint32_t from = 0, to = 0;    // to: a tag, or 0 for everyone
  uint16_t species = 0, id = 0;
  std::string name, text;       // name: the carried daemon's, ten letters at most; text: up to eighty
};

inline int pack(const Frame &f, uint8_t out[FRAME_MAX]) {
  int n = 0;
  out[n++] = 'D'; out[n++] = 'A'; out[n++] = f.kind; out[n++] = f.hops;
  for (int s = 24; s >= 0; s -= 8) out[n++] = (uint8_t)(f.from >> s);
  out[n++] = (uint8_t)(f.species >> 8); out[n++] = (uint8_t)f.species;
  out[n++] = (uint8_t)(f.id >> 8); out[n++] = (uint8_t)f.id;
  for (int s = 24; s >= 0; s -= 8) out[n++] = (uint8_t)(f.to >> s);
  for (int i = 0; i < 10; i++) out[n++] = i < (int)f.name.size() ? (uint8_t)f.name[i] : ' ';
  for (size_t i = 0; i < f.text.size() && i < (size_t)TEXT_MAX; i++) out[n++] = (uint8_t)f.text[i];
  return n;
}

// A frame heard: false when it is not a DAEMONS frame
inline bool parse(const uint8_t *b, int n, Frame &f) {
  if (n < HEAD || b[0] != 'D' || b[1] != 'A') return false;
  auto get32 = [](const uint8_t *p) { return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3]; };
  f = Frame{};
  f.kind = b[2]; f.hops = b[3];
  f.from = get32(b + 4);
  f.species = (uint16_t)(b[8] << 8 | b[9]);
  f.id = (uint16_t)(b[10] << 8 | b[11]);
  f.to = get32(b + 12);
  for (int i = 16; i < 26; i++) if (b[i] != ' ') f.name += (char)b[i];
  for (int i = HEAD; i < n && i < HEAD + TEXT_MAX; i++) f.text += (char)b[i];
  return true;
}

inline int clampPower(int dbm) { return dbm > POWER_MAX_DBM ? POWER_MAX_DBM : dbm < POWER_MIN_DBM ? POWER_MIN_DBM : dbm; }

// ---- the running mesh ----
struct Near {
  uint32_t tag = 0;
  int species = 0;
  std::string name;
  int relayed = 0;              // 0: heard directly; else how many boards passed it on
  int rssi = 0;
  long ageS = 0;                // seconds since heard
};

bool start();                   // the cap's chip found, its antenna path on, listening at 915 (pretend: two neighbours)
void stop();                    // the chip asleep and its lines let go (CAPS asks the header again after)
bool running();
std::string why();              // what stopped start() or the last send, in words (DRAFT)
std::string chipName();         // "SX1262 V2D 2D02", or "PRETEND"

// Every pass of the page: frames heard and passed on, the beacon when due. Returns a line when a wave or a word came
// for this daemon (or everyone), else "".
std::string tick();

std::vector<Near> nearby();     // the last ten minutes, newest first
std::string maySend();          // "" when a frame may go out now, else why not (DRAFT)
bool send(uint8_t kind, uint32_t to, const std::string &text);   // WAVE, SAY or CALL; false with why()
uint32_t tag();                 // this device's tag for the hour (0 with no daemon carried)
std::string selfName();         // the carried daemon's name, as the frame carries it

int power();                    // dBm
void setPower(int dbm);         // kept in mesh.conf
int others();                   // frames on the air that were not DAEMONS frames (dropped unread)
int broken();                   // frames whose CRC failed
int sent();                     // frames this device put on the air since start()

}  // namespace mesh
