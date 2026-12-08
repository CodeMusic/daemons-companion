// C-381: CARE -- the daemon tended from the device, as every board tends it (POST /api/device/interact {kind}: feed,
// water, train, sleep or wake), and what it says back. Z C choose, ENTER gives, ESC goes back. Every word DRAFT.
// C-635: A MEAL and A DRINK ask the hub for the day's three (GET /api/meals, the same on every device; DESSERT after a
// meal's), listed in the choices with what each gives and costs; one given is FEED or WATER with {"meal": its id}, which
// the hub keeps as the meal before the care. A plain FEED or WATER stays the plain care.
#include <ArduinoJson.h>
#include <future>
#include "app.h"
#include "apps.h"
#include "canvas.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "pages/parts.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;

struct Meal { std::string id, name, says; };
struct Menu { bool ok = false; std::string menu, why; std::vector<Meal> meals; };
std::string marks(int n) { return std::string((size_t)std::min(4, std::abs(n)), n > 0 ? '+' : '-'); }
Meal mealOf(JsonObjectConst f) {
  static const char *M[] = { "health", "energy", "mana" }, *W[] = { "HEALTH", "ENERGY", "MANA" };
  std::string g;
  for (int i = 0; i < 3; i++) { int n = f["gives"][M[i]] | 0; if (n) g += (g.empty() ? "" : ", ") + std::string(W[i]) + " " + marks(n); }
  JsonObjectConst pr = f["price"];
  if (!pr.isNull()) g += (g.empty() ? "" : "; ") + std::string("then ") + upper(pr["measure"] | "") + " " + marks(pr["amount"] | 0) +
                         " in " + std::to_string((int)(pr["after"] | 0)) + " h";
  return { f["id"] | "", upper(f["name"] | ""), g.empty() ? "nothing much" : g };
}
Menu fetchMenu(bool drink) {
  Menu m;
  Reply r = hub::get("/api/meals", 8000);
  if (!r.ok()) { m.why = r.status ? "The hub said " + std::to_string(r.status) + "." : "The hub is not answering."; return m; }   // DRAFT
  JsonDocument d;
  if (deserializeJson(d, (const char *)r.body.data(), r.body.size())) { m.why = "The menu could not be read."; return m; }   // DRAFT
  JsonObjectConst side = d[drink ? "water" : "feed"];
  m.menu = upper(side["menu"] | "");
  for (JsonObjectConst f : side["choices"].as<JsonArrayConst>()) m.meals.push_back(mealOf(f));
  if (!drink && !d["dessert"].isNull()) m.meals.push_back(mealOf(d["dessert"]));
  m.ok = !m.meals.empty();
  if (!m.ok) m.why = "Nothing on the menu just now.";   // DRAFT
  return m;
}

struct Care : Page {
  Choices choices;
  Sending sending;
  std::string said;
  bool moved = false;
  int menuOf = -1;                       // C-635: -1 the cares; 0 the day's meals, 1 its drinks
  std::future<Menu> asking;
  Menu menu;

