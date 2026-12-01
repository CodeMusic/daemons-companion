// C-446: THE MESH on the Cardputer Zero -- see mesh.h. The ESP32 boards' lora.cpp is followed step for step: the same
// frame, the same flood (once, a hop fewer, after a moment), the same answer to a CALL (a beacon a moment later), the
// same once-an-hour report of a daemon heard. Every word DRAFT.
#include "caps/mesh.h"

#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <cstdio>
#include <ctime>
#include <deque>
#include <future>
#include <random>

#include "caps/cap.h"
#include "caps/sx1262.h"
#include "game/hash.h"
#include "hub/hub.h"
#include "paths.h"

namespace mesh {
namespace {
using Clock = std::chrono::steady_clock;
const long BEACON_EVERY_MS = 120000, NEARBY_FOR_MS = 600000, HOUR_MS = 3600000;
const int NEARBY_MAX = 12;

struct Seen { uint32_t tag; int species; std::string name; int relayed; int rssi; Clock::time_point at; };

bool on = false, pretendOn = false;
std::string whyNot, chipWords;
sx1262::Chip chip;
std::vector<Seen> near;
std::deque<uint64_t> seen;                          // FROM+ID heard or sent: never twice
std::deque<std::pair<uint32_t, Clock::time_point>> reported;   // tags told to the hub this hour
uint8_t pending[FRAME_MAX]; int pendingN = 0; Clock::time_point pendingAt;
Clock::time_point beaconAt, started;
bool beaconDue = true;
uint16_t ourId = 0;
int nOthers = 0, nBroken = 0, nSent = 0;
int powerDbm = POWER_DEFAULT_DBM;
bool powerRead = false;

// what the hub says is carried, asked once a second (a HubView is a copy)
struct Self { bool carrying = false; int species = 0; std::string name; Clock::time_point at; bool asked = false; } self;
std::string hourKey;
uint32_t hourTag = 0;
std::string toldTag;                                // the tag the hub was last told is ours

std::vector<std::future<void>> posts;               // to the hub, in the background; none waited on

long msSince(Clock::time_point t) { return (long)std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now() - t).count(); }
std::string hex8(uint32_t v) { char b[9]; snprintf(b, sizeof b, "%08x", v); return b; }

void post(const std::string &path, const std::string &json) {
  for (size_t i = 0; i < posts.size();)
    if (posts[i].wait_for(std::chrono::seconds(0)) == std::future_status::ready) posts.erase(posts.begin() + (long)i);
    else i++;
  if (posts.size() > 8) return;                     // the hub is away: what is heard is not queued without end
  posts.push_back(std::async(std::launch::async, [path, json] { hub::post(path, json); }));
}

void readPower() {
  if (powerRead) return;
  powerRead = true;
  std::string t;
  if (!readText(inConfig("mesh.conf"), t)) return;
  size_t at = t.find("power =");
  if (at != std::string::npos) powerDbm = clampPower(atoi(t.c_str() + at + 7));
}

void refreshSelf() {
  if (self.asked && msSince(self.at) < 1000) return;
  self.asked = true;
  self.at = Clock::now();
  if (pretendOn && hub::address().empty()) { self.carrying = true; self.species = 1; self.name = "ZERO"; return; }   // DRAFT
  HubView v = hub::view();
  self.carrying = v.carrying && v.species > 0;
  self.species = v.species;
  std::string n = v.nickname.empty() ? v.name : v.nickname;
  for (auto &c : n) c = (char)toupper((unsigned char)c);
  self.name = n.substr(0, 10);
}

// the tag for the hour, as SAY's broadcasts make it (pages/say.cpp): the device id and the hour, hashed
uint32_t computeTag() {
  char hour[16];
  time_t t = time(nullptr);
  strftime(hour, sizeof hour, "%Y%m%d%H", gmtime(&t));
  if (hourKey != hour) {
    hourKey = hour;
    const std::string s = hub::deviceId() + hour;
    hourTag = (uint32_t)strtoul(sha1Hex((const uint8_t *)s.data(), s.size()).substr(0, 8).c_str(), nullptr, 16);
    if (!hourTag) hourTag = 1;
  }
  return hourTag;
}

void remember(const Frame &f, int relayed, int rssi) {
  size_t i = 0;
  for (; i < near.size(); i++) if (near[i].tag == f.from) break;
  if (i == near.size()) {
    if (near.size() == (size_t)NEARBY_MAX) {
      size_t old = 0;
      for (size_t k = 1; k < near.size(); k++) if (near[k].at < near[old].at) old = k;
      near.erase(near.begin() + (long)old);
    }
    near.push_back({ f.from, f.species, f.name, relayed, rssi, Clock::now() });
  } else {
    near[i].relayed = std::min(near[i].relayed, relayed);   // heard directly once: nearer than a relay says
    near[i].species = f.species; near[i].name = f.name; near[i].rssi = rssi; near[i].at = Clock::now();
  }
  // once per tag per hour, to the hub: a daemon met over LoRa, and how many boards passed it on
  while (!reported.empty() && msSince(reported.front().second) > HOUR_MS) reported.pop_front();
  for (auto &r : reported) if (r.first == f.from) return;
  reported.push_back({ f.from, Clock::now() });
  if (reported.size() > 64) reported.pop_front();
  if (!pretendOn && f.species > 0)
    post("/api/device/met", "{\"species\":\"" + std::to_string(f.species) + "\",\"peer\":\"" + hex8(f.from) +
                            "\",\"how\":\"lora\",\"hops\":" + std::to_string(relayed) + "}");
}

std::string take(const Frame &f, int rssi) {
  const uint32_t me = tag();
  if (!f.from || f.from == me) return "";
  const uint64_t key = (uint64_t)f.from << 16 | f.id;
  for (auto s : seen) if (s == key) return "";
  seen.push_back(key);
  if (seen.size() > 32) seen.pop_front();
  const int relayed = f.kind == TABLE ? 0 : HOPS - std::min<int>(f.hops, HOPS);
  remember(f, relayed, rssi);
  std::string line;
  const bool forMe = f.to == 0 || f.to == me;
  if (f.kind == WAVE && forMe) line = f.name + " WAVES";                                  // DRAFT
  if (f.kind == SAY && forMe) line = f.name + ": " + f.text;
  // the mesh: on it goes, once, a moment later, one hop fewer (a TABLE never: it goes with none)
  if (f.hops > 0 && !pendingN) {
    Frame g = f;
    g.hops = (uint8_t)(f.hops - 1);
    pendingN = pack(g, pending);
    pendingAt = Clock::now() + std::chrono::milliseconds(300 + std::rand() % 900);
  }
  // a CALL: this daemon's beacon in answer, a moment later
  if (f.kind == CALL) { beaconAt = Clock::now() + std::chrono::milliseconds(200 + std::rand() % 1300); beaconDue = true; }
  return line;
}

bool air(const uint8_t *b, int n) {
  if (pretendOn) { nSent++; return true; }
  if (!chip.send(b, n, power())) { whyNot = "not sent: " + chip.why; return false; }   // DRAFT
  nSent++;
  return true;
}

void pretendNeighbours() {
  Frame a; a.kind = BEACON; a.from = 0x2a41c0de; a.species = 4; a.id = 1; a.hops = HOPS; a.name = "NEIGHBOUR";   // DRAFT
  Frame b; b.kind = BEACON; b.from = 0x7c12beef; b.species = 7; b.id = 1; b.hops = HOPS - 1; b.name = "FAR ONE";   // DRAFT
  take(a, -61);
  take(b, -97);
}
}  // namespace

