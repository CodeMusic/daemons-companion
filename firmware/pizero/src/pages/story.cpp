// C-633 (the user, 2026-11-30): STORYBOOK on the Linux boards, from HOME. The list: READ, the newest story (when there
// is one), the kinds -- BEDTIME, ADVENTURE, MYSTERY, THRILLER, FABLE, FUNNY, EERIE -- and YOUR OWN, typed on the keys.
// A kind asks the hub to tell one as the daemon carried (POST /api/story); a story is read a page at a time, its
// picture (96px in sixteen colours, GET /api/device/art?story=, as a board's sprite) beside its words, or above them
// on a tall screen. Left and right turn the pages told; ENTER on the last page told asks for the next (POST
// /api/story/next); while a page is told and painted the hub is asked again every ten seconds. Everything that waits
// on the hub waits on a thread of its own. ESC goes back. Every word DRAFT.
#include <ArduinoJson.h>
#include <chrono>
#include <future>

#include "app.h"
#include "apps.h"
#include "canvas.h"
#include "game/hash.h"
#include "hal/hal.h"
#include "hub/hub.h"
#include "pages/parts.h"

namespace {
const uint16_t SOFT = 0xC639, DIM = 0x8432;
const char *KIND_IDS[] = { "bedtime", "adventure", "mystery", "thriller", "fable", "funny", "eerie" };
const char *KIND_WORDS[] = { "BEDTIME", "ADVENTURE", "MYSTERY", "THRILLER", "FABLE", "FUNNY", "EERIE" };
const int KINDS_N = 7;

std::string jsonText(const std::string &s) {
  std::string o;
  for (char c : s) { if (c == '"' || c == '\\') o += '\\'; if ((unsigned char)c >= 0x20 && (unsigned char)c < 0x7f) o += c; }
  return o;
}

struct StoryPage { std::string text, state; };
struct Story { std::string id, title, nickname, state; int of = 0; std::vector<StoryPage> pages; };
struct Got { bool ok = false; std::string why, teller; Story story; };

Got fetchStories() {
  Got g;
  Reply r = hub::get("/api/stories?brief=1", 8000);
  if (!r.ok()) { g.why = r.status ? "The hub said " + std::to_string(r.status) + "." : "The hub is not answering."; return g; }   // DRAFT
  JsonDocument d;
  if (deserializeJson(d, (const char *)r.body.data(), r.body.size())) { g.why = "The hub's answer could not be read."; return g; }   // DRAFT
  g.ok = true;
  g.teller = d["teller"] | "";
  JsonObjectConst s = d["story"];
  if (!s.isNull()) {
    g.story.id = s["id"] | ""; g.story.title = s["title"] | ""; g.story.nickname = s["nickname"] | "";
    g.story.state = s["state"] | ""; g.story.of = s["outline"].size();
    for (JsonObjectConst p : s["pages"].as<JsonArrayConst>()) g.story.pages.push_back({ p["text"] | "", p["state"] | "" });
  }
  return g;
}
std::shared_ptr<Sprite> fetchPicture(const std::string &id, int page) {
  Reply r = hub::get("/api/device/art?story=" + id + "&page=" + std::to_string(page), 8000);
  if (!r.ok()) return nullptr;
  JsonDocument d;
  if (deserializeJson(d, (const char *)r.body.data(), r.body.size())) return nullptr;
  auto s = std::make_shared<Sprite>();
  s->w = d["w"] | 0; s->h = d["h"] | 0;
  for (int i = 0; i < 16; i++) s->palette[i] = d["palette"][i] | 0;
  Bytes packed;
  if (s->w <= 0 || s->h <= 0 || s->w > 128 || s->h > 128 || !unbase64(d["pixels"] | "", packed)) return nullptr;
  s->px.resize((size_t)s->w * s->h);
  for (size_t i = 0; i < s->px.size(); i++) s->px[i] = i / 2 < packed.size() ? (i & 1 ? packed[i / 2] & 15 : packed[i / 2] >> 4) : 0;
  return s;
}
template <class T> bool ready(std::future<T> &f) { return f.valid() && f.wait_for(std::chrono::seconds(0)) == std::future_status::ready; }

struct StoryBook : Page {
  enum Mode { List, Typing, Reading } mode = List;
  int sel = 0, page = 0;
  std::string typed, said;
  Got got;
  bool asked = false;
  std::future<Got> fetching;
  Sending sending;
  std::future<std::shared_ptr<Sprite>> painting;
  std::shared_ptr<Sprite> picture;
  std::string pictureOf;                      // "<id>-<page>" of the picture held (or asked for)
  std::chrono::steady_clock::time_point askedAt;

