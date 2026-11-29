#include <Wire.h>
// Wi-Fi, the server, the bridges (USB and phone), and the site's commands (C-67: from main.cpp).
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Preferences.h>
#include <mbedtls/base64.h>
#include <esp_sleep.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <freertos/semphr.h>
#include <vector>
#include "motion.h"
#include "app.h"
#include "card.h"
#include "watch.h"
#include "broadcast.h"
#include "talk.h"
#include "kit.h"
#include "radios.h"
#include "link.h"
#include "meet.h"
#include "lora.h"
#include "leds.h"
#include "casino.h"
#include "glass.h"
#include "sound.h"
#include "song.h"            // C-479
#include "../../common/relay_ca.h"   // one copy for every board and the Tab5
// C-33, C-52: the Wi-Fi is set at run time -- from the site, down the cable, or on the board (UPLINK / TEACH A NETWORK) --
// and kept in the board's own flash. A secrets.h, if there is one, is only the default for a board that has none yet.
#if __has_include("secrets.h")
#include "secrets.h"
#endif
#ifndef COMPANION_WIFI_SSID
#define COMPANION_WIFI_SSID ""
#define COMPANION_WIFI_PASSWORD ""
#define COMPANION_SERVER ""
#endif

String serverUrl;
String knownSsid[MAX_NETS], knownPass[MAX_NETS]; int knownCount = 0;
uint32_t usbSeen = 0, phoneSeen = 0, lastPoll = 0, lastHello = 0;
String lineIn;   // C-179: the cable's line so far -- the casino's reader finishes it too, so a line begun in one is never split
void runRoutineByName(long id, const String &want);

// ---- C-33: the board's own Wi-Fi ----------------------------------------------------------------------------------------
// C-52: SEVERAL networks are kept -- what the board has learned, which the daemons share -- and it joins whichever known
// one is in range, the strongest, at start and whenever it loses the one it was on. C-93: and every device shares them:
// what this board learns or forgets is told to the server, and what another device learned comes back -- with the
// passwords only down the cable or over Wi-Fi with this board's own key, never over the phone's Bluetooth.
bool wifiSet() { return knownCount > 0; }
bool online() { return wifiSet() && (serverUrl.length() || relaySet()) && WiFi.status() == WL_CONNECTED; }
bool atHome() { return online() && serverUrl.length() && !viaRelay(); }   // C-82: home answered last (talk needs it)

// C-93: what this board learned or forgot that the server has not heard yet ('\n' between names), and the shared list's
// revision it last took -- kept in flash, so a board switched off before it was in touch still tells it
static String freshNets, forgotNets;
static long netsRevHave = -1;
bool netsDue = false;
static bool inList(const String &list, const String &s) { return ("\n" + list + "\n").indexOf("\n" + s + "\n") >= 0; }
static String addTo(const String &list, const String &s) { return inList(list, s) ? list : list.length() ? list + "\n" + s : s; }
static String dropFrom(const String &list, const String &s) {
  String out;
  int from = 0;
  while (from <= (int)list.length()) {
    int nl = list.indexOf('\n', from); if (nl < 0) nl = list.length();
    String one = list.substring(from, nl);
    if (one.length() && one != s) out = addTo(out, one);
    from = nl + 1;
  }
  return out;
}
static void saveSync() {
  Preferences p; p.begin("uplink", false);
  p.putString("fresh", freshNets); p.putString("forgot", forgotNets); p.putLong("rev", netsRevHave);
  p.end();
}

void saveNetworks() {
  Preferences p; p.begin("uplink", false);
  p.putUChar("count", knownCount);
  for (int i = 0; i < MAX_NETS; i++) {
    String k = String(i);
    if (i < knownCount) { p.putString(("s" + k).c_str(), knownSsid[i]); p.putString(("p" + k).c_str(), knownPass[i]); }
    else {                                                  // only what is there: removing a key never written logs an error
      if (p.isKey(("s" + k).c_str())) p.remove(("s" + k).c_str());
      if (p.isKey(("p" + k).c_str())) p.remove(("p" + k).c_str());
    }
  }
  p.putString("server", serverUrl);
  p.end();
}

// Keep a network (or its new password) without joining it: the strongest known one in range is joined by uplinkLoop.
static void keepNetwork(const String &ssid, const String &pass) {
  int at = -1;
  for (int i = 0; i < knownCount; i++) if (knownSsid[i] == ssid) at = i;
  if (at < 0) {
    if (knownCount == MAX_NETS) { for (int i = 1; i < MAX_NETS; i++) { knownSsid[i - 1] = knownSsid[i]; knownPass[i - 1] = knownPass[i]; } knownCount--; }
    at = knownCount++;
  }
  knownSsid[at] = ssid; knownPass[at] = pass;
}

void loadWifi() {
  Preferences p; p.begin("uplink", true);
  knownCount = min((int)p.getUChar("count", 0), MAX_NETS);
  for (int i = 0; i < knownCount; i++) { knownSsid[i] = p.getString(("s" + String(i)).c_str(), ""); knownPass[i] = p.getString(("p" + String(i)).c_str(), ""); }
  String oldSsid = p.getString("ssid", COMPANION_WIFI_SSID), oldPass = p.getString("pass", COMPANION_WIFI_PASSWORD);
  serverUrl = p.getString("server", COMPANION_SERVER);
  freshNets = p.getString("fresh", ""); forgotNets = p.getString("forgot", ""); netsRevHave = p.getLong("rev", -1);   // C-93
  p.end();
  loadAway();                                // C-82
  if (!knownCount && oldSsid.length()) {     // the one network kept before there were several becomes the first
    knownSsid[0] = oldSsid; knownPass[0] = oldPass; knownCount = 1;
    saveNetworks();
    Preferences q; q.begin("uplink", false); q.remove("ssid"); q.remove("pass"); q.end();
  }
}

// Learn a network (or its new password) and join it now.
void learnNetwork(const String &ssid, const String &pass, const String &server) {
  keepNetwork(ssid, pass);
  if (server.length()) serverUrl = server;
  saveNetworks();
  freshNets = addTo(freshNets, ssid); forgotNets = dropFrom(forgotNets, ssid); saveSync();   // C-93: for every device
  WiFi.disconnect();
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid.c_str(), pass.c_str());
}

static void dropNetwork(int i) {
  for (int k = i + 1; k < knownCount; k++) { knownSsid[k - 1] = knownSsid[k]; knownPass[k - 1] = knownPass[k]; }
  knownCount--;
}
void forgetNetwork(int i) {
  if (i < 0 || i >= knownCount) return;
  String gone = knownSsid[i];
  dropNetwork(i);
  saveNetworks();
  forgotNets = addTo(forgotNets, gone); freshNets = dropFrom(freshNets, gone); saveSync();   // C-93: and on every device
}
int networkIndex(const String &ssid) { for (int i = 0; i < knownCount; i++) if (knownSsid[i] == ssid) return i; return -1; }

// C-93: the shared list, as the server hands it to a board that proved itself -- learned (not joined), new passwords
// taken, the forgotten dropped. The server has merged what this board told it, so nothing here is fresh any more.
bool takeShared(const String &json) {
  JsonDocument d;
  if (deserializeJson(d, json) || !d["shared"].is<JsonArray>()) return false;
  for (JsonVariant f : d["forget"].as<JsonArray>()) {
    int at = networkIndex(f | "");
    if (at >= 0) dropNetwork(at);
  }
  for (JsonVariant n : d["shared"].as<JsonArray>()) {
    String ssid = n["ssid"] | "", pass = n["password"] | "";
    int at = networkIndex(ssid);
    if (ssid.length() && (at < 0 || knownPass[at] != pass)) keepNetwork(ssid, pass);
  }
  saveNetworks();
  freshNets = ""; forgotNets = ""; netsRevHave = d["rev"] | -1L; saveSync();
  return true;
}
// The state names the shared list's revision: a board behind it reports, and takes the list back.
void netsRevSeen(long rev) { if (rev >= 0 && rev != netsRevHave) netsDue = true; }

