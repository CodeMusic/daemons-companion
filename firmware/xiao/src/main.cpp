// C-698 (the user, 2026-11-28: "an omni ai buildboard ... I'd like to integrate into the DAEMONS network"): a DAEMONS
// board on the Seeed Studio XIAO ESP32-S3 Sense -- the board Omi's own DevKit is built on -- in a case of its own, worn
// or set on the table. No screen: one button, one light, a microphone. What it does:
//
//   * carries a daemon: the hub says which (GET /api/device/state, or STATE down the cable), and it is what the beacon says
//   * meets others nearby: the same beacon and listen as every board (firmware/esp32/src/meet.cpp, C-15) -- one 128-bit
//     service UUID, dae0beac-0015-4d45-SSSS-PPPPPPPP0001, a new random tag every hour -- reported to /api/device/met
//   * records a meeting: the button begins it and ends it, and THE LIGHT IS ON THE WHOLE TIME IT RECORDS, so the people in
//     the room can see it (as the watch's screen says so in red, meeting.cpp). The microphone is read into half-minute
//     parts, each sent to the hub as the watch's are (/api/device/meeting/start, /part, /end): heard and written up there.
//     A part the network missed is kept in PSRAM and sent again; one that cannot be kept is told to the hub as lost.
//   * is linked by its cable at home, by usb_bridge.py, as every board is: HELLO, STATE (its daemon, and its own key,
//     which only the cable carries), CMD {"type":"wifi"} (a network to join), RESULT, ROUTINES, MET, BEACON.
//
// Not yet (C-698's next part): a meeting away from Wi-Fi, through the phone over Bluetooth. Its SD card is not used: on
// the Sense board the card's chip-select is GPIO 21, which is also the light.
// Every word it says down the cable is for a person at a computer, DRAFT.
#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <NimBLEDevice.h>
#include <driver/i2s.h>
#include <deque>
#include <vector>

#ifndef COMPANION_BUILD
#define COMPANION_BUILD "dev"
#endif

// ---- the board (Seeed's own pin map for the XIAO ESP32-S3 Sense) ------------------------------------------------------
static const char *KIND = "xiao-sense";
static const int MIC_CLK = 42, MIC_DATA = 41;           // the Sense board's PDM microphone
static const int LIGHT = 21;                            // the user light, lit when the pin is LOW
static const int BUTTON = 0;                            // BOOT, the one button (LOW when pressed)
static const i2s_port_t MIC = I2S_NUM_0;
static const char *DEFAULT_SERVER = "http://192.168.1.10:4730";