  bool has() const { return got.story.id.size() == 16; }
  int rows() const { return (has() ? 1 : 0) + KINDS_N + 1; }
  bool busy() const {
    if (got.story.state == "planning") return true;
    for (auto &p : got.story.pages) if (p.state == "writing" || p.state == "painting") return true;
    return false;
  }
  void ask() { if (!fetching.valid()) { fetching = std::async(std::launch::async, fetchStories); askedAt = std::chrono::steady_clock::now(); } }
  void want(int p) {                          // the page's picture, once it is painted
    page = p; picture.reset();
    if (p < 0 || p >= (int)got.story.pages.size() || got.story.pages[p].state != "done") { pictureOf.clear(); return; }
    pictureOf = got.story.id + "-" + std::to_string(p);
    painting = std::async(std::launch::async, fetchPicture, got.story.id, p);
  }
  void tell(const std::string &kind, const std::string &prompt) {
    std::string body = "{\"kind\":\"" + kind + "\"" + (prompt.empty() ? "" : ",\"prompt\":\"" + jsonText(prompt) + "\"") + "}";
    sending.send("/api/story", body);
    said = "..."; mode = Reading; page = 0; picture.reset(); pictureOf.clear();
  }

  void enter() override { mode = List; sel = 0; said.clear(); asked = false; ask(); }
  void key(const KeyEvent &e) override {
    if (!e.down) return;
    if (mode == Typing) {
      if (e.key == Key::Esc) { mode = List; return; }
      if (e.key == Key::Backspace) { if (!typed.empty()) typed.pop_back(); return; }
      if (e.key == Key::Enter) { if (!typed.empty()) tell("own", typed); return; }
      if (e.ch && typed.size() < 200) typed += e.ch;
      return;
    }
    Dir d = dirOf(e.key);
    if (mode == Reading) {
      if (e.key == Key::Esc) { mode = List; return; }
      const int told = (int)got.story.pages.size();
      if (d == Dir::Left && page > 0) want(page - 1);
      else if (d == Dir::Right && page < told - 1) want(page + 1);
      else if (e.key == Key::Enter && told && !sending.busy()) {
        const std::string st = got.story.pages[told - 1].state;
        if (page < told - 1) want(page + 1);
        else if ((st == "done" && told < got.story.of) || st == "failed") { sending.send("/api/story/next", "{\"id\":\"" + got.story.id + "\"}"); said = "..."; }
      }
      return;
    }
    if (e.key == Key::Esc) { goHome(); return; }
    if (d == Dir::Up) sel = (sel + rows() - 1) % rows();
    else if (d == Dir::Down || e.key == Key::Tab) sel = (sel + 1) % rows();
    else if (e.key == Key::Enter) {
      int k = sel - (has() ? 1 : 0);
      if (k < 0) { mode = Reading; want((int)got.story.pages.size() - 1); }
      else if (k < KINDS_N) tell(KIND_IDS[k], "");
      else { typed.clear(); mode = Typing; }
    }
  }
  bool changed() override {
    bool moved = false;
    Reply r;
    if (sending.done(r)) { said = r.ok() ? "" : replyWords(r, "error"); fetching = std::future<Got>(); ask(); moved = true; }
    if (ready(fetching)) {
      const int was = (int)got.story.pages.size();
      const std::string wasId = got.story.id;
      got = fetching.get(); asked = true; moved = true;
      const int now = (int)got.story.pages.size();
      if (mode == Reading && (got.story.id != wasId || now > was)) want(now - 1);   // a new page told: shown
      else if (mode == Reading && page < now && got.story.pages[page].state == "done" && pictureOf.empty()) want(page);   // its picture came
    }
    if (ready(painting)) { picture = painting.get(); moved = true; }
    if (mode == Reading && busy() && !fetching.valid() && std::chrono::steady_clock::now() - askedAt > std::chrono::seconds(10)) ask();
    return moved;
  }
  void draw() override {
    HubView v = hub::view();
    const uint16_t day = hex(v.menu, rgb(0x5b, 0x6b, 0x8c));
    canvas.fillScreen(rgb(0x18, 0x1c, 0x24));
    drawBand("STORYBOOK", day);
    canvas.setFont(&fonts::Font0);
    canvas.setTextSize(1);
    if (!asked) { canvas.setTextColor(SOFT); canvas.setCursor(6, 24); canvas.print("ASKING THE HUB..."); return; }   // DRAFT
    if (!got.ok) { canvas.setTextColor(SOFT); wrap(upper(got.why), 6, 24, lay::cols(), 3, 10); return; }
    if (got.teller.empty()) { canvas.setTextColor(SOFT); wrap("CARRY A DAEMON FOR IT TO TELL YOU A STORY.", 6, 24, lay::cols(), 3, 10); return; }   // DRAFT
    if (mode == Typing) {
      canvas.setTextColor(DIM); canvas.setCursor(6, 20); canvas.print("WHAT SHOULD THE STORY BE ABOUT?");   // DRAFT
      canvas.drawRect(4, 32, hal::W - 8, 42, day);
      canvas.setTextColor(TFT_WHITE); wrap(typed + "_", 8, 36, lay::cols(8), 3, 11);
      canvas.setTextColor(DIM); canvas.setCursor(6, lay::foot(150)); canvas.print(hint("ENTER: TELL IT    ESC: BACK"));
      return;
    }
    if (mode == Reading) {
      const Story &s = got.story;
      const int told = (int)s.pages.size();
      if (s.state == "planning" || !told) {   // the title across the top until there is a picture beside it
        canvas.setTextColor(day); canvas.setCursor(6, 18);
        canvas.print(upper(s.title.empty() ? "..." : s.title).substr(0, lay::cols()).c_str());
      }
      if (!said.empty() && said != "...") { canvas.setTextColor(SOFT); wrap(upper(said), 6, 32, lay::cols(), 3, 10); }
      if (s.state == "planning" || !told) {
        canvas.setTextColor(SOFT);
        wrap(upper((s.nickname.empty() ? got.teller : s.nickname) + (s.state == "failed" ? " could not think of this story." : " is thinking of a story...")), 6, 32, lay::cols(), 3, 10);   // DRAFT
        return;
      }
      if (page >= told) page = told - 1;
      const StoryPage &p = s.pages[page];
      Split sp = split(96);
      if (picture) {
        const int scale = std::max(1, std::min(sp.pw / picture->w, sp.ph / picture->h));
        for (int j = 0; j < picture->h; j++) for (int i = 0; i < picture->w; i++)
          canvas.fillRect(sp.px + i * scale, sp.py + j * scale, scale, scale, picture->palette[picture->px[(size_t)j * picture->w + i]]);
      } else { canvas.drawRect(sp.px, sp.py, sp.pw, sp.ph, DIM); }
      canvas.setTextColor(day); canvas.setCursor(sp.tx, sp.ty);   // the title beside the picture, then which page
      canvas.print(upper(s.title.empty() ? "..." : s.title).substr(0, sp.cols).c_str());
      canvas.setTextColor(DIM); canvas.setCursor(sp.tx, sp.ty + 11);
      canvas.printf("PAGE %d OF %d", page + 1, std::max(1, s.of));
      canvas.setTextColor(TFT_WHITE);
      std::string words = p.text.empty() ? (p.state == "writing" ? "IS TELLING THE PAGE..." : "") : p.text;   // DRAFT
      if (p.state == "painting") words += "  (PAINTING IT...)";   // DRAFT
      if (p.state == "failed") words = "THE PAGE WOULD NOT COME. ENTER: TRY AGAIN.";   // DRAFT
      wrap(words, sp.tx, sp.ty + 25, sp.cols, lay::rows(9, 10), 10);
      canvas.setTextColor(DIM); canvas.setCursor(6, lay::foot(150));
      const bool end = page == told - 1 && p.state == "done" && told >= s.of;
      canvas.print(end ? hint("THE END    LEFT: BACK    ESC: ALL") : hint("LEFT RIGHT: TURN    ENTER: NEXT PAGE    ESC: ALL"));   // DRAFT
      return;
    }
    std::vector<std::string> words;
    if (has()) words.push_back("READ: " + upper(got.story.title));   // DRAFT
    for (int i = 0; i < KINDS_N; i++) words.push_back(KIND_WORDS[i]);
    words.push_back("YOUR OWN");   // DRAFT
    canvas.setTextColor(DIM); canvas.setCursor(6, 18);
    canvas.print(("TOLD BY " + upper(got.teller)).substr(0, lay::cols()).c_str());   // DRAFT
    const int fit = lay::rows(10, 11), top = std::max(0, sel - fit + 1);
    for (int i = top; i < (int)words.size() && i < top + fit; i++) {
      const int y = 30 + (i - top) * 11;
      if (i == sel) canvas.fillRect(4, y - 2, hal::W - 8, 11, day);
      canvas.setTextColor(i == sel ? TFT_BLACK : TFT_WHITE);
      canvas.setCursor(8, y);
      canvas.print(words[i].substr(0, lay::cols(8)).c_str());
    }
    canvas.setTextColor(DIM); canvas.setCursor(6, lay::foot(150));
    canvas.print(hint("UP DOWN: CHOOSE    ENTER: TELL OR READ    ESC: BACK"));   // DRAFT
  }
};
}  // namespace

Page *storyPage() { static StoryBook p; return &p; }