// Join the strongest known network in range: a scan in the background, then WiFi.begin.
uint32_t wifiTriedAt = 0; bool wifiScanning = false;
static int wifiLastScan = -9, wifiLastBest = -1, wifiDropReason = 0, wifiSkip = -1;
static String wifiSeen;   // what the scan heard of each known network: its signal, channel and security   // WIFI? down the cable: what the radio last did
static bool wifiEventsOn = false;
String wifiStatus() {
  return String("WIFI mode ") + WiFi.getMode() + " status " + WiFi.status() + " scanning " + wifiScanning +
         " lastScan " + wifiLastScan + " tried " + (wifiLastBest >= 0 && wifiLastBest < knownCount ? knownSsid[wifiLastBest] : String("-")) +
         " dropped " + wifiDropReason + " known " + knownCount + " server " + (serverUrl.length() ? serverUrl : String("-")) +
         " night " + nightQuiet() + " heard" + (wifiSeen.length() ? wifiSeen : String(" -")) +
         // the phone's Bluetooth link comes first (C-55): whether a phone is linked, when it last spoke, and the relay away
         " phone " + (linkPhoneHere() ? "linked" : "none") +
         (phoneSeen ? " heard " + String((millis() - phoneSeen) / 1000) + "s ago" : String(" never heard")) +
         " relay " + (relaySet() ? (viaRelay() ? "in use" : "kept") : "none");
}
void uplinkLoop(uint32_t now) {
  if (!wifiEventsOn) {
    wifiEventsOn = true;
    WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) { wifiDropReason = info.wifi_sta_disconnected.reason; },
                 ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  }
  if (nightQuiet()) {                                        // C-285: Wi-Fi off while its daemon sleeps; what it tells waits (the outbox)
    if (WiFi.getMode() != WIFI_OFF) { WiFi.disconnect(true); WiFi.mode(WIFI_OFF); wifiScanning = false; wifiTriedAt = 0; }
    return;
  }
  if (!wifiSet()) return;
  if (WiFi.status() == WL_CONNECTED) { wifiLastBest = -1; return; }   // it took: a later loss starts afresh, not skipping it
  if (!wifiScanning) {
    if (wifiTriedAt && now - wifiTriedAt < 20000) return;   // give a join time before looking again
    // A join that did not take: stop it (the driver's own retrying keeps every later scan from starting), and look
    // past that network next time -- one known network refusing (seen: AUTH_EXPIRE) must not hide the others
    if (wifiLastBest >= 0) { wifiSkip = wifiLastBest; WiFi.disconnect(); wifiLastBest = -1; }
    WiFi.mode(WIFI_STA);
    WiFi.scanNetworks(true);
    wifiScanning = true; wifiTriedAt = now;
    return;
  }
  int n = WiFi.scanComplete();
  if (n == WIFI_SCAN_RUNNING) return;
  wifiScanning = false;
  wifiLastScan = n;
  int best = -1, bestRssi = -1000;
  for (int i = 0; i < max(n, 0); i++)
    for (int k = 0; k < knownCount; k++)
      if (WiFi.SSID(i) == knownSsid[k] && WiFi.RSSI(i) > bestRssi) { best = k; bestRssi = WiFi.RSSI(i); }
  if (best >= 0 && best == wifiSkip) {                       // the one that just refused: the next strongest known, if any
    int other = -1, otherRssi = -1000;
    for (int i = 0; i < max(n, 0); i++)
      for (int k = 0; k < knownCount; k++)
        if (k != wifiSkip && WiFi.SSID(i) == knownSsid[k] && WiFi.RSSI(i) > otherRssi) { other = k; otherRssi = WiFi.RSSI(i); }
    if (other >= 0) best = other;
  }
  wifiSkip = -1;
  wifiSeen = "";
  for (int i = 0; i < max(n, 0); i++)
    for (int k = 0; k < knownCount; k++)
      if (WiFi.SSID(i) == knownSsid[k])
        wifiSeen += " [" + knownSsid[k] + "|" + String(WiFi.RSSI(i)) + "dBm|ch" + String(WiFi.channel(i)) + "|auth" + String((int)WiFi.encryptionType(i)) + "]";
  WiFi.scanDelete();
  wifiLastBest = best;
  if (best >= 0) WiFi.begin(knownSsid[best].c_str(), knownPass[best].c_str());
  wifiTriedAt = now;
}

// Names for the site, always; with `secrets`, every network with its password and whether it was learned here since the
// server last heard, and what was forgotten here.
String networksJson(bool secrets) {
  JsonDocument d;
  JsonArray a = d["networks"].to<JsonArray>();
  for (int i = 0; i < knownCount; i++) a.add(knownSsid[i]);
  d["current"] = WiFi.status() == WL_CONNECTED ? WiFi.SSID() : "";
  if (secrets) {
    JsonArray k = d["known"].to<JsonArray>();
    for (int i = 0; i < knownCount; i++) {
      JsonObject n = k.add<JsonObject>();
      n["ssid"] = knownSsid[i]; n["password"] = knownPass[i]; n["fresh"] = inList(freshNets, knownSsid[i]);
    }
    JsonArray f = d["forgot"].to<JsonArray>();
    int from = 0;
    while (from < (int)forgotNets.length()) {
      int nl = forgotNets.indexOf('\n', from); if (nl < 0) nl = forgotNets.length();
      if (nl > from) f.add(forgotNets.substring(from, nl));
      from = nl + 1;
    }
  }
  String out; serializeJson(d, out);
  return out;
}

// ---- C-82: away from home, on its own Wi-Fi (a phone's hotspot, a cafe) -------------------------------------------------
// The relay (the user's public n8n, docs/REMOTE.md) carries a board's requests as it carries the phone's: an envelope,
// {method, path, body}, with the board's OWN key as its Bearer -- the server knows the board by it, and lets it reach the
// device's own door and nothing else. The relay's address and the key come only down the cable, in the state the
// bridge carries (as a Wi-Fi password does, C-33), and are kept in flash. Over HTTPS, checked against RELAY_CA.
String relayUrl, relayKey;
static uint32_t awayAt = 0;                            // when home last failed to answer and the relay was asked instead
static const uint32_t AWAY_MS = 60000;                 // ... and for a minute after, the relay first (home is tried again)
bool relaySet() { return relayUrl.startsWith("https://") && relayKey.length() >= 16; }
bool viaRelay() { return awayAt && millis() - awayAt < AWAY_MS; }

void loadAway() { Preferences p; p.begin("away", true); relayUrl = p.getString("url", ""); relayKey = p.getString("key", ""); p.end(); }
void takeAway(const String &url, const String &key) {
  if (url == relayUrl && key == relayKey) return;
  relayUrl = url; relayKey = key;
  Preferences p; p.begin("away", false); p.putString("url", url); p.putString("key", key); p.end();
}

static String relayHttp(const char *method, const String &path, const String &body, int *code) {
  WiFiClientSecure tls;
  tls.setCACert(RELAY_CA);
  HTTPClient h;
  h.setTimeout(15000);                                 // n8n, then home, then back
  *code = -1;
  if (!h.begin(tls, relayUrl)) return "";
  h.addHeader("authorization", "Bearer " + relayKey);
  h.addHeader("content-type", "application/json");
  String env = String("{\"method\":\"") + method + "\",\"path\":\"" + path + "\"";
  if (!strcmp(method, "POST")) env += ",\"body\":" + (body.length() ? body : String("{}"));
  *code = h.POST(env + "}");
  String out = *code == 200 ? h.getString() : "";
  h.end();
  return out;
}

// ---- the server ------------------------------------------------------------------------------------------------------
// C-121: one request on the air at a time -- the loop's, or the outbox's from its task (recursive: the outbox holds it
// across a report and the state that follows). lastCode is the last answer's status, read by whoever holds it.
static SemaphoreHandle_t netLock = nullptr;
static int lastCode = -1;
// The outbox's task -- only on a board with PSRAM (reportBegin) -- which may take the relay as the loop does
static TaskHandle_t outboxTask = nullptr;
struct NetHeld {
  NetHeld() { if (netLock) xSemaphoreTakeRecursive(netLock, portMAX_DELAY); }
  ~NetHeld() { if (netLock) xSemaphoreGiveRecursive(netLock); }
};

// Away, the relay takes seconds -- TLS to n8n, then home and back -- and the loop that draws the screen and reads the
// buttons waited through every one: seen on the Ultra 2026-11-16, away from home, black and deaf to its buttons for a
// while after it was unplugged. So on a board with the outbox's task, away, the loop never waits on the air: it leaves
// the request for the task and takes the answer when it asks again (every caller asks again: a poll, or the user), and
// the screen keeps going. At home the loop asks itself, as before: the hub on the LAN answers in a moment.
struct Deferred { char method[5]; String path, body, out; int code; uint32_t at; volatile uint8_t stage; };   // 0 free, 1 asked, 2 answered
static Deferred deferred[4];
static TaskHandle_t loopTask = nullptr;
static volatile bool awayNow = false;                  // the relay answered last, home has not since
static const uint32_t DEFER_KEEP_MS = 30000;           // an answer no one came back for is let go

static String deferredHttp(const char *method, const String &path, const String &body, bool *ok) {
  int free = -1;
  for (int i = 0; i < 4; i++) {
    Deferred &d = deferred[i];
    if (d.stage == 2 && millis() - d.at > DEFER_KEEP_MS) { d.out = ""; d.path = ""; d.body = ""; __sync_synchronize(); d.stage = 0; }
    if (d.stage == 0) { if (free < 0) free = i; continue; }
    if (strcmp(d.method, method) || d.path != path || d.body != body) continue;
    if (d.stage != 2) return "";                       // asked, not answered yet
    String out = d.out; int code = d.code;
    d.out = ""; d.path = ""; d.body = ""; __sync_synchronize(); d.stage = 0;
    lastCode = code;
    if (ok) *ok = code == 200;
    return out;
  }
  if (free >= 0) {
    Deferred &d = deferred[free];
    strlcpy(d.method, method, sizeof d.method); d.path = path; d.body = body; d.out = ""; d.code = -1;
    __sync_synchronize(); d.stage = 1;
  }
  return "";
}
// the outbox's task: what the loop left, asked as it would have asked it
static void runDeferred() {
  for (Deferred &d : deferred) {
    if (d.stage != 1) continue;
    String out; int code = -1;
    { NetHeld held; bool ok; out = http(d.method, d.path, d.body, &ok); code = lastCode; }
    d.out = out; d.code = code; d.at = millis();
    __sync_synchronize(); d.stage = 2;
    dirty = true;                                      // what waited on it may show it now
  }
}