  void enter() override {
    said.clear();
    menuOf = -1;
    rebuild(hub::view());
  }
  void showMenu() {
    choices.items.clear();
    for (auto &m : menu.meals) choices.items.push_back(m.name);
    choices.items.push_back("BACK");
    choices.sel = 0;
    said = menu.ok ? (menuOf ? "DRINK" : "FEED") + std::string(menu.menu.empty() ? "" : " - " + menu.menu) + ": " + menu.meals[0].says : menu.why;
  }
  void rebuild(const HubView &v) {
    if (menuOf >= 0) return;             // the menu stays while it is open
    std::string was = choices.items.empty() ? "FEED" : choices.chosen();
    if (v.tired == "asleep") choices.items = { "FEED", "WATER", "LEARN", "WAKE", "BACK" };
    else choices.items = { "FEED", "WATER", "LEARN", "SLEEP", "A MEAL", "A DRINK", "BACK" };   // C-635, DRAFT
    choices.sel = 0;
    for (size_t i = 0; i < choices.items.size(); i++) if (choices.items[i] == was) choices.sel = (int)i;
  }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    if (menuOf >= 0) {                   // C-635: the day's three
      if (e.key == Key::Esc || (e.key == Key::Enter && choices.chosen() == "BACK")) { menuOf = -1; said.clear(); rebuild(hub::view()); return; }
      if (choices.key(e.key)) { if (choices.sel < (int)menu.meals.size()) said = menu.meals[choices.sel].says; return; }
      if (e.key != Key::Enter || sending.busy() || choices.sel >= (int)menu.meals.size()) return;
      const Meal m = menu.meals[choices.sel];
      std::string kind = menuOf ? "water" : "feed";
      menuOf = -1; rebuild(hub::view());
      said = m.name + "...";
      sending.send("/api/device/interact", "{\"kind\":\"" + kind + "\",\"detail\":\"device\",\"meal\":\"" + m.id + "\"}");
      return;
    }
    if (e.key == Key::Esc) { goHome(); return; }
    if (choices.key(e.key) || e.key != Key::Enter || sending.busy() || asking.valid()) return;
    std::string kind = upper(choices.chosen());
    if (kind == "BACK") { goHome(); return; }
    if (!hub::view().carrying) { said = "There is no daemon here to tend."; return; }
    if (kind == "A MEAL" || kind == "A DRINK") {
      bool drink = kind == "A DRINK";
      said = "Reading the menu...";      // DRAFT
      asking = std::async(std::launch::async, fetchMenu, drink);
      menu.meals.clear(); menuOf = drink ? 1 : 0;
      choices.items = { "BACK" }; choices.sel = 0;
      return;
    }
    for (auto &c : kind) c = (char)tolower((unsigned char)c);
    if (kind == "learn") kind = "train";   // C-663: the word is LEARN, the event still train
    said = "...";
    sending.send("/api/device/interact", "{\"kind\":\"" + kind + "\",\"detail\":\"\"}");
  }
  bool changed() override {
    if (asking.valid() && asking.wait_for(std::chrono::seconds(0)) == std::future_status::ready) {
      menu = asking.get();
      if (menuOf >= 0) showMenu();
      return true;
    }
    Reply r;
    if (sending.done(r)) {
      said = replyWords(r, "said");
      if (said.empty()) said = r.ok() ? "Done." : "It did not reach the hub.";
      return true;
    }
    if (moved) { moved = false; return true; }
    return false;
  }
  void tick() override {
    static std::string seen;
    HubView v = hub::view();
    std::string now = v.word + std::to_string(v.fedToday) + std::to_string(v.wateredToday) + v.tired + (hub::art(v.artKey) ? "a" : "");
    if (now != seen) { seen = now; rebuild(v); moved = true; }
  }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    drawBand("CARE", day);
    // C-593: the den beside the words, or across the top of a tall canvas with the words below (the care's three
    // lines to the right of the name there)
    const Split s = split(120);
    const bool tall = lay::tall();
    drawDen(v, s.px, s.py, s.pw, s.ph);
    const int x = s.tx, y = s.ty;
    const int cx = tall ? hal::W / 2 + 30 : x, cy = tall ? y : y + 28;          // FED, WATER, TRAINED
    const int cueY = tall ? y + 42 : y + 68, saidY = tall ? y + 78 : y + 92;
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    if (v.carrying) {
      canvas.setTextColor(TFT_WHITE);
      canvas.setCursor(x, y);
      canvas.print(upper(v.nickname.empty() ? v.name : v.nickname).c_str());
      canvas.setTextColor(day);
      canvas.setCursor(x, y + 12);
      canvas.print(upper(v.tired == "asleep" ? "asleep" : v.tired == "drowsy" ? "drowsy" : v.word).c_str());
      canvas.setTextColor(DIM);
      canvas.setCursor(cx, cy);  canvas.print("FED");
      drawPips(cx + 42, cy, v.fedToday, v.fedDue, day, DIM);
      canvas.setCursor(cx, cy + 12);  canvas.print("WATER");
      drawPips(cx + 42, cy + 12, v.wateredToday, v.wateredDue, day, DIM);
      canvas.setCursor(cx, cy + 24);  canvas.print("LEARNED");
      canvas.setTextColor(v.trained ? day : DIM);
      canvas.setCursor(cx + 54, cy + 24);
      canvas.print(v.trained ? "TODAY" : "NOT YET");
      if (!v.cue.empty()) { canvas.setTextColor(SOFT); wrap(v.cue, x, cueY, s.cols, tall ? 3 : 2, 10); }
    } else {
      canvas.setTextColor(SOFT);
      wrap("No daemon is carried here. Send one from the game, then SYNC.", x, y + 2, s.cols, 4, 10);
    }
    if (!said.empty()) {
      canvas.setTextColor(TFT_WHITE);
      wrap(said, x, saidY, s.cols, (lay::foot(142) - saidY) / 10, 10);
    }
    choices.draw(lay::foot(146), day);
  }
};
}  // namespace

Page *carePage() { static Care p; return &p; }
