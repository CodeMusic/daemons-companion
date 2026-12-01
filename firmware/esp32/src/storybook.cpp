// C-633 (the user, 2026-11-30): STORYBOOK on the handhelds and watches, a ROUTINE every board has. Its list: READ, the
// newest story (when there is one), then the kinds -- BEDTIME, ADVENTURE, MYSTERY, THRILLER, FABLE, FUNNY, EERIE. A kind
// chosen asks the hub to tell one (POST /api/story) as the daemon carried; the story is read a page at a time: the
// page's picture first (96px in sixteen colours, GET /api/device/art?story=, as a board draws a sprite), then its words,
// turned through with the wheel or a swipe. A press on the last part of the last page told asks for the next page
// (POST /api/story/next); while a page is being told and painted the board asks again every ten seconds. YOUR OWN needs
// typing, so it stays with the app and the Tab5. Every word DRAFT.
#include "app.h"
#include <mbedtls/base64.h>

void listRow(int i, int at, const String &text, uint16_t day, uint16_t ink, int width);   // ui.cpp
static const char *KIND_IDS[] = { "bedtime", "adventure", "mystery", "thriller", "fable", "funny", "eerie" };
static const char *KIND_WORDS[] = { "BEDTIME", "ADVENTURE", "MYSTERY", "THRILLER", "FABLE", "FUNNY", "EERIE" };
static const int KINDS_N = 7;

static JsonDocument sb;                              // GET /api/stories?brief=1: {teller, story, others}
static int sbAt = 0, sbPage = 0, sbSkip = 0, sbLines = 0;
static bool sbReading = false;
static String sbWhy, sbPicKey;
static uint8_t sbPix[96 * 96 / 2]; static uint16_t sbPal[16]; static int sbW = 0, sbH = 0;

static JsonObject sbStory() { return sb["story"].as<JsonObject>(); }
static bool sbHas() { return !sbStory().isNull() && String((const char *)(sbStory()["id"] | "")).length() == 16; }
static int sbRows() { return (sbHas() ? 1 : 0) + KINDS_N; }
static int sbPageLines() { return max(2, (H - 50 - 30) / 18); }
static bool sbBusy() {
  JsonObject s = sbStory();
  if (s.isNull()) return false;
  if (String((const char *)(s["state"] | "")) == "planning") return true;
  for (JsonObject p : s["pages"].as<JsonArray>()) { String st = p["state"] | ""; if (st == "writing" || st == "painting") return true; }
  return false;
}
static bool sbFetch() {
  bool ok; String got = http("GET", "/api/stories?brief=1", "", &ok);
  sb.clear();
  if (!ok || deserializeJson(sb, got)) { sbWhy = online() ? "The companion did not answer." : "NEEDS WI-FI"; return false; }   // DRAFT
  sbWhy = "";
  return true;
}
// the page's picture, fetched once each and held while it is shown
static void sbPicture(const String &id, int page) {
  String key = id + "-" + String(page);
  if (key == sbPicKey) return;
  sbPicKey = key; sbW = sbH = 0;
  bool ok; String got = http("GET", "/api/device/art?story=" + id + "&page=" + String(page), "", &ok);
  JsonDocument a;
  if (!ok || deserializeJson(a, got)) return;
  int w = a["w"] | 0, h = a["h"] | 0;
  if (w <= 0 || h <= 0 || w * h > 96 * 96) return;
  const char *b64 = a["pixels"] | "";
  size_t n = 0;
  if (mbedtls_base64_decode(sbPix, sizeof sbPix, &n, (const unsigned char *)b64, strlen(b64)) || n < (size_t)(w * h / 2)) return;
  int k = 0; for (JsonVariant c : a["palette"].as<JsonArray>()) if (k < 16) sbPal[k++] = c.as<uint16_t>();
  sbW = w; sbH = h;
}
static String sbText(JsonObject s, int page) {
  JsonObject p = s["pages"][page];
  String st = p["state"] | "", who = s["nickname"] | "";
  String t = String("PAGE ") + (page + 1) + " OF " + max(1, (int)s["outline"].size()) + "\n\n";   // DRAFT
  if (strlen(p["text"] | "")) t += String((const char *)(p["text"] | ""));
  else if (st == "writing") t += who + " is telling the page...";   // DRAFT
  if (st == "painting") t += "\n\n" + who + " is painting it...";   // DRAFT
  if (st == "failed") t += "\n\nThe page would not come this time. Press to try again.";   // DRAFT
  return t;
}