bool start() {
  stop();
  readPower();
  whyNot.clear();
  nOthers = nBroken = nSent = 0;
  near.clear(); seen.clear(); pendingN = 0;
  self.asked = false;
  beaconDue = true;
  beaconAt = started = Clock::now();
  const caps::Found &f = caps::found();
  if (f.kind != caps::Kind::Lora1262) { whyNot = "no LoRa-1262 on the header"; return false; }   // DRAFT
  if (f.pretend) {
    pretendOn = on = true;
    chipWords = "PRETEND";                                                                           // DRAFT
    pretendNeighbours();
    return true;
  }
  std::string name;
  if (!chip.find(sx1262::CAP_LORA1262, name, false)) { whyNot = "the chip: " + chip.why; chip.close(); return false; }   // DRAFT
  if (!caps::loraAntennaOn()) { whyNot = "its antenna switch (0x43) did not answer"; chip.close(); return false; }   // DRAFT
  if (!chip.listen(MHZ)) { whyNot = "listening: " + chip.why; chip.close(); return false; }                          // DRAFT
  chipWords = name;
  on = true;
  return true;
}

void stop() {
  if (on && !pretendOn) chip.close();
  on = pretendOn = false;
}
bool running() { return on; }
std::string why() { return whyNot; }
std::string chipName() { return chipWords; }