// One request to the server over Wi-Fi -- home, or away through the relay (C-82); the answer's body, or "" with *ok false.
// C-473 (the user, 2026-11-22, by multiple choice: "via the phone"): away, every request through the relay took 3-9 s
// (TLS to n8n, then home and back), while the linked phone reaches home on the tailnet at once. So away, with the phone
// linked and the cable out, the outbox's task asks the phone -- ASK n METHOD path [body], answered ANSWER n code [body]
// (app/platform/handheld.ts) -- and the loop takes the answer when it asks again, as it does the relay's. Home is
// still asked first once a minute, so coming home is noticed; a phone that never answers an ASK (an app from before)
// is not asked again for ten minutes, and the relay is used as before.
bool phoneLive();
struct PhoneAsk { uint32_t n; volatile uint8_t stage; int code; String out; };   // 0 free, 1 asked, 2 answered
static PhoneAsk phoneAsk = { 0, 0, -1, "" };
static uint32_t phoneAskN = 0, phoneDeafUntil = 0;
static const uint32_t PHONE_ASK_MS = 8000;
static bool phoneWay() { return outboxTask && phoneLive() && !usbLive() && (int32_t)(millis() - phoneDeafUntil) >= 0; }
static String phoneHttp(const char *method, const String &path, const String &body, int *code) {
  *code = -1;
  uint32_t n = ++phoneAskN;
  phoneAsk.out = ""; phoneAsk.code = -1; phoneAsk.n = n; __sync_synchronize(); phoneAsk.stage = 1;
  String line = "ASK " + String(n) + " " + method + " " + path;
  if (!strcmp(method, "POST")) line += " " + (body.length() ? body : String("{}"));
  linkSend(line);
  uint32_t t0 = millis();
  while (phoneAsk.stage == 1 && millis() - t0 < PHONE_ASK_MS && phoneLive()) vTaskDelay(pdMS_TO_TICKS(20));
  if (phoneAsk.stage != 2) {
    phoneAsk.stage = 0;
    if (millis() - t0 >= PHONE_ASK_MS) { phoneDeafUntil = millis() + 600000; Serial.println("net: the phone did not answer an ASK; the relay for ten minutes"); }
    return "";
  }
  *code = phoneAsk.code;
  String out = phoneAsk.out;
  phoneAsk.out = ""; __sync_synchronize(); phoneAsk.stage = 0;
  return out;
}
// the loop, from the phone: "ANSWER n code [body]" -- taken only for the ASK still waiting
void phoneAnswered(const String &rest) {
  int a = rest.indexOf(' ');
  if (a <= 0 || phoneAsk.stage != 1 || (uint32_t)rest.substring(0, a).toInt() != phoneAsk.n) return;
  int b = rest.indexOf(' ', a + 1);
  phoneAsk.code = (b < 0 ? rest.substring(a + 1) : rest.substring(a + 1, b)).toInt();
  phoneAsk.out = b < 0 ? "" : rest.substring(b + 1);
  __sync_synchronize(); phoneAsk.stage = 2;
}

String http(const char *method, const String &path, const String &body, bool *ok) {
  if (ok) *ok = false;
  bool byPhone = phoneWay();
  if (!online() && !byPhone) return "";
  bool onLoop = loopTask && xTaskGetCurrentTaskHandle() == loopTask;
  if (outboxTask && onLoop && !usbLive() && ((awayNow && (relaySet() || byPhone)) || (!online() && byPhone)))
    return deferredHttp(method, path, body, ok);
  uint32_t asked = millis();                           // C-443: a press that waits on this is a watch that seems frozen
  NetHeld held;
  uint32_t heldAt = millis();
  int code = -1;
  String out;
  const char *way = "home";
  if (online() && serverUrl.length() && !viaRelay()) {
    HTTPClient h;
    h.setConnectTimeout(relaySet() || byPhone ? 1500 : 4000);   // away, home's address answers nothing: give up on it quickly
    h.setTimeout(4000);
    h.begin(serverUrl + path);
    h.addHeader("x-device", deviceId());               // C-80: which device is asking
    if (relayKey.length() >= 16) h.addHeader("authorization", "Bearer " + relayKey);   // C-93: its own key, at home too
    if (!strcmp(method, "POST")) { h.addHeader("content-type", "application/json"); code = h.POST(body); }
    else code = h.GET();
    out = code == 200 ? h.getString() : "";
    h.end();
    if (code > 0) { awayAt = 0; awayNow = false; }
  }
  if (code < 0 && byPhone && !onLoop) {               // C-473: home did not answer -- the phone, on the tailnet
    int c; String o = phoneHttp(method, path, body, &c);
    if (c > 0) { code = c; out = o; way = "phone"; awayAt = millis(); awayNow = true; }
  }
  if (code < 0 && online() && relaySet() && !usbLive()) {   // home did not answer at all (a refusal is an answer): the relay -- never with the cable here (C-179)
    out = relayHttp(method, path, body, &code);
    way = "relay";
    awayAt = code > 0 ? millis() : 0;                  // the relay answered (even "home is asleep"): away, for a while
    if (code > 0) awayNow = true;
  }
  lastCode = code;
  if (ok) *ok = code == 200;
  if (millis() - asked > 1500)
    Serial.printf("net: slow %s %s %lu ms (%lu waiting its turn) code %d by %s\n", method, path.c_str(), (unsigned long)(millis() - asked),
                  (unsigned long)(heldAt - asked), code, way);
  return out;
}

bool httpState(const char *method, const String &path, const String &body) {
  bool ok;
  String got = http(method, path, body, &ok);
  return ok && takeState(got);
}

bool usbLive() { return usbSeen && millis() - usbSeen < USB_FRESH_MS; }
// C-55: the phone, over Bluetooth, is a bridge as the cable is -- the same lines, both ways. The cable wins when both
// are here, so nothing is ever said twice.
// C-57: no freshness for the phone. A cable can sit plugged in with no bridge behind it, so USB must be heard from;
// a paired phone that is connected and listening IS the app (iOS wakes it for each line, even in a pocket), and it
// goes quiet in the background because iOS pauses its timers, not because it has gone.
bool phoneLive() { return phoneSeen && linkPhoneHere(); }
bool bridgeLive() { return usbLive() || phoneLive(); }
void bridge(const String &line) { if (usbLive()) Serial.println(line); else linkSend(line); }

// ---- C-32: the site and the device, linked. The site's COMMANDS arrive down the cable (CMD lines, from the bridge) or
// over Wi-Fi (GET /api/device/commands); each is answered with a RESULT the same way. LIST asks what routines this
// board has, so the site's list is the board's own.
String routinesJson() {
  JsonDocument d;
  d["firmware"] = String(board.id) + " 3 " + COMPANION_BUILD;   // C-91: which build, for the site
  if (loraRadio().length()) d["lora"] = loraRadio();             // C-175: its chip and band, for the site
  JsonArray list = d["types"].to<JsonArray>();
  for (int i = 0; i < typeCount; i++) {
    JsonObject t = list.add<JsonObject>();
    t["name"] = types[i].name; t["radio"] = types[i].radio;
    JsonArray r = t["routines"].to<JsonArray>();
    for (int k = 0; k < types[i].count; k++) r.add(types[i].routines[k].name);
  }
  String out; serializeJson(d, out);
  return out;
}

void sendResult(long id, bool ok, const String &text) {
  JsonDocument d; d["id"] = id; d["ok"] = ok; d["text"] = text;
  String out; serializeJson(d, out);
  if (bridgeLive()) bridge("RESULT " + out);
  else http("POST", "/api/device/results", out);
}