static String drawStorybook(uint16_t day, uint16_t ink) {
  canvas.setTextDatum(TL_DATUM); canvas.setTextFont(2); canvas.setTextColor(readable(day));
  if (sbWhy.length()) { canvas.drawString("STORYBOOK", 10, 32); wrap(sbWhy, 10, 56, W - 20, 2, 18, 6, PAPER); return "hold: back"; }   // DRAFT
  JsonObject s = sbStory();
  if (sbReading && !s.isNull()) {
    String title = s["title"] | "...", state = s["state"] | "";
    canvas.drawString(title.length() > 24 ? title.substring(0, 23) + "." : title, 10, 30);
    int told = s["pages"].size();
    if (state == "planning" || !told) {
      wrap(String((const char *)(s["nickname"] | "")) + (state == "failed" ? " could not think of this story." : " is thinking of a story..."), 10, 56, W - 20, 2, 18, 4, PAPER);   // DRAFT
      return "hold: back";
    }
    sbPage = constrain(sbPage, 0, told - 1);
    bool done = String((const char *)(s["pages"][sbPage]["state"] | "")) == "done";
    if (sbSkip < 0 && done && sbW) {                // the picture, its own part of the page, as large as fits
      int scale = max(1, min((W - 20) / sbW, (H - 56 - 20) / sbH));
      int x0 = (W - sbW * scale) / 2, y0 = 50;
      for (int j = 0; j < sbH; j++) for (int i = 0; i < sbW; i++) {
        uint8_t b = sbPix[(j * sbW + i) >> 1], c = (i & 1) ? (b & 15) : (b >> 4);
        canvas.fillRect(x0 + i * scale, y0 + j * scale, scale, scale, sbPal[c]);
      }
    } else sbLines = wrap(sbText(s, sbPage), 10, 50, W - 20, 2, 18, sbPageLines(), PAPER, max(0, sbSkip));
    canvas.setTextDatum(BL_DATUM); canvas.setTextFont(1); canvas.setTextColor(QUIET);
    canvas.drawString(String(sbPage + 1) + " / " + String(max(1, (int)s["outline"].size())), 10, H - 14);
    canvas.setTextDatum(TL_DATUM);
    return gridLists() ? "swipe: turn   tap: next page   hold: back" : "turn: read on   press: next page   hold: back";   // DRAFT
  }
  String words[1 + KINDS_N]; int n = 0;
  if (sbHas()) words[n++] = "READ: " + String((const char *)(s["title"] | "..."));   // DRAFT
  for (int i = 0; i < KINDS_N; i++) words[n++] = KIND_WORDS[i];
  if (gridLists()) {
    int tw = (W - 24) / 2;
    for (int i = 0; i < n; i++) words[i] = tileWord(words[i], tw);
    drawTiles(n, sbAt, words, "STORYBOOK", [](int, int cx, int cy) {   // an open book
      canvas.drawRect(cx - 12, cy - 8, 12, 16, QUIET); canvas.drawRect(cx, cy - 8, 12, 16, QUIET);
    }, day, ink);
    return " ";
  }
  const char *teller = sb["teller"] | (const char *)nullptr;
  canvas.drawString(teller ? String("STORYBOOK  ") + teller : String("STORYBOOK"), 10, 30);   // DRAFT
  static int top = 0;
  int fit = listRowsFit();
  if (sbAt < top) top = sbAt; if (sbAt >= top + fit) top = sbAt - fit + 1;
  for (int i = top; i < n && i < top + fit; i++) listRow(i - top, sbAt - top, words[i], day, ink, W - 12);
  return "choose a kind, or READ";   // DRAFT
}

