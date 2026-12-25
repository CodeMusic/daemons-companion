// C-380: the mirror, as app/screens/game/Game.tsx keeps it (mirrorIn, mirrorOut), with the hub's own rule for which
// copy wins (server/src/game/mirror.ts). Nothing here writes the hub while the mode is Read or Off.
#include "../game/savepoint.h"   // C-838
#include "hub/mirror.h"

#include <ArduinoJson.h>

#include <algorithm>
#include <chrono>
#include <condition_variable>
#include <cstdlib>
#include <mutex>
#include <thread>

#include "game/rom.h"
#include "hub/http.h"
#include "hub/hub.h"
#include "paths.h"

namespace mirror {
static Mode current = ZERO_DEVICE ? Mode::Send : Mode::Read;
Mode mode() { return current; }
void setMode(Mode m) { current = m; }
const char *modeName(Mode m) { return m == Mode::Send ? "send" : m == Mode::Read ? "read" : "off"; }
Mode modeByName(const std::string &n, Mode otherwise) {
  return n == "send" ? Mode::Send : n == "read" ? Mode::Read : n == "off" ? Mode::Off : otherwise;
}

static std::string agreedPath() { return inData("mirror.json"); }
std::string agreed() {
  std::string t;
  if (!readText(agreedPath(), t)) return "";
  JsonDocument d;
  return deserializeJson(d, t) ? "" : std::string(d["sha1"] | "");
}
static void agree(const std::string &sha1) { writeTextAtomic(agreedPath(), "{\"sha1\":\"" + sha1 + "\"}\n"); }

// mirrorChoice (server/src/game/mirror.ts), worded alike: the same copy; the hub's taken while this device's has not
// moved since they agreed; C-384: ONLY this device moved (a game saved while the hub was away, the hub's copy still the
// one they agreed) is "keep" -- this device's goes out -- never read as both moved, which set the newer save aside for
// the older; both moved -- the truth's.
static std::string choose(const std::string &theirs, const std::string &mine, const std::string &last, const std::string &truth) {
  if (theirs == mine) return "same";
  if (mine.empty() || mine == last) return "take";
  if (!last.empty() && theirs == last) return "keep";
  return truth == "device" ? "keep" : "replace";
}

static std::string errorOf(const Reply &r) {
  JsonDocument d;
  if (!r.body.empty() && !deserializeJson(d, (const char *)r.body.data(), r.body.size()) && d["error"].is<const char *>())
    return d["error"].as<const char *>();
  return !r.error.empty() ? r.error : "the hub said " + std::to_string(r.status);   // DRAFT
}

In pull(const Bytes &mine) {
  In in;
  if (current == Mode::Off) { in.why = "the mirror is off here"; return in; }   // DRAFT
  if (!hub::paired()) { in.why = "not paired with a hub"; return in; }   // DRAFT
  Reply r = hub::get("/api/save/mirror", 8000);
  if (r.status == 404) { in.why = "the hub keeps no mirror yet"; return in; }   // DRAFT
  if (!r.ok()) { in.why = "the hub is away: " + errorOf(r); return in; }   // DRAFT
  JsonDocument d;
  if (deserializeJson(d, (const char *)r.body.data(), r.body.size()) || !d["b64"].is<const char *>()) {
    in.why = "the hub's copy did not read";   // DRAFT
    return in;
  }
  Bytes theirs;
  if (!unbase64(d["b64"].as<const char *>(), theirs) || sha1Hex(theirs) != std::string(d["sha1"] | "")) {
    in.why = "the hub's copy came down damaged";   // DRAFT
    return in;
  }
  const std::string theirId = sha1Hex(theirs), mineId = mine.empty() ? "" : sha1Hex(mine), last = agreed();
  in.choice = choose(theirId, mineId, last, d["truth"] | "device");   // an older hub sends no truth: the device's, as it was
  if (in.choice == "same") { agree(theirId); in.why = "in step with the hub"; return in; }   // DRAFT
  if (in.choice == "keep") {
    in.why = theirId == last ? "this device's save is newer: it goes to the hub" : "this device's save is the truth: it goes to the hub";   // DRAFT
    return in;
  }
  if (in.choice == "replace" && behind(savePoint(theirs), savePoint(mine))) {   // C-838: the hub's would take play away
    in.choice = "keep";
    in.why = "this device's save is further on than the hub's, so it stays: choose between them in GAME on a phone";   // DRAFT
    return in;
  }
  if (in.choice == "replace") {
    // C-365: both moved and the hub's is the truth -- this device's own goes into the hub's trail first (C-364), and only
    // once it is safely there is it replaced. Read only, nothing is written there: the copy here is a preview's
    if (current == Mode::Send) {
      const std::string aside = "{\"b64\":\"" + base64(mine) + "\",\"note\":\"this device's own, replaced by the companion's\"}";
      Reply h = hub::call("POST", "/api/saves/history", &aside, 15000);
      if (!h.ok()) { in.choice = ""; in.why = "this device's save could not be set aside first, so it stays: " + errorOf(h); return in; }   // DRAFT
    }
    in.why = "both moved: the hub's is the truth, and this device's own is kept in its trail";   // DRAFT
  } else {
    in.why = "took the hub's copy";   // DRAFT
  }
  in.took = true;
  in.save = std::move(theirs);
  agree(theirId);
  return in;
}

Out push(const Bytes &save) {
  Out out;
  if (current != Mode::Send) { out.why = current == Mode::Read ? "read only here: kept on this device" : "the mirror is off here"; return out; }   // DRAFT
  if (!hub::paired()) { out.why = "not paired: kept on this device"; return out; }   // DRAFT
  const std::string id = sha1Hex(save), last = agreed();
  if (id == last) { out.sent = true; out.why = "the hub already holds it"; return out; }   // DRAFT
  std::string body = "{\"b64\":\"" + base64(save) + "\"";
  if (!last.empty()) body += ",\"base\":\"" + last + "\"";
  body += "}";
  Reply r = hub::call("POST", "/api/save/mirror", &body, 15000);
  if (r.ok()) {
    JsonDocument d;
    std::string s = !deserializeJson(d, (const char *)r.body.data(), r.body.size()) ? std::string(d["sha1"] | "") : "";
    agree(s.empty() ? id : s);
    out.sent = true;
    out.why = "the hub holds it";   // DRAFT
    return out;
  }
  out.why = errorOf(r);
  // "another game": a new game begun here never takes the hub's place (C-215); "moved on": a SYNC wrote the hub's copy
  // while this one was on its way -- the next pull settles it
  out.otherGame = r.status == 409 && out.why.find("another game") != std::string::npos;
  // C-215: told once to keep this other game on the hub as a save of its own, each save of it goes there
  if (out.otherGame && keeping()) {
    Out k = keepThere(save);
    if (k.kept) { k.otherGame = true; return k; }
  }
  if (out.otherGame && !keeping()) writeTextAtomic(inData("offer.json"), "{\"offer\":true}\n");   // asked at HOME, even after a restart
  return out;
}

// ---- C-215: another game's save, kept on the hub as a save of its own -------------------------------------------------
static std::string keptPath() { return inData("kept.json"); }
bool keeping() {
  std::string t;
  if (!readText(keptPath(), t)) return false;
  JsonDocument d;
  return !deserializeJson(d, t) && (d["keep"] | false);
}
void keepHere(bool on) {
  writeTextAtomic(keptPath(), std::string("{\"keep\":") + (on ? "true" : "false") + "}\n");
  remove(inData("offer.json").c_str());
}
bool offered() { return exists(inData("offer.json")) && !keeping(); }
void notNow() { remove(inData("offer.json").c_str()); }   // asked again at the next refusal
Out keepThere(const Bytes &save) {
  Out out;
  if (current != Mode::Send) { out.why = "read only here: kept on this device"; return out; }   // DRAFT
  if (!hub::paired()) { out.why = "not paired: kept on this device"; return out; }   // DRAFT
  const std::string keep = "{\"b64\":\"" + base64(save) + "\",\"label\":\"This device's other game\"}";   // DRAFT, the app's words
  Reply r = hub::call("POST", "/api/saves/keep", &keep, 15000);
  if (!r.ok()) { out.why = errorOf(r); return out; }
  out.kept = true;
  out.why = "kept on the hub as a save of its own";   // DRAFT
  return out;
}

// ---- C-380: a SYNC asked on the device ---------------------------------------------------------------------------------
Synced syncNow(const Bytes &mine) {
  Synced s;
  if (current != Mode::Send) { s.why = current == Mode::Read ? "read only here: a SYNC writes the hub's save" : "the mirror is off here"; return s; }   // DRAFT
  if (!hub::paired()) { s.why = "not paired with a hub"; return s; }   // DRAFT
  // the save the game has made goes first, so the SYNC is written over it and nothing of it is lost
  for (int i = 0; i < 50 && pushing(); i++) std::this_thread::sleep_for(std::chrono::milliseconds(100));
  if (!mine.empty() && sha1Hex(mine) != agreed()) {
    Out o = push(mine);
    if (!o.sent) { s.why = o.otherGame ? "this game is not the one the hub follows" : "this device's save did not reach the hub: " + o.why; return s; }   // DRAFT
  }
  // only the game the hub follows (the app asks the same before it SYNCs)
  Reply p = hub::get("/api/profile", 8000);
  if (p.ok()) {
    JsonDocument d;
    if (!deserializeJson(d, (const char *)p.body.data(), p.body.size()) && d["thisGame"].is<bool>() && !d["thisGame"].as<bool>()) {
      s.why = "the hub follows another game";   // DRAFT
      return s;
    }
  }
  const std::string none = "{}";
  Reply r = hub::call("POST", "/api/sync", &none, 60000);
  if (!r.ok()) { s.why = "the SYNC did not run: " + errorOf(r); return s; }   // DRAFT
  JsonDocument d;
  if (!deserializeJson(d, (const char *)r.body.data(), r.body.size())) {
    s.arrived = d["arrivals"].size(); s.received = d["received"].size(); s.returned = d["returned"].size();
    s.player = d["player"] | "";
    for (JsonObject a : d["arrivals"].as<JsonArray>()) {
      Arrival x;
      x.kind = a["kind"] | ""; x.nickname = a["nickname"] | ""; x.where = a["where"] | ""; x.from = a["from"] | "";
      x.species = a["species"] | 0; x.slot = a["slot"] | -1; x.count = a["count"] | 0;
      s.arrivals.push_back(x);
    }
    for (JsonVariant w : d["refused"].as<JsonArray>()) if (w.is<const char *>()) s.refused.push_back(w.as<const char *>());
  }
  // C-397: a daemon SENT from the game goes into this device when it carries none -- as a device that asks and has none
  // takes one (carry.ts), but by name, so the board that happens to ask first in the next thirty seconds does not
  if (std::any_of(s.arrivals.begin(), s.arrivals.end(), [](const Arrival &a) { return a.kind == "sent"; })) {
    Reply dv = hub::get("/api/devices", 8000);
    JsonDocument dd;
    if (dv.ok() && !deserializeJson(dd, (const char *)dv.body.data(), dv.body.size())) {
      const std::string me = hub::deviceId();
      bool empty = true;
      for (JsonObject x : dd["devices"].as<JsonArray>())
        if (me == std::string(x["id"] | "") && !x["daemon"].isNull()) empty = false;
      for (const Arrival &a : s.arrivals) {
        if (!empty || a.kind != "sent") continue;
        for (JsonObject u : dd["unplaced"].as<JsonArray>()) {
          if ((u["slot"] | -2) != a.slot) continue;
          const std::string body = "{\"id\":\"" + me + "\",\"personality\":" + std::to_string(u["personality"].as<uint32_t>()) + "}";
          if (hub::call("POST", "/api/devices/carry", &body, 8000).ok()) { s.carried = a.nickname; empty = false; }
          break;
        }
      }
    }
    hub::refresh();   // the daemon this device carries, asked for at once
  }
  // and what it wrote, taken back into the game
  Bytes now = mine;
  if (now.empty()) readFile(savePath(), now);
  In in = pull(now);
  s.ok = true;
  s.took = in.took;
  s.save = std::move(in.save);
  s.why = in.took ? "synced: the hub's save is in the game" : in.choice == "same" ? "synced: nothing to change" : "synced; " + in.why;   // DRAFT
  return s;
}

// ---- the save on its way, on a thread of its own ----------------------------------------------------------------------
static std::mutex qlock;
static std::condition_variable qwake;
static Bytes waiting;
static bool haveWaiting, busy, quitting;
static Out lastResult;
static uint64_t lastSerial;
static std::thread sender;

static void sendLoop() {
  std::unique_lock<std::mutex> g(qlock);
  for (;;) {
    qwake.wait(g, [] { return haveWaiting || quitting; });
    if (!haveWaiting) return;
    Bytes s = std::move(waiting);
    haveWaiting = false;
    busy = true;
    g.unlock();
    Out o = push(s);
    g.lock();
    busy = false;
    lastResult = o;
    lastSerial++;
    qwake.notify_all();
  }
}

void pushLater(const Bytes &save) {
  std::lock_guard<std::mutex> g(qlock);
  waiting = save;
  haveWaiting = true;
  if (!sender.joinable()) sender = std::thread(sendLoop);
  qwake.notify_all();
}
bool pushing() { std::lock_guard<std::mutex> g(qlock); return busy || haveWaiting; }
Out lastOut(uint64_t &serial) { std::lock_guard<std::mutex> g(qlock); serial = lastSerial; return lastResult; }

void finish(int waitMs) {
  bool done;
  {
    std::unique_lock<std::mutex> g(qlock);
    done = qwake.wait_for(g, std::chrono::milliseconds(waitMs), [] { return !busy && !haveWaiting; });
    quitting = true;
    haveWaiting = false;   // what has not gone by now stays on the device: the next start's pull sees it is newer and sends it
  }
  qwake.notify_all();
  if (sender.joinable()) { if (done) sender.join(); else sender.detach(); }   // a send past the wait dies with the program
}
}  // namespace mirror