void runRoutine();
void report(const String &kind, const String &detail);
void handleCommand(JsonVariant c) {
  long id = c["id"] | -1;
  String type = c["type"] | "";
  wake();
  if (type == "run") {
    String want = c["routine"] | "";
    if (!st.carrying) return sendResult(id, false, "Routines are a daemon's: send one to the board from the game first.");
    for (int i = 0; i < typeCount; i++)
      for (int k = 0; k < types[i].count; k++)
        if (want == String(types[i].name) + "/" + types[i].routines[k].name) {
          if (types[i].routines[k].run == runTheaterMode)   // it holds the board's controls until the top button
            return sendResult(id, false, "THEATER MODE is run on the board itself: it makes the dial and the button the remote.");
          if (types[i].routines[k].run == runSlots)         // C-149: so does the CASINO, until it is left
            return sendResult(id, false, "SLOTS is played on the board itself.");   // DRAFT
          typeAt = i; routineAt = k;
          runRoutine();
          return sendResult(id, true, runResult);
        }
    return sendResult(id, false, "This board has no routine " + want + ".");
  }
  if (type == "ir") {                         // C-34: one IR code from the site's search
    String code = c["code"] | "0";
    String out = runFlareCode(c["protocol"] | "", strtoull(code.c_str(), nullptr, 0), c["bits"] | 0, c["repeat"] | 0,
                              c["keep"] | false);
    for (int i = 0; i < typeCount; i++) if (!strcmp(types[i].name, "FLARE")) typeAt = i;
    runResult = out; screen = RUN; dirty = true;
    report("routine", "FLARE/" + String((const char *)(c["label"] | "A CODE FROM THE SITE")));
    return sendResult(id, !out.startsWith("Could not"), out);
  }
  if (type == "update") {                     // C-335: the site's or app's UPDATE -- the card's firmware installed, then a restart
    String why = firmwareInstall();
    return sendResult(id, false, why);
  }
  if (type == "network") {                    // C-52: the site forgets a network (C-93: by name, everywhere)
    int index = c["ssid"].is<const char *>() ? networkIndex(c["ssid"] | "") : (c["index"] | -1);
    String gone = index >= 0 && index < knownCount ? knownSsid[index] : "";
    forgetNetwork(index);
    reportNetworks();
    return sendResult(id, gone.length() > 0, gone.length() ? "Forgot " + gone + "." : "No such network.");
  }
  if (type == "remote") {                     // C-51: the site manages the remotes
    String op = c["op"] | "", out;
    int index = c["index"] | -1;
    if (op == "activate") { flareSetActive(index); out = daemonName() + " uses " + flareName(flareActive()) + " now."; }
    else if (op == "remove") out = flareRemove(index);
    else if (op == "rename") out = flareRename(index, c["name"] | "");          // C-59
    else if (op == "add") {
      String proto[3]; uint64_t value[3]; uint16_t bits[3], repeat[3];
      JsonArray b = c["buttons"].as<JsonArray>();
      if (b.size() != 3) return sendResult(id, false, "A remote is three buttons: power, volume up, volume down.");
      for (int i = 0; i < 3; i++) {
        proto[i] = b[i]["protocol"] | ""; String code = b[i]["code"] | "0";
        value[i] = strtoull(code.c_str(), nullptr, 0); bits[i] = b[i]["bits"] | 0; repeat[i] = b[i]["repeat"] | 0;
      }
      out = flareAdd(c["name"] | "A REMOTE", proto, value, bits, repeat);
    } else return sendResult(id, false, "No such remote operation.");
    reportRemotes();
    return sendResult(id, true, out);
  }
  if (type == "wifi") {                       // C-33: only ever arrives down the cable
    String ssid = c["ssid"] | "";
    learnNetwork(ssid, c["password"] | "", c["server"] | "");
    say("Learned it");
    reportNetworks();
    return sendResult(id, true, daemonName() + " learned " + ssid + ", and joins it whenever it is near.");
  }
  sendResult(id, false, "This board does not know the command " + type + ".");
}

// C-51, C-52: the board's remotes and networks, for the site -- down the cable, or over Wi-Fi
void reportRemotes() {
  if (bridgeLive()) { bridge("REMOTES " + flareRemotesJson()); return; }   // C-165: the bridge hands back RSHARED
  bool ok;
  String got = http("POST", "/api/device/remotes", flareRemotesJson(), &ok);
  if (ok) flareTakeShared(got);                            // C-165: the one list, as this board proved itself
}
// C-165: a board with IR out tells its remotes again every ten minutes while it is in touch, and takes the shared list
// back -- so a remote taught on another board reaches it without a link of its own starting
void remotesLoop(uint32_t now) {
  static uint32_t at = 0;
  if (!board.ir || !(bridgeLive() || online()) || (at && now - at < 600000)) return;
  if (!at) { at = now; return; }                           // the link's own start reports first (LIST, pollCommands)
  at = now;
  reportRemotes();
}
// C-93: down the cable, with the passwords (the bridge, on the server's own machine, hands back the shared list as NETS);
// over the phone's Bluetooth, names only; over Wi-Fi, with them only when this board has its own key to prove itself.
void reportNetworks() {
  netsDue = false;
  if (usbLive()) { Serial.println("NETWORKS " + networksJson(true)); return; }
  if (phoneLive()) { linkSend("NETWORKS " + networksJson(false)); return; }
  bool ok;
  String got = http("POST", "/api/device/networks", networksJson(relayKey.length() >= 16), &ok);
  if (ok) takeShared(got);
}

// C-134 (the code-health review, 2026-10-18): a report over Wi-Fi that fails is tried again 30 s later, doubling to five
// minutes, never on the next pass of the loop -- with the companion asleep each try blocks for its connect timeout (or is
// one relay run): the dial froze and the battery and the relay's runs drained. The first that works resets it.
static uint32_t netRetryAt = 0, netBackoff = 0;
static bool netMayTry(uint32_t now) { return !netBackoff || (int32_t)(now - netRetryAt) >= 0; }
static void netFailed(uint32_t now) { netBackoff = netBackoff ? min(netBackoff * 2, 300000u) : 30000u; netRetryAt = now + netBackoff; }
static void netWorked() { netBackoff = 0; }

String artTold = "not asked";               // C-97: how the last fetch of the daemon's picture went
bool routinesPosted = false;
uint32_t commandsAt = 0;
void pollCommands(uint32_t now) {
  if (!routinesPosted && netMayTry(now)) {
    routinesPosted = !http("POST", "/api/device/routines", routinesJson()).isEmpty();
    if (routinesPosted) { netWorked(); reportRemotes(); reportNetworks(); } else netFailed(now);
  }
  if (now - commandsAt < (viaRelay() ? 20000u : 2000u)) return;   // C-82: each one through the relay is an n8n run
  commandsAt = now;
  bool ok;
  String got = http("GET", "/api/device/commands", "", &ok);
  if (!ok) return;
  JsonDocument d;
  if (deserializeJson(d, got)) return;
  for (JsonVariant c : d["commands"].as<JsonArray>()) handleCommand(c);
}

// SHOT: the screen as it is, down the cable -- so the layout can be checked without looking at the board
// (shot.py on the computer makes it a PNG). The sprite's own 16-bit pixels, as stored, base64 in lines.
void shot() {
  const uint8_t *px = (const uint8_t *)canvas.getBuffer();
  int bpp = canvas.getColorDepth() > 8 ? 2 : 1;           // C-97: the M5GO draws in 256 colours (RGB332), one byte each
  Serial.printf("SHOT %d %d %d\n", W, H, bpp * 8);
  static unsigned char line[1025];
  for (size_t at = 0; at < (size_t)W * H * bpp; at += 768) {
    size_t n = min((size_t)768, (size_t)W * H * bpp - at), got = 0;
    mbedtls_base64_encode(line, sizeof line, &got, px + at, n);
    Serial.write(line, got); Serial.write('\n');
  }
  Serial.println("SHOT END");
}