static void sbOpen() {                              // the newest story, from its first page's picture
  sbReading = true; sbPage = 0; sbSkip = -1; sbPicKey = "";
  JsonObject s = sbStory();
  if (!s.isNull() && String((const char *)(s["pages"][0]["state"] | "")) == "done") sbPicture(s["id"] | "", 0);
}
static void sbTurnTo(int page) {
  JsonObject s = sbStory();
  sbPage = page; sbSkip = -1; sbW = sbH = 0; sbPicKey = "";
  if (!s.isNull() && String((const char *)(s["pages"][page]["state"] | "")) == "done") sbPicture(s["id"] | "", page);
}

String runStorybook() {
  sbAt = 0; sbReading = false; sbWhy = ""; sbPicKey = ""; sbW = sbH = 0;
  runPanel = drawStorybook;
  progress("");
  sbFetch();
  if (!sbWhy.length() && !(sb["teller"] | (const char *)nullptr)) sbWhy = "Carry a daemon for it to tell you a story.";   // DRAFT
  progress("");
  uint32_t askedAt = millis();
  while (true) {
    int step, ev; routineInput(step, ev);
    if (routineQuit()) ev = -1;
    if (ev == -1) {
      if (sbWhy.length() || !sbReading) break;
      sbReading = false; progress(""); continue;
    }
    if (sbWhy.length()) { delay(10); continue; }
    if (sbReading && sbBusy() && millis() - askedAt > 10000) {   // a page on its way: asked again, and shown when it comes
      askedAt = millis();
      int was = sbStory()["pages"].size();
      if (sbFetch()) { int now = sbStory()["pages"].size(); sbTurnTo(now > was ? now - 1 : sbPage); }
      progress("");
    }
    JsonObject s = sbStory();
    if (sbReading && !s.isNull()) {
      int told = s["pages"].size();
      if (step && told) {                           // the picture (-1), then the words a screen at a time, then the next page told
        int last = max(0, sbLines - sbPageLines());
        int next = sbSkip + (step > 0 ? (sbSkip < 0 ? 1 : sbPageLines()) : (sbSkip <= 0 ? -1 : -sbPageLines()));
        if (sbSkip < 0 && step > 0) next = 0;
        if (next > last && sbSkip >= last && sbPage < told - 1) sbTurnTo(sbPage + 1);
        else if (next < -1 && sbPage > 0) { sbTurnTo(sbPage - 1); sbSkip = 0; }
        else sbSkip = constrain(next, -1, last);
        progress("");
      }
      if (ev == 1 && told) {
        String st = s["pages"][told - 1]["state"] | "";
        if (sbPage < told - 1) sbTurnTo(sbPage + 1);
        else if ((st == "done" && told < (int)s["outline"].size()) || st == "failed") {
          http("POST", "/api/story/next", String("{\"id\":\"") + (const char *)(s["id"] | "") + "\"}");
          if (sbFetch()) sbTurnTo(sbStory()["pages"].size() - 1);
          askedAt = millis();
        }
        progress("");
      }
    } else {
      int n = sbRows();
      if (step && n) { sbAt = gridLists() ? tilesPage(sbAt, n, step) : (sbAt + n + step) % n; progress(""); }
      if (ev == 1 && gridLists() && !tilesTap(sbAt, n)) ev = 0;
      if (ev == 1) {
        int k = sbAt - (sbHas() ? 1 : 0);
        if (k >= 0) {                               // a kind: told now, read as it comes
          progress("");
          http("POST", "/api/story", String("{\"kind\":\"") + KIND_IDS[k] + "\"}");
          sbFetch(); askedAt = millis();
        }
        if (!sbWhy.length()) sbOpen();
        progress("");
      }
    }
    delay(10);
  }
  runPanel = nullptr; sb.clear();
  return "";
}
