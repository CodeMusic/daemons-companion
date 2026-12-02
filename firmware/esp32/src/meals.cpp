// C-635 (the user, 2026-11-29): THE MEALS on the handhelds. The CARE list has CHOOSE A MEAL and CHOOSE A DRINK under
// its cares: either asks the hub for the day's three (GET /api/meals -- the same three on every device, by the hour) and
// lists them, DESSERT after a meal's; one pressed is that care given with the food named, sent as every care is
// (report(), so the outbox, the card and the cable carry it) with "meal:<id>" in its detail, which the hub keeps as the
// meal before the care. A plain FEED or DRINK stays the plain care. The rows say what each gives and costs, plainly
// (HEALTH ++, then ENERGY -- in 3 h). Every word DRAFT.
#include "app.h"

void careGive(int kind, const String &detail);       // input.cpp: careDo with its detail
// The user, 2026-12-01 (option 2 of the three-button guide): on the M5GO and the Fire, B held on CARE opens one list
// -- the day's meals, DESSERT, then its drinks -- each given as its own care (mealsOpen(2)).
static const int MEALS_MOST = 8;
static String mealId[MEALS_MOST], mealName[MEALS_MOST], mealSays[MEALS_MOST];
static int mealKindOf[MEALS_MOST];
static int mealsN = 0, mealsKind = 0;                // careDo's kind: 0 FEED, 1 DRINK; 2 both, from CARE's held B
static String mealsMenu, mealsWhy;
int mealAt = 0;

static String marks(int n) { String s; for (int i = 0; i < abs(n) && i < 4; i++) s += n > 0 ? '+' : '-'; return s; }
static String saysOf(JsonObject f) {
  static const char *M[] = { "health", "energy", "mana" }, *W[] = { "HEALTH", "ENERGY", "MANA" };
  String g;
  for (int i = 0; i < 3; i++) { int n = f["gives"][M[i]] | 0; if (n) g += (g.length() ? ", " : "") + String(W[i]) + " " + marks(n); }
  JsonObject p = f["price"];
  if (!p.isNull()) {
    String m = p["measure"] | ""; m.toUpperCase();
    g += (g.length() ? "; " : "") + String("then ") + m + " " + marks(p["amount"] | 0) + " in " + String((int)(p["after"] | 0)) + " h";
  }
  return g.length() ? g : "nothing much";
}
static void take(JsonObject f, int kind) {
  if (mealsN >= MEALS_MOST || f.isNull()) return;
  String id = f["id"] | "";
  if (!id.length() || id.length() > 34) return;      // the outbox's detail holds "device meal:" and 34 more
  mealKindOf[mealsN] = kind; mealId[mealsN] = id; mealName[mealsN] = f["name"] | ""; mealName[mealsN].toUpperCase(); mealSays[mealsN] = saysOf(f);
  mealsN++;
}

void mealsOpen(int kind) {
  mealsKind = kind; mealsN = 0; mealAt = 0; mealsMenu = ""; mealsWhy = "";
  screen = MEALS; dirty = true;
  if (!online()) { mealsWhy = "The menu is the companion's: out of its reach, FEED and DRINK still work."; return; }
  bool ok = false;
  String r = http("GET", "/api/meals", "", &ok);
  JsonDocument d;
  if (!ok || deserializeJson(d, r)) { mealsWhy = "The menu did not come. Try again in a moment."; return; }
  for (int k = 0; k < 2; k++) {
    if (kind != 2 && kind != k) continue;
    JsonObject side = d[k == 0 ? "feed" : "water"];
    if (kind != 2) { mealsMenu = side["menu"] | ""; mealsMenu.toUpperCase(); }
    int had = mealsN;
    for (JsonObject f : side["choices"].as<JsonArray>()) if (mealsN < had + 3) take(f, k);   // the day's three of each
    if (k == 0) take(d["dessert"], 0);
  }
  if (!mealsN) mealsWhy = "Nothing on the menu just now.";
}
int mealsCount() { return mealsN; }
String mealsTitle() { if (mealsKind == 2) return "THE DAY'S MENU";   // DRAFT
  return String(mealsKind == 0 ? "FEED" : "DRINK") + (mealsMenu.length() ? "  -  " + mealsMenu : ""); }
String mealsRow(int i) { return i >= 0 && i < mealsN ? mealName[i] : ""; }
String mealsSaid() { return mealsN ? mealSays[constrain(mealAt, 0, mealsN - 1)] : mealsWhy; }
void mealsStep(int step) { if (mealsN) { mealAt = (mealAt + mealsN + step) % mealsN; dirty = true; } }
void mealsPress() {
  if (!mealsN) { careMenuBack(); return; }
  careGive(mealKindOf[mealAt], "device meal:" + mealId[mealAt]);
  if (gridLists() || mealsKind == 2) goHomeNow();               // the watch, and CARE's held B: home, as their cares go                                  // the watch: to the face, as its other tiles go
  else { screen = HOME; page = DAEMON; dirty = true; }
}
void careMenuBack() {
  if (gridLists()) { screen = CARE_GRID; careGridPage = 1; }        // the watch: its second page of tiles
  else if (mealsKind == 2) screen = CARE_KEYS;                  // the three buttons: back to their CARE
  else screen = CARE;
  dirty = true;
}
