#include <WiFi.h>
#include <map>
#include <deque>
#include <vector>
#include <HTTPClient.h>
#include <ESPmDNS.h>
#include <NetworkClientSecure.h>
#include <Preferences.h>
#include <M5Unified.h>   // C-104: its battery, for the site
#include <mbedtls/base64.h>
#include <esp_heap_caps.h>
#include "net.h"
#include "store.h"
#include "../../common/relay_ca.h"   // one copy for every board and the Tab5
#include "sound.h"

NetStatus net;
static SemaphoreHandle_t statusLock = xSemaphoreCreateMutex();   // made before setup(): the screen may ask at once
static void lockStatus() { xSemaphoreTake(statusLock, portMAX_DELAY); }
static void unlockStatus() { xSemaphoreGive(statusLock); }
void netSay(const String &m) { lockStatus(); net.message = m; unlockStatus(); }
String netMessage() { lockStatus(); String m = net.message; unlockStatus(); return m; }
String netNetworkName() { lockStatus(); String n = net.network; unlockStatus(); return n; }

std::atomic<uint32_t> keptChanged{0};
std::atomic<uint32_t> keptMask{0};
static void changed(uint32_t what) { keptMask |= what; keptChanged++; }
static uint32_t sumOf(const String &s, int skipFrom = -1, int skipTo = -1) {   // FNV-1a, a range left out
  uint32_t sum = 2166136261u;
  for (int i = 0; i < (int)s.length(); i++) if (i < skipFrom || i > skipTo) sum = (sum ^ (uint8_t)s[i]) * 16777619u;
  return sum;
}
static uint32_t bitFor(const char *name) {
  if (!strcmp(name, "notebook") || !strcmp(name, "marks") || !strcmp(name, "regions") || !strcmp(name, "progress") ||
      !strcmp(name, "groves") || !strcmp(name, "school") || !strcmp(name, "guide") || !strcmp(name, "subtle") ||
      !strcmp(name, "hermetic") || !strcmp(name, "manual") || !strcmp(name, "textbook") || !strcmp(name, "shares") || !strcmp(name, "dreams") || !strcmp(name, "shadow") || !strcmp(name, "origin")) return K_PROFILE;
  if (!strcmp(name, "spell") || !strcmp(name, "tending") || !strcmp(name, "balance") || !strcmp(name, "mentions")) return K_TODAY;   // C-137   // C-145: the LIBRARY's GUIDE; T-423: THE SUBTLE LAYER; C-238, C-233
  if (!strcmp(name, "broadcasts") || !strcmp(name, "acts")) return K_STATE;
  if (!strcmp(name, "home")) return K_HOME;                                    // C-139: the HOME page's own   // C-134: the DAEMON page's NEARBY   // C-131, C-137: PROFILE's and SCHOOL's   // C-131: both are the PROFILE page's
  static const char *N[] = { "today", "goals", "party", "profile", "devices", "state", "index" };
  for (int i = 0; i < 7; i++) if (!strcmp(name, N[i])) return 1u << i;
  return 0;
}
static String netNetworks[16]; static int netNetworkCount = 0;   // the last scan's, under statusLock
int netNetworksNear(String out[16]) {
  lockStatus(); int n = netNetworkCount; for (int i = 0; i < n; i++) out[i] = netNetworks[i]; unlockStatus();
  return n;
}

static String server, token, relay, ssids[5], passes[5];
static int known = 0;
// C-93: the networks every device shares -- what this Tab5 learned that the companion has not heard yet ('\n' between
// names), and the shared list's revision it last took
static String freshNets; static long netsRev = -1; static bool netsDue = false;
static uint32_t awayAt = 0;                       // the relay answered when home did not: keep to it a minute
static const uint32_t AWAY_MS = 60000;

// ---- what the screen asks for, done on the network task --------------------------------------------------------------
enum Job { NONE, JOIN, SCAN, PAIR, SYNC, GAME, SPEAK };
static volatile Job job = NONE;
static String jobA, jobB;
static SemaphoreHandle_t jobLock;
static void ask(Job j, const String &a = "", const String &b = "") {
  xSemaphoreTake(jobLock, portMAX_DELAY); jobA = a; jobB = b; job = j; xSemaphoreGive(jobLock);
}
void netJoin(const String &s, const String &p) { ask(JOIN, s, p); }
void netScan() { ask(SCAN); }
void netPair(const String &srv, const String &code) { ask(PAIR, srv, code); }
void netSyncNow() { ask(SYNC); }
static std::atomic<bool> forgetDue{false};
void netDownloadAll() { forgetDue = true; ask(SYNC); }
// C-238 (the user, 2026-10-29: "same as the app, but with preview setting"): the books a save has not found yet, shown as
// a PREVIEW, as the app's preview does -- kept on the Tab5; nothing counts as found
bool netPreview() { Preferences p; p.begin("tab5", true); bool on = p.getBool("preview", false); p.end(); return on; }
void netSetPreview(bool on) { Preferences p; p.begin("tab5", false); p.putBool("preview", on); p.end(); ask(SYNC); }   // C-177: every tag forgotten, so every answer comes whole
void netGameSync() { ask(GAME); }
std::atomic<int> netVoice{V_QUIET};
static std::atomic<uint32_t> voiceGen{0};          // a stop moves it on: a voice made for an older one is dropped
void netHush() { voiceGen++; soundVoiceStop(); netVoice = V_QUIET; }
void netSpeak(int species) { netHush(); netVoice = V_MAKING; ask(SPEAK, String(species)); }
String serverAddress() { return server; }
String relayAddress() { return relay; }