// One line from a bridge -- the cable's (usb_bridge.py) or the phone's (C-55, over Bluetooth) -- answered the way it came.
void handleLine(String line, bool fromPhone) {
  auto reply = [&](const String &out) { if (fromPhone) linkSend(out); else Serial.println(out); };
  uint32_t &seen = fromPhone ? phoneSeen : usbSeen;
  line.trim();
  // C-179 (2026-10-31): any line from the cable's bridge says a bridge is there -- not only a STATE read whole. Until one
  // was, a board on the cable polled Wi-Fi (home's old address, then the relay's HTTPS, ~5 s blocked each) and the
  // bridge's states piled up unread past the 4 KB buffer. C-178: a board that knows no network asks at once.
  if (!fromPhone && line.length()) {
    if (!usbLive() && knownCount == 0) netsDue = true;
    usbSeen = millis();
  }
  if (fromPhone && line.startsWith("ANSWER ")) { phoneAnswered(line.substring(7)); return; }   // C-473
  if (line.startsWith("STATE ")) {
    if (takeState(line.c_str() + 6)) seen = millis();       // C-121: the line's own buffer, no copy
    else reply("UNREAD " + String(line.length()) + " STATE " + stateError);   // C-179: and why (lost bytes, or memory)   // the bridge says so, rather than the corner silently not changing
  }
  else if (line.startsWith("ART ")) { if (!takeArt(line.substring(4))) reply("UNREAD " + String(line.length()) + " ART"); }
  else if (line.startsWith("PARTYART ")) {           // C-149: a party daemon, for the CASINO's reels
    if (!casinoTakeArt(line.c_str() + 9)) takeArt(line.substring(9));   // C-241: or fetched ahead (fetchPartyArt), kept by its artKey
  }
  else if (line.startsWith("CELEBRATE ")) celebrate(line.substring(10));
  else if (line.startsWith("SONG ")) trainSongTake(line.c_str() + 5);   // C-479: a TRAIN's song, from the phone or the cable   // C-50, from the bridge
  else if (line == "SHOT" && !fromPhone) { if (dirty && !asleep) draw(); shot(); }   // C-121: what it shows now, not before the line ahead of it
  else if (line == "LIST") { reply("ROUTINES " + routinesJson()); reply("REMOTES " + flareRemotesJson());
                             reply("NETWORKS " + networksJson(!fromPhone)); }
  else if (line.startsWith("NETS ") && !fromPhone) takeShared(line.substring(5));   // C-93: the shared list, by cable only
  else if (line.startsWith("RSHARED ") && !fromPhone) flareTakeShared(line.substring(8));   // C-165: the shared remotes
  else if (line.startsWith("MESH") && !fromPhone) {   // C-72: the LoRa radio, from the computer -- a bench test with two boards
    // MESH? (the radio, the band, who is near) | MESH BEACON | MESH CALL | MESH WAVE [tag] | MESH SAY <tag|*> word
    String rest = line.length() > 5 ? line.substring(5) : "";
    if (line == "MESH?") reply("MESH " + loraStatus());
    else if (rest.startsWith("HEARD ")) {             // C-123: a message as if heard -- MESH HEARD <name> <words> -- for a check
      String r = rest.substring(6); int sp = r.indexOf(' ');
      loraPretendHeard(sp < 0 ? r : r.substring(0, sp), sp < 0 ? "" : r.substring(sp + 1));
    }
    else if (rest == "BEACON" || rest == "CALL") reply(loraSend(rest == "CALL" ? 4 : 1, 0, "") ? "MESH sent" : "MESH not sent (no radio, or nothing carried)");
    else if (rest.startsWith("WAVE")) reply(loraSend(2, rest.length() > 5 ? strtoul(rest.substring(5).c_str(), nullptr, 16) : 0, "") ? "MESH sent" : "MESH not sent");
    else if (rest.startsWith("SAY ")) {
      String r = rest.substring(4); int sp = r.indexOf(' ');
      String to = sp < 0 ? r : r.substring(0, sp), word = sp < 0 ? "" : r.substring(sp + 1);
      reply(loraSend(3, to == "*" ? 0 : strtoul(to.c_str(), nullptr, 16), word) ? "MESH sent" : "MESH not sent");
    }
  }
  else if (line.startsWith("KEY ") && !fromPhone) {   // the controls, from the computer, for a check with SHOT
    String k = line.substring(4);
    if (k == "RIGHT") turn(1); else if (k == "LEFT") turn(-1);
    else if (k == "PRESS") { if (!wake()) press(); }
    else if (k == "BACK") { if (!wake()) back(); }
    // C-121: the three buttons, held and let go (input.cpp) -- read at once, past the debounce, so a SHOT sent right
    // behind a release sees what it did: left for the loop, a release queued behind a SHOT was read as a long hold
    else if (k.startsWith("DOWN ") || k.startsWith("UP ")) {
      if (!board.threeKeys()) reply("KEY no three buttons here");
      else { keyForce(String("ABC").indexOf(k.substring(k.indexOf(' ') + 1)), k.startsWith("DOWN")); delay(35); readKey(); }
    }
    else if (k == "CANCEL") { keyForget(); if (board.threeKeys()) readKey(); wake(); }   // and kept awake, for the next SHOT
    // C-123: the T-Deck's keyboard, from the computer -- each letter as the keyboard gives it
    else if (k.startsWith("TYPE ") || k == "ENTER" || k == "BKSP") {
      if (!board.keyboard) reply("KEY no keyboard here");
      else if (k == "ENTER") keyboardIn(13);
      else if (k == "BKSP") keyboardIn(8);
      else for (unsigned i = 5; i < k.length(); i++) keyboardIn(k[i]);
    }
    if (!asleep) draw();
  }
  else if (line.startsWith("GLASS") && !fromPhone) reply(glassCable(line.substring(5)));   // C-262: the prism's picture, set by eye
  else if (line.startsWith("CMD ")) {
    JsonDocument d;
    if (deserializeJson(d, line.substring(4))) reply("UNREAD " + String(line.length()) + " CMD");
    else if (fromPhone && String(d["type"] | "") == "wifi") reply("UNREAD wifi");   // C-33: a password only down the cable
    else handleCommand(d.as<JsonVariant>());
  }
  else if (line.startsWith("GO ") && !fromPhone) {   // with SHOT, to check a screen from the computer: GO TODAY|DAEMON|INDEX|ROUTINES|DAY|PARTY|FACE|CARE
    String to = line.substring(3);
    wake();
    screen = to == "INDEX" && st.carrying ? INDEX_ENTRY : to == "PARTY" ? PARTY : to == "CARE" && st.carrying ? CARE_GRID : HOME;   // C-68: GO PARTY; C-163: GO CARE
    if (screen == CARE_GRID) gridAt = 0;
    entryTop = 0;
    page = to == "DAEMON" || to == "INDEX" ? DAEMON : to == "ROUTINES" ? ROUTINES_PAGE : to == "DAY" ? DAY_PAGE : to == "FACE" ? FACE_PAGE : TODAY;   // C-162: GO FACE
    draw();
  }
  else if (line == "EARTEST" && !fromPhone) { String radioEarTest(); reply(radioEarTest()); }   // C-101
  else if (line.startsWith("RUN ") && !fromPhone) {   // C-101: RUN <type> <n> -- a routine started from the computer, for a check
    String rest = line.substring(4); int sp = rest.indexOf(' ');
    String name = sp < 0 ? rest : rest.substring(0, sp); int n = sp < 0 ? 0 : rest.substring(sp + 1).toInt();
    int at = -1; for (int i = 0; i < typeCount; i++) if (name == types[i].name) at = i;
    if (at < 0 || n < 0 || n >= types[at].count) reply("RUN no such routine");
    else { wake(); typeAt = at; routineAt = n; screen = LIST; runRoutine(); }
  }
  else if (line.startsWith("TALK ") && !fromPhone) {   // C-66: a check from the computer -- listen this many ms, then answer
    wake(); talkByCable = line.endsWith(" cable");
    talkHold(constrain(line.substring(5).toInt(), 500, 8000));
    talkByCable = false;
    reply("TALKDONE " + String(talkStatus.length() ? talkStatus : String("ok")) + " | peak " + talkPeak + " rms " + talkRms +
          " | heard: " + talkHeard + " | answer: " + talkAnswer.substring(0, 160));
    draw();
  }
  else if (line.startsWith("BATTEST ") && !fromPhone) { batteryFake(line.substring(8).toInt()); reply("BATTEST ok"); }
  else if ((line == "KIT" || line.startsWith("KIT ") || line == "BRAIN" || line.startsWith("BRAIN ")) && !fromPhone) {
    // C-76: the Kit's link (the offline mind) -- KIT tcp host[:port] | uart | off. BRAIN, its old word (C-518 night 4),
    // still works, and is answered in the word it was sent in, so whatever reads "BRAIN ..." keeps reading it.
    String word = line.startsWith("KIT") ? "KIT" : "BRAIN", rest = line.substring(word.length()); rest.trim();
    if (rest.length() && !kitSet(rest)) reply(word + "? tcp <host>[:port] | uart | off");
    else reply(word + " " + kitDescribe());
  }
  else if (line.startsWith("PANEL ") && !fromPhone && board.kind == BoardKind::M5CoreS3) {   // C-75: PANEL C | E, then it restarts
    Preferences p; p.begin("board", false); p.putString("panel", line.substring(6) == "E" ? "E" : "C"); p.end();
    reply("PANEL " + String(line.substring(6) == "E" ? "E" : "C") + " -- restarting"); cableFlush(); delay(100); ESP.restart();
  }
  else if (line.startsWith("RATETEST ") && !fromPhone) { soundDacRate(line.substring(9).toInt()); reply("RATETEST " + String(soundRateTest()) + " ms for 2000 at " + line.substring(9)); }
  else if (line == "RATETEST" && !fromPhone) reply("RATETEST " + String(soundRateTest()) + " ms for 2000");   // C-95
  else if (line == "OUTBOX" && !fromPhone) reply(outboxStatus());   // C-121: the last send, for a check (bench.py)
  else if (line == "PMU" && !fromPhone) reply(chargerDump());       // the Pro's charger, raw (battery.cpp)
  else if (line == "LORADIAG" && !fromPhone) reply(loraDiag());     // the M5 LoRa433's bus (lora.cpp)
  else if (line.startsWith("SPK ") && !fromPhone) { reply(speakerPinTry(line.substring(4))); reply(loraDiag()); }   // the Fire's noise
  else if (line == "MEM" && !fromPhone)                // C-97: what the board has to work with, and its picture
    reply("MEM heap " + String(ESP.getFreeHeap()) + " largest " + String(ESP.getMaxAllocHeap()) + " | art have " + artKeyHave +
          " want " + st.daemon.artKey + " | last " + artTold);
  else if (line == "WATCH" && !fromPhone) reply(watchStatus());   // C-98
  else if (line == "CASTS?" && !fromPhone) reply(castStatus());
  else if (line == "MOTION?" && !fromPhone) reply(motionStatus());
  else if (line == "NIGHT?" && !fromPhone) reply(nightStatus());     // C-200
  else if (line == "SUBTLE?" && !fromPhone) reply(intuitionStatus());   // C-203
  else if (line == "ALARM?" && !fromPhone) reply(clockStatus());     // C-205
  else if (line == "SD?" && !fromPhone) reply(cardStatus());         // C-199
  else if (line == "FIRMWARE?" && !fromPhone) reply(firmwareStatus());   // C-335
  else if (line == "WIFI?" && !fromPhone) reply(wifiStatus());             // what the radio last did: its scan, its join, why it dropped
  else if (line == "UPDATE FROM CARD" && !fromPhone) reply("UPDATE " + firmwareInstall());   // C-335: only returns when it could not
  else if (line == "GPS?" && !fromPhone) reply(gpsStatus());         // C-174   // C-201: the Ultra's motion sensor, for a check
  else if (line == "PLAY?" && !fromPhone) reply(playStatus());      // T-426: the instrument, its lock, the songs
  else if (line == "PLAY UNLOCK" && !fromPhone) { playBenchUnlock(); reply(playStatus()); }   // T-426: a bench check
  else if (line.startsWith("I2C ") && !fromPhone) {               // C-136: I2C sda scl -- who answers on those pins
    int sda = line.substring(4).toInt(), scl = line.substring(line.lastIndexOf(' ') + 1).toInt();
    // a bus held low (no pull-ups, or a chip holding it) hangs every address's wait: looked at first, and refused
    pinMode(sda, INPUT_PULLUP); pinMode(scl, INPUT_PULLUP); delay(2);
    if (!digitalRead(sda) || !digitalRead(scl)) { reply("I2C " + String(sda) + "/" + String(scl) + ": held low, not scanned"); return; }
    Wire.end(); Wire.begin(sda, scl); Wire.setTimeOut(10);
    String s = "I2C " + String(sda) + "/" + String(scl) + ":";
    for (uint8_t a = 1; a < 127; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) { char h[6]; snprintf(h, sizeof h, " %02X", a); s += h; } }
    pinMode(sda, INPUT_PULLDOWN); pinMode(scl, INPUT_PULLDOWN); delay(2);
    s += "  levels with pull-downs " + String(digitalRead(sda)) + String(digitalRead(scl));
    Wire.begin(sda, scl);
    reply(s);
  }    // C-134: the broadcasts this board has, and how each came
  else if (line.startsWith("CAST ") && !fromPhone) {             // C-134: a bench test -- CAST act WAVE, CAST say hello
    String r = line.substring(5); int sp = r.indexOf(' ');
    String k = sp < 0 ? r : r.substring(0, sp), b = sp < 0 ? "" : r.substring(sp + 1);
    reply(castSend(k == "say" ? CAST_SAY : CAST_ACT, b) ? "CAST sent" : "CAST not sent: no daemon hosted here");
  }
  else if (line == "PING") { seen = millis(); reply("PONG"); }
}