std::string tick() {
  if (!on) return "";
  refreshSelf();
  std::string line;
  if (!pretendOn) {
    sx1262::Heard h;
    for (int i = 0; i < 8 && chip.heard(h); i++) {
      if (!h.crcOk) { nBroken++; continue; }
      Frame f;
      if (!h.kind || !parse(h.frame, h.len, f)) { nOthers++; continue; }   // not ours: counted, never read
      std::string l = take(f, h.rssi);
      if (!l.empty()) line = l;
    }
  }
  // the hub told this hour's tag is ours, so a board that hears it does not count the Zero a stranger
  if (self.carrying && !pretendOn) {
    const std::string t = hex8(tag());
    if (t != toldTag) { toldTag = t; post("/api/device/beacon", "{\"peer\":\"" + t + "\"}"); }
  }
  const bool may = maySend().empty();
  if (pendingN && Clock::now() >= pendingAt) {
    if (may) air(pending, pendingN);
    pendingN = 0;
  }
  if (may && (beaconDue ? Clock::now() >= beaconAt : msSince(beaconAt) > BEACON_EVERY_MS)) {
    beaconDue = false;
    beaconAt = Clock::now();
    send(BEACON, 0, "");
  }
  return line;
}

std::vector<Near> nearby() {
  std::vector<Near> out;
  for (auto &s : near) {
    long age = msSince(s.at);
    if (age < NEARBY_FOR_MS) out.push_back({ s.tag, s.species, s.name, s.relayed, s.rssi, age / 1000 });
  }
  std::sort(out.begin(), out.end(), [](const Near &a, const Near &b) { return a.ageS < b.ageS; });
  return out;
}

std::string maySend() {
  if (!on) return whyNot.empty() ? "THE MESH is not running" : whyNot;                              // DRAFT
  refreshSelf();
  if (!caps::mayTransmit(caps::Band::B915)) return "listening only: no 868/915 antenna said (CAPS)";   // DRAFT
  if (!self.carrying) return "listening only: no daemon is carried here";                          // DRAFT
  return "";
}

bool send(uint8_t kind, uint32_t to, const std::string &text) {
  std::string no = maySend();
  if (!no.empty()) { whyNot = no; return false; }
  if (!ourId) ourId = (uint16_t)(std::random_device{}() | 1);
  Frame f;
  f.kind = kind; f.hops = HOPS; f.from = tag(); f.to = to; f.species = (uint16_t)self.species; f.id = ++ourId;
  f.name = self.name; f.text = text.substr(0, TEXT_MAX);
  uint8_t b[FRAME_MAX];
  const int n = pack(f, b);
  seen.push_back((uint64_t)f.from << 16 | f.id);    // never pass on our own echo
  if (seen.size() > 32) seen.pop_front();
  if (!air(b, n)) return false;
  if (pretendOn && kind == CALL) {                  // pretend: the two neighbours answer
    for (auto &s : near) s.at = Clock::now();
  }
  return true;
}

uint32_t tag() { return computeTag(); }
std::string selfName() { refreshSelf(); return self.name; }
int power() { readPower(); return powerDbm; }
void setPower(int dbm) {
  readPower();
  powerDbm = clampPower(dbm);
  writeTextAtomic(inConfig("mesh.conf"), "# C-446: THE MESH's power on the Cap LoRa-1262, dBm (-9 to 10)\npower = " +
                                         std::to_string(powerDbm) + "\n");
}
int others() { return nOthers; }
int broken() { return nBroken; }
int sent() { return nSent; }

}  // namespace mesh