const String &deviceId() {
  static String id;
  if (!id.length()) {
    uint64_t mac = ESP.getEfuseMac();
    char tail[7]; snprintf(tail, sizeof tail, "%02x%02x%02x", (uint8_t)(mac >> 24), (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
    id = String("m5-tab5-") + tail;
  }
  return id;
}

static void load() {
  Preferences p; p.begin("tab5", true);
  server = p.getString("server", ""); token = p.getString("token", ""); relay = p.getString("relay", "");
  known = min((int)p.getUChar("known", 0), 5);
  freshNets = p.getString("fresh", ""); netsRev = p.getLong("netsRev", -1);
  for (int i = 0; i < known; i++) { ssids[i] = p.getString(("s" + String(i)).c_str(), ""); passes[i] = p.getString(("p" + String(i)).c_str(), ""); }
  p.end();
}
static void save() {
  Preferences p; p.begin("tab5", false);
  p.putString("server", server); p.putString("token", token); p.putString("relay", relay);
  p.putUChar("known", known); p.putString("fresh", freshNets); p.putLong("netsRev", netsRev);
  for (int i = 0; i < known; i++) { p.putString(("s" + String(i)).c_str(), ssids[i]); p.putString(("p" + String(i)).c_str(), passes[i]); }
  p.end();
}

// ---- one request: home first, then the relay (C-56's envelope, the phone's key) ---------------------------------------
// The Tab5 names itself as a device with ?device= on the device's own routes -- the relay passes no other header.
static String withDevice(const String &path) {
  if (!path.startsWith("/api/device/")) return path;
  return path + (path.indexOf('?') < 0 ? "?" : "&") + "device=" + deviceId();
}

static String relayRequest(const char *method, const String &path, const String &body, int &code) {
  NetworkClientSecure tls;
  tls.setCACert(RELAY_CA);
  HTTPClient h;
  h.setTimeout(30000);
  code = -1;
  if (!h.begin(tls, relay)) return "";
  h.addHeader("authorization", "Bearer " + token);
  h.addHeader("content-type", "application/json");
  String env = String("{\"method\":\"") + method + "\",\"path\":\"" + path + "\"";
  if (!strcmp(method, "POST")) env += ",\"body\":" + (body.length() ? body : String("{}"));
  code = h.POST(env + "}");
  String out = code > 0 ? h.getString() : "";
  h.end();
  return out;
}

// A companion paired by its computer's own name (M2cBook.local, which the site's PAIR card now offers) is found wherever
// that computer is: the name is asked of the network (mDNS) and the answer kept ten minutes, or until a request fails.
// An address stays as it is. Seen 2026-10-17: a phone paired by address at home lost the companion at another house.
static String namedIp, namedHost; static uint32_t namedAt = 0;
static String reachable(const String &base) {
  int s = base.indexOf("://"), h0 = s < 0 ? 0 : s + 3, h1 = base.indexOf(':', h0);
  if (h1 < 0) h1 = base.indexOf('/', h0);
  if (h1 < 0) h1 = base.length();
  String host = base.substring(h0, h1);
  if (!host.endsWith(".local")) return base;
  if (host != namedHost || !namedIp.length() || millis() - namedAt > 600000) {
    static bool started = false;
    if (!started) started = MDNS.begin(deviceId().c_str());
    IPAddress ip = MDNS.queryHost(host.substring(0, host.length() - 6), 2000);
    if ((uint32_t)ip == 0) return base;
    namedHost = host; namedIp = ip.toString(); namedAt = millis();
  }
  return base.substring(0, h0) + namedIp + base.substring(h1);
}

// C-177: `tag` is the ETag of what is kept; the companion answers 304 and no body when it is still its answer, and
// `tagOut` takes the new one. Only from the companion itself -- the relay brings the whole answer.
static String request(const char *method, const String &rawPath, const String &body, int &code,
                      const String &tag = String(), String *tagOut = nullptr) {
  code = -1;
  if (WiFi.status() != WL_CONNECTED) return "";
  String path = withDevice(rawPath), out;
  bool away = awayAt && millis() - awayAt < AWAY_MS;
  if (server.length() && !away) {
    HTTPClient h;
    h.setConnectTimeout(relay.length() ? 1500 : 4000);
    h.setTimeout(30000);
    h.begin(reachable(server) + path);
    if (token.length()) h.addHeader("authorization", "Bearer " + token);
    h.addHeader("x-device", deviceId());
    if (tag.length()) h.addHeader("if-none-match", tag);
    const char *keys[] = { "etag" }; h.collectHeaders(keys, 1);
    if (!strcmp(method, "POST")) { h.addHeader("content-type", "application/json"); code = h.POST(body.length() ? body : "{}"); }
    else code = h.GET();
    out = code > 0 && code != 304 ? h.getString() : "";
    if (tagOut) *tagOut = code == 200 || code == 304 ? h.header("etag") : String();
    h.end();
    if (code > 0) { awayAt = 0; net.home = true; net.away = false; }
    else namedAt = 0;                              // a name answered elsewhere now: ask again next time
  }
  if (code < 0 && relay.startsWith("https://") && token.length()) {
    out = relayRequest(method, path, body, code);
    awayAt = code > 0 ? millis() : 0;
    net.home = false; net.away = code > 0;
  }
  if (code < 0) { net.home = net.away = false; }
  return out;
}

// ---- C-158, C-160: the answer an open overlay watches (net.h) --------------------------------------------------------
static SemaphoreHandle_t watchLock = xSemaphoreCreateMutex();
static String watchPath, watchBody;
static std::atomic<bool> watchDue{false};
std::atomic<uint32_t> watchRev{0};
void netWatch(const String &path) {
  xSemaphoreTake(watchLock, portMAX_DELAY); bool moved = path != watchPath; watchPath = path; if (moved) watchBody = ""; xSemaphoreGive(watchLock);
  watchDue = path.length() > 0;
  if (moved) watchRev++;
}
String netWatched() { xSemaphoreTake(watchLock, portMAX_DELAY); String b = watchBody; xSemaphoreGive(watchLock); return b; }

// ---- C-139: HOME -- Home Assistant, through the companion (server/src/devices/home.ts) ----------------------------------------
// A tap waits in RAM for this task, which sends it before anything else -- between any two downloads -- and NEVER keeps it
// for later: the outbox (C-87) is for the companion's own records, and a light switched or a kettle started hours late is
// wrong. One that cannot go, or has waited too long behind a download, puts the thing back as it was shown and says so on it.
struct HomeJob { bool ask; String a, b, before; uint32_t at; };   // a tap (a: the thing's id, b: the action), or an ask (a)
static std::deque<HomeJob> homeJobs;
static SemaphoreHandle_t homeLock;
static std::atomic<bool> homeOpen{false}, homeDue{false};
static String homeAsked, homeAnswer, homeConversation;
static uint32_t homeSum = 0;                       // the view last kept; 0 once a tap changed it, so the next is kept anyway
static const uint32_t HOME_STALE_MS = 20000;       // a tap that has waited longer is not sent

void netHomeWatch(bool open) { if (open && !homeOpen) homeDue = true; homeOpen = open; }
static void homePush(const HomeJob &j) { xSemaphoreTake(homeLock, portMAX_DELAY); homeJobs.push_back(j); xSemaphoreGive(homeLock); }
void netHomeAct(const String &id, const String &action, const String &before) { homePush({ false, id, action, before, millis() }); }
void netHomeAsk(const String &text) {
  xSemaphoreTake(homeLock, portMAX_DELAY); homeAsked = text; homeAnswer = ""; xSemaphoreGive(homeLock);
  homePush({ true, text, "", "", millis() });
}
void netHomeHeard(String &asked, String &answer) {
  xSemaphoreTake(homeLock, portMAX_DELAY); asked = homeAsked; answer = homeAnswer; xSemaphoreGive(homeLock);
}

static String homeError(const String &e) {
  if (e.indexOf("not set up") >= 0) return "Set up Home Assistant on the companion's SETTINGS, on the computer it runs on.";   // DRAFT
  return e.length() ? e : String("Home Assistant did not say why.");                                                          // DRAFT
}

// The kept view with one thing changed: to the companion's answer for it, or back to how it was before the tap, and what
// to say on it
static void homeThing(const String &id, JsonVariantConst with, const String &failed, const String &said) {
  JsonDocument h = newDoc();
  if (!kept("home", h)) return;
  for (JsonObject room : h["rooms"].as<JsonArray>())
    for (JsonObject th : room["things"].as<JsonArray>()) {
      if (id != (const char *)(th["id"] | "")) continue;
      if (with.is<JsonObjectConst>()) th.set(with.as<JsonObjectConst>());
      th.remove("busy");
      if (failed.length()) th["failed"] = failed;
      if (said.length()) th["said"] = said;
    }
  String json; serializeJson(h, json);
  keep("home", json);
  homeSum = 0;
  changed(K_HOME);
}

static void sendHome() {
  for (;;) {
    HomeJob j; bool any;
    xSemaphoreTake(homeLock, portMAX_DELAY);
    any = !homeJobs.empty();
    if (any) { j = homeJobs.front(); homeJobs.pop_front(); }
    xSemaphoreGive(homeLock);
    if (!any) return;
    bool stale = millis() - j.at > HOME_STALE_MS;
    JsonDocument b, r = newDoc();
    String body;
    if (j.ask) {                                   // asked in words: Home Assistant's conversation agent answers
      String said;
      if (stale) said = "Not asked: the Tab5 was busy too long. Ask again.";                                   // DRAFT
      else {
        b["text"] = j.a;
        if (homeConversation.length()) b["conversationId"] = homeConversation;
        serializeJson(b, body);
        int code; String got = request("POST", "/api/home/ask", body, code);
        if (code < 0) said = "Nothing answered: it was not asked.";                                            // DRAFT
        else if (code != 200 || deserializeJson(r, got)) said = "The companion answered " + String(code) + ".";   // DRAFT
        else if (!(r["ok"] | false)) said = homeError(r["error"] | "");
        else { said = r["speech"] | ""; if (!said.length()) said = "Done."; homeConversation = r["conversationId"] | ""; }   // DRAFT
        homeDue = true;                            // what was asked may have changed the house: look again
      }
      xSemaphoreTake(homeLock, portMAX_DELAY); if (homeAsked == j.a) homeAnswer = said; xSemaphoreGive(homeLock);
      changed(K_HOME);
      continue;
    }
    JsonDocument was = newDoc();                   // the thing as it was shown before the tap
    if (j.before.length()) deserializeJson(was, j.before);
    if (stale) { homeThing(j.a, was.as<JsonVariantConst>(), "Not sent: the Tab5 was busy too long. Tap again.", ""); continue; }   // DRAFT
    b["id"] = j.a; b["action"] = j.b;
    serializeJson(b, body);
    int code; String got = request("POST", "/api/home/act", body, code);
    if (code < 0) homeThing(j.a, was.as<JsonVariantConst>(), "Did not go: nothing answered.", "");                       // DRAFT
    else if (code != 200 || deserializeJson(r, got))
      homeThing(j.a, was.as<JsonVariantConst>(), "Did not go: the companion answered " + String(code) + ".", "");         // DRAFT
    else if (!(r["ok"] | false)) homeThing(j.a, was.as<JsonVariantConst>(), "Did not go: " + homeError(r["error"] | ""), "");   // DRAFT
    else homeThing(j.a, r["thing"].as<JsonVariantConst>(), "", j.b == "run" ? "Done." : "");                             // DRAFT
  }
}

// The view: the rooms and their things as Home Assistant has them now. When it cannot say (not set up, not answering), the
// rooms last seen stay, under what went wrong.
static void fetchHome() {
  int code; String got = request("GET", "/api/home", "", code);
  if (code < 0) return;                            // nothing answered: the kept view stays (the bar says KEPT)
  JsonDocument d = newDoc();
  bool read = code == 200 && !deserializeJson(d, got);
  if (!read || !(d["ok"] | false)) {
    String why = read ? homeError(d["error"] | "") : code == 404 ? String("This companion has no HOME yet: it needs updating.")   // DRAFT
                                                                 : "The companion answered " + String(code) + ".";            // DRAFT
    JsonDocument was = newDoc();
    if (kept("home", was) && was["rooms"].is<JsonArray>()) d.set(was); else { d.clear(); d["rooms"].to<JsonArray>(); }
    d["ok"] = false; d["error"] = why;
    got = ""; serializeJson(d, got);
  }
  uint32_t sum = sumOf(got);
  if (homeSum == sum) return;                      // C-96: the same view again changes nothing
  homeSum = sum;
  keep("home", got);
  changed(K_HOME);
}

// ---- keeping everything --------------------------------------------------------------------------------------------
// The companion's clock, from the state it hands a device (C-71): the Tab5 has no other way to know the time here.
static int offsetMin = 0; static bool clockSet = false;
static bool skyMended = false, skyBoth = false, skyContext = false;   // C-312: the aurora's, from the same state
static void takeClock(const String &json) {
  JsonDocument d = newDoc();
  if (deserializeJson(d, json) || d["clock"].isNull()) return;
  time_t epoch = d["clock"]["epoch"] | 0;
  if (epoch < 1700000000) return;
  struct timeval tv = { epoch, 0 }; settimeofday(&tv, nullptr);
  offsetMin = d["clock"]["offset"] | 0; clockSet = true;
  skyMended = d["sky"]["mended"] | false; skyBoth = d["sky"]["both"] | false;   // C-312: what the aurora waits on
  skyContext = strcmp(d["sky"]["edition"] | (d["edition"] | "CONTENT"), "CONTEXT") == 0;
}
bool auroraFacts(bool &both, bool &context) { both = skyBoth; context = skyContext; return skyMended; }
bool localTime(struct tm &out) {
  if (!clockSet) return false;
  time_t t = time(nullptr) + offsetMin * 60; gmtime_r(&t, &out);
  return true;
}

static bool fetchKeep(const char *path, const char *name) {
  sendHome();                                      // C-139: a HOME tap waits for no download -- it goes between any two
  // C-177: asked "changed since?" -- not the state, whose clock moves every time (its tag would be written to flash
  // every half minute for nothing)
  bool tagged = strcmp(name, "state") != 0;
  String had = tagged && hasKept(name) ? keptTag(name) : String(), tag;
  int code; String got = request("GET", path, "", code, had, &tag);
  if (code == 304) return true;                    // nothing changed: nothing moved but the question
  if (code != 200) return false;
  {                                                 // the review, 2026-10-18: a body cut short (a read timeout over the
    JsonDocument whole = newDoc();                  // relay) is not kept -- it would replace the good copy offline
    if (deserializeJson(whole, got)) return false;
  }
  // C-96: the same answer as last time changes nothing -- no write to flash, and no page drawn again (which flickered
  // the screen and threw away its scroll every half minute)
  // The state's clock moves on every time; it is taken, and left out of the comparison.
  bool state = !strcmp(name, "state");
  if (state) takeClock(got);
  int c0 = state ? got.indexOf("\"clock\":{") : -1, c1 = c0 >= 0 ? got.indexOf('}', c0) : -1;
  static std::map<String, uint32_t> sums;
  uint32_t sum = sumOf(got, c0, c1);
  if (sums[name] == sum) { if (tagged && tag != had) keepTag(name, tag); return true; }
  sums[name] = sum;
  if (keep(name, got) && tagged && tag != had) keepTag(name, tag);
  if (state) {
    JsonDocument d = newDoc();                       // C-93: another device learned or forgot a network
    if (!deserializeJson(d, got) && (d["netsRev"] | -1L) >= 0 && (d["netsRev"] | -1L) != netsRev) netsDue = true;
  }
  changed(bitFor(name));
  return true;
}

// C-633: the STORYBOOK's pictures -- each told page of the story watched, a small copy (/api/art?story=, 256px, 64
// colours) kept as story_<id>_<page>; only the story on screen keeps its pictures, the rest let go, so the flash holds
// one story's at most. True when a picture came.
static bool fetchStoryArt(const String &body) {
  JsonDocument d = newDoc();
  if (deserializeJson(d, body)) return false;
  JsonObject s = d["story"].as<JsonObject>();      // ?brief=1's newest, or /api/stories/<id>'s
  if (s.isNull()) return false;
  String id = (const char *)(s["id"] | "");
  if (id.length() != 16) return false;
  forgetArtStartingBut("story_", "story_" + id + "_");
  bool any = false; int n = 0;
  for (JsonObject pg : s["pages"].as<JsonArray>()) {
    String key = "story_" + id + "_" + String(n);
    if (String((const char *)(pg["state"] | "")) == "done" && !hasArt(key)) {
      int code; String got = request("GET", "/api/art?story=" + id + "&page=" + String(n), "", code);
      JsonDocument a = newDoc();
      if (code == 200 && !deserializeJson(a, got)) {
        const char *b64 = a["png"] | "";
        size_t cap = strlen(b64) * 3 / 4 + 4, out = 0;
        uint8_t *png = (uint8_t *)heap_caps_malloc(cap, MALLOC_CAP_SPIRAM);
        if (png && !mbedtls_base64_decode(png, cap, &out, (const unsigned char *)b64, strlen(b64))) { keepArt(key, png, out); any = true; }
        if (png) heap_caps_free(png);
      }
    }
    n++;
  }
  return any;
}

// C-158, C-160: what the open overlay watches, asked now; held only if it is still the path watched, and whole
static void fetchWatch() {
  xSemaphoreTake(watchLock, portMAX_DELAY); String p = watchPath; xSemaphoreGive(watchLock);
  if (!p.length()) return;
  int code; String got;
  if (p.startsWith("https://")) {                   // C-708: a public site's own API (*.daemons.codemusic.ca: the relay's chain)
    NetworkClientSecure tls; tls.setCACert(RELAY_CA);
    HTTPClient h; h.setTimeout(15000);
    code = h.begin(tls, p) ? h.GET() : -1;
    got = code == 200 ? h.getString() : "";
    h.end();
    if (code != 200) {                              // said on the page, not waited on forever: the site's answer, or why none came
      String why = code > 0 ? "the site answered " + String(code) : "no answer: " + HTTPClient::errorToString(code);
      char tlsWhy[96] = ""; if (code < 0) { tls.lastError(tlsWhy, sizeof tlsWhy); if (*tlsWhy) why += String(" (") + tlsWhy + ")"; }
      got = "{\"error\":\"" + why + "\"}"; code = 200;
    }
  } else got = request("GET", p, "", code);
  if (code != 200) return;
  { JsonDocument whole = newDoc(); if (deserializeJson(whole, got)) return; }
  bool moved = false;
  xSemaphoreTake(watchLock, portMAX_DELAY);
  if (p == watchPath && got != watchBody) { watchBody = got; moved = true; }
  xSemaphoreGive(watchLock);
  if (p.startsWith("/api/stories") && fetchStoryArt(got)) moved = true;   // C-633: drawn again once its picture is kept
  if (moved) watchRev++;
}

// Every INDEX picture in one request (as the phone does away), each kept as its own PNG.
static bool fetchArt() {
  int code; String got = request("GET", "/api/art?all=species", "", code);
  if (code != 200) return false;
  JsonDocument d = newDoc();
  if (deserializeJson(d, got)) return false;
  got = String();                                  // let the 700 KB go before the decoding
  JsonObject all = d["species"].as<JsonObject>();
  net.artTotal = all.size(); net.artDone = 0;
  uint8_t *png = (uint8_t *)heap_caps_malloc(64 * 1024, MALLOC_CAP_SPIRAM);
  for (JsonPair kv : all) {
    const char *b64 = kv.value().as<const char *>();
    size_t n = 0;
    if (b64 && !mbedtls_base64_decode(png, 64 * 1024, &n, (const unsigned char *)b64, strlen(b64)))
      keepArt(String("s") + kv.key().c_str(), png, n);
    net.artDone++;
  }
  heap_caps_free(png);
  changed(K_ART);
  return true;
}

static void fetchPartyArt() {
  JsonDocument party = newDoc();
  if (!kept("party", party)) return;
  static std::map<int, uint32_t> sums;           // C-98: the same pictures again change nothing
  bool any = false;
  std::vector<int> slots;
  for (JsonObject d : party["party"].as<JsonArray>()) slots.push_back(d["slot"] | -1);
  JsonDocument st = newDoc();                    // C-103: this Tab5's own daemon may be away in a PC box (slot 100 on)
  if (kept("state", st) && !st["daemon"].isNull()) slots.push_back(st["daemon"]["slot"] | -1);
  for (int slot : slots) {
    if (slot < 0) continue;
    String key = "p" + String(slot), had = hasArt(key) ? keptTag("art_" + key) : String(), tag;   // C-177
    int code; String got = request("GET", "/api/art?party=" + String(slot), "", code, had, &tag);
    if (code != 200) continue;                     // 304: the kept picture is still the one
    JsonDocument a = newDoc();
    if (deserializeJson(a, got)) continue;
    const char *b64 = a["png"] | "";
    uint32_t sum = sumOf(String(b64));
    if (sums[slot] == sum && hasArt(key)) { if (tag != had) keepTag("art_" + key, tag); continue; }
    static uint8_t png[32 * 1024]; size_t n = 0;
    if (!mbedtls_base64_decode(png, sizeof png, &n, (const unsigned char *)b64, strlen(b64))) {
      keepArt(key, png, n); sums[slot] = sum; any = true; keepTag("art_" + key, tag);
    }
  }
  // C-119: this Tab5's own daemon in its expression's shade, kept beside its plain picture as "p<slot>-<expression>"
  if (!st["daemon"].isNull()) {
    int slot = st["daemon"]["slot"] | -1;
    String look = st["daemon"]["expression"]["name"] | "awake", key = "p" + String(slot) + "-" + look;
    static std::map<String, uint32_t> shaded;
    if (slot >= 0 && look != "awake") {
      String had = hasArt(key) ? keptTag("art_" + key) : String(), tag;   // C-177
      int code; String got = request("GET", "/api/art?party=" + String(slot) + "&expression=" + look, "", code, had, &tag);
      JsonDocument a = newDoc();
      if (code == 200 && !deserializeJson(a, got)) {
        const char *b64 = a["png"] | "";
        uint32_t sum = sumOf(String(b64));
        static uint8_t png[32 * 1024]; size_t n = 0;
        if ((shaded[key] != sum || !hasArt(key)) && !mbedtls_base64_decode(png, sizeof png, &n, (const unsigned char *)b64, strlen(b64))) {
          keepArt(key, png, n); shaded[key] = sum; any = true;
        }
        if (tag != had) keepTag("art_" + key, tag);
      }
    }
  }
  if (any) changed(K_ART);
}

// C-131: the PROFILE's pictures -- the player (REASON and INSTINCT, card and walking frame) and the eight MARK badges.
// They change only with the game, so each is fetched once and kept ("player_reason", "player_reason_walk", "mark1"..).
static void fetchProfileArt() {
  bool any = false;
  auto one = [&](const String &key, const String &query) {
    if (hasArt(key)) return;
    int code; String got = request("GET", "/api/art?" + query, "", code);
    JsonDocument a = newDoc();
    if (code != 200 || deserializeJson(a, got)) return;
    const char *b64 = a["png"] | "";
    static uint8_t png[16 * 1024]; size_t n = 0;
    if (!mbedtls_base64_decode(png, sizeof png, &n, (const unsigned char *)b64, strlen(b64))) { keepArt(key, png, n); any = true; }
  };
  for (const char *who : { "reason", "instinct" }) {
    one(String("player_") + who, String("player=") + who);
    one(String("player_") + who + "_walk", String("player=") + who + "&walk=1");
  }
  for (int m = 1; m <= 8; m++) one("mark" + String(m), "mark=" + String(m));
  one("guide_cover_plain", "guide=cover");         // C-145: the GUIDE's 8-bit cover (named anew when it changed: a kept picture is never fetched again -- now without its lettering, 78cce6f)
  // T-423: THE SUBTLE LAYER's cover and every page's pictures, once it is held; C-137: THE HERMETIC LAYER's (never fetched
  // till now: its pages stood empty) and THE SPELL LEFT RUNNING's alike, each kept as <book>_<picture>_<frame>
  for (const char *book : { "subtle", "hermetic", "shadow", "origin" }) {
    JsonDocument sb = newDoc();
    if (kept(book, sb) && (sb["held"] | false)) {
      one(String(book) + "_cover", String(book) + "=cover");
      for (JsonObject s : sb["sections"].as<JsonArray>())
        for (JsonObject e : s["entries"].as<JsonArray>())
          for (int f = 0; f < max(1, (int)(e["frames"] | 1)); f++) {
            String p = String((const char *)(e["picture"] | "")) + "_" + String(f);
            one(String(book) + "_" + p, String(book) + "=" + p);
          }
    }
  }
  if (any) changed(K_ART | K_PROFILE);
}

// C-93: tell the companion every network this Tab5 knows (it is paired, so with the passwords) and take back the list
// every device shares: new ones kept (joined when near), new passwords taken, the forgotten dropped.
static void keepOne(const String &s, const String &p) {
  int at = -1;
  for (int i = 0; i < known; i++) if (ssids[i] == s) at = i;
  if (at < 0) { if (known == 5) { for (int i = 1; i < 5; i++) { ssids[i - 1] = ssids[i]; passes[i - 1] = passes[i]; } known--; } at = known++; }
  ssids[at] = s; passes[at] = p;
}
static void shareNetworks() {
  netsDue = false;
  JsonDocument d = newDoc();
  JsonArray names = d["networks"].to<JsonArray>(), k = d["known"].to<JsonArray>();
  for (int i = 0; i < known; i++) {
    names.add(ssids[i]);
    JsonObject n = k.add<JsonObject>();
    n["ssid"] = ssids[i]; n["password"] = passes[i];
    n["fresh"] = ("\n" + freshNets + "\n").indexOf("\n" + ssids[i] + "\n") >= 0;
  }
  d["current"] = WiFi.status() == WL_CONNECTED ? WiFi.SSID() : "";
  String body; serializeJson(d, body);
  int code; String got = request("POST", "/api/device/networks", body, code);
  JsonDocument r = newDoc();
  if (code != 200 || deserializeJson(r, got) || !r["shared"].is<JsonArray>()) return;
  String before; for (int i = 0; i < known; i++) before += ssids[i] + "\n" + passes[i] + "\n";
  for (JsonVariant f : r["forget"].as<JsonArray>()) {
    String gone = f | "";
    for (int i = 0; i < known; i++) if (ssids[i] == gone) {
      for (int k2 = i + 1; k2 < known; k2++) { ssids[k2 - 1] = ssids[k2]; passes[k2 - 1] = passes[k2]; }
      known--; break;
    }
  }
  for (JsonVariant n : r["shared"].as<JsonArray>()) keepOne(n["ssid"] | "", n["password"] | "");
  freshNets = ""; netsRev = r["rev"] | -1L;
  save();
  String after; for (int i = 0; i < known; i++) after += ssids[i] + "\n" + passes[i] + "\n";
  if (after != before) changed(K_NETS);           // C-98: only when the list really moved
}

static void keepEverything(bool withArt) {
  net.syncing = true;
  bool ok = fetchKeep("/api/today", "today");
  if (ok) {
    fetchKeep("/api/goals", "goals");
    fetchKeep(netPreview() ? "/api/shadow/today?preview=1" : "/api/shadow/today", "spell");   // C-137: TODAY's newer cards --
    fetchKeep("/api/subtle/tending", "tending");      // the day's SPELL CHECK (C-488), THE DAY'S TENDING (C-357 (3)),
    fetchKeep("/api/balance", "balance");             // THE WEEK'S BALANCE (C-432) and the newest letter from your daemon (C-455)
    fetchKeep("/api/mentions", "mentions");
    fetchKeep("/api/party", "party");
    fetchKeep("/api/profile", "profile");
    fetchKeep("/api/notebook", "notebook");           // C-131: the PROFILE's NOTEBOOK, as the app reads it
    fetchKeep("/api/shares", "shares");               // C-589: CONTENT SHARES, each QR code the pages end on
    fetchKeep("/api/guide", "guide");                 // C-145: the GUIDE, once the save holds it
    fetchKeep(netPreview() ? "/api/subtle?preview=1" : "/api/subtle", "subtle");         // T-423: THE SUBTLE LAYER, once the save holds it
    fetchKeep(netPreview() ? "/api/hermetic?preview=1" : "/api/hermetic", "hermetic");   // C-238: THE HERMETIC LAYER, once found (or a PREVIEW)
    fetchKeep(netPreview() ? "/api/shadow?preview=1" : "/api/shadow", "shadow");         // C-137: THE SPELL LEFT RUNNING (C-474), once the save holds it
    fetchKeep(netPreview() ? "/api/origin?preview=1" : "/api/origin", "origin");         // C-137: THE ORIGIN OF A DAEMON (T-533), as far as it is back
    fetchKeep("/api/dreambooks?only=authors", "dreams");   // C-137: DAEMON DREAMS, a book a daemon (C-483), with signs (C-484)
    fetchKeep("/api/manual", "manual");               // C-233: THE PLAYER'S MANUAL, as words
    fetchKeep("/api/perspective", "perspective");     // C-588: PERSPECTIVE THINKING, one for the household
    fetchKeep("/api/manual?book=textbook", "textbook");   // C-581: PRINCIPLES OF MIND, CALLOW SCHOOL's TEXTBOOK in full
    fetchKeep("/api/marks", "marks");                 // each MARK's and understanding's words and colours
    fetchKeep("/api/regions", "regions");             // the two regions' maps, lit from the profile's visited (C-127)
    fetchKeep("/api/progress", "progress");           // C-137: GAME EVENTS, and CALLOW SCHOOL as the save has it
    fetchKeep("/api/groves", "groves");               // the groves' universes and signs (C-132)
    fetchKeep("/api/school", "school");               // the floors' boards and the paper (C-129)
    fetchKeep("/api/broadcast/acts", "acts");         // C-134: the interactions every screen offers alike
    fetchKeep("/api/devices", "devices");
    fetchKeep("/api/device/state", "state");          // this Tab5's own daemon (C-80)
    shareNetworks();                                  // C-93: every device's networks
    { int c; request("POST", "/api/device/hello", String("{\"firmware\":\"m5-tab5 3 ") + COMPANION_BUILD + "\"}", c); }   // C-91: its build, for the site
    { int pct = M5.Power.getBatteryLevel();          // C-104: its charge on the site too -- it was shown only on its own bar
      if (pct >= 0) { int c; request("POST", "/api/device/battery", String("{\"percent\":") + pct + ",\"mv\":" + M5.Power.getBatteryVoltage() +
                                     ",\"charging\":" + (M5.Power.isCharging() == m5::Power_Class::is_charging ? "true" : "false") + "}", c); } }
    fetchKeep("/api/index", "index");
    if (withArt) fetchArt();
    fetchPartyArt();
    fetchProfileArt();
    struct tm t; char when[24] = "this session";
    if (localTime(t)) strftime(when, sizeof when, "%Y-%m-%d %H:%M", &t);
    keptAtNow(when);
  }
  net.syncing = false;
}

// The writes made while nothing answered, first to last. One the companion refuses (a 4xx) is dropped, never blocks
// the rest (C-87); one that finds nothing to answer waits.
// C-582: a TRAIN's answer carries its song as the boards sing it (server/src/damagotchi/ownsong.ts boardSong), kept here
// for the screen to take (netTakeSong)
static SemaphoreHandle_t songLock = xSemaphoreCreateMutex();
static String songMail;
bool netTakeSong(String &out) {
  xSemaphoreTake(songLock, portMAX_DELAY);
  bool any = songMail.length() > 0;
  if (any) { out = songMail; songMail = String(); }
  xSemaphoreGive(songLock);
  return any;
}
static bool flushOutbox() {
  String m, p, b; bool sent = false;
  while (outboxFirst(m, p, b)) {
    int code; String got = request(m.c_str(), p, b, code);
    if (code == 200 && p == "/api/daemon/train" && got.indexOf("\"boardSong\"") >= 0) {
      JsonDocument d = newDoc();
      if (!deserializeJson(d, got) && !d["boardSong"].isNull()) {
        String s; serializeJson(d["boardSong"], s);
        xSemaphoreTake(songLock, portMAX_DELAY); songMail = s; xSemaphoreGive(songLock);
      }
    }
    if (code < 0 || code >= 500) break;
    outboxDropFirst(); sent = true;
  }
  return sent;
}

static std::atomic<bool> flushDue{false};
void netSendQuiet(const char *method, const String &path, const String &body) { outboxAdd(method, path, body); flushDue = true; }
void netSend(const char *method, const String &path, const String &body) {
  outboxAdd(method, path, body);
  netSyncNow();                                     // the network task sends it, then brings what changed
}

// ---- Wi-Fi --------------------------------------------------------------------------------------------------------
static void join(const String &s, const String &p) {
  int at = -1;
  for (int i = 0; i < known; i++) if (ssids[i] == s) at = i;
  if (at < 0) { if (known == 5) { for (int i = 1; i < 5; i++) { ssids[i - 1] = ssids[i]; passes[i - 1] = passes[i]; } known--; } at = known++; }
  ssids[at] = s; passes[at] = p;
  if (("\n" + freshNets + "\n").indexOf("\n" + s + "\n") < 0) freshNets += (freshNets.length() ? "\n" : "") + s;   // C-93
  netsDue = true; save();
  WiFi.disconnect(); WiFi.begin(s.c_str(), p.c_str());
  for (int i = 0; i < 60 && WiFi.status() != WL_CONNECTED; i++) delay(250);
  netSay(WiFi.status() == WL_CONNECTED ? "Joined " + s + "." : "Could not join " + s + ".");   // DRAFT
}

static void joinKnown() {
  if (!known) return;
  int n = WiFi.scanNetworks();
  int best = -1, rssi = -999;
  for (int i = 0; i < n; i++) for (int k = 0; k < known; k++)
    if (WiFi.SSID(i) == ssids[k] && WiFi.RSSI(i) > rssi) { best = k; rssi = WiFi.RSSI(i); }
  WiFi.scanDelete();
  if (best >= 0) { WiFi.begin(ssids[best].c_str(), passes[best].c_str()); for (int i = 0; i < 60 && WiFi.status() != WL_CONNECTED; i++) delay(250); }
}

static void pair(const String &srvIn, const String &code) {
  String srv = srvIn; srv.trim();
  if (!srv.startsWith("http")) srv = "http://" + srv;
  if (srv.indexOf(':', 6) < 0) srv += ":4730";
  HTTPClient h; h.setTimeout(8000);
  h.begin(reachable(srv) + "/api/pair");
  h.addHeader("content-type", "application/json");
  int c = h.POST("{\"code\":\"" + code + "\",\"name\":\"Tab5 " + deviceId().substring(8) + "\"}");
  String got = c > 0 ? h.getString() : "";
  h.end();
  JsonDocument d;
  if (c == 200 && !deserializeJson(d, got) && d["token"].is<const char *>()) {
    server = srv; token = d["token"].as<const char *>(); relay = d["away"] | "";
    save();
    net.paired = true; netSay("Paired. Downloading everything...");   // DRAFT
    keepEverything(true);
    netSay("Paired.");
  } else netSay(c == 403 ? "That code is not right, or has run out." : "The companion did not answer at " + srv + ".");   // DRAFT
}

// C-99: an INDEX entry aloud. The companion makes the voice (POST /api/device/speak {species}) and keeps it as 16 kHz
// PCM for a device to fetch -- at home only: the relay answers in JSON and carries no voice.
// C-180: asked for later (?async=1) -- the companion answers at once with an id, and the network task goes on with
// everything else, asking after the answer between its other work (speakPoll), instead of holding one request open
// while the voice is made. A companion that does not know ?async=1 answers in full, and that is played as before.
static String speakJob; static uint32_t speakGen = 0, speakNext = 0, speakUntil = 0;
static void playVoice(JsonDocument &d, uint32_t gen);
static void speakSaid(uint32_t gen, const String &m) { if (gen == voiceGen) { netSay(m); netVoice = V_QUIET; changed(K_VOICE); } }
static void speak(int species) {
  uint32_t gen = voiceGen;
  if (!net.home && net.away) return speakSaid(gen, "The voice is made at home: the INDEX is read aloud there.");   // DRAFT
  int code; String got = request("POST", "/api/device/speak?async=1", "{\"species\":" + String(species) + "}", code);
  JsonDocument d = newDoc();
  if ((code != 200 && code != 202) || deserializeJson(d, got)) return speakSaid(gen, code < 0 ? "Nothing answered to make the voice." : "The voice did not come (" + String(code) + ").");   // DRAFT
  if (code == 202) { speakJob = d["id"] | ""; speakGen = gen; speakNext = millis() + 400; speakUntil = millis() + 120000; return; }
  playVoice(d, gen);
}
static void speakPoll() {
  if (!speakJob.length() || (int32_t)(millis() - speakNext) < 0) return;
  uint32_t gen = speakGen;
  if (gen != voiceGen) { speakJob = ""; return; }                       // HUSH, or another entry asked for
  if ((int32_t)(millis() - speakUntil) > 0) { speakJob = ""; return speakSaid(gen, "The voice took too long."); }   // DRAFT
  int code; String got = request("GET", "/api/device/talk/" + speakJob, "", code);
  JsonDocument d = newDoc();
  if (code == 404) { speakJob = ""; return speakSaid(gen, "The voice was lost; ask again."); }   // DRAFT
  if (code != 200 || deserializeJson(d, got)) { speakNext = millis() + 1000; return; }       // asked again in a moment
  String status = d["status"] | "";
  if (status == "done") { speakJob = ""; return playVoice(d, gen); }
  if (status == "failed") { speakJob = ""; return speakSaid(gen, String((const char *)(d["error"] | "The voice did not come."))); }   // DRAFT
  speakNext = millis() + 600;                                           // waiting, or thinking
}
static void playVoice(JsonDocument &d, uint32_t gen) {
  auto said = [&](const String &m) { speakSaid(gen, m); };
  String audio = d["audio"] | "";
  if (!audio.length()) return said(String((const char *)(d["error"] | "The voice did not come.")));   // DRAFT
  if (gen != voiceGen || !net.home) return said(net.home ? "" : "The voice is made at home.");        // DRAFT
  HTTPClient h; h.setTimeout(30000);
  h.begin(reachable(server) + withDevice(audio));
  if (token.length()) h.addHeader("authorization", "Bearer " + token);
  h.addHeader("x-device", deviceId());
  const char *keys[] = { "x-sample-rate" }; h.collectHeaders(keys, 1);
  int c = h.GET(); int len = h.getSize();
  if (c != 200 || len <= 0 || len > 8 * 1024 * 1024) { h.end(); return said("The voice did not come down."); }   // DRAFT
  int rate = h.header("x-sample-rate").toInt(); if (rate <= 0) rate = 16000;
  uint8_t *buf = (uint8_t *)heap_caps_malloc(len, MALLOC_CAP_SPIRAM);
  if (!buf) { h.end(); return said("No room for the voice."); }   // DRAFT
  NetworkClient *s = h.getStreamPtr(); int got2 = 0; uint32_t quiet = millis();
  while (got2 < len && millis() - quiet < 10000 && gen == voiceGen) {
    int n = s->available() ? s->read(buf + got2, min(len - got2, 8192)) : 0;
    if (n > 0) { got2 += n; quiet = millis(); } else delay(5);
  }
  h.end();
  if (gen != voiceGen || got2 < len) { heap_caps_free(buf); return said(gen != voiceGen ? "" : "The voice did not all come down."); }   // DRAFT
  soundVoice((int16_t *)buf, len / 2, rate);
  if (gen == voiceGen) { netSay(""); netVoice = V_SPEAKING; changed(K_VOICE); }
}

// SYNC with the game (C-21): it writes the save, so it is never kept for later -- the companion answers now, or the
// Tab5 says so.
static void gameSync() {
  int code; String got = request("POST", "/api/sync", "{}", code);
  if (code != 200) { netSay(code < 0 ? "SYNC needs the companion: nothing answered." : "SYNC did not work (" + String(code) + ")."); changed(K_MESSAGE); return; }   // DRAFT
  JsonDocument d = newDoc(); deserializeJson(d, got);
  String said;
  for (JsonVariant n : d["received"].as<JsonArray>()) said += String((const char *)n) + " came across. ";
  for (JsonVariant n : d["returned"].as<JsonArray>()) said += String((const char *)n) + " went home. ";
  for (JsonVariant n : d["refused"].as<JsonArray>()) said += String((const char *)n) + " ";   // T-397
  if (!(d["sameGame"] | true)) said = "That save is another game's: nothing was written. ";
  netSay(said.length() ? said : "SYNC: nothing to answer.");   // DRAFT
  changed(K_MESSAGE);
  keepEverything(false);
}

static void netTask(void *) {
  WiFi.mode(WIFI_STA);
  joinKnown();
  uint32_t lastSync = 0, lastToday = 0, lastHome = 0, lastWatch = 0;
  bool first = true;
  for (;;) {
    net.wifi = WiFi.status() == WL_CONNECTED;
    { String n = net.wifi ? WiFi.SSID() : ""; lockStatus(); net.network = n; unlockStatus(); }
    xSemaphoreTake(jobLock, portMAX_DELAY);
    Job j = job; String a = jobA, b = jobB; job = NONE;
    xSemaphoreGive(jobLock);
    if (j == JOIN) join(a, b);
    else if (j == SCAN) {
      int n = WiFi.scanNetworks(); String found[16]; int k = 0;
      for (int i = 0; i < n && k < 16; i++) if (WiFi.SSID(i).length()) found[k++] = WiFi.SSID(i);
      lockStatus(); for (int i = 0; i < k; i++) netNetworks[i] = found[i]; netNetworkCount = k; unlockStatus();
      WiFi.scanDelete(); changed(K_NETS);
    }
    else if (j == PAIR) pair(a, b);
    else if (j == SYNC && net.paired) { if (forgetDue.exchange(false)) forgetTags(); flushOutbox(); fetchWatch(); keepEverything(!hasArt("s1")); }   // C-160: a write's answer first
    else if (j == GAME && net.paired) gameSync();
    else if (j == SPEAK) { if (net.paired && net.wifi) speak(a.toInt()); else { netSay("The voice needs the companion."); netVoice = V_QUIET; changed(K_VOICE); } }   // DRAFT
    sendHome();                                               // C-139: HOME's taps, now and before anything else
    speakPoll();                                              // C-180: a voice asked for, fetched once it is made
    uint32_t now = millis();
    if (!net.wifi && known && now - lastSync > 30000) { lastSync = now; joinKnown(); }
    if (net.wifi && net.paired) {
      if (homeOpen && (homeDue || now - lastHome > 30000)) { homeDue = false; lastHome = now; fetchHome(); }   // C-139: while open
      if (flushDue) { flushDue = false; flushOutbox(); }      // C-158: a quiet write, sent on its own
      { bool on; xSemaphoreTake(watchLock, portMAX_DELAY); on = watchPath.length() > 0; xSemaphoreGive(watchLock);   // C-158, C-160
        if (on && (watchDue || now - lastWatch > 15000)) { watchDue = false; lastWatch = now; fetchWatch(); } }
      if (first || now - lastSync > 10 * 60000) {            // everything, now and then (the pictures the first time)
        first = false; lastSync = now; lastToday = now;
        flushOutbox(); keepEverything(!hasArt("s1"));      // the pictures only when none are kept
      } else if (now - lastToday > (net.away ? 120000 : 30000)) {   // the day and this Tab5's daemon, often
        lastToday = now;
        if (outboxCount()) flushOutbox();
        fetchKeep("/api/today", "today"); fetchKeep("/api/device/state", "state");
        fetchKeep("/api/balance", "balance"); fetchKeep("/api/subtle/tending", "tending");   // C-137: a step done shows at once
        fetchKeep("/api/broadcasts", "broadcasts");        // C-134: what the daemons have said, here and nearby
        if (netsDue) shareNetworks();                       // C-93
      }
    }
    delay(200);
  }
}

void netBegin() {
  jobLock = xSemaphoreCreateMutex();
  homeLock = xSemaphoreCreateMutex();             // C-139
  load();
  net.paired = token.length() > 0;
  xTaskCreatePinnedToCore(netTask, "net", 16384, nullptr, 1, nullptr, 0);
}