void readUsb() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') { handleLine(lineIn, false); lineIn = ""; }
    else if (lineIn.length() < 6000) lineIn += c;   // an ART line is ~3 KB
  }
}

// C-15: what the meeting radio heard, and this board's own tag, told to the server -- through a bridge (MET, BEACON
// lines) or over Wi-Fi; kept a while when there is neither. A meeting is a small event: a flash and a word, never a
// sound and never on a sleeping board (it must never pester).
std::vector<String> metWaiting, saidWaiting;
void meetNfc(int species, const String &tag) { if (metWaiting.size() < 8) metWaiting.push_back(String(species) + " " + tag + " nfc"); }   // C-176
String beaconTold;
void meetReport() {
  int species; String tag; bool mine;
  while (meetTakeHeard(species, tag, mine)) {
    if (metWaiting.size() < 8) metWaiting.push_back(String(species) + " " + tag);
    if (!mine && !asleep) { ledsFlash(); say("A daemon nearby"); }
    intuitionHeard(tag, false, mine);                             // C-203: close, on Bluetooth
  }
  int relayed; String dir, kind, text;                            // C-72: the same over LoRa, with how far it came
  while (loraTakeHeard(species, tag, relayed, mine)) {
    if (metWaiting.size() < 8) metWaiting.push_back(String(species) + " " + tag + " lora " + String(relayed));
    if (!mine && !asleep) { ledsFlash(); say("A daemon nearby"); }
    intuitionHeard(tag, true, mine);                              // C-203: far off, on LoRa -- a read's NEAR
  }
  while (loraTakeSaid(dir, kind, species, tag, relayed, text))
    if (saidWaiting.size() < 8) saidWaiting.push_back(dir + " " + kind + " " + String(species) + " " + tag + " " + String(relayed) + " " + text);
  bool link = bridgeLive() || online();
  if (!link) return;
  uint32_t now = millis();
  bool wifi = !bridgeLive();
  if (wifi && !netMayTry(now)) return;                            // a report failed lately: not on every pass (above)
  auto failed = [&]() { netFailed(now); };
  bool sent = false;                                              // one went through over Wi-Fi: the companion is there
  String cast;                                                    // C-134: a broadcast sent, or heard by radio
  while (castTakeReport(cast)) {
    if (!wifi) bridge("CAST " + cast);
    else if (http("POST", "/api/device/broadcast", cast).isEmpty()) { castPutBack(cast); failed(); return; }   // kept, tried later
    else sent = true;
  }
  String listen;
  if (meetTakeListen(listen)) {
    if (bridgeLive()) bridge(listen);
    else {
      int a = listen.indexOf(' ', 7), b = listen.indexOf(' ', a + 1);
      http("POST", "/api/device/listen", "{\"started\":" + listen.substring(7, a) + ",\"devices\":" + listen.substring(a + 1, b) +
           ",\"beacons\":" + listen.substring(b + 1) + "}");
    }
  }
  String own = meetOwnPeer();
  if (own.length() && own != beaconTold) {
    if (bridgeLive()) bridge("BEACON " + own);
    else if (http("POST", "/api/device/beacon", "{\"peer\":\"" + own + "\"}").isEmpty()) { failed(); return; }
    else sent = true;
    beaconTold = own;
  }
  while (!metWaiting.empty()) {
    String m = metWaiting.front();
    if (bridgeLive()) bridge("MET " + m);
    else {
      int sp = m.indexOf(' '), sp2 = m.indexOf(' ', sp + 1);
      String peer = sp2 < 0 ? m.substring(sp + 1) : m.substring(sp + 1, sp2);
      String how = sp2 < 0 ? "" : m.endsWith(" nfc") ? ",\"how\":\"nfc\"" : ",\"how\":\"lora\",\"hops\":" + m.substring(m.lastIndexOf(' ') + 1);   // C-176: nfc
      String body = "{\"species\":\"" + m.substring(0, sp) + "\",\"peer\":\"" + peer + "\"" + how + "}";
      if (http("POST", "/api/device/met", body).isEmpty()) { failed(); return; }
      sent = true;
    }
    metWaiting.erase(metWaiting.begin());
  }
  while (!saidWaiting.empty()) {                                  // C-72: a wave or a word, in or out
    String m = saidWaiting.front();
    if (bridgeLive()) bridge("SAID " + m);
    else {
      JsonDocument d; int a = 0;
      const char *keys[] = { "dir", "kind", "species", "peer", "hops" };
      for (int k = 0; k < 5; k++) { int b = m.indexOf(' ', a); d[keys[k]] = m.substring(a, b); a = b + 1; }
      d["hops"] = d["hops"].as<String>().toInt(); d["text"] = m.substring(a);
      String body; serializeJson(d, body);
      if (http("POST", "/api/device/message", body).isEmpty()) { failed(); return; }
      sent = true;
    }
    saidWaiting.erase(saidWaiting.begin());
  }
  if (wifi && sent) netWorked();                                  // the companion answered
}

void readPhone() {                                  // C-55
  String line;
  for (int i = 0; i < 4 && linkTake(line); i++) handleLine(line, true);
}

// C-13: using the device is tending the daemon. Each routine run is told to the server -- over the cable through the
// bridge (an INTERACT line), or over Wi-Fi -- where the daemon's life will read it.
// C-121 (the user, 2026-10-15: "presume the happy path show the screen feedback and then send to the server"): over
// Wi-Fi it goes into the OUTBOX, and a task of its own sends it, so the board never waits on the network -- home could
// take seconds to answer, the relay fifteen, and every press waited with it. Kept in order and sent again until someone
// answers (a refusal is an answer, and drops it); the cable or the phone, when they come, carry what is still waiting.
// The state the server answers with comes back to the loop (reportLoop), which alone draws -- and only once nothing is
// left to send, so an answer to the first of two cares never undoes the second on the screen.
struct Told { char kind[16]; char detail[48]; };
static QueueHandle_t outbox = nullptr;
static volatile bool sending = false;
static String *stateMail = nullptr;                    // from the task, for the loop
static String *saidMail = nullptr;                     // C-196: the daemon's own line after a care, for the loop
static String *songMail = nullptr;                     // C-479: a TRAIN's song, for the loop to sing
// C-479: the "song" in a care's answer, as its own JSON -- "" when there is none
static String songIn(const String &answer) {
  if (answer.indexOf("\"song\"") < 0) return "";
  JsonDocument d;
  if (deserializeJson(d, answer) || d["song"].isNull()) return "";
  String out; serializeJson(d["song"], out); return out;
}
static const uint32_t SAID_MS = 3500;                  // long enough to read 36 characters
// C-196 (C-180 (2)): a care's answer carries `said`, a line written for the daemon's mood and the day (no model)
// C-204: and `under`, once the save holds THE SUBTLE LAYER -- carried after it, past a unit separator
static String saidIn(const String &answer) {
  JsonDocument d;
  if (!answer.length() || deserializeJson(d, answer)) return "";
  String said = d["said"] | "", under = d["under"] | "";
  return said.length() && under.length() ? said + '\x1f' + under : said;
}
// the line, then the words under it in the book's purple (intuition.cpp)
static void sayMail(const String &m) {
  int cut = m.indexOf('\x1f');
  say(cut < 0 ? m : m.substring(0, cut), SAID_MS);
  if (cut >= 0) intuitionUnder(m.substring(cut + 1), SAID_MS);
}
static portMUX_TYPE mailMux = portMUX_INITIALIZER_UNLOCKED;
bool netBusy() { return sending || (outbox && uxQueueMessagesWaiting(outbox)); }
// what OUTBOX down the cable reports: the last send -- its answer, how long it took, which way it went -- and the tries
static volatile int sentCode = 0, sentTries = 0; static volatile uint32_t sentMs = 0; static volatile bool sentAway = false;
String outboxStatus() {
  return "OUTBOX waiting " + String(outbox ? (int)uxQueueMessagesWaiting(outbox) : -1) + " | last " + String(sentCode) +
         " in " + String(sentMs) + " ms via " + (sentAway ? "relay" : "home") + " after " + String(sentTries) + " tries";
}