static String deviceId() {                              // C-80: its kind and the end of its MAC, as every board's
  static String id;
  if (!id.length()) {
    uint64_t mac = ESP.getEfuseMac();
    char tail[7]; snprintf(tail, sizeof tail, "%02x%02x%02x", (uint8_t)(mac >> 24), (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
    id = String(KIND) + "-" + tail;
  }
  return id;
}

// ---- what it keeps: its networks, the hub, its key (Preferences "uplink" and "away", as the other boards name them) ----
static const int MAX_NETS = 4;
static String nets[MAX_NETS], passes[MAX_NETS]; static int netCount = 0;
static String serverUrl = DEFAULT_SERVER, key;
static int species = 0;                                 // the daemon it carries (0: none yet)

static void loadKept() {
  Preferences p; p.begin("uplink", true);
  netCount = min((int)p.getUChar("count", 0), MAX_NETS);
  for (int i = 0; i < netCount; i++) { nets[i] = p.getString(("s" + String(i)).c_str(), ""); passes[i] = p.getString(("p" + String(i)).c_str(), ""); }
  serverUrl = p.getString("server", DEFAULT_SERVER);
  species = p.getInt("species", 0);
  p.end();
  Preferences a; a.begin("away", true); key = a.getString("key", ""); a.end();
}
static void keepNets() {
  Preferences p; p.begin("uplink", false);
  p.putUChar("count", netCount);
  for (int i = 0; i < netCount; i++) { p.putString(("s" + String(i)).c_str(), nets[i]); p.putString(("p" + String(i)).c_str(), passes[i]); }
  p.putString("server", serverUrl);
  p.end();
}
static void keepSpecies(int s) {
  if (s == species) return;
  species = s;
  Preferences p; p.begin("uplink", false); p.putInt("species", s); p.end();
}
static void keepKey(const String &k) {
  if (k.length() < 16 || k == key) return;
  key = k;
  Preferences a; a.begin("away", false); a.putString("key", k); a.end();
}

// ---- the light: on while it records; otherwise a short blink now and then that says how it is -------------------------
static volatile bool recording = false;
static uint32_t flashUntil = 0; static int flashes = 0;  // a few quick blinks: something it could not do
static void light(bool on) { digitalWrite(LIGHT, on ? LOW : HIGH); }
static void lightLoop(uint32_t now) {
  if (recording) { light(true); return; }
  if (flashes) {
    if (now >= flashUntil) { flashes--; flashUntil = now + 300; }
    light((flashUntil - now) > 150); return;
  }
  uint32_t phase = now % 4000;                          // home: one blink; no network: two
  bool home = WiFi.status() == WL_CONNECTED;
  light(phase < 40 || (!home && phase >= 300 && phase < 340));
}
static void refuse() { flashes = 3; flashUntil = millis(); }

// ---- the cable: usb_bridge.py's lines -------------------------------------------------------------------------------
static uint32_t bridgeAt = 0;                           // the last STATE: a bridge is talking while it is recent
static bool bridgeLive() { return bridgeAt && millis() - bridgeAt < 15000; }
static void say(const String &line) { if (Serial) Serial.println(line); }

// ---- the hub, over Wi-Fi ------------------------------------------------------------------------------------------
static bool atHome() { return WiFi.status() == WL_CONNECTED; }
static int hubCall(const char *method, const String &path, const String &body, String *out = nullptr, bool privately = false) {
  if (!atHome()) return -1;
  HTTPClient h;
  h.setTimeout(15000);
  if (!h.begin(serverUrl + path)) return -1;
  h.addHeader("x-device", deviceId());
  if (privately && key.length() >= 16) h.addHeader("authorization", "Bearer " + key);
  int code;
  if (!strcmp(method, "GET")) code = h.GET();
  else { h.addHeader("content-type", "application/json"); code = h.POST(body); }
  if (out && code > 0) *out = h.getString();
  h.end();
  return code;
}

// ---- joining a network: the strongest known one in range, looked for now and then while it has none ------------------
static uint32_t lookedAt = 0;
static void wifiLoop(uint32_t now) {
  if (atHome() || !netCount || (lookedAt && now - lookedAt < 30000)) return;
  lookedAt = now;
  int n = WiFi.scanNetworks(false, false), best = -1, bestRssi = -1000;
  for (int i = 0; i < n; i++)
    for (int k = 0; k < netCount; k++)
      if (WiFi.SSID(i) == nets[k] && WiFi.RSSI(i) > bestRssi) { best = k; bestRssi = WiFi.RSSI(i); }
  WiFi.scanDelete();
  if (best >= 0) WiFi.begin(nets[best].c_str(), passes[best].c_str());
}
static void learnNetwork(const String &ssid, const String &pass, const String &server) {
  int at = -1;
  for (int i = 0; i < netCount; i++) if (nets[i] == ssid) at = i;
  if (at < 0) {
    if (netCount == MAX_NETS) { for (int i = 1; i < MAX_NETS; i++) { nets[i - 1] = nets[i]; passes[i - 1] = passes[i]; } netCount--; }
    at = netCount++;
  }
  nets[at] = ssid; passes[at] = pass;
  if (server.length()) serverUrl = server;
  keepNets();
  WiFi.disconnect(); WiFi.begin(ssid.c_str(), pass.c_str()); lookedAt = millis();
}

// ---- the daemon it carries, from the hub when no cable says ----------------------------------------------------------
static uint32_t stateAt = 0;
static void takeState(JsonDocument &d) {
  if (d["daemon"]["species"].is<int>()) keepSpecies(d["daemon"]["species"] | 0);
  if (!d["away"].isNull()) keepKey(d["away"]["key"] | "");   // only the cable carries it (C-82, C-212)
}
static void stateLoop(uint32_t now) {
  if (bridgeLive() || recording || !atHome() || (stateAt && now - stateAt < 300000)) return;
  stateAt = now;
  String got;
  if (hubCall("GET", "/api/device/state", "", &got) != 200) return;
  JsonDocument filter; filter["daemon"]["species"] = true;
  JsonDocument d;
  if (!deserializeJson(d, got, DeserializationOption::Filter(filter))) takeState(d);
}

// ---- meeting others nearby: the beacon and the listen (meet.cpp's, C-15) ---------------------------------------------
static const char *PREFIX = "dae0beac-0015-4d45-";
static const uint32_t ROTATE_MS = 3600000, LISTEN_EVERY_MS = 180000; static const int LISTEN_S = 4;
static uint32_t peer = 0, peerAt = 0, listenedAt = 0; static int beaconSpecies = -1;
static String beaconTold;                               // the own tag the hub was last told
static portMUX_TYPE lock = portMUX_INITIALIZER_UNLOCKED;
static std::deque<std::pair<int, uint32_t>> heard;      // beacons heard, waiting to be told
static std::deque<std::pair<uint32_t, uint32_t>> recent; // tags told this hour (tag, when)
static volatile bool scanning = false;
static String hex8(uint32_t v) { char b[9]; snprintf(b, sizeof b, "%08lx", (unsigned long)v); return b; }

namespace {
class Listener : public NimBLEAdvertisedDeviceCallbacks {
  void onResult(NimBLEAdvertisedDevice *d) override {
    for (int i = 0; i < (int)d->getServiceUUIDCount(); i++) {
      std::string u = d->getServiceUUID(i).toString();
      for (auto &c : u) c = tolower(c);
      if (u.size() != 36 || u.compare(0, 19, PREFIX) != 0) continue;
      int s = strtol(u.substr(19, 4).c_str(), nullptr, 16);
      uint32_t tag = strtoul(u.substr(24, 8).c_str(), nullptr, 16);
      if (!s || tag == peer) continue;
      portENTER_CRITICAL(&lock);
      if (heard.size() < 16) heard.push_back({ s, tag });
      portEXIT_CRITICAL(&lock);
    }
  }
};
}  // namespace
static void listenEnded(NimBLEScanResults) { scanning = false; }
static Listener listener;                               // one, for every listen

static void setBeacon() {
  NimBLEAdvertising *adv = NimBLEDevice::getAdvertising();
  NimBLEAdvertisementData sr;
  char uuid[40];
  snprintf(uuid, sizeof uuid, "%s%04x-%08lx0001", PREFIX, beaconSpecies & 0xFFFF, (unsigned long)peer);
  sr.setCompleteServices(NimBLEUUID(uuid));
  if (adv->isAdvertising()) adv->stop();
  adv->setScanResponseData(sr);
  adv->start();
}
static void meetLoop(uint32_t now) {
  if (species <= 0) return;
  if (!peer || now - peerAt > ROTATE_MS || species != beaconSpecies) {   // a new tag every hour
    do peer = esp_random(); while (!peer);
    peerAt = now; beaconSpecies = species;
    setBeacon();
  }
  if (!scanning && (!listenedAt || now - listenedAt > LISTEN_EVERY_MS)) {   // never stop() a scan (meet.cpp says why)
    NimBLEScan *scan = NimBLEDevice::getScan();
    scan->setAdvertisedDeviceCallbacks(&listener, false);
    scan->setActiveScan(true); scan->setInterval(97); scan->setWindow(37);
    listenedAt = now; scanning = scan->start(LISTEN_S, listenEnded, false);
  }
}
// what it heard and its own tag, to the hub (down the cable when a bridge is talking, else over Wi-Fi); kept while neither
static void tellLoop(uint32_t now) {
  if (recording) return;                                // the network is the meeting's while it records
  String own = beaconSpecies >= 0 ? hex8(peer) : "";
  if (own.length() && own != beaconTold) {
    if (bridgeLive()) { say("BEACON " + own); beaconTold = own; }
    else if (hubCall("POST", "/api/device/beacon", "{\"peer\":\"" + own + "\"}") == 200) beaconTold = own;
  }
  while (!recent.empty() && now - recent.front().second > ROTATE_MS) recent.pop_front();
  for (;;) {
    std::pair<int, uint32_t> h;
    portENTER_CRITICAL(&lock);
    bool got = !heard.empty(); if (got) h = heard.front();
    portEXIT_CRITICAL(&lock);
    if (!got) return;
    bool again = false;
    for (auto &r : recent) if (r.first == h.second) again = true;
    if (!again) {
      if (bridgeLive()) say("MET " + String(h.first) + " " + hex8(h.second));
      else if (hubCall("POST", "/api/device/met", "{\"species\":\"" + String(h.first) + "\",\"peer\":\"" + hex8(h.second) + "\"}") < 0) return;   // not home: kept
      recent.push_back({ h.second, now });
    }
    portENTER_CRITICAL(&lock); heard.pop_front(); portEXIT_CRITICAL(&lock);
  }
}

// ---- a meeting: the microphone into half-minute parts, each sent as the watch's are (meeting.cpp, C-212) -------------
static const int RATE = 16000, PART_S = 30, PART_N = RATE * PART_S, BUFS = 5;   // five parts held: two and a half minutes away
static uint8_t *bufs[BUFS];                             // each a WAV: 44 bytes of header, then the part (PSRAM)
static volatile size_t lenOf[BUFS];
static volatile bool full[BUFS];                        // waiting to be sent
static volatile int partOf[BUFS];
static volatile int filling = 0, parts = 0, meetId = 0; static volatile size_t fill = 0;
static std::vector<int> lost; static portMUX_TYPE lostLock = portMUX_INITIALIZER_UNLOCKED;
static TaskHandle_t recTask = nullptr, sendTask = nullptr;
static volatile uint32_t sendGiveUpAt = 0;              // after STOP: when what is still unsent is given up as lost

static void wavHeader(uint8_t *h, uint32_t samples) {
  uint32_t bytes = samples * 2, v; uint16_t s;
  memcpy(h, "RIFF", 4); v = 36 + bytes; memcpy(h + 4, &v, 4); memcpy(h + 8, "WAVEfmt ", 8);
  v = 16; memcpy(h + 16, &v, 4); s = 1; memcpy(h + 20, &s, 2); memcpy(h + 22, &s, 2);
  v = RATE; memcpy(h + 24, &v, 4); v = RATE * 2; memcpy(h + 28, &v, 4); s = 2; memcpy(h + 32, &s, 2);
  s = 16; memcpy(h + 34, &s, 2); memcpy(h + 36, "data", 4); memcpy(h + 40, &bytes, 4);
}
static bool micOn() {
  i2s_config_t cfg = {};
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX | I2S_MODE_PDM);
  cfg.sample_rate = RATE; cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT;
  cfg.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT; cfg.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  cfg.dma_buf_count = 8; cfg.dma_buf_len = 256;
  i2s_pin_config_t pins = {};
  pins.mck_io_num = I2S_PIN_NO_CHANGE; pins.bck_io_num = I2S_PIN_NO_CHANGE;
  pins.ws_io_num = MIC_CLK; pins.data_out_num = I2S_PIN_NO_CHANGE; pins.data_in_num = MIC_DATA;
  if (i2s_driver_install(MIC, &cfg, 0, nullptr) != ESP_OK) return false;
  if (i2s_set_pin(MIC, &pins) != ESP_OK) { i2s_driver_uninstall(MIC); return false; }
  i2s_zero_dma_buffer(MIC);
  return true;
}
static int freeBuf(int not_) { for (int i = 0; i < BUFS; i++) if (i != not_ && !full[i]) return i; return -1; }
static void partFull(int b, size_t samples) {           // a part done: numbered, and handed to the sender
  lenOf[b] = samples; partOf[b] = parts++; full[b] = true;
}
static void recLoop(void *) {
  while (recording) {
    size_t got = 0;
    int16_t *at = (int16_t *)(bufs[filling] + 44) + fill;
    if (i2s_read(MIC, at, min((size_t)2048, (size_t)(PART_N - fill)) * 2, &got, pdMS_TO_TICKS(50)) == ESP_OK) fill += got / 2;
    if (fill >= PART_N) {
      int next = freeBuf(filling);
      if (next < 0) {                                   // every other part still waits to be sent: this half-minute is lost
        portENTER_CRITICAL(&lostLock); lost.push_back(parts++); portEXIT_CRITICAL(&lostLock);
        fill = 0; continue;
      }
      partFull(filling, fill); filling = next; fill = 0;
    }
  }
  recTask = nullptr; vTaskDelete(nullptr);
}
static bool sendPart(int b) {
  if (!atHome()) return false;
  wavHeader(bufs[b], lenOf[b]);
  HTTPClient h;
  h.setTimeout(20000);
  if (!h.begin(serverUrl + "/api/device/meeting/part?id=" + String(meetId) + "&n=" + String(partOf[b]))) return false;
  h.addHeader("x-device", deviceId());
  h.addHeader("authorization", "Bearer " + key);
  h.addHeader("content-type", "audio/wav");
  int code = h.POST(bufs[b], 44 + lenOf[b] * 2);
  h.end();
  return code == 200;
}
static void sendLoop(void *) {                          // the oldest part first; one the network missed, tried again
  for (;;) {
    int oldest = -1;
    for (int i = 0; i < BUFS; i++) if (full[i] && (oldest < 0 || partOf[i] < partOf[oldest])) oldest = i;
    if (oldest < 0) { if (!recording) break; vTaskDelay(pdMS_TO_TICKS(200)); continue; }
    if (sendPart(oldest)) full[oldest] = false;
    else vTaskDelay(pdMS_TO_TICKS(5000));
    if (!recording && sendGiveUpAt && millis() > sendGiveUpAt) break;
  }
  sendTask = nullptr; vTaskDelete(nullptr);
}

static void meetingBegin() {
  if (key.length() < 16) { say("MEETING it has no key: link it by its cable at home once (usb_bridge.py)"); return refuse(); }   // DRAFT
  String got;
  if (hubCall("POST", "/api/device/meeting/start", "{}", &got, true) != 200) { say("MEETING the companion did not answer"); return refuse(); }   // DRAFT
  JsonDocument d; meetId = deserializeJson(d, got) ? 0 : (int)(d["id"] | 0);
  if (!meetId) { say("MEETING the companion did not give it a number"); return refuse(); }                                       // DRAFT
  for (auto &b : bufs) if (!b) b = (uint8_t *)ps_malloc(44 + PART_N * 2);
  for (auto &b : bufs) if (!b) { say("MEETING not enough memory"); return refuse(); }                                            // DRAFT
  if (!micOn()) { say("MEETING the microphone would not open"); return refuse(); }                                                // DRAFT
  for (int i = 0; i < BUFS; i++) full[i] = false;
  parts = 0; filling = 0; fill = 0; sendGiveUpAt = 0;
  portENTER_CRITICAL(&lostLock); lost.clear(); portEXIT_CRITICAL(&lostLock);
  recording = true;
  xTaskCreatePinnedToCore(recLoop, "meeting", 4096, nullptr, 3, &recTask, 0);
  xTaskCreatePinnedToCore(sendLoop, "meetsend", 8192, nullptr, 1, &sendTask, 1);
  say("MEETING " + String(meetId) + " recording");
}
static void meetingEnd() {
  recording = false;
  light(false);                                         // out at once: the wait below for the last parts is not recording
  while (recTask) delay(10);
  i2s_driver_uninstall(MIC);
  if (fill > (size_t)RATE) partFull(filling, fill);     // the last part, as long as it got, if over a second
  sendGiveUpAt = millis() + 120000;                     // two minutes for what is left, then it is lost
  while (sendTask) delay(50);
  for (int i = 0; i < BUFS; i++) if (full[i]) { lost.push_back((int)partOf[i]); full[i] = false; }
  String l = "[";
  for (size_t i = 0; i < lost.size(); i++) l += (i ? "," : "") + String(lost[i]);
  l += "]";
  int code = hubCall("POST", "/api/device/meeting/end", "{\"id\":" + String(meetId) + ",\"parts\":" + String(parts) + ",\"lost\":" + l + "}", nullptr, true);
  say("MEETING " + String(meetId) + " ended: " + String(parts) + " parts, " + String(lost.size()) + " lost" + (code == 200 ? "" : ", the end not told"));   // DRAFT
  if (code != 200 || lost.size()) refuse();
}

// ---- the button: a press begins a meeting, the next ends it ---------------------------------------------------------
static void buttonLoop(uint32_t now) {
  static bool was = false; static uint32_t changedAt = 0;
  bool down = digitalRead(BUTTON) == LOW;
  if (down == was || now - changedAt < 40) return;      // a bounce
  was = down; changedAt = now;
  if (!down) return;                                    // on the press
  if (recording) meetingEnd(); else meetingBegin();
}

// ---- the cable's lines -------------------------------------------------------------------------------------------
static void result(long id, bool ok, const String &text) {
  JsonDocument d; d["id"] = id; d["ok"] = ok; d["text"] = text;
  String out; serializeJson(d, out);
  if (bridgeLive()) say("RESULT " + out); else hubCall("POST", "/api/device/results", out);
}
static void handleLine(const String &line) {
  if (line.startsWith("STATE ")) {
    bridgeAt = millis();
    JsonDocument filter; filter["daemon"]["species"] = true; filter["away"]["key"] = true;
    JsonDocument d;
    if (!deserializeJson(d, line.substring(6), DeserializationOption::Filter(filter))) takeState(d);
    else say("UNREAD " + String(line.length()) + " state");
  } else if (line == "LIST") {
    say(String("ROUTINES {\"types\":[],\"firmware\":\"") + COMPANION_BUILD + "\"}");   // no routines: it has no screen to run one
  } else if (line.startsWith("CMD ")) {
    JsonDocument d;
    if (deserializeJson(d, line.substring(4))) { say("UNREAD " + String(line.length()) + " CMD"); return; }
    long id = d["id"] | -1L; String type = d["type"] | "";
    if (type == "wifi") {                               // C-33: a password, only ever down the cable
      String ssid = d["ssid"] | "";
      learnNetwork(ssid, d["password"] | "", d["server"] | "");
      result(id, true, "It learned " + ssid + ", and joins it whenever it is near.");   // DRAFT
    } else result(id, false, "This board does not know the command " + type + ".");      // DRAFT
  } else if (line == "MEETING?") {
    say("MEETING " + String(recording ? "recording " + String(meetId) + ", " + String(parts) + " parts" : "none") +
        ", wifi " + (atHome() ? WiFi.SSID() : String("none")) + ", key " + (key.length() >= 16 ? "kept" : "none") +
        ", daemon " + String(species));
  } else if (line == "MEETING START" && !recording) meetingBegin();
  else if (line == "MEETING STOP" && recording) meetingEnd();
}
static void cableLoop() {
  static String line;
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\n') { line.trim(); if (line.length()) handleLine(line); line = ""; }
    else if (line.length() < 16384) line += ch;
  }
}

void setup() {
  pinMode(LIGHT, OUTPUT); light(false);
  pinMode(BUTTON, INPUT_PULLUP);
  Serial.setRxBufferSize(8192);
  Serial.begin(115200);
  loadKept();
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true);
  NimBLEDevice::init("DAEMONS");
  NimBLEDevice::getAdvertising()->setAdvertisementType(BLE_GAP_CONN_MODE_NON);   // a beacon only: nothing to connect to
  say(String("boot: ") + KIND + " " + COMPANION_BUILD + " (psram " + String(ESP.getPsramSize() / 1024) + " KB)");
}

void loop() {
  uint32_t now = millis();
  static uint32_t helloAt = 0;
  if (!helloAt || now - helloAt > 3000) { helloAt = now; say(String("HELLO daemons-companion ") + KIND + " 4 " + deviceId()); }
  cableLoop();
  buttonLoop(now);
  lightLoop(now);
  if (!recording) { wifiLoop(now); stateLoop(now); }
  meetLoop(now);
  tellLoop(now);
  delay(10);
}