// One try at the oldest waiting: told, or refused (dropped), or no answer (kept). True when no one answered, and the
// next try should wait. The state the server answers the last of them with is mailed to the loop.
static int tries = 0;
static uint32_t sendAfter = 0;                         // a care's drawing and hop come first (the loop's own sending)
static bool sendOne() {
  Told t;
  if (netLock) xSemaphoreTakeRecursive(netLock, portMAX_DELAY);
  sending = true;
  bool ok = false; int code = -1;
  if (xQueuePeek(outbox, &t, 0) == pdTRUE) {             // still here: the cable may have carried it meanwhile
    JsonDocument d; d["kind"] = t.kind; d["detail"] = t.detail;
    String body; serializeJson(d, body);
    uint32_t t0 = millis();
    String answer = http("POST", "/api/device/interact", body, &ok);
    code = lastCode;
    String said = ok ? saidIn(answer) : "", song = ok ? songIn(answer) : "";
    if (song.length()) {                                 // C-479
      String *m = new String(song);
      portENTER_CRITICAL(&mailMux); String *old = songMail; songMail = m; portEXIT_CRITICAL(&mailMux);
      delete old;
    }
    if (said.length()) {
      String *m = new String(said);
      portENTER_CRITICAL(&mailMux); String *old = saidMail; saidMail = m; portEXIT_CRITICAL(&mailMux);
      delete old;
    }
    sentTries = ++tries; sentCode = code; sentMs = millis() - t0; sentAway = viaRelay();
    if (ok || code > 0) { xQueueReceive(outbox, &t, 0); tries = 0; }   // told -- or refused, which sending again would not change
    if (ok && !uxQueueMessagesWaiting(outbox)) {         // the last of them: its new life, for the loop
      bool got; String s = http("GET", "/api/device/state", "", &got);
      if (got && !outboxTask) { takeState(s); lastPoll = millis(); dirty = true; }   // this is the loop: taken here, no copy
      else if (got) {
        String *m = new String(s);
        portENTER_CRITICAL(&mailMux); String *old = stateMail; stateMail = m; portEXIT_CRITICAL(&mailMux);
        delete old;
      }
    }
  }
  sending = false;
  if (netLock) xSemaphoreGiveRecursive(netLock);
  return !ok && code <= 0;
}

static void outboxLoop(void *) {
  Told t;
  for (;;) {
    runDeferred();                                       // what the loop left for it, away
    if (xQueuePeek(outbox, &t, pdMS_TO_TICKS(250)) != pdTRUE) continue;
    if (bridgeLive() || !online()) { vTaskDelay(pdMS_TO_TICKS(1000)); continue; }   // the cable carries it, or no network yet
    if (sendOne()) vTaskDelay(pdMS_TO_TICKS(5000));       // no one answered: again in a while
  }
}

// Seen 2026-10-15 on the M5GO, which has no PSRAM: with the outbox's task (even at 4 KB) and the tune's, 11 KB of heap
// was left and its largest block 5 KB, too small to read its daemon's picture; without them, 18 KB and 14 KB, and it
// read it. So a board without PSRAM keeps the outbox but not its task: the loop sends (reportLoop), once the care has
// been drawn and its hop played -- a quarter of a second at home, and a try that is not answered waits ten seconds.
void reportBegin() {
  loopTask = xTaskGetCurrentTaskHandle();               // setup runs on the loop's task
  outbox = xQueueCreate(psramFound() ? 16 : 8, sizeof(Told));
  if (!outbox || !psramFound()) return;
  netLock = xSemaphoreCreateRecursiveMutex();
  if (!netLock || xTaskCreate(outboxLoop, "outbox", 8192, nullptr, 1, &outboxTask) != pdPASS) outboxTask = nullptr;   // the loop sends
}

void report(const String &kind, const String &detail) {
  if (bridgeLive()) { bridge("INTERACT " + kind + " " + detail); return; }
  if (!outbox) {
    JsonDocument d; d["kind"] = kind; d["detail"] = detail;
    String body; serializeJson(d, body);
    String answer = http("POST", "/api/device/interact", body);
    if (answer.length()) {
      String said = saidIn(answer), song = songIn(answer);
      if (said.length()) sayMail(said);
      if (song.length()) trainSongTake(song.c_str());   // C-479
      httpState("GET", "/api/device/state", "");   // its new life
    }
    return;
  }
  // C-175: out of reach, a fix or a night goes on the air too, for one of the user's boards to tell the companion now
  if (!online() && (kind == "where" || kind == "night")) loraRelay(kind, detail);
  Told t;
  strlcpy(t.kind, kind.c_str(), sizeof t.kind); strlcpy(t.detail, detail.c_str(), sizeof t.detail);
  // full (long out of touch): on the Ultra it waits on the card (C-199) -- a long walk's fixes, a night -- else it is not kept
  if (xQueueSend(outbox, &t, 0) != pdTRUE) cardAppendLine("waiting.txt", kind + "\t" + detail);
  sendAfter = millis() + 600;
}
// C-199: what waited on the card, back into the outbox a few at a time once it has room and the companion is in reach
static void drainCard() {
  static uint32_t at = 0;
  if (millis() - at < 10000) return;
  at = millis();
  if (!outbox || uxQueueMessagesWaiting(outbox) || !(online() || bridgeLive()) || !cardHas("waiting.txt")) return;
  String all = cardRead("waiting.txt"), rest;
  int taken = 0, from = 0;
  while (from < (int)all.length()) {
    int nl = all.indexOf('\n', from); if (nl < 0) nl = all.length();
    String line = all.substring(from, nl); from = nl + 1;
    int tab = line.indexOf('\t');
    if (tab <= 0) continue;
    if (taken < 8) {
      Told t; strlcpy(t.kind, line.substring(0, tab).c_str(), sizeof t.kind); strlcpy(t.detail, line.substring(tab + 1).c_str(), sizeof t.detail);
      if (xQueueSend(outbox, &t, 0) == pdTRUE) { taken++; continue; }
    }
    rest += line + "\n";
  }
  if (rest.length()) cardWrite("waiting.txt", rest); else cardRemove("waiting.txt");
}

// C-121: every pass of the loop -- the state the outbox brought back, and what is waiting carried by the cable or phone
void reportLoop() {
  drainCard();                                           // C-199
  portENTER_CRITICAL(&mailMux); String *m = stateMail; stateMail = nullptr; portEXIT_CRITICAL(&mailMux);
  if (m) {
    if (!netBusy()) { takeState(*m); lastPoll = millis(); dirty = true; }   // more to send: its own answer will come
    delete m;
  }
  portENTER_CRITICAL(&mailMux); String *s = saidMail; saidMail = nullptr; portEXIT_CRITICAL(&mailMux);
  if (s) { sayMail(*s); delete s; }
  portENTER_CRITICAL(&mailMux); String *g = songMail; songMail = nullptr; portEXIT_CRITICAL(&mailMux);
  if (g) { trainSongTake(g->c_str()); delete g; }      // C-479
  if (outbox && uxQueueMessagesWaiting(outbox) && bridgeLive() && (!netLock || xSemaphoreTakeRecursive(netLock, 0) == pdTRUE)) {
    Told t;
    while (xQueueReceive(outbox, &t, 0) == pdTRUE) bridge(String("INTERACT ") + t.kind + " " + t.detail);
    if (netLock) xSemaphoreGiveRecursive(netLock);
  }
  // no task to send it (a board without PSRAM): the loop does, after the care's drawing and hop -- and once the speaker
  // has let go of its memory: on the M5GO an HTTP request with the DAC's buffers still held ran out (abort() in operator
  // new, seen 2026-10-15, a SHOT having held the loop past the moment the DAC is let go)
  static uint32_t retryAt = 0;
  uint32_t now = millis();
  if (outbox && !outboxTask && uxQueueMessagesWaiting(outbox) && !bridgeLive() && online() && soundQuiet() &&
      (int32_t)(now - sendAfter) > 0 && (int32_t)(now - retryAt) > 0 && sendOne())
    retryAt = millis() + 10000;
}

// C-36: the device asks for its daemon's art when the state names art it does not have -- first from the pictures it
// keeps (state.cpp), then through the bridge (ART?), then over Wi-Fi itself. A daemon newly carried is asked for at once;
// a bridge that has not answered in 2.5 s is passed over for Wi-Fi where there is Wi-Fi (the phone, asleep in a pocket,
// left the shadow there for minutes); a failure is asked again after five seconds, so a missing server is not asked in
// a loop. With nothing wanted, the party's pictures are fetched ahead, one every three seconds, so a change shows at once.
// C-241: and through the phone where there is no Wi-Fi (PARTYART?, which the app already answers for the CASINO): the
// user's Ultra has no Wi-Fi away from home, so the party was never fetched ahead and every change waited on the phone.
static void fetchPartyArt() {
  static uint32_t nextAt = 0;
  bool viaPhone = !online() && phoneLive() && !usbLive();
  if (!psramFound() || (int32_t)(millis() - nextAt) < 0 || !(viaPhone || (online() && !bridgeLive()))) return;
  for (int i = 0; i < st.partyN; i++) {
    const Member &m = st.party[i];
    if (m.slot < 0 || !m.artKey.length() || artCached(m.artKey)) continue;
    if (artFromCache(m.artKey)) { nextAt = millis() + 200; return; }          // on the card, or the flash
    if (viaPhone) { linkSend("PARTYART? " + String(m.slot)); nextAt = millis() + 8000; return; }
    bool ok; String got = http("GET", "/api/device/art?slot=" + String(m.slot), "", &ok);
    nextAt = millis() + (ok && takeArt(got) ? 3000 : 30000);
    return;
  }
}
// C-327: the other daemon's picture, as the party's are fetched -- by its slot, kept under the key the reply names
void fetchTogetherArt() {
  Together &t = st.together;
  static uint32_t nextAt = 0;
  if (!t.on || t.slot < 0 || !t.artKey.length() || artCached(t.artKey) || (int32_t)(millis() - nextAt) < 0) return;
  if (artFromCache(t.artKey)) return;
  if (!online()) { nextAt = millis() + 30000; return; }
  bool ok; String got = http("GET", "/api/device/art?slot=" + String(t.slot), "", &ok);
  JsonDocument d;
  if (ok && !deserializeJson(d, got)) { String k = d["artKey"] | ""; if (k.length()) t.artKey = k; }
  nextAt = millis() + (ok && takeArt(got) ? 3000 : 30000);
}
void askForArt() {
  fetchTogetherArt();
  const String &key = st.daemon.artKey;
  if (!st.carrying || !key.length() || key == artKeyHave) { fetchPartyArt(); return; }
  static String wanted; static bool bridged = false;
  if (wanted != key) { wanted = key; artAskedAt = 0; bridged = false; if (artFromCache(key)) { artTold = "kept"; return; } }
  if (artAskedAt && millis() - artAskedAt < (bridged && online() ? 2500u : 5000u)) return;
  artAskedAt = millis();
  static int asks = 0;                                     // C-241: so MEM says how long the bridge has been asked
  if (bridgeLive() && !bridged) { bridged = true; bridge("ART?"); artTold = "asked the " + String(usbLive() ? "cable" : "phone") + " x" + String(++asks); return; }
  bridged = false;
  if (!online()) {
    if (bridgeLive()) { bridged = true; bridge("ART?"); artTold = "asked the " + String(usbLive() ? "cable" : "phone") + " x" + String(++asks); }
    else artTold = "no Wi-Fi, no phone";
    return;
  }
  asks = 0;
  bool ok;
  String got = http("GET", "/api/device/art", "", &ok);
  artTold = !ok ? "fetch failed (" + String(got.length()) + " bytes)" : takeArt(got) ? "taken" : "unread (" + String(got.length()) + " bytes)";
}


// C-63: the battery, read every 20 s; the server hears about it when it changes enough to matter (over Wi-Fi -- the
// cable and the phone carry it later).
static uint32_t batAt = 0, batToldAt = 0;
static int batToldPct = -100; static bool batToldCharging = false;
static bool batWarned = false; static int batEmptyReads = 0;
static int batFakePct = -1; static uint32_t batFakeUntil = 0;     // BATTEST <pct>: a check from the computer, 30 s
void batteryFake(int pct) { batFakePct = pct; batFakeUntil = millis() + 30000; batAt = 0; }

// C-63, the user's rule: warn at 15%, sleep at 5%. The sleep is the chip's deep sleep, so the cell is not run flat: only
// the top button wakes it (the board starts again), and a board still empty shows the word and sleeps again.
static void batteryRules() {
  if (!bat.present || bat.percent < 0 || bat.usb) { batWarned = false; batEmptyReads = 0; return; }
  if (bat.percent > 17) batWarned = false;
  if (bat.percent <= 15 && !batWarned) { batWarned = true; say("BATTERY LOW"); }    // DRAFT
  batEmptyReads = bat.percent <= 5 ? batEmptyReads + 1 : 0;                       // twice, so one bad read cannot
  if (batEmptyReads < 2) return;
  if (batFakeUntil) { say("WOULD SLEEP NOW"); Serial.println("BATTEST would sleep now"); return; }   // a check never sleeps it
  switchOff("CHARGE ME");                                                          // DRAFT
}

// The board switched off -- the 5% rule's way (C-63), and now asked for (the user, 2026-10-15: "there is no way to turn
// it off other than letting the sleep time out"): its own off where it has one (the CoreS3's PMU, the Dial's power
// hold, the watch's PMU), else the chip's deep sleep woken by its top button (C-79) or B -- the M5GO and Fire's IP5306
// first let cut the power once it is idle, so on their battery they are off and their power button starts them. On USB
// a board cannot be off: it sleeps deeply, and that button wakes it.
const char *startAgain() {
  if (board.power == Power::PmuIP5306 || board.power == Power::PmuAXP192 || board.kind == BoardKind::M5CoreS3) return "Its power button starts it again.";   // DRAFT; C-148 the StickC-Plus
  if (board.sideKey >= 0) return "The top button starts it again.";                // DRAFT
  if (board.kind == BoardKind::TDisplayPro) return "The bottom-right button starts it again.";   // DRAFT
  return board.threeKeys() ? "B starts it again." : "Its button starts it again."; // DRAFT
}
void switchOff(const String &word) {
  say(word); draw(); delay(1500);
  ledsSleep(true); backlight(false);
  boardIdleOff();
  if (boardPowerOff()) delay(500);                                                 // C-75: the CoreS3 switches itself off
  int wakePin = board.sideKey >= 0 ? board.sideKey : board.encKey;                 // the top button (C-79), or B
  esp_sleep_enable_ext0_wakeup((gpio_num_t)wakePin, 0);
  esp_deep_sleep_start();                                                          // still here (on USB): asleep, deeply
}

void batteryLoop(uint32_t now) {
  // C-182 (the user, 2026-10-24: "it should make a tone the moment u plug it in so u know it has contact"): the cable
  // going in a rising pair, coming out a falling one -- asked of the PMU three times a second where there is one, else
  // as the battery's reading sees it
  // a change counts once it has held for two readings running (0.6 s): a loose cable flickering would otherwise sound,
  // and post the battery, several times a second
  static int cableWas = -1, cableNew = -1; static uint32_t cableAt = 0;
  if (now - cableAt > 300) {
    cableAt = now;
    int in = watchCableIn();
    if (in < 0) in = bat.present ? (bat.usb ? 1 : 0) : -1;
    if (in >= 0 && cableWas >= 0 && in != cableWas) {
      if (cableNew != in) cableNew = in;                     // seen once: wait for the next reading
      else {
        if (!batFakeUntil) { soundTurn(in ? 1 : -1); batAt = 0; }   // and read it now
        cableWas = in; cableNew = -1;
      }
    } else { cableNew = -1; if (in >= 0) cableWas = in; }
  }
  if (batAt == 0 || now - batAt > 20000) {                   // C-63: the battery, and the server told when it matters
    batAt = now;
    Battery was = bat;
    batteryRead(bat);
    if (batFakeUntil && now > batFakeUntil) { batFakeUntil = 0; batWarned = false; batEmptyReads = 0; }
    if (batFakeUntil) { bat.present = true; bat.percent = batFakePct; bat.usb = false; bat.charging = false; }
    if (bat.percent != was.percent || bat.charging != was.charging || bat.usb != was.usb) dirty = true;
    batteryRules();
    bool tell = bat.present && (abs(bat.percent - batToldPct) >= 5 || bat.charging != batToldCharging || now - batToldAt > 600000);
    if (tell && bridgeLive()) {                                // C-104: down the cable or through the phone -- it never was
      batToldAt = now; batToldPct = bat.percent; batToldCharging = bat.charging;
      bridge("BATTERY " + String(bat.percent) + " " + String(bat.mv) + " " + (bat.charging ? 1 : 0) + " " + (bat.full ? 1 : 0) + " " + (bat.usb ? 1 : 0));
    } else if (tell && online()) {                             // over Wi-Fi
      batToldAt = now; batToldPct = bat.percent; batToldCharging = bat.charging;
      http("POST", "/api/device/battery", String("{\"percent\":") + bat.percent + ",\"mv\":" + bat.mv +
           ",\"charging\":" + (bat.charging ? "true" : "false") + ",\"full\":" + (bat.full ? "true" : "false") +
           ",\"usb\":" + (bat.usb ? "true" : "false") + "}");
    }
  }
}
